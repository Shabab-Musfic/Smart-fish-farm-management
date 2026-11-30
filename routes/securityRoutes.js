const express = require('express');
const db = require('../database/db');
const { requireAuth, requireRole } = require('../middleware/auth');
const router = express.Router();


router.get('/overview', requireAuth, (req, res) => {
    const cameras = db.prepare(`
        SELECT c.*, p.pond_name 
        FROM CCTV_CAMERA c
        LEFT JOIN POND_MASTER p ON c.pond_id = p.pond_id
        ORDER BY c.camera_id ASC
    `).all();

    const visitors = db.prepare(`
        SELECT v.*, u.full_name as authorized_by_name
        FROM VISITOR_GATE_LOG v
        JOIN APP_USER u ON v.authorized_by = u.user_id
        ORDER BY v.visitor_id DESC LIMIT 20
    `).all();

    const incidents = db.prepare(`
        SELECT i.*, u.full_name as reported_by_name
        FROM SECURITY_INCIDENT i
        JOIN APP_USER u ON i.reported_by = u.user_id
        ORDER BY i.incident_id DESC LIMIT 20
    `).all();

    res.json({ cameras, visitors, incidents });
});


router.post('/cameras', requireRole('Owner', 'Manager'), (req, res) => {
    const { camera_code, zone_name, pond_id, night_vision, motion_detection } = req.body;
    if (!camera_code || !zone_name) {
        return res.status(400).json({ error: 'Camera code and zone name are required.' });
    }
    const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
    try {
        const result = db.prepare(`
            INSERT INTO CCTV_CAMERA (camera_code, zone_name, pond_id, night_vision, motion_detection, status, last_checked)
            VALUES (?, ?, ?, ?, ?, 'Online', ?)
        `).run(
            camera_code.trim().toUpperCase(),
            zone_name.trim(),
            pond_id || null,
            night_vision ? 1 : 0,
            motion_detection ? 1 : 0,
            now
        );
        res.status(201).json({ message: 'CCTV camera registered.', camera_id: result.lastInsertRowid });
    } catch (err) {
        res.status(400).json({ error: 'Camera code already exists.' });
    }
});

router.put('/cameras/:id/status', requireRole('Owner', 'Manager'), (req, res) => {
    const camId = parseInt(req.params.id, 10);
    const { status } = req.body;
    if (!['Online', 'Offline', 'Maintenance'].includes(status)) {
        return res.status(400).json({ error: 'Invalid camera status.' });
    }
    const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
    db.prepare('UPDATE CCTV_CAMERA SET status = ?, last_checked = ? WHERE camera_id = ?')
      .run(status, now, camId);
    res.json({ message: `Camera status updated to ${status}.` });
});

router.post('/visitors', requireRole('Owner', 'Manager', 'Accountant'), (req, res) => {
    const { visitor_name, phone_or_nid, visitor_type, vehicle_plate, purpose } = req.body;
    if (!visitor_name || !phone_or_nid || !visitor_type || !purpose) {
        return res.status(400).json({ error: 'Visitor name, ID/phone, type, and purpose are required.' });
    }
    const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const result = db.prepare(`
        INSERT INTO VISITOR_GATE_LOG (visitor_name, phone_or_nid, visitor_type, vehicle_plate, purpose, entry_time, gate_status, authorized_by)
        VALUES (?, ?, ?, ?, ?, ?, 'Inside Farm', ?)
    `).run(
        visitor_name.trim(),
        phone_or_nid.trim(),
        visitor_type,
        vehicle_plate ? vehicle_plate.trim().toUpperCase() : 'N/A',
        purpose.trim(),
        now,
        req.session.user.user_id
    );
    res.status(201).json({ message: 'Gate pass issued and visitor logged.', visitor_id: result.lastInsertRowid });
});

router.put('/visitors/:id/checkout', requireRole('Owner', 'Manager', 'Accountant'), (req, res) => {
    const visitorId = parseInt(req.params.id, 10);
    const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
    db.prepare("UPDATE VISITOR_GATE_LOG SET exit_time = ?, gate_status = 'Exited' WHERE visitor_id = ?")
      .run(now, visitorId);
    res.json({ message: 'Visitor checked out at main gate.' });
});


router.post('/incidents', requireRole('Owner', 'Manager'), (req, res) => {
    const { zone_or_pond, severity, incident_type, description, action_taken } = req.body;
    if (!zone_or_pond || !severity || !incident_type || !description || !action_taken) {
        return res.status(400).json({ error: 'All incident fields are required.' });
    }
    const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const result = db.prepare(`
        INSERT INTO SECURITY_INCIDENT (zone_or_pond, severity, incident_type, description, action_taken, status, reported_at, reported_by)
        VALUES (?, ?, ?, ?, ?, 'Open', ?, ?)
    `).run(
        zone_or_pond.trim(),
        severity,
        incident_type.trim(),
        description.trim(),
        action_taken.trim(),
        now,
        req.session.user.user_id
    );
    res.status(201).json({ message: 'Security incident logged.', incident_id: result.lastInsertRowid });
});


router.put('/incidents/:id/resolve', requireRole('Owner', 'Manager'), (req, res) => {
    const incId = parseInt(req.params.id, 10);
    db.prepare("UPDATE SECURITY_INCIDENT SET status = 'Resolved' WHERE incident_id = ?").run(incId);
    res.json({ message: 'Security incident marked as Resolved.' });
});

module.exports = router;