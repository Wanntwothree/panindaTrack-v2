// Products API Routes - Compatible with SQLite (local) + PostgreSQL (production)

import express from 'express';
import { query, getClient } from '../db/pool.js';
import crypto from 'crypto';

const router = express.Router();

// Helper to detect database type
function isPostgres() {
  return process.env.NODE_ENV === 'production' ||
         process.env.DATABASE_URL ||
         (process.env.DB_HOST && process.env.DB_PASSWORD);
}

// GET /api/products - List all products (with optional category filter)
router.get('/', async (req, res) => {
  try {
    const { category } = req.query;
    let sql = 'SELECT * FROM products';
    const params = [];

    if (category && category !== 'All') {
      sql += isPostgres() ? ' WHERE category = $1' : ' WHERE category = ?';
      params.push(category);
    }

    sql += ' ORDER BY category ASC, name ASC';

    const result = await query(sql, params);
    res.json({ success: true, data: result.rows });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch products' });
  }
});

// GET /api/products/categories - Get unique categories with counts
router.get('/categories', async (req, res) => {
  try {
    const sql = isPostgres()
      ? `SELECT category, COUNT(*) as count FROM products GROUP BY category ORDER BY category ASC`
      : `SELECT category, COUNT(*) as count FROM products GROUP BY category ORDER BY category ASC`;
    const result = await query(sql);
    res.json({ success: true, data: result.rows });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch categories' });
  }
});

// GET /api/products/:id - Get single product
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const sql = isPostgres() ? 'SELECT * FROM products WHERE id = $1' : 'SELECT * FROM products WHERE id = ?';
    const result = await query(sql, [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch product' });
  }
});

// POST /api/products - Create new product
router.post('/', async (req, res) => {
  try {
    const { name, category, price, quantity } = req.body;

    if (!name || !category) {
      return res.status(400).json({ success: false, error: 'Name and category are required' });
    }

    let result;
    if (isPostgres()) {
      result = await query(
        `INSERT INTO products (name, category, price, quantity)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [name.trim(), category.trim(), price || 0, quantity || 0]
      );
    } else {
      // SQLite - insert then select
      const newId = crypto.randomUUID();
      await query(
        `INSERT INTO products (id, name, category, price, quantity)
         VALUES (?, ?, ?, ?, ?)`,
        [newId, name.trim(), category.trim(), price || 0, quantity || 0]
      );
      result = await query(
        `SELECT * FROM products WHERE id = ?`,
        [newId]
      );
    }

    console.log('Create result:', JSON.stringify(result, null, 2));

    const product = result.rows[0];

    // Log initial stock
    if (product && product.quantity > 0) {
      await query(
        isPostgres()
          ? `INSERT INTO stock_logs (product_id, product_name, action, quantity_changed, previous_quantity, new_quantity, reference_type, notes)
             VALUES ($1, $2, 'stock_in', $3, 0, $3, 'manual', 'Initial stock')`
          : `INSERT INTO stock_logs (id, product_id, product_name, action, quantity_changed, previous_quantity, new_quantity, reference_id, reference_type, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        isPostgres() ? [product.id, product.name, product.quantity] : [crypto.randomUUID(), product.id, product.name, 'stock_in', product.quantity, 0, product.quantity, null, 'manual', 'Initial stock']
      );
    }

    res.status(201).json({ success: true, data: product });
  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({ success: false, error: 'Failed to create product' });
  }
});

// PUT /api/products/:id - Update product
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, category, price, quantity } = req.body;

    // Get current product for stock log
    const currentSql = isPostgres() ? 'SELECT * FROM products WHERE id = $1' : 'SELECT * FROM products WHERE id = ?';
    const current = await query(currentSql, [id]);
    if (current.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    const currentProduct = current.rows[0];
    const prevQuantity = currentProduct.quantity;
    const newQuantity = quantity !== undefined ? quantity : currentProduct.quantity;

    let result;
    if (isPostgres()) {
      result = await query(
        `UPDATE products
         SET name = COALESCE($1, name),
             category = COALESCE($2, category),
             price = COALESCE($3, price),
             quantity = COALESCE($4, quantity),
             updated_at = NOW()
         WHERE id = $5
         RETURNING *`,
        [name?.trim(), category?.trim(), price, newQuantity, id]
      );
    } else {
      // SQLite - build dynamic update
      const updates = [];
      const params = [];
      if (name !== undefined) { updates.push('name = ?'); params.push(name.trim()); }
      if (category !== undefined) { updates.push('category = ?'); params.push(category.trim()); }
      if (price !== undefined) { updates.push('price = ?'); params.push(price); }
      if (quantity !== undefined) { updates.push('quantity = ?'); params.push(newQuantity); }
      updates.push('updated_at = datetime(\'now\')');
      params.push(id);

      await query(
        `UPDATE products SET ${updates.join(', ')} WHERE id = ?`,
        params
      );
      result = await query('SELECT * FROM products WHERE id = ?', [id]);
    }

    const updatedProduct = result.rows[0];

    // Log stock change if quantity changed
    if (newQuantity !== prevQuantity) {
      await query(
        isPostgres()
          ? `INSERT INTO stock_logs (product_id, product_name, action, quantity_changed, previous_quantity, new_quantity, reference_type, notes)
             VALUES ($1, $2, $3, $4, $5, $6, 'manual', $7)`
          : `INSERT INTO stock_logs (id, product_id, product_name, action, quantity_changed, previous_quantity, new_quantity, reference_type, notes)
             VALUES (?, ?, ?, ?, ?, ?, 'manual', ?)`,
        isPostgres()
          ? [
              id,
              updatedProduct.name,
              newQuantity > prevQuantity ? 'stock_in' : 'stock_out',
              Math.abs(newQuantity - prevQuantity),
              prevQuantity,
              newQuantity,
              `Quantity adjusted from ${prevQuantity} to ${newQuantity}`
            ]
          : [
              crypto.randomUUID(),
              id,
              updatedProduct.name,
              newQuantity > prevQuantity ? 'stock_in' : 'stock_out',
              Math.abs(newQuantity - prevQuantity),
              prevQuantity,
              newQuantity,
              `Quantity adjusted from ${prevQuantity} to ${newQuantity}`
            ]
      );
    }

    res.json({ success: true, data: updatedProduct });
  } catch (error) {
    console.error('Update product error:', error);
    res.status(500).json({ success: false, error: 'Failed to update product' });
  }
});

// DELETE /api/products/:id - Delete product
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // For SQLite, select first then delete (no RETURNING support)
    let product = null;
    if (!isPostgres()) {
      const selectResult = await query('SELECT * FROM products WHERE id = ?', [id]);
      if (selectResult.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Product not found' });
      }
      product = selectResult.rows[0];
    }

    const sql = isPostgres() ? 'DELETE FROM products WHERE id = $1 RETURNING *' : 'DELETE FROM products WHERE id = ?';
    const result = await query(sql, [id]);

    if (isPostgres() && result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    if (!isPostgres() && result.rowCount === 0) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    res.json({ success: true, data: product || result.rows[0] });
  } catch (error) {
    console.error('Delete product error:', error);
    res.status(500).json({ success: false, error: 'Failed to delete product' });
  }
});

// POST /api/products/:id/stock - Adjust stock (stock in/out)
router.post('/:id/stock', async (req, res) => {
  const client = await getClient();
  try {
    if (isPostgres()) {
      await client.query('BEGIN');
    }

    const { id } = req.params;
    const { action, quantity, notes } = req.body;

    if (!action || !['stock_in', 'stock_out'].includes(action)) {
      return res.status(400).json({ success: false, error: 'Invalid action. Use stock_in or stock_out' });
    }

    const qty = parseInt(quantity);
    if (isNaN(qty) || qty <= 0) {
      return res.status(400).json({ success: false, error: 'Quantity must be a positive number' });
    }

    // Get current product
    const currentSql = isPostgres()
      ? 'SELECT * FROM products WHERE id = $1 FOR UPDATE'
      : 'SELECT * FROM products WHERE id = ?';
    const current = await client.query(currentSql, [id]);
    if (current.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    const product = current.rows[0];
    const prevQuantity = product.quantity;
    const newQuantity = action === 'stock_in' ? prevQuantity + qty : prevQuantity - qty;

    if (newQuantity < 0) {
      return res.status(400).json({ success: false, error: 'Insufficient stock' });
    }

    // Update product quantity
    const updateSql = isPostgres()
      ? `UPDATE products SET quantity = $1, updated_at = NOW() WHERE id = $2 RETURNING *`
      : `UPDATE products SET quantity = ?, updated_at = datetime('now') WHERE id = ?`;
    const result = await client.query(updateSql, [newQuantity, id]);

    // Log stock change
    const logSql = isPostgres()
      ? `INSERT INTO stock_logs (product_id, product_name, action, quantity_changed, previous_quantity, new_quantity, reference_type, notes)
         VALUES ($1, $2, $3, $4, $5, $6, 'manual', $7)`
      : `INSERT INTO stock_logs (id, product_id, product_name, action, quantity_changed, previous_quantity, new_quantity, reference_id, reference_type, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    await client.query(logSql,
      isPostgres()
        ? [id, product.name, action, qty, prevQuantity, newQuantity, notes || 'Manual stock adjustment']
        : [crypto.randomUUID(), id, product.name, action, qty, prevQuantity, newQuantity, null, 'manual', notes || 'Manual stock adjustment']
    );

    if (isPostgres()) {
      await client.query('COMMIT');
    }

    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    if (isPostgres()) {
      await client.query('ROLLBACK');
    }
    console.error('Adjust stock error:', error);
    res.status(500).json({ success: false, error: 'Failed to adjust stock' });
  } finally {
    client.release();
  }
});

// GET /api/products/:id/stock-logs - Get stock logs for a product
router.get('/:id/stock-logs', async (req, res) => {
  try {
    const { id } = req.params;
    const sql = isPostgres()
      ? `SELECT * FROM stock_logs WHERE product_id = $1 ORDER BY created_at DESC LIMIT 50`
      : `SELECT * FROM stock_logs WHERE product_id = ? ORDER BY created_at DESC LIMIT 50`;
    const result = await query(sql, [id]);
    res.json({ success: true, data: result.rows });
  } catch (error) {
    console.error('Fetch stock logs error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch stock logs' });
  }
});

export default router;