// Products API Routes

import express from 'express';
import { query, getClient } from '../db/pool.js';

const router = express.Router();

// GET /api/products - List all products (with optional category filter)
router.get('/', async (req, res) => {
  try {
    const { category } = req.query;
    let sql = 'SELECT * FROM products';
    const params = [];

    if (category && category !== 'All') {
      sql += ' WHERE category = $1';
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
    const result = await query(`
      SELECT category, COUNT(*) as count
      FROM products
      GROUP BY category
      ORDER BY category ASC
    `);
    res.json({ success: true, data: result.rows });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch categories' });
  }
});

// GET /api/products/:id - Get single product
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await query('SELECT * FROM products WHERE id = $1', [id]);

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

    const result = await query(
      `INSERT INTO products (name, category, price, quantity)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [name.trim(), category.trim(), price || 0, quantity || 0]
    );

    // Log initial stock
    const product = result.rows[0];
    if (product.quantity > 0) {
      await query(
        `INSERT INTO stock_logs (product_id, product_name, action, quantity_changed, previous_quantity, new_quantity, reference_type, notes)
         VALUES ($1, $2, 'stock_in', $3, 0, $3, 'manual', 'Initial stock')`,
        [product.id, product.name, product.quantity]
      );
    }

    res.status(201).json({ success: true, data: product });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ success: false, error: 'Product already exists' });
    }
    res.status(500).json({ success: false, error: 'Failed to create product' });
  }
});

// PUT /api/products/:id - Update product
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, category, price, quantity } = req.body;

    // Get current product for stock log
    const current = await query('SELECT * FROM products WHERE id = $1', [id]);
    if (current.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    const currentProduct = current.rows[0];
    const prevQuantity = currentProduct.quantity;
    const newQuantity = quantity !== undefined ? quantity : currentProduct.quantity;

    const result = await query(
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

    const updatedProduct = result.rows[0];

    // Log stock change if quantity changed
    if (newQuantity !== prevQuantity) {
      await query(
        `INSERT INTO stock_logs (product_id, product_name, action, quantity_changed, previous_quantity, new_quantity, reference_type, notes)
         VALUES ($1, $2, $3, $4, $5, $6, 'manual', $7)`,
        [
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
    res.status(500).json({ success: false, error: 'Failed to update product' });
  }
});

// DELETE /api/products/:id - Delete product
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const result = await query('DELETE FROM products WHERE id = $1 RETURNING *', [id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    if (error.code === '23503') {
      return res.status(409).json({ success: false, error: 'Cannot delete product with existing sales records' });
    }
    res.status(500).json({ success: false, error: 'Failed to delete product' });
  }
});

// POST /api/products/:id/stock - Adjust stock (stock in/out)
router.post('/:id/stock', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');

    const { id } = req.params;
    const { action, quantity, notes } = req.body; // action: 'stock_in' | 'stock_out'

    if (!action || !['stock_in', 'stock_out'].includes(action)) {
      return res.status(400).json({ success: false, error: 'Invalid action. Use stock_in or stock_out' });
    }

    const qty = parseInt(quantity);
    if (isNaN(qty) || qty <= 0) {
      return res.status(400).json({ success: false, error: 'Quantity must be a positive number' });
    }

    // Get current product
    const current = await client.query('SELECT * FROM products WHERE id = $1 FOR UPDATE', [id]);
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
    const result = await client.query(
      `UPDATE products SET quantity = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [newQuantity, id]
    );

    // Log stock change
    await client.query(
      `INSERT INTO stock_logs (product_id, product_name, action, quantity_changed, previous_quantity, new_quantity, reference_type, notes)
       VALUES ($1, $2, $3, $4, $5, $6, 'manual', $7)`,
      [id, product.name, action, qty, prevQuantity, newQuantity, notes || 'Manual stock adjustment']
    );

    await client.query('COMMIT');

    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, error: 'Failed to adjust stock' });
  } finally {
    client.release();
  }
});

// GET /api/products/:id/stock-logs - Get stock logs for a product
router.get('/:id/stock-logs', async (req, res) => {
  try {
    const { id } = req.params;
    const result = await query(
      `SELECT * FROM stock_logs WHERE product_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [id]
    );
    res.json({ success: true, data: result.rows });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch stock logs' });
  }
});

export default router;