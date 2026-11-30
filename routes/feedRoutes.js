const express = require('express');
const db = require('../database/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const router = express.Router();

router.get('/inventory', requireAuth, (req, res) => {
    const items = db.prepare('SELECT * FROM FEED_INVENTORY ORDER BY feed_id ASC').all();
    res.json(items);
});

router.post('/inventory', requireRole('Owner', 'Manager', 'Accountant'), (req, res) => {
    const { feed_name, feed_type, stock_qty_kg, cost_per_kg, min_alert_qty } = req.body;
    const qty = parseFloat(stock_qty_kg);
    const cost = parseFloat(cost_per_kg);
    const alertQty = parseFloat(min_alert_qty) || 50.0;

    if (!feed_name || !feed_type || isNaN(qty) || qty < 0 || isNaN(cost) || cost <= 0) {
        return res.status(400).json({ error: 'Valid feed name, type, non-negative quantity, and positive cost are required.' });
    }

    try {
        const result = db.prepare(`
            INSERT INTO FEED_INVENTORY (feed_name, feed_type, stock_qty_kg, cost_per_kg, min_alert_qty)
            VALUES (?, ?, ?, ?, ?)
        `).run(feed_name.trim(), feed_type, qty, cost, alertQty);
        res.status(201).json({ message: 'Feed item added', feed_id: result.lastInsertRowid });
    } catch (err) {
        res.status(400).json({ error: 'Feed item with this name already exists.' });
    }
});

router.put('/inventory/:id/restock', requireRole('Owner', 'Manager', 'Accountant'), (req, res) => {
    const feedId = parseInt(req.params.id, 10);
    const addQty = parseFloat(req.body.add_qty_kg);

    if (isNaN(addQty) || addQty <= 0) {
        return res.status(400).json({ error: 'Restock quantity must be greater than zero.' });
    }

    const info = db.prepare('UPDATE FEED_INVENTORY SET stock_qty_kg = stock_qty_kg + ? WHERE feed_id = ?')
                   .run(addQty, feedId);
    if (info.changes === 0) return res.status(404).json({ error: 'Feed item not found.' });
    res.json({ message: 'Feed inventory restocked.' });
});

router.get('/logs', requireAuth, (req, res) => {
    const logs = db.prepare(`
        SELECT f.*, p.pond_name, fi.feed_name, u.full_name as recorded_by_name
        FROM FEEDING_ACTIVITY f
        JOIN POND_MASTER p ON f.pond_id = p.pond_id
        JOIN FEED_INVENTORY fi ON f.feed_id = fi.feed_id
        JOIN APP_USER u ON f.recorded_by = u.user_id
        ORDER BY f.feeding_timestamp DESC
    `).all();
    res.json(logs);
});

router.post('/logs', requireRole('Manager'), (req, res) => {
    const { pond_id, feed_id, quantity_used_kg, feeding_timestamp } = req.body;
    const usedQty = parseFloat(quantity_used_kg);

    if (!pond_id || !feed_id || isNaN(usedQty) || usedQty <= 0 || !feeding_timestamp) {
        return res.status(400).json({ error: 'Pond, feed type, positive quantity, and timestamp are required.' });
    }

    const executeFeedingTransaction = db.transaction(() => {
        const feed = db.prepare('SELECT * FROM FEED_INVENTORY WHERE feed_id = ?').get(feed_id);
        if (!feed) throw new Error('Selected feed item does not exist.');

        if (feed.stock_qty_kg - usedQty < 0) {
            throw new Error(`Insufficient feed stock. Available: ${feed.stock_qty_kg} kg, Requested: ${usedQty} kg.`);
        }

        const insertInfo = db.prepare(`
            INSERT INTO FEEDING_ACTIVITY (pond_id, feed_id, quantity_used_kg, feeding_timestamp, recorded_by)
            VALUES (?, ?, ?, ?, ?)
        `).run(pond_id, feed_id, usedQty, feeding_timestamp, req.session.user.user_id);

        db.prepare('UPDATE FEED_INVENTORY SET stock_qty_kg = ROUND(stock_qty_kg - ?, 2) WHERE feed_id = ?')
          .run(usedQty, feed_id);

        return insertInfo.lastInsertRowid;
    });

    try {
        const feedingId = executeFeedingTransaction();
        res.status(201).json({ message: 'Feeding recorded and feed inventory updated atomically.', feeding_id: feedingId });
    } catch (err) {
        res.status(422).json({ error: err.message });
    }
});

module.exports = router;