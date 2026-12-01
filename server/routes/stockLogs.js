// Stock Logs API Routes - Compatible with SQLite (local) + PostgreSQL (production)

import express from 'express';
import { query } from '../db/pool.js';

const router = express.Router();

// Helper to detect database type
function isPostgres() {
  return process.env.NODE_ENV === 'production' ||
         process.env.DATABASE_URL ||
         (process.env.DB_HOST && process.env.DB_PASSWORD);
}

// Date filter helpers
function getDateFilter(period) {
  if (isPostgres()) {
    switch (period) {
      case 'today': return "AND created_at >= CURRENT_DATE";
      case 'week': return "AND created_at >= CURRENT_DATE - INTERVAL '7 days'";
      case 'month': return "AND created_at >= CURRENT_DATE - INTERVAL '30 days'";
    }
  } else {
    switch (period) {
      case 'today': return "AND created_at >= date('now')";
      case 'week': return "AND created_at >= date('now', '-7 days')";
      case 'month': return "AND created_at >= date('now', '-30 days')";
    }
  }
  return '';
}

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

    // Use simpler query without JOIN to avoid SQLite datatype mismatch
    let sql = `SELECT * FROM stock_logs WHERE 1=1`;
    const params = [];
    let paramIndex = 1;

    if (product_id) {
      sql += ` AND product_id = $${paramIndex++}`;
      params.push(product_id);
    }

    if (action) {
      sql += ` AND action = $${paramIndex++}`;
      params.push(action);
    }

    if (start_date) {
      sql += ` AND created_at >= $${paramIndex++}`;
      params.push(start_date);
    }

    if (end_date) {
      sql += ` AND created_at <= $${paramIndex++}`;
      params.push(end_date);
    }

    sql += ` ORDER BY created_at DESC`;

    // Pagination
    const offset = (parseInt(page) - 1) * parseInt(limit);
    sql += ` LIMIT $${paramIndex++} OFFSET $${paramIndex++}`;
    params.push(parseInt(limit), offset);

    // Build count query with same filters
    let countSql = `SELECT COUNT(*) as count FROM stock_logs WHERE 1=1`;
    const countParams = [];
    let countParamIndex = 1;

    if (product_id) {
      countSql += ` AND product_id = $${countParamIndex++}`;
      countParams.push(product_id);
    }
    if (action) {
      countSql += ` AND action = $${countParamIndex++}`;
      countParams.push(action);
    }
    if (start_date) {
      countSql += ` AND created_at >= $${countParamIndex++}`;
      countParams.push(start_date);
    }
    if (end_date) {
      countSql += ` AND created_at <= $${countParamIndex++}`;
      countParams.push(end_date);
    }

    const [logsResult, countResult] = await Promise.all([
      query(sql, params),
      query(countSql, countParams),
    ]);

    // Enrich with product info (separate query for each log entry)
    const enrichedLogs = [];
    for (const log of logsResult.rows) {
      const productResult = await query(
        'SELECT name, category FROM products WHERE id = $1',
        [log.product_id]
      );
      enrichedLogs.push({
        ...log,
        product_name: productResult.rows[0]?.name || log.product_name,
        category: productResult.rows[0]?.category || 'Unknown'
      });
    }

    res.json({
      success: true,
      data: enrichedLogs,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: parseInt(countResult.rows[0].count),
        totalPages: Math.ceil(parseInt(countResult.rows[0].count) / parseInt(limit)),
      },
    });
  } catch (error) {
    console.error('Fetch stock logs error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch stock logs' });
  }
});

// GET /api/stock-logs/stats/summary - Get stock movement summary
router.get('/stats/summary', async (req, res) => {
  try {
    const { period = 'today' } = req.query;

    const dateFilter = getDateFilter(period);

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
    console.error('Fetch stock stats error:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch stock stats' });
  }
});

export default router;