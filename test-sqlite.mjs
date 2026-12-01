import initSqlJs from 'sql.js';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const SQL = await initSqlJs();
const dbPath = path.join(process.cwd(), 'panindatrack.db');
const fileBuffer = fs.readFileSync(dbPath);
const db = new SQL.Database(fileBuffer);

console.log('Before insert:');
let result = db.exec('SELECT COUNT(*) as c FROM products');
console.log('Count:', result[0]?.values[0]?.[0]);

const newId = crypto.randomUUID();
const stmt = db.prepare('INSERT INTO products (id, name, category, price, quantity) VALUES (?, ?, ?, ?, ?)');
stmt.run([newId, 'Debug Product', 'Debug', 99, 1]);
stmt.free();

console.log('After insert:');
result = db.exec('SELECT COUNT(*) as c FROM products');
console.log('Count:', result[0]?.values[0]?.[0]);

result = db.exec('SELECT * FROM products WHERE id = ?', [newId]);
console.log('Find by ID:', JSON.stringify(result, null, 2));

// Export and save
const data = db.export();
fs.writeFileSync(dbPath, Buffer.from(data));
console.log('Saved to disk');

db.close();