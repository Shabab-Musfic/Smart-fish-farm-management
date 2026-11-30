const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../database/db');
const router = express.Router();

// POST /api/auth/login
router.post('/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'Username and password are required.' });
    }

    const cleanUsername = username.trim().toLowerCase();
    const user = db.prepare('SELECT * FROM APP_USER WHERE LOWER(username) = ?').get(cleanUsername);

    if (!user) {
        return res.status(401).json({ error: 'Invalid username or password' });
    }

    if (user.status === 'Suspended') {
        return res.status(403).json({ error: 'Account locked due to multiple failed attempts. Contact Owner.' });
    }

    const isMatch = bcrypt.compareSync(password, user.password_hash);
    if (!isMatch) {
        const newAttempts = user.failed_attempts + 1;
        if (newAttempts >= 5) {
            db.prepare("UPDATE APP_USER SET failed_attempts = ?, status = 'Suspended' WHERE user_id = ?")
              .run(newAttempts, user.user_id);
            return res.status(403).json({ error: 'Account locked after 5 failed attempts.' });
        }
        db.prepare('UPDATE APP_USER SET failed_attempts = ? WHERE user_id = ?')
          .run(newAttempts, user.user_id);
        return res.status(401).json({ error: 'Invalid username or password' });
    }

    db.prepare('UPDATE APP_USER SET failed_attempts = 0 WHERE user_id = ?').run(user.user_id);

    req.session.user = {
        user_id: user.user_id,
        username: user.username,
        full_name: user.full_name,
        role: user.role
    };

    res.json({ message: 'Login successful', user: req.session.user });
});

// POST /api/auth/register (New User Self-Registration)
router.post('/register', (req, res) => {
    const { full_name, username, password, role } = req.body;

    if (!full_name || !username || !password || !role) {
        return res.status(400).json({ error: 'All registration fields are required.' });
    }

    const cleanFullName = full_name.trim();
    const cleanUsername = username.trim().toLowerCase();

    if (cleanUsername.length < 4 || !/^[a-z0-9_]+$/.test(cleanUsername)) {
        return res.status(400).json({ error: 'Username must be at least 4 characters (letters, numbers, or underscores only).' });
    }

    if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    const allowedRoles = ['Manager', 'Accountant', 'Auditor'];
    if (!allowedRoles.includes(role)) {
        return res.status(400).json({ error: 'Invalid role selected.' });
    }

    const existing = db.prepare('SELECT user_id FROM APP_USER WHERE LOWER(username) = ?').get(cleanUsername);
    if (existing) {
        return res.status(409).json({ error: 'Username is already taken. Please choose another.' });
    }

    try {
        const hash = bcrypt.hashSync(password, 10);
        const result = db.prepare(`
            INSERT INTO APP_USER (username, password_hash, full_name, role)
            VALUES (?, ?, ?, ?)
        `).run(cleanUsername, hash, cleanFullName, role);

        req.session.user = {
            user_id: result.lastInsertRowid,
            username: cleanUsername,
            full_name: cleanFullName,
            role: role
        };

        res.status(201).json({
            message: 'Account created successfully! Redirecting...',
            user: req.session.user
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to create account. Please try again.' });
    }
});

// POST /api/auth/logout
router.post('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) return res.status(500).json({ error: 'Logout failed' });
        res.clearCookie('connect.sid');
        res.json({ message: 'Logged out safely' });
    });
});

// GET /api/auth/me
router.get('/me', (req, res) => {
    if (!req.session || !req.session.user) {
        return res.status(401).json({ error: 'Not authenticated' });
    }
    res.json({ user: req.session.user });
});

module.exports = router;