const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');

const dbPath = path.join(__dirname, 'sffms.db');
const db = new Database(dbPath);

db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');

function initializeDatabase() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS APP_USER (
            user_id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            full_name TEXT NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('Owner', 'Manager', 'Accountant', 'Auditor')),
            status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Suspended')),
            failed_attempts INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS POND_MASTER (
            pond_id INTEGER PRIMARY KEY AUTOINCREMENT,
            pond_code TEXT UNIQUE NOT NULL,
            pond_name TEXT UNIQUE NOT NULL,
            water_capacity_m3 REAL NOT NULL CHECK(water_capacity_m3 > 0),
            status TEXT NOT NULL DEFAULT 'Active' CHECK(status IN ('Active', 'Maintenance', 'Fallow'))
        );

        CREATE TABLE IF NOT EXISTS FISH_STOCK_BATCH (
            stock_id INTEGER PRIMARY KEY AUTOINCREMENT,
            pond_id INTEGER NOT NULL,
            species_name TEXT NOT NULL,
            initial_quantity INTEGER NOT NULL CHECK(initial_quantity > 0),
            current_quantity INTEGER NOT NULL CHECK(current_quantity >= 0),
            stocking_date TEXT NOT NULL,
            avg_weight_initial_g REAL NOT NULL CHECK(avg_weight_initial_g > 0),
            current_avg_weight_g REAL NOT NULL CHECK(current_avg_weight_g > 0),
            current_status TEXT NOT NULL DEFAULT 'Growing' CHECK(current_status IN ('Growing', 'Harvested', 'Terminated')),
            FOREIGN KEY (pond_id) REFERENCES POND_MASTER(pond_id) ON DELETE RESTRICT
        );

        CREATE TABLE IF NOT EXISTS FEED_INVENTORY (
            feed_id INTEGER PRIMARY KEY AUTOINCREMENT,
            feed_name TEXT UNIQUE NOT NULL,
            feed_type TEXT NOT NULL CHECK(feed_type IN ('Starter', 'Grower', 'Finisher')),
            stock_qty_kg REAL NOT NULL CHECK(stock_qty_kg >= 0),
            cost_per_kg REAL NOT NULL CHECK(cost_per_kg > 0),
            min_alert_qty REAL NOT NULL DEFAULT 50.0
        );

        CREATE TABLE IF NOT EXISTS FEEDING_ACTIVITY (
            feeding_id INTEGER PRIMARY KEY AUTOINCREMENT,
            pond_id INTEGER NOT NULL,
            feed_id INTEGER NOT NULL,
            quantity_used_kg REAL NOT NULL CHECK(quantity_used_kg > 0),
            feeding_timestamp TEXT NOT NULL,
            recorded_by INTEGER NOT NULL,
            FOREIGN KEY (pond_id) REFERENCES POND_MASTER(pond_id) ON DELETE RESTRICT,
            FOREIGN KEY (feed_id) REFERENCES FEED_INVENTORY(feed_id) ON DELETE RESTRICT,
            FOREIGN KEY (recorded_by) REFERENCES APP_USER(user_id) ON DELETE RESTRICT
        );

        CREATE TABLE IF NOT EXISTS WATER_QUALITY (
            log_id INTEGER PRIMARY KEY AUTOINCREMENT,
            pond_id INTEGER NOT NULL,
            temperature_c REAL NOT NULL CHECK(temperature_c BETWEEN 10.0 AND 45.0),
            ph_level REAL NOT NULL CHECK(ph_level BETWEEN 0.0 AND 14.0),
            dissolved_o2 REAL NOT NULL CHECK(dissolved_o2 >= 0.0),
            log_timestamp TEXT NOT NULL,
            recorded_by INTEGER NOT NULL,
            FOREIGN KEY (pond_id) REFERENCES POND_MASTER(pond_id) ON DELETE RESTRICT,
            FOREIGN KEY (recorded_by) REFERENCES APP_USER(user_id) ON DELETE RESTRICT
        );

        CREATE TABLE IF NOT EXISTS TREATMENT_LOG (
            treatment_id INTEGER PRIMARY KEY AUTOINCREMENT,
            pond_id INTEGER NOT NULL,
            disease_name TEXT NOT NULL,
            symptoms TEXT NOT NULL,
            medicine_name TEXT NOT NULL,
            dosage_metric TEXT NOT NULL,
            start_date TEXT NOT NULL,
            end_date TEXT,
            recorded_by INTEGER NOT NULL,
            FOREIGN KEY (pond_id) REFERENCES POND_MASTER(pond_id) ON DELETE RESTRICT,
            FOREIGN KEY (recorded_by) REFERENCES APP_USER(user_id) ON DELETE RESTRICT
        );

        CREATE TABLE IF NOT EXISTS COMMERCIAL_SALE (
            sale_id INTEGER PRIMARY KEY AUTOINCREMENT,
            stock_id INTEGER NOT NULL,
            buyer_name TEXT NOT NULL,
            quantity_sold INTEGER NOT NULL CHECK(quantity_sold > 0),
            total_weight_kg REAL NOT NULL CHECK(total_weight_kg > 0),
            unit_price_per_kg REAL NOT NULL CHECK(unit_price_per_kg > 0),
            gross_total_amount REAL NOT NULL CHECK(gross_total_amount > 0),
            sale_timestamp TEXT NOT NULL,
            recorded_by INTEGER NOT NULL,
            FOREIGN KEY (stock_id) REFERENCES FISH_STOCK_BATCH(stock_id) ON DELETE RESTRICT,
            FOREIGN KEY (recorded_by) REFERENCES APP_USER(user_id) ON DELETE RESTRICT
        );

        CREATE TABLE IF NOT EXISTS CCTV_CAMERA (
            camera_id INTEGER PRIMARY KEY AUTOINCREMENT,
            camera_code TEXT UNIQUE NOT NULL,
            zone_name TEXT NOT NULL,
            pond_id INTEGER,
            night_vision INTEGER NOT NULL DEFAULT 1,
            motion_detection INTEGER NOT NULL DEFAULT 1,
            status TEXT NOT NULL DEFAULT 'Online' CHECK(status IN ('Online', 'Offline', 'Maintenance')),
            last_checked TEXT NOT NULL,
            FOREIGN KEY (pond_id) REFERENCES POND_MASTER(pond_id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS VISITOR_GATE_LOG (
            visitor_id INTEGER PRIMARY KEY AUTOINCREMENT,
            visitor_name TEXT NOT NULL,
            phone_or_nid TEXT NOT NULL,
            visitor_type TEXT NOT NULL CHECK(visitor_type IN ('Buyer / Wholesaler', 'Feed Supplier', 'Veterinary / Inspector', 'Maintenance', 'Guest')),
            vehicle_plate TEXT,
            purpose TEXT NOT NULL,
            entry_time TEXT NOT NULL,
            exit_time TEXT,
            gate_status TEXT NOT NULL DEFAULT 'Inside Farm' CHECK(gate_status IN ('Inside Farm', 'Exited')),
            authorized_by INTEGER NOT NULL,
            FOREIGN KEY (authorized_by) REFERENCES APP_USER(user_id) ON DELETE RESTRICT
        );

        CREATE TABLE IF NOT EXISTS SECURITY_INCIDENT (
            incident_id INTEGER PRIMARY KEY AUTOINCREMENT,
            zone_or_pond TEXT NOT NULL,
            severity TEXT NOT NULL CHECK(severity IN ('Low', 'Medium', 'High', 'Critical')),
            incident_type TEXT NOT NULL,
            description TEXT NOT NULL,
            action_taken TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'Open' CHECK(status IN ('Open', 'Resolved')),
            reported_at TEXT NOT NULL,
            reported_by INTEGER NOT NULL,
            FOREIGN KEY (reported_by) REFERENCES APP_USER(user_id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_stock_pond ON FISH_STOCK_BATCH(pond_id);
        CREATE INDEX IF NOT EXISTS idx_feeding_pond ON FEEDING_ACTIVITY(pond_id);
        CREATE INDEX IF NOT EXISTS idx_sale_stock ON COMMERCIAL_SALE(stock_id);
    `);


    const userCount = db.prepare('SELECT COUNT(*) as count FROM APP_USER').get().count;
    if (userCount === 0) {
        const hash = bcrypt.hashSync('pass1234', 10);
        const insertUser = db.prepare(`
            INSERT INTO APP_USER (username, password_hash, full_name, role)
            VALUES (?, ?, ?, ?)
        `);

        insertUser.run('owner', hash, 'Sadman Sakib Khan (Owner)', 'Owner');
        insertUser.run('manager', hash, 'Rakib Hasan Emon (Manager)', 'Manager');
        insertUser.run('accountant', hash, 'Tariqul Islam (Accountant)', 'Accountant');
        insertUser.run('auditor', hash, 'CSE Evaluator (Auditor)', 'Auditor');

        const insertPond = db.prepare(`
            INSERT INTO POND_MASTER (pond_code, pond_name, water_capacity_m3, status)
            VALUES (?, ?, ?, ?)
        `);
        insertPond.run('POND-01', 'North Carp Pond', 1200.0, 'Active');
        insertPond.run('POND-02', 'East Tilapia Basin', 950.0, 'Active');
        insertPond.run('POND-03', 'South Pangas Enclosure', 1500.0, 'Active');

        const insertStock = db.prepare(`
            INSERT INTO FISH_STOCK_BATCH (pond_id, species_name, initial_quantity, current_quantity, stocking_date, avg_weight_initial_g, current_avg_weight_g)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        insertStock.run(1, 'Rui (Labeo rohita)', 3000, 2850, '2026-08-15', 25.0, 420.0);
        insertStock.run(2, 'Monosex Tilapia', 5000, 4800, '2026-09-01', 15.0, 310.0);
        insertStock.run(3, 'Catla', 2000, 1950, '2026-08-20', 30.0, 510.0);

        const insertFeed = db.prepare(`
            INSERT INTO FEED_INVENTORY (feed_name, feed_type, stock_qty_kg, cost_per_kg, min_alert_qty)
            VALUES (?, ?, ?, ?, ?)
        `);
        insertFeed.run('Mega Floating Pellet 3mm', 'Grower', 450.0, 68.0, 100.0);
        insertFeed.run('ACI Starter Crumble', 'Starter', 40.0, 75.0, 50.0);
        insertFeed.run('Quality Finisher Sinking', 'Finisher', 300.0, 62.0, 80.0);

        db.prepare(`
            INSERT INTO FEEDING_ACTIVITY (pond_id, feed_id, quantity_used_kg, feeding_timestamp, recorded_by)
            VALUES (1, 1, 25.5, '2026-11-14 08:30:00', 2)
        `).run();

        db.prepare(`
            INSERT INTO WATER_QUALITY (pond_id, temperature_c, ph_level, dissolved_o2, log_timestamp, recorded_by)
            VALUES (1, 28.4, 7.4, 5.8, '2026-11-14 07:15:00', 2)
        `).run();
    }

    const camCount = db.prepare('SELECT COUNT(*) as count FROM CCTV_CAMERA').get().count;
    if (camCount === 0) {
        const now = new Date().toISOString().replace('T', ' ').substring(0, 19);
        const insertCam = db.prepare(`
            INSERT INTO CCTV_CAMERA (camera_code, zone_name, pond_id, night_vision, motion_detection, status, last_checked)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        insertCam.run('CAM-01', 'Main Entrance & Weighbridge Gate', null, 1, 1, 'Online', now);
        insertCam.run('CAM-02', 'North Carp Pond Perimeter (IR Night)', 1, 1, 1, 'Online', now);
        insertCam.run('CAM-03', 'East Tilapia Basin & Aeration Deck', 2, 1, 1, 'Online', now);
        insertCam.run('CAM-04', 'Feed Warehouse & Medicine Vault', null, 1, 1, 'Online', now);

        db.prepare(`
            INSERT INTO VISITOR_GATE_LOG (visitor_name, phone_or_nid, visitor_type, vehicle_plate, purpose, entry_time, gate_status, authorized_by)
            VALUES (?, ?, ?, ?, ?, ?, 'Inside Farm', 2)
        `).run('Md. Rafiqul Islam', '01711-XXXXXX', 'Feed Supplier', 'DHAKA-METRO-TA-14-8821', 'Delivering 10 bags Mega Floating Pellet', now);

        db.prepare(`
            INSERT INTO SECURITY_INCIDENT (zone_or_pond, severity, incident_type, description, action_taken, status, reported_at, reported_by)
            VALUES (?, 'Medium', 'Perimeter Motion Alert', 'Night-vision motion triggered near South embankment at 02:15 AM.', 'Night guard patrolled sector; stray dog cleared, nets intact.', 'Resolved', ?, 2)
        `).run('POND-03 — South Pangas Enclosure', now);
    }
}

initializeDatabase();
module.exports = db;