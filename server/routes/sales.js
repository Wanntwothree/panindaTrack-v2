// Sales API Routes

import express from 'express';
import { query, getClient } from '../db/pool.js';

const router = express.Router();

// GET /api/sales - List all sales (with pagination)
router.get('/', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const offset = (page - 1) * limit;

    const [salesResult, countResult] = await Promise.all([
      query(
        `SELECT s.*, COUNT(si.id) as item_count
         FROM sales s
         LEFT JOIN sale_items si ON s.id = si.sale_id
         GROUP BY s.id
         ORDER BY s.created_at DESC
         LIMIT $1 OFFSET $2`,
        [limit, offset]
      ),
      query('SELECT COUNT(*) FROM sales'),
    ]);

    res.json({
      success: true,
      data: salesResult.rows,
      pagination: {
        page,
        limit,
        total: parseInt(countResult.rows[0].count),
        totalPages: Math.ceil(parseInt(countResult.rows[0].count) / limit),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch sales' });
  }
});

// GET /api/sales/:id - Get single sale with items
router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const [saleResult, itemsResult] = await Promise.all([
      query('SELECT * FROM sales WHERE id = $1', [id]),
      query(
        `SELECT si.*, p.name as product_name, p.category
         FROM sale_items si
         LEFT JOIN products p ON si.product_id = p.id
         WHERE si.sale_id = $1
         ORDER BY si.id`,
        [id]
      ),
    ]);

    if (saleResult.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Sale not found' });
    }

    res.json({
      success: true,
      data: {
        ...saleResult.rows[0],
        items: itemsResult.rows,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch sale' });
  }
});

// POST /api/sales - Create new sale (record sale with multiple items)
router.post('/', async (req, res) => {
  const client = await getClient();
  try {
    await client.query('BEGIN');

    const { items } = req.body; // Array of { product_id, quantity }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, error: 'Sale must have at least one item' });
    }

    let totalAmount = 0;
    const saleItems = [];

    // Validate and prepare all items
    for (const item of items) {
      const { product_id, quantity } = item;
      const qty = parseInt(quantity);

      if (!product_id || isNaN(qty) || qty <= 0) {
        throw new Error('Each item must have product_id and positive quantity');
      }

      // Get product with lock
      const productResult = await client.query(
        'SELECT * FROM products WHERE id = $1 FOR UPDATE',
        [product_id]
      );

      if (productResult.rows.length === 0) {
        throw new Error(`Product ${product_id} not found`);
      }

      const product = productResult.rows[0];

      if (product.quantity < qty) {
        throw new Error(`Insufficient stock for ${product.name}. Available: ${product.quantity}`);
      }

      const unitPrice = parseFloat(product.price);
      const subtotal = unitPrice * qty;
      totalAmount += subtotal;

      saleItems.push({
        product_id,
        product_name: product.name,
        quantity: qty,
        unit_price: unitPrice,
        prev_quantity: product.quantity,
        new_quantity: product.quantity - qty,
      });
    }

    // Create sale record
    const saleResult = await client.query(
      'INSERT INTO sales (total_amount) VALUES ($1) RETURNING *',
      [totalAmount]
    );

    const sale = saleResult.rows[0];

    // Create sale items and update stock
    for (const item of saleItems) {
      await client.query(
        `INSERT INTO sale_items (sale_id, product_id, product_name, quantity, unit_price)
         VALUES ($1, $2, $3, $4, $5)`,
        [sale.id, item.product_id, item.product_name, item.quantity, item.unit_price]
      );

      // Update product quantity
      await client.query(
        'UPDATE products SET quantity = $1, updated_at = NOW() WHERE id = $2',
        [item.new_quantity, item.product_id]
      );

      // Log stock change
      await client.query(
        `INSERT INTO stock_logs (product_id, product_name, action, quantity_changed, previous_quantity, new_quantity, reference_id, reference_type, notes)
         VALUES ($1, $2, 'sale', $3, $4, $5, $6, 'sale', $7)`,
        [
          item.product_id,
          item.product_name,
          item.quantity,
          item.prev_quantity,
          item.new_quantity,
          sale.id,
          `Sale #${sale.id.substring(0, 8)}`
        ]
      );
    }

    await client.query('COMMIT');

    // Fetch complete sale with items
    const itemsResult = await client.query(
      `SELECT si.*, p.category
       FROM sale_items si
       LEFT JOIN products p ON si.product_id = p.id
       WHERE si.sale_id = $1`,
      [sale.id]
    );

    res.status(201).json({
      success: true,
      data: {
        ...sale,
        items: itemsResult.rows,
      },
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Sale error:', error.message);
    res.status(400).json({ success: false, error: error.message || 'Failed to record sale' });
  } finally {
    client.release();
  }
});

// GET /api/sales/stats/summary - Get sales summary stats
router.get('/stats/summary', async (req, res) => {
  try {
    const { period = 'today' } = req.query;

    let dateFilter = '';
    switch (period) {
      case 'today':
        dateFilter = "AND s.created_at >= CURRENT_DATE";
        break;
      case 'week':
        dateFilter = "AND s.created_at >= CURRENT_DATE - INTERVAL '7 days'";
        break;
      case 'month':
        dateFilter = "AND s.created_at >= CURRENT_DATE - INTERVAL '30 days'";
        break;
    }

    const result = await query(
      `SELECT
         COUNT(*) as total_sales,
         COALESCE(SUM(total_amount), 0) as total_revenue,
         COALESCE(AVG(total_amount), 0) as avg_sale
       FROM sales s
       WHERE 1=1 ${dateFilter}`
    );

    // Top selling products
    const topProducts = await query(
      `SELECT si.product_name, SUM(si.quantity) as total_sold, SUM(si.subtotal) as total_revenue
       FROM sale_items si
       JOIN sales s ON si.sale_id = s.id
       WHERE 1=1 ${dateFilter.replace('s.', 's.')}
       GROUP BY si.product_name
       ORDER BY total_sold DESC
       LIMIT 5`
    );

    res.json({
      success: true,
      data: {
        summary: result.rows[0],
        topProducts: topProducts.rows,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch sales stats' });
  }
});

export default router;