const express = require('express');
const db = require('../database/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const router = express.Router();

router.get('/ponds', requireAuth, (req, res) => {
    const ponds = db.prepare('SELECT * FROM POND_MASTER ORDER BY pond_id ASC').all();
    res.json(ponds);
});

router.post('/ponds', requireRole('Owner'), (req, res) => {
    const { pond_code, pond_name, water_capacity_m3 } = req.body;
    if (!pond_code || !pond_name || Number(water_capacity_m3) <= 0) {
        return res.status(400).json({ error: 'Valid pond code, name, and positive capacity are required.' });
    }
    try {
        const result = db.prepare(`
            INSERT INTO POND_MASTER (pond_code, pond_name, water_capacity_m3)
            VALUES (?, ?, ?)
        `).run(pond_code.trim(), pond_name.trim(), Number(water_capacity_m3));
        res.status(201).json({ message: 'Pond created', pond_id: result.lastInsertRowid });
    } catch (err) {
        res.status(400).json({ error: 'Pond code or name already exists.' });
    }
});

router.get('/stock', requireAuth, (req, res) => {
    const stocks = db.prepare(`
        SELECT b.*, p.pond_name, p.pond_code
        FROM FISH_STOCK_BATCH b
        JOIN POND_MASTER p ON b.pond_id = p.pond_id
        ORDER BY b.stock_id DESC
    `).all();
    res.json(stocks);
});

router.post('/stock', requireRole('Owner', 'Manager'), (req, res) => {
    const { pond_id, species_name, initial_quantity, stocking_date, avg_weight_initial_g } = req.body;
    const qty = parseInt(initial_quantity, 10);
    const weight = parseFloat(avg_weight_initial_g);

    if (!pond_id || !species_name || isNaN(qty) || qty <= 0 || !stocking_date || isNaN(weight) || weight <= 0) {
        return res.status(400).json({ error: 'All fields are required and quantities/weights must be greater than zero.' });
    }

    try {
        const result = db.prepare(`
            INSERT INTO FISH_STOCK_BATCH (pond_id, species_name, initial_quantity, current_quantity, stocking_date, avg_weight_initial_g, current_avg_weight_g)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(pond_id, species_name.trim(), qty, qty, stocking_date, weight, weight);

        res.status(201).json({ message: 'Fish stock batch added', stock_id: result.lastInsertRowid });
    } catch (err) {
        res.status(400).json({ error: 'Invalid pond selection or database constraint error.' });
    }
});

router.post('/stock/:id/mortality', requireRole('Owner', 'Manager'), (req, res) => {
    const stockId = parseInt(req.params.id, 10);
    const deadCount = parseInt(req.body.dead_count, 10);

    if (isNaN(deadCount) || deadCount <= 0) {
        return res.status(400).json({ error: 'Mortality count must be a positive integer.' });
    }

    const recordMortalityTx = db.transaction(() => {
        const batch = db.prepare('SELECT * FROM FISH_STOCK_BATCH WHERE stock_id = ?').get(stockId);
        if (!batch) throw new Error('Stock batch not found.');
        if (batch.current_quantity - deadCount < 0) {
            throw new Error(`Invalid mortality count: Exceeds current live stock (${batch.current_quantity}).`);
        }

        const newQty = batch.current_quantity - deadCount;
        const newStatus = newQty === 0 ? 'Terminated' : batch.current_status;

        db.prepare('UPDATE FISH_STOCK_BATCH SET current_quantity = ?, current_status = ? WHERE stock_id = ?')
          .run(newQty, newStatus, stockId);

        return newQty;
    });

    try {
        const remaining = recordMortalityTx();
        res.json({ message: 'Mortality recorded and stock updated', remaining_quantity: remaining });
    } catch (err) {
        res.status(422).json({ error: err.message });
    }
});

router.delete('/stock/:id', requireRole('Owner', 'Manager'), (req, res) => {
    const stockId = parseInt(req.params.id, 10);
    try {
        const info = db.prepare('DELETE FROM FISH_STOCK_BATCH WHERE stock_id = ?').run(stockId);
        if (info.changes === 0) return res.status(404).json({ error: 'Stock record not found.' });
        res.json({ message: 'Fish stock batch deleted.' });
    } catch (err) {
        res.status(409).json({ error: 'Cannot delete batch: Sales history is linked to this stock record.' });
    }
});

module.exports = router;