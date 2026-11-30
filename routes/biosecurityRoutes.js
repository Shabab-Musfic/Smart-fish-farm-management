const express = require('express');
const db = require('../database/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const router = express.Router();

router.get('/water', requireAuth, (req, res) => {
    const logs = db.prepare(`
        SELECT w.*, p.pond_name, u.full_name as recorded_by_name
        FROM WATER_QUALITY w
        JOIN POND_MASTER p ON w.pond_id = p.pond_id
        JOIN APP_USER u ON w.recorded_by = u.user_id
        ORDER BY w.log_timestamp DESC
    `).all();
    res.json(logs);
});

router.post('/water', requireRole('Manager'), (req, res) => {
    const { pond_id, temperature_c, ph_level, dissolved_o2 } = req.body;
    const temp = parseFloat(temperature_c);
    const ph = parseFloat(ph_level);
    const doLevel = parseFloat(dissolved_o2);

    if (!pond_id || isNaN(temp) || temp < 10 || temp > 45 || isNaN(ph) || ph < 0 || ph > 14 || isNaN(doLevel) || doLevel < 0) {
        return res.status(400).json({ error: 'Out-of-range telemetry values. Check Temp (10-45°C), pH (0-14), and DO (>=0).' });
    }

    const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const result = db.prepare(`
        INSERT INTO WATER_QUALITY (pond_id, temperature_c, ph_level, dissolved_o2, log_timestamp, recorded_by)
        VALUES (?, ?, ?, ?, ?, ?)
    `).run(pond_id, temp, ph, doLevel, now, req.session.user.user_id);

    const warnings = [];
    if (ph < 6.5) warnings.push('Acidic Stress Alert: pH is below 6.5.');
    if (ph > 8.5) warnings.push('Alkaline Stress Alert: pH is above 8.5.');
    if (doLevel < 4.0) warnings.push('Hypoxia Critical Warning: Dissolved Oxygen is below 4.0 mg/L.');

    res.status(201).json({
        message: 'Water telemetry logged.',
        log_id: result.lastInsertRowid,
        warnings
    });
});

router.get('/treatments', requireAuth, (req, res) => {
    const logs = db.prepare(`
        SELECT t.*, p.pond_name, u.full_name as recorded_by_name
        FROM TREATMENT_LOG t
        JOIN POND_MASTER p ON t.pond_id = p.pond_id
        JOIN APP_USER u ON t.recorded_by = u.user_id
        ORDER BY t.start_date DESC
    `).all();
    res.json(logs);
});

router.post('/treatments', requireRole('Manager'), (req, res) => {
    const { pond_id, disease_name, symptoms, medicine_name, dosage_metric, start_date, end_date } = req.body;

    if (!pond_id || !disease_name || !symptoms || !medicine_name || !dosage_metric || !start_date) {
        return res.status(400).json({ error: 'All mandatory treatment fields must be provided.' });
    }

    const result = db.prepare(`
        INSERT INTO TREATMENT_LOG (pond_id, disease_name, symptoms, medicine_name, dosage_metric, start_date, end_date, recorded_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
        pond_id,
        disease_name.trim(),
        symptoms.trim(),
        medicine_name.trim(),
        dosage_metric.trim(),
        start_date,
        end_date || null,
        req.session.user.user_id
    );

    res.status(201).json({ message: 'Treatment record saved.', treatment_id: result.lastInsertRowid });
});

module.exports = router;