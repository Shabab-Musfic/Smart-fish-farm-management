const express = require('express');
const session = require('express-session');
const path = require('path');
require('./database/db');

const authRoutes = require('./routes/authRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const pondStockRoutes = require('./routes/pondStockRoutes');
const feedRoutes = require('./routes/feedRoutes');
const biosecurityRoutes = require('./routes/biosecurityRoutes');
const salesRoutes = require('./routes/salesRoutes');
const securityRoutes = require('./routes/securityRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
    secret: 'sffms-engineering-baseline-secret-2026',
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 1000 * 60 * 60 * 4
    }
}));

app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    next();
});

app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/farm', pondStockRoutes);
app.use('/api/feed', feedRoutes);
app.use('/api/biosecurity', biosecurityRoutes);
app.use('/api/sales', salesRoutes);
app.use('/api/security', securityRoutes);

app.listen(PORT, () => {
    console.log(`==========================================================`);
    console.log(` SFFMS Version 3.1 Running at: http://localhost:${PORT}`);
    console.log(` Demo Accounts (Password: pass1234):`);
    console.log(`   - owner      (Full Governance & Sales)`);
    console.log(`   - manager    (Stock, Feeding, Water, Biosecurity, CCTV)`);
    console.log(`   - accountant (Commercial Sales, Feed & Gate Pass)`);
    console.log(`   - auditor    (Read-Only Evaluation Mode)`);
    console.log(`==========================================================`);
});