// Database Seed Script for PostgreSQL (Production)
// Run with: npm run db:seed
// NOTE: In local development (SQLite), data is auto-seeded in pool.js

import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';
const hasPostgres = process.env.DATABASE_URL || (process.env.DB_HOST && process.env.DB_PASSWORD);

if (!isProduction && !hasPostgres) {
  console.log('ℹ️  Local SQLite mode — data auto-seeded in pool.js');
  console.log('   Run this script only for PostgreSQL/Supabase seeding.');
  process.exit(0);
}

const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL
    ? process.env.DATABASE_URL
    : undefined,
  host: process.env.DB_HOST,
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
  max: 5,
});

const initialProducts = [
  { name: "Coca-Cola 330ml", category: "Beverages", price: 45.00, quantity: 50 },
  { name: "Lucky Me Pancit Canton", category: "Noodles", price: 15.00, quantity: 100 },
  { name: "Sky Flakes Crackers", category: "Snacks", price: 60.00, quantity: 75 },
  { name: "Nescafe 3-in-1 30g", category: "Beverages", price: 12.00, quantity: 200 },
  { name: "Maine Condensed Milk 390g", category: "Dairy", price: 55.00, quantity: 60 },
  { name: "Purefoods Hotdog 160g", category: "Meat", price: 48.00, quantity: 40 },
  { name: "Del Monte Pineapple Juice 240ml", category: "Beverages", price: 35.00, quantity: 80 },
  { name: "Century Tuna Flakes 155g", category: "Canned Goods", price: 42.00, quantity: 90 },
  { name: "Bear Brand Powdered Milk 33g", category: "Dairy", price: 28.00, quantity: 120 },
  { name: "Jack n Jill Chippy 22g", category: "Snacks", price: 14.00, quantity: 150 },
];

async function seedDatabase() {
  const client = await pool.connect();
  try {
    console.log('Checking existing products...');
    const { rows: existing } = await client.query('SELECT COUNT(*) FROM products');

    if (parseInt(existing[0].count) > 0) {
      console.log('⚠️  Database already has products. Skipping seed.');
      return;
    }

    console.log('Seeding initial products...');

    for (const product of initialProducts) {
      const { rows } = await client.query(
        `INSERT INTO products (name, category, price, quantity) VALUES ($1, $2, $3, $4) RETURNING id`,
        [product.name, product.category, product.price, product.quantity]
      );

      // Also create initial stock log entry
      await client.query(
        `INSERT INTO stock_logs (product_id, product_name, action, quantity_changed, previous_quantity, new_quantity, reference_type, notes)
         VALUES ($1, $2, 'stock_in', $3, 0, $3, 'manual', 'Initial stock')`,
        [rows[0].id, product.name, product.quantity]
      );
    }

    console.log('✅ Database seeded successfully!');
  } catch (error) {
    console.error('❌ Error seeding database:', error.message);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

seedDatabase();