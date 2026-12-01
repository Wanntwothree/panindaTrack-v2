// Stock Logs API Routes

import express from 'express';
import { query } from '../db/pool.js';

const router = express.Router();

// GET /api/stock-logs - Get all stock logs (with filters)
router.get('/', async (req, res) => {
  try {
    const {
      product_id,
      action,
      start_date,
      end_date,
      page = 1,
      limit = 50,
    } = req.query;

    let sql = `
      SELECT sl.*, p.name as product_name, p.category
      FROM stock_logs sl
      LEFT JOIN products p ON sl.product_id = p.id
      WHERE 1=1
    `;
    const params = [];
    let paramIndex = 1;

    if (product_id) {
      sql += ` AND sl.product_id = $${paramIndex++}`;
      params.push(product_id);
    }

    if (action) {
      sql += ` AND sl.action = $${paramIndex++}`;
      params.push(action);
    }

    if (start_date) {
      sql += ` AND sl.created_at >= $${paramIndex++}`;
      params.push(start_date);
    }

    if (end_date) {
      sql += ` AND sl.created_at <= $${paramIndex++}`;
      params.push(end_date);
    }

    sql += ` ORDER BY sl.created_at DESC`;

    // Pagination
    const offset = (parseInt(page) - 1) * parseInt(limit);
    sql += ` LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
    params.push(parseInt(limit), offset);

    const [logsResult, countResult] = await Promise.all([
      query(sql, params),
      query(
        `SELECT COUNT(*) FROM stock_logs sl WHERE 1=1
         ${product_id ? `AND sl.product_id = '${product_id}'` : ''}
         ${action ? `AND sl.action = '${action}'` : ''}
         ${start_date ? `AND sl.created_at >= '${start_date}'` : ''}
         ${end_date ? `AND sl.created_at <= '${end_date}'` : ''}`
      ),
    ]);

    res.json({
      success: true,
      data: logsResult.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: parseInt(countResult.rows[0].count),
        totalPages: Math.ceil(parseInt(countResult.rows[0].count) / parseInt(limit)),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch stock logs' });
  }
});

// GET /api/stock-logs/stats/summary - Get stock movement summary
router.get('/stats/summary', async (req, res) => {
  try {
    const { period = 'today' } = req.query;

    let dateFilter = '';
    switch (period) {
      case 'today':
        dateFilter = "AND created_at >= CURRENT_DATE";
        break;
      case 'week':
        dateFilter = "AND created_at >= CURRENT_DATE - INTERVAL '7 days'";
        break;
      case 'month':
        dateFilter = "AND created_at >= CURRENT_DATE - INTERVAL '30 days'";
        break;
    }

    const result = await query(
      `SELECT
         action,
         COUNT(*) as count,
         SUM(quantity_changed) as total_quantity
       FROM stock_logs
       WHERE 1=1 ${dateFilter}
       GROUP BY action`
    );

    res.json({ success: true, data: result.rows });
  } catch (error) {
    res.status(500).json({ success: false, error: 'Failed to fetch stock stats' });
  }
});

export default router;