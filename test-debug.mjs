import initSqlJs from 'sql.js';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const SQL = await initSqlJs();
const dbPath = path.join(process.cwd(), 'panindatrack.db');
const fileBuffer = fs.readFileSync(dbPath);
const db = new SQL.Database(fileBuffer);

const newId = crypto.randomUUID();
console.log('Testing with ID:', newId);

const stmt = db.prepare('INSERT INTO products (id, name, category, price, quantity) VALUES (?, ?, ?, ?, ?)');
const result = stmt.run([newId, 'Test Product', 'Test', 100, 5]);
console.log('Insert result:', result);
console.log('Changes:', db.getRowsModified());
stmt.free();

const selectStmt = db.prepare('SELECT * FROM products WHERE id = ?');
selectStmt.bind([newId]);
const rows = [];
while (selectStmt.step()) rows.push(selectStmt.getAsObject());
selectStmt.free();
console.log('Select result:', rows);

const data = db.export();
fs.writeFileSync(dbPath, Buffer.from(data));
console.log('Saved successfully');
db.close();