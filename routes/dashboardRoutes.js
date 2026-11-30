const express = require('express');
const db = require('../database/db');
const { requireAuth } = require('../middleware/auth');
const router = express.Router();

router.get('/', requireAuth, (req, res) => {
    const totalPonds = db.prepare("SELECT COUNT(*) as count FROM POND_MASTER WHERE status = 'Active'").get().count;
    const totalFish = db.prepare("SELECT COALESCE(SUM(current_quantity), 0) as total FROM FISH_STOCK_BATCH WHERE current_status = 'Growing'").get().total;
    const totalFeedKg = db.prepare("SELECT COALESCE(SUM(stock_qty_kg), 0) as total FROM FEED_INVENTORY").get().total;
    const totalRevenue = db.prepare("SELECT COALESCE(SUM(gross_total_amount), 0) as total FROM COMMERCIAL_SALE").get().total;

    const lowFeedAlerts = db.prepare(`
        SELECT feed_id, feed_name, stock_qty_kg, min_alert_qty 
        FROM FEED_INVENTORY 
        WHERE stock_qty_kg < min_alert_qty
    `).all();

    const recentFeeding = db.prepare(`
        SELECT f.feeding_id, p.pond_name, fi.feed_name, f.quantity_used_kg, f.feeding_timestamp, u.full_name as recorded_by
        FROM FEEDING_ACTIVITY f
        JOIN POND_MASTER p ON f.pond_id = p.pond_id
        JOIN FEED_INVENTORY fi ON f.feed_id = fi.feed_id
        JOIN APP_USER u ON f.recorded_by = u.user_id
        ORDER BY f.feeding_timestamp DESC LIMIT 5
    `).all();

    const recentSales = db.prepare(`
        SELECT s.sale_id, b.species_name, p.pond_name, s.buyer_name, s.quantity_sold, s.total_weight_kg, s.gross_total_amount, s.sale_timestamp
        FROM COMMERCIAL_SALE s
        JOIN FISH_STOCK_BATCH b ON s.stock_id = b.stock_id
        JOIN POND_MASTER p ON b.pond_id = p.pond_id
        ORDER BY s.sale_timestamp DESC LIMIT 5
    `).all();

    const batches = db.prepare(`
        SELECT b.*, p.pond_name,
            COALESCE((SELECT SUM(quantity_used_kg) FROM FEEDING_ACTIVITY fa WHERE fa.pond_id = b.pond_id), 0) as total_feed_kg,
            COALESCE((SELECT SUM(quantity_sold) FROM COMMERCIAL_SALE cs WHERE cs.stock_id = b.stock_id), 0) as sold_qty
        FROM FISH_STOCK_BATCH b
        JOIN POND_MASTER p ON b.pond_id = p.pond_id
        WHERE b.current_status = 'Growing'
    `).all();

    const batchAnalytics = batches.map(b => {
        const initialBiomassKg = (b.initial_quantity * b.avg_weight_initial_g) / 1000.0;
        const currentBiomassKg = (b.current_quantity * b.current_avg_weight_g) / 1000.0;
        const biomassGainKg = Math.max(currentBiomassKg - initialBiomassKg, 1.0);
        const fcr = Number((b.total_feed_kg / biomassGainKg).toFixed(2));

        const deadCount = Math.max(b.initial_quantity - b.current_quantity - b.sold_qty, 0);
        const mortalityRate = Number(((deadCount / b.initial_quantity) * 100).toFixed(2));

        return {
            stock_id: b.stock_id,
            pond_name: b.pond_name,
            species_name: b.species_name,
            current_quantity: b.current_quantity,
            total_feed_kg: b.total_feed_kg,
            fcr,
            mortality_rate: mortalityRate
        };
    });

    res.json({
        summary: {
            totalPonds,
            totalFish,
            totalFeedKg: Number(totalFeedKg.toFixed(2)),
            totalRevenue: Number(totalRevenue.toFixed(2))
        },
        lowFeedAlerts,
        recentFeeding,
        recentSales,
        batchAnalytics
    });
});

module.exports = router;