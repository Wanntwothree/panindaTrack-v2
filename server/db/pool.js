// Database Connection Pool - Supports SQLite (local) + PostgreSQL (production)
// Uses sql.js (WebAssembly) for local SQLite - no native compilation needed

import pg from 'pg';
import initSqlJs from 'sql.js';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const isProduction = process.env.NODE_ENV === 'production';
const hasPostgres = process.env.DATABASE_URL || (process.env.DB_HOST && process.env.DB_PASSWORD);

let pgPool;
let sqliteDb;
let sqlJsReady = false;
let initPromise = null;

// ---------- UUID helper ----------
function generateUUID() {
  return crypto.randomUUID();
}

// ---------- Initialize SQL.js ----------
async function initSqlite() {
  try {
    const projectRoot = process.cwd();
    const dbPath = path.join(projectRoot, 'panindatrack.db');

    // Initialize sql.js (uses default locateFile which works)
    const SQL = await initSqlJs();
    console.log('🔧 SQL.js initialized');

    let db;
    // Load existing database or create new
    if (fs.existsSync(dbPath)) {
      const fileBuffer = fs.readFileSync(dbPath);
      db = new SQL.Database(fileBuffer);
      console.log('📦 Loaded existing SQLite database:', dbPath);
    } else {
      db = new SQL.Database();
      console.log('📦 Created new SQLite database:', dbPath);
    }

    // Enable foreign keys
    db.exec('PRAGMA foreign_keys = ON;');

    // Create tables if not exist (matches Supabase schema)
    db.exec(`
      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        price REAL NOT NULL DEFAULT 0,
        quantity INTEGER NOT NULL DEFAULT 0,
        category TEXT NOT NULL DEFAULT 'General',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS sales (
        id TEXT PRIMARY KEY,
        total_amount REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE TABLE IF NOT EXISTS sale_items (
        id TEXT PRIMARY KEY,
        sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
        product_id TEXT NOT NULL,
        product_name TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        unit_price REAL NOT NULL DEFAULT 0,
        subtotal REAL GENERATED ALWAYS AS (quantity * unit_price) VIRTUAL
      );
      CREATE TABLE IF NOT EXISTS stock_logs (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL,
        product_name TEXT NOT NULL,
        action TEXT NOT NULL CHECK (action IN ('stock_in','stock_out','sale','adjustment')),
        quantity_changed INTEGER NOT NULL,
        previous_quantity INTEGER NOT NULL,
        new_quantity INTEGER NOT NULL,
        reference_id TEXT,
        reference_type TEXT,
        notes TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
      CREATE INDEX IF NOT EXISTS idx_sales_created ON sales(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_stock_logs_product ON stock_logs(product_id);
      CREATE INDEX IF NOT EXISTS idx_stock_logs_created ON stock_logs(created_at DESC);
    `);

    // Seed initial data if empty
    const countResult = db.exec('SELECT COUNT(*) as c FROM products');
    const count = countResult[0]?.values[0]?.[0] || 0;
    if (count === 0) {
      const insert = db.prepare(`
        INSERT INTO products (id, name, category, price, quantity)
        VALUES (?, ?, ?, ?, ?)
      `);
      const initial = [
        [generateUUID(), 'Coca-Cola 330ml', 'Beverages', 45.00, 50],
        [generateUUID(), 'Lucky Me Pancit Canton', 'Noodles', 15.00, 100],
        [generateUUID(), 'Sky Flakes Crackers', 'Snacks', 60.00, 75],
        [generateUUID(), 'Nescafe 3-in-1 30g', 'Beverages', 12.00, 200],
        [generateUUID(), 'Maine Condensed Milk 390g', 'Dairy', 55.00, 60],
        [generateUUID(), 'Purefoods Hotdog 160g', 'Meat', 48.00, 40],
        [generateUUID(), 'Del Monte Pineapple Juice 240ml', 'Beverages', 35.00, 80],
        [generateUUID(), 'Century Tuna Flakes 155g', 'Canned Goods', 42.00, 90],
        [generateUUID(), 'Bear Brand Powdered Milk 33g', 'Dairy', 28.00, 120],
        [generateUUID(), 'Jack n Jill Chippy 22g', 'Snacks', 14.00, 150],
      ];
      for (const p of initial) {
        insert.run(p);
      }
      insert.free();
      console.log('🌱 Seeded initial products');
    }

    sqliteDb = db;
    let dbReady = false;

    // Save function
    function saveDb() {
      if (!dbReady) return;
      try {
        if (db && typeof db.export === 'function') {
          const data = db.export();
          fs.writeFileSync(dbPath, Buffer.from(data));
          console.log('💾 Database saved to disk');
        }
      } catch (error) {
        console.error('❌ Failed to save database (non-fatal):', error);
      }
    }

    // Auto-save on changes - wrap exec and run
    const originalExec = db.exec.bind(db);
    db.exec = function(sql, params) {
      const result = originalExec(sql, params);
      saveDb();
      return result;
    };

    const originalRun = db.run.bind(db);
    db.run = function(sql, params) {
      const result = originalRun(sql, params);
      saveDb();
      return result;
    };

    // Wrap prepare to auto-save on statement.run()
    const originalPrepare = db.prepare.bind(db);
    db.prepare = function(sql) {
      const stmt = originalPrepare(sql);
      const originalStmtRun = stmt.run.bind(stmt);
      stmt.run = function(params) {
        const result = originalStmtRun(params);
        saveDb();
        return result;
      };
      return stmt;
    };

    // Also save on process exit
    process.on('exit', saveDb);
    process.on('SIGINT', () => { saveDb(); process.exit(0); });
    process.on('SIGTERM', () => { saveDb(); process.exit(0); });

    // Mark DB as ready after initialization
    dbReady = true;
    sqlJsReady = true;

    console.log('🔧 Mode: SQLite (sql.js - local file)');
    console.log('📦 Database file:', dbPath);

  } catch (error) {
    console.error('❌ Failed to initialize SQLite:', error.message);
    throw error;
  }
}

// ---------- Initialize based on environment ----------
if (isProduction || hasPostgres) {
  // ---------- PRODUCTION: PostgreSQL (Supabase) ----------
  const { Pool } = pg;

  const connectionConfig = process.env.DATABASE_URL
    ? {
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
      }
    : {
        host: process.env.DB_HOST,
        port: process.env.DB_PORT || 5432,
        database: process.env.DB_NAME,
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        ssl: { rejectUnauthorized: false },
      };

  pgPool = new Pool({
    ...connectionConfig,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  pgPool.on('error', (err) => console.error('❌ PostgreSQL pool error:', err));
  pgPool.on('connect', () => console.log('📦 PostgreSQL connected'));

  console.log('🔧 Mode: PostgreSQL (Supabase)');
  // PostgreSQL is ready immediately
  sqlJsReady = true;
} else {
  // ---------- LOCAL DEVELOPMENT: SQLite via sql.js ----------
  // Start initialization immediately but don't block imports
  initPromise = initSqlite().catch(err => {
    console.error('❌ SQLite initialization failed:', err);
    process.exit(1);
  });
}

// ---------- Wait for initialization ----------
export async function ensureInitialized() {
  if (initPromise) {
    await initPromise;
  }
  // For PostgreSQL, it's already ready
}

// ---------- Unified Query Interface ----------
export async function query(text, params = []) {
  await ensureInitialized();

  const start = Date.now();
  try {
    let result;
    if (pgPool) {
      // PostgreSQL
      result = await pgPool.query(text, params);
    } else {
      // SQLite - convert $1, $2 placeholders to ?
      const sql = text.replace(/\$(\d+)/g, '?');
      const trimmed = sql.trim().toUpperCase();

      console.log('🔍 SQL:', sql, '| params:', params);

      if (trimmed.startsWith('SELECT')) {
        console.log('🔍 Using prepared statement for SELECT');
        const stmt = sqliteDb.prepare(sql);
        const rows = [];
        // Bind parameters if any
        if (params && params.length > 0) {
          stmt.bind(params);
        }
        while (stmt.step()) {
          rows.push(stmt.getAsObject());
        }
        stmt.free();
        result = { rows, rowCount: rows.length };
        console.log('🔍 SELECT result:', rows.length, 'rows');
      } else if (trimmed.startsWith('INSERT') && sql.includes('RETURNING')) {
        // Handle INSERT ... RETURNING for SQLite
        const returningMatch = sql.match(/RETURNING\s+(.+)$/i);
        const returning = returningMatch ? returningMatch[1] : '*';
        const baseSql = sql.replace(/\s+RETURNING\s+.+$/i, '');
        const stmt = sqliteDb.prepare(baseSql);
        stmt.run(params);
        const lastId = sqliteDb.exec('SELECT last_insert_rowid() as id')[0]?.values[0]?.[0];
        let row = null;
        if (lastId) {
          const selectStmt = sqliteDb.prepare(`SELECT ${returning} FROM ${getTableName(baseSql)} WHERE id = ?`);
          if (selectStmt.step()) row = selectStmt.getAsObject();
          selectStmt.free();
        }
        stmt.free();
        result = { rows: row ? [row] : [], rowCount: 1 };
      } else {
        const stmt = sqliteDb.prepare(sql);
        console.log('🔍 Prepared INSERT/UPDATE, params:', params);
        stmt.run(params);
        const changes = sqliteDb.getRowsModified();
        console.log('🔍 INSERT/UPDATE changes:', changes);
        stmt.free();
        result = { rows: [], rowCount: changes };
      }
    }
    const duration = Date.now() - start;
    if (process.env.NODE_ENV === 'development') {
      console.log('🔍 Query', { duration: `${duration}ms`, rows: result.rowCount });
    }
    return result;
  } catch (error) {
    console.error('❌ Query error:', { text: text.substring(0, 100), error: error.message });
    throw error;
  }
}

function getTableName(sql) {
  const match = sql.match(/\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(\w+)/i);
  return match ? match[1] : '';
}

export async function getClient() {
  await ensureInitialized();

  if (pgPool) return pgPool.connect();

  // SQLite transaction wrapper
  return {
    query: (sql, params) => query(sql, params),
    release: () => {},
  };
}

export async function testConnection() {
  try {
    await ensureInitialized();

    if (pgPool) {
      const result = await pgPool.query('SELECT NOW() as current_time');
      console.log('✅ PostgreSQL connected:', result.rows[0].current_time);
    } else {
      sqliteDb.exec('SELECT 1');
      console.log('✅ SQLite connected');
    }
    return true;
  } catch (error) {
    console.error('❌ Database connection failed:', error.message);
    return false;
  }
}

export async function closePool() {
  await ensureInitialized();

  if (pgPool) await pgPool.end();
  if (sqliteDb && sqlJsReady) {
    // Save on close
    const projectRoot = process.cwd();
    const dbPath = path.join(projectRoot, 'panindatrack.db');
    try {
      const data = sqliteDb.export();
      fs.writeFileSync(dbPath, Buffer.from(data));
    } catch (e) {}
    sqliteDb.close();
  }
  console.log('📦 Database closed');
}

export default pgPool || sqliteDb;