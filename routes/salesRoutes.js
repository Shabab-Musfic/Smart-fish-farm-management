const express = require('express');
const db = require('../database/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const router = express.Router();

router.get('/', requireAuth, (req, res) => {
    const sales = db.prepare(`
        SELECT s.*, b.species_name, p.pond_name, u.full_name as recorded_by_name
        FROM COMMERCIAL_SALE s
        JOIN FISH_STOCK_BATCH b ON s.stock_id = b.stock_id
        JOIN POND_MASTER p ON b.pond_id = p.pond_id
        JOIN APP_USER u ON s.recorded_by = u.user_id
        ORDER BY s.sale_timestamp DESC
    `).all();
    res.json(sales);
});

router.post('/', requireRole('Owner', 'Accountant'), (req, res) => {
    const { stock_id, buyer_name, quantity_sold, total_weight_kg, unit_price_per_kg } = req.body;
    const qtySold = parseInt(quantity_sold, 10);
    const weightKg = parseFloat(total_weight_kg);
    const unitPrice = parseFloat(unit_price_per_kg);

    if (!stock_id || !buyer_name || isNaN(qtySold) || qtySold <= 0 || isNaN(weightKg) || weightKg <= 0 || isNaN(unitPrice) || unitPrice <= 0) {
        return res.status(400).json({ error: 'Buyer name, stock batch, positive head-count, weight, and unit price are required.' });
    }

    const executeSaleTransaction = db.transaction(() => {
        const batch = db.prepare('SELECT * FROM FISH_STOCK_BATCH WHERE stock_id = ?').get(stock_id);
        if (!batch) throw new Error('Selected fish stock batch not found.');

        if (batch.current_quantity - qtySold < 0) {
            throw new Error(`Sale rejected: Insufficient fish stock in batch. Available: ${batch.current_quantity}, Requested: ${qtySold}.`);
        }

        const grossTotalAmount = Number((weightKg * unitPrice).toFixed(2));
        const now = new Date().toISOString().replace('T', ' ').substring(0, 19);

        const insertInfo = db.prepare(`
            INSERT INTO COMMERCIAL_SALE (stock_id, buyer_name, quantity_sold, total_weight_kg, unit_price_per_kg, gross_total_amount, sale_timestamp, recorded_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(stock_id, buyer_name.trim(), qtySold, weightKg, unitPrice, grossTotalAmount, now, req.session.user.user_id);

        const remainingQty = batch.current_quantity - qtySold;
        const nextStatus = remainingQty === 0 ? 'Harvested' : batch.current_status;

        db.prepare('UPDATE FISH_STOCK_BATCH SET current_quantity = ?, current_status = ? WHERE stock_id = ?')
          .run(remainingQty, nextStatus, stock_id);

        return {
            sale_id: insertInfo.lastInsertRowid,
            buyer_name: buyer_name.trim(),
            species_name: batch.species_name,
            quantity_sold: qtySold,
            total_weight_kg: weightKg,
            unit_price_per_kg: unitPrice,
            gross_total_amount: grossTotalAmount,
            sale_timestamp: now,
            recorded_by: req.session.user.full_name
        };
    });

    try {
        const invoice = executeSaleTransaction();
        res.status(201).json({ message: 'Sale processed and stock decremented atomically.', invoice });
    } catch (err) {
        res.status(422).json({ error: err.message });
    }
});

module.exports = router;