let currentUser = null;
let allSalesCache = [];

function showToast(message, isError = false) {
    const toast = document.getElementById('global-toast');
    toast.textContent = message;
    toast.className = `toast ${isError ? 'toast-error' : 'toast-success'}`;
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('hidden'), 3500);
}

async function initApp() {
    const res = await fetch('/api/auth/me');
    if (!res.ok) {
        window.location.href = '/index.html';
        return;
    }
    const data = await res.json();
    currentUser = data.user;

    document.getElementById('user-badge').textContent = `${currentUser.full_name} [${currentUser.role}]`;


    const roleClass = `role-${currentUser.role.toLowerCase()}`;
    document.querySelectorAll('.card[class*="role-"]').forEach(card => {
        if (!card.classList.contains(roleClass)) {
            card.classList.add('hidden');
        }
    });

    const today = new Date().toISOString().split('T')[0];
    document.getElementById('stock-date').value = today;
    document.getElementById('treat-date').value = today;
    document.getElementById('feed-timestamp').value = new Date().toISOString().slice(0, 16);

    await refreshAllData();
}

async function refreshAllData() {
    await Promise.all([
        loadDashboard(),
        loadPondsAndStocks(),
        loadFeedData(),
        loadBiosecurityData(),
        loadSalesData(),
        loadSecurityData()
    ]);
}


document.querySelectorAll('.nav-btn[data-target]').forEach(btn => {
    btn.addEventListener('click', () => {
        document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.module-section').forEach(s => s.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(btn.dataset.target).classList.add('active');
    });
});


document.getElementById('btn-logout').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.replace('/index.html');
});


async function loadDashboard() {
    const res = await fetch('/api/dashboard');
    if (!res.ok) return;
    const data = await res.json();

    document.getElementById('kpi-ponds').textContent = data.summary.totalPonds;
    document.getElementById('kpi-fish').textContent = data.summary.totalFish.toLocaleString();
    document.getElementById('kpi-feed').textContent = `${data.summary.totalFeedKg.toLocaleString()} kg`;
    document.getElementById('kpi-sales').textContent = `৳ ${data.summary.totalRevenue.toLocaleString()}`;

    const alertStack = document.getElementById('low-feed-alerts');
    alertStack.innerHTML = data.lowFeedAlerts.map(a =>
        `<div class="alert alert-warning">Low Feed Warning: <strong>${a.feed_name}</strong> is at ${a.stock_qty_kg} kg (Minimum threshold: ${a.min_alert_qty} kg).</div>`
    ).join('');

    const analyticsBody = document.getElementById('tbl-analytics');
    analyticsBody.innerHTML = data.batchAnalytics.map(b => {
        let fcrBadge = 'badge-green';
        if (b.fcr > 1.8) fcrBadge = 'badge-red';
        else if (b.fcr > 1.4) fcrBadge = 'badge-amber';

        return `<tr>
            <td>${b.pond_name}</td>
            <td>${b.species_name}</td>
            <td>${b.current_quantity.toLocaleString()}</td>
            <td>${b.total_feed_kg} kg</td>
            <td><span class="badge ${fcrBadge}">${b.fcr}</span></td>
            <td>${b.mortality_rate}%</td>
        </tr>`;
    }).join('') || '<tr><td colspan="6">No active batches.</td></tr>';

    document.getElementById('list-recent-feeding').innerHTML = data.recentFeeding.map(f =>
        `<li><strong>${f.pond_name}</strong> — ${f.feed_name} (${f.quantity_used_kg} kg) <br><small>${f.feeding_timestamp}</small></li>`
    ).join('') || '<li>No feeding records yet.</li>';

    document.getElementById('list-recent-sales').innerHTML = data.recentSales.map(s =>
        `<li><strong>${s.species_name}</strong> (${s.quantity_sold} fish / ${s.total_weight_kg} kg) — <strong>৳${s.gross_total_amount}</strong><br><small>Buyer: ${s.buyer_name}</small></li>`
    ).join('') || '<li>No sales records yet.</li>';
}


async function loadPondsAndStocks() {
    const [pondsRes, stocksRes] = await Promise.all([
        fetch('/api/farm/ponds'),
        fetch('/api/farm/stock')
    ]);
    const ponds = await pondsRes.json();
    const stocks = await stocksRes.json();

    const pondOptions = ponds.map(p => `<option value="${p.pond_id}">${p.pond_code} — ${p.pond_name}</option>`).join('');
    ['stock-pond-id', 'feed-pond-id', 'water-pond-id', 'treat-pond-id'].forEach(id => {
        document.getElementById(id).innerHTML = pondOptions;
    });

    const camPondSelect = document.getElementById('cam-pond-id');
    if (camPondSelect) {
        camPondSelect.innerHTML = '<option value="">-- General Perimeter / Gate --</option>' + pondOptions;
    }

    const activeStocks = stocks.filter(s => s.current_status === 'Growing' && s.current_quantity > 0);
    const stockOptions = activeStocks.map(s =>
        `<option value="${s.stock_id}">${s.pond_name} | ${s.species_name} (Available: ${s.current_quantity})</option>`
    ).join('');
    document.getElementById('mortality-stock-id').innerHTML = stockOptions;
    document.getElementById('sale-stock-id').innerHTML = stockOptions;

    const canDelete = ['Owner', 'Manager'].includes(currentUser.role);
    document.getElementById('tbl-stocks').innerHTML = stocks.map(s => `
        <tr>
            <td>#${s.stock_id}</td>
            <td>${s.pond_name}</td>
            <td>${s.species_name}</td>
            <td>${s.initial_quantity}</td>
            <td><strong>${s.current_quantity}</strong></td>
            <td>${s.stocking_date}</td>
            <td><span class="badge ${s.current_status === 'Growing' ? 'badge-green' : 'badge-amber'}">${s.current_status}</span></td>
            <td>${canDelete ? `<button class="btn btn-danger" onclick="deleteStock(${s.stock_id})">Delete</button>` : '-'}</td>
        </tr>
    `).join('');
}

document.getElementById('form-add-stock').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
        pond_id: document.getElementById('stock-pond-id').value,
        species_name: document.getElementById('stock-species').value,
        initial_quantity: document.getElementById('stock-qty').value,
        avg_weight_initial_g: document.getElementById('stock-weight').value,
        stocking_date: document.getElementById('stock-date').value
    };
    const res = await fetch('/api/farm/stock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);
    showToast(data.message);
    e.target.reset();
    await refreshAllData();
});

document.getElementById('form-mortality').addEventListener('submit', async (e) => {
    e.preventDefault();
    const stockId = document.getElementById('mortality-stock-id').value;
    const dead_count = document.getElementById('mortality-count').value;

    const res = await fetch(`/api/farm/stock/${stockId}/mortality`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dead_count })
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);
    showToast(data.message);
    e.target.reset();
    await refreshAllData();
});

async function deleteStock(stockId) {
    if (!confirm('Are you sure you want to delete this fish stock record?')) return;
    const res = await fetch(`/api/farm/stock/${stockId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);
    showToast(data.message);
    await refreshAllData();
}


async function loadFeedData() {
    const res = await fetch('/api/feed/inventory');
    const items = await res.json();

    document.getElementById('feed-item-id').innerHTML = items.map(i =>
        `<option value="${i.feed_id}">${i.feed_name} (Available: ${i.stock_qty_kg} kg)</option>`
    ).join('');

    const canRestock = ['Owner', 'Manager', 'Accountant'].includes(currentUser.role);
    document.getElementById('tbl-feed-inventory').innerHTML = items.map(i => {
        const isLow = i.stock_qty_kg < i.min_alert_qty;
        return `<tr>
            <td><strong>${i.feed_name}</strong></td>
            <td>${i.feed_type}</td>
            <td><strong>${i.stock_qty_kg} kg</strong></td>
            <td>৳${i.cost_per_kg}</td>
            <td><span class="badge ${isLow ? 'badge-red' : 'badge-green'}">${isLow ? 'Low Stock' : 'Optimal'}</span></td>
            <td>${canRestock ? `<button class="btn btn-secondary" onclick="restockFeed(${i.feed_id})">+ Restock</button>` : '-'}</td>
        </tr>`;
    }).join('');
}

async function restockFeed(feedId) {
    const qty = prompt('Enter quantity (kg) to add to inventory:');
    if (!qty || isNaN(qty) || Number(qty) <= 0) return;
    const res = await fetch(`/api/feed/inventory/${feedId}/restock`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ add_qty_kg: Number(qty) })
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);
    showToast(data.message);
    await refreshAllData();
}

document.getElementById('form-new-feed').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
        feed_name: document.getElementById('new-feed-name').value,
        feed_type: document.getElementById('new-feed-type').value,
        stock_qty_kg: document.getElementById('new-feed-qty').value,
        cost_per_kg: document.getElementById('new-feed-cost').value,
        min_alert_qty: document.getElementById('new-feed-alert').value
    };
    const res = await fetch('/api/feed/inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);
    showToast(data.message);
    e.target.reset();
    await refreshAllData();
});

document.getElementById('form-feeding').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
        pond_id: document.getElementById('feed-pond-id').value,
        feed_id: document.getElementById('feed-item-id').value,
        quantity_used_kg: document.getElementById('feed-used-qty').value,
        feeding_timestamp: document.getElementById('feed-timestamp').value.replace('T', ' ')
    };
    const res = await fetch('/api/feed/logs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);
    showToast(data.message);
    e.target.reset();
    await refreshAllData();
});


async function loadBiosecurityData() {
    const [waterRes, treatRes] = await Promise.all([
        fetch('/api/biosecurity/water'),
        fetch('/api/biosecurity/treatments')
    ]);
    const waterLogs = await waterRes.json();
    const treatments = await treatRes.json();

    document.getElementById('tbl-water').innerHTML = waterLogs.map(w => {
        const isAlert = w.ph_level < 6.5 || w.ph_level > 8.5 || w.dissolved_o2 < 4.0;
        return `<tr>
            <td>${w.pond_name}</td>
            <td>${w.temperature_c}°C</td>
            <td>${w.ph_level}</td>
            <td>${w.dissolved_o2}</td>
            <td><span class="badge ${isAlert ? 'badge-red' : 'badge-green'}">${isAlert ? 'Stress Warning' : 'Normal'}</span></td>
        </tr>`;
    }).join('') || '<tr><td colspan="5">No water logs yet.</td></tr>';

    document.getElementById('tbl-treatments').innerHTML = treatments.map(t => `
        <tr>
            <td>${t.pond_name}</td>
            <td><strong>${t.disease_name}</strong><br><small>${t.symptoms}</small></td>
            <td>${t.medicine_name} (${t.dosage_metric})</td>
            <td>${t.start_date}</td>
        </tr>
    `).join('') || '<tr><td colspan="4">No treatment logs yet.</td></tr>';
}

document.getElementById('form-water').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
        pond_id: document.getElementById('water-pond-id').value,
        temperature_c: document.getElementById('water-temp').value,
        ph_level: document.getElementById('water-ph').value,
        dissolved_o2: document.getElementById('water-do').value
    };
    const res = await fetch('/api/biosecurity/water', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);

    if (data.warnings && data.warnings.length > 0) {
        showToast(data.warnings.join(' '), true);
    } else {
        showToast(data.message);
    }
    e.target.reset();
    await loadBiosecurityData();
});

document.getElementById('form-treatment').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
        pond_id: document.getElementById('treat-pond-id').value,
        disease_name: document.getElementById('treat-disease').value,
        symptoms: document.getElementById('treat-symptoms').value,
        medicine_name: document.getElementById('treat-medicine').value,
        dosage_metric: document.getElementById('treat-dosage').value,
        start_date: document.getElementById('treat-date').value
    };
    const res = await fetch('/api/biosecurity/treatments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);
    showToast(data.message);
    e.target.reset();
    await loadBiosecurityData();
});


function updateSalePreview() {
    const w = parseFloat(document.getElementById('sale-weight').value) || 0;
    const p = parseFloat(document.getElementById('sale-price').value) || 0;
    document.getElementById('sale-total-preview').textContent = `${(w * p).toFixed(2)} BDT`;
}
document.getElementById('sale-weight').addEventListener('input', updateSalePreview);
document.getElementById('sale-price').addEventListener('input', updateSalePreview);

async function loadSalesData() {
    const res = await fetch('/api/sales');
    allSalesCache = await res.json();

    document.getElementById('tbl-sales').innerHTML = allSalesCache.map(s => `
        <tr>
            <td>#INV-${s.sale_id}</td>
            <td>${s.buyer_name}</td>
            <td>${s.species_name} (${s.pond_name})</td>
            <td>${s.quantity_sold}</td>
            <td>${s.total_weight_kg} kg</td>
            <td><strong>৳${s.gross_total_amount}</strong></td>
            <td>${s.sale_timestamp}</td>
            <td><button class="btn btn-secondary" onclick="openInvoice(${s.sale_id})">Receipt</button></td>
        </tr>
    `).join('') || '<tr><td colspan="8">No sales recorded yet.</td></tr>';
}

document.getElementById('form-sale').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
        stock_id: document.getElementById('sale-stock-id').value,
        buyer_name: document.getElementById('sale-buyer').value,
        quantity_sold: document.getElementById('sale-qty').value,
        total_weight_kg: document.getElementById('sale-weight').value,
        unit_price_per_kg: document.getElementById('sale-price').value
    };
    const res = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);

    showToast(data.message);
    e.target.reset();
    updateSalePreview();
    await refreshAllData();
    openInvoice(data.invoice.sale_id);
});

function openInvoice(saleId) {
    const sale = allSalesCache.find(s => s.sale_id === saleId);
    if (!sale) return;

    document.getElementById('invoice-details').innerHTML = `
        <p><strong>Invoice No:</strong> #INV-${sale.sale_id}</p>
        <p><strong>Date:</strong> ${sale.sale_timestamp}</p>
        <p><strong>Buyer:</strong> ${sale.buyer_name}</p>
        <p><strong>Species:</strong> ${sale.species_name}</p>
        <p><strong>Quantity Sold:</strong> ${sale.quantity_sold} fish</p>
        <p><strong>Total Weight:</strong> ${sale.total_weight_kg} kg</p>
        <p><strong>Unit Price:</strong> ৳${sale.unit_price_per_kg} / kg</p>
        <h3>Gross Total: ৳${sale.gross_total_amount}</h3>
        <p><small>Recorded by: ${sale.recorded_by_name || currentUser.full_name}</small></p>
    `;
    document.getElementById('invoice-modal').classList.remove('hidden');
}

function closeInvoiceModal() {
    document.getElementById('invoice-modal').classList.add('hidden');
}


async function loadSecurityData() {
    const res = await fetch('/api/security/overview');
    if (!res.ok) return;
    const data = await res.json();

    const canManageSec = ['Owner', 'Manager'].includes(currentUser.role);
    const canGate = ['Owner', 'Manager', 'Accountant'].includes(currentUser.role);

    document.getElementById('cctv-grid').innerHTML = data.cameras.map(cam => {
        const isOnline = cam.status === 'Online';
        return `
        <div class="cctv-card ${isOnline ? 'cam-online' : 'cam-offline'}">
            <div class="cctv-screen">
                <div class="cctv-overlay-top">
                    <span class="rec-dot ${isOnline ? 'blink' : ''}">● ${isOnline ? 'REC LIVE' : cam.status.toUpperCase()}</span>
                    <span>${cam.camera_code}</span>
                </div>
                <div class="cctv-feed-visual">
                    ${isOnline
                        ? `<div class="scanline"></div><span>[ IR NIGHT FEED ACTIVE ]<br><small>${cam.zone_name}</small></span>`
                        : `<span>[ NO VIDEO SIGNAL ]<br><small>${cam.status}</small></span>`}
                </div>
                <div class="cctv-overlay-bottom">
                    <span>${cam.night_vision ? 'IR: ON' : 'IR: OFF'} | ${cam.motion_detection ? 'MOTION AI: ON' : 'MOTION: OFF'}</span>
                    <span>${cam.last_checked.split(' ')[1] || ''}</span>
                </div>
            </div>
            <div class="cctv-meta">
                <strong>${cam.zone_name}</strong>
                <small>${cam.pond_name ? 'Linked: ' + cam.pond_name : 'General Perimeter'}</small>
                ${canManageSec ? `
                <div class="cctv-controls">
                    <button class="btn btn-secondary" onclick="toggleCamera(${cam.camera_id}, '${isOnline ? 'Maintenance' : 'Online'}')">
                        ${isOnline ? 'Set Maintenance' : 'Bring Online'}
                    </button>
                </div>` : ''}
            </div>
        </div>`;
    }).join('');

    document.getElementById('tbl-visitors').innerHTML = data.visitors.map(v => `
        <tr>
            <td><strong>${v.visitor_name}</strong><br><small>${v.phone_or_nid}</small></td>
            <td>${v.visitor_type}</td>
            <td><code>${v.vehicle_plate}</code></td>
            <td>${v.purpose}</td>
            <td>${v.entry_time}</td>
            <td><span class="badge ${v.gate_status === 'Inside Farm' ? 'badge-amber' : 'badge-green'}">${v.gate_status}</span></td>
            <td>${(canGate && v.gate_status === 'Inside Farm')
                ? `<button class="btn btn-primary" onclick="checkoutVisitor(${v.visitor_id})">Check Out</button>`
                : `<small>${v.exit_time || 'Completed'}</small>`}
            </td>
        </tr>
    `).join('') || '<tr><td colspan="7">No gate visitors logged.</td></tr>';

    document.getElementById('tbl-incidents').innerHTML = data.incidents.map(i => {
        const sevClass = (i.severity === 'Critical' || i.severity === 'High') ? 'badge-red' : 'badge-amber';
        return `
        <tr>
            <td><strong>${i.zone_or_pond}</strong><br><small>${i.reported_at}</small></td>
            <td><span class="badge ${sevClass}">${i.severity}</span></td>
            <td><strong>${i.incident_type}:</strong> ${i.description}<br><small><em>Action: ${i.action_taken}</em></small></td>
            <td>
                <span class="badge ${i.status === 'Open' ? 'badge-red' : 'badge-green'}">${i.status}</span>
                ${(canManageSec && i.status === 'Open')
                    ? `<br><button class="btn btn-secondary" style="margin-top:4px;" onclick="resolveIncident(${i.incident_id})">Resolve</button>`
                    : ''}
            </td>
        </tr>`;
    }).join('') || '<tr><td colspan="4">No security incidents reported.</td></tr>';
}

async function toggleCamera(camId, nextStatus) {
    const res = await fetch(`/api/security/cameras/${camId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);
    showToast(data.message);
    await loadSecurityData();
}

document.getElementById('form-add-camera').addEventListener('submit', async (e) => {
    e.preventDefault();
    const feat = document.getElementById('cam-features').value;
    const payload = {
        camera_code: document.getElementById('cam-code').value,
        zone_name: document.getElementById('cam-zone').value,
        pond_id: document.getElementById('cam-pond-id').value || null,
        night_vision: feat === 'both' || feat === 'night',
        motion_detection: feat === 'both'
    };
    const res = await fetch('/api/security/cameras', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);
    showToast(data.message);
    e.target.reset();
    await loadSecurityData();
});

document.getElementById('form-visitor').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
        visitor_name: document.getElementById('vis-name').value,
        phone_or_nid: document.getElementById('vis-phone').value,
        visitor_type: document.getElementById('vis-type').value,
        vehicle_plate: document.getElementById('vis-plate').value,
        purpose: document.getElementById('vis-purpose').value
    };
    const res = await fetch('/api/security/visitors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);
    showToast(data.message);
    e.target.reset();
    await loadSecurityData();
});

async function checkoutVisitor(visitorId) {
    const res = await fetch(`/api/security/visitors/${visitorId}/checkout`, { method: 'PUT' });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);
    showToast(data.message);
    await loadSecurityData();
}

document.getElementById('form-incident').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
        zone_or_pond: document.getElementById('inc-zone').value,
        severity: document.getElementById('inc-severity').value,
        incident_type: document.getElementById('inc-type').value,
        description: document.getElementById('inc-desc').value,
        action_taken: document.getElementById('inc-action').value
    };
    const res = await fetch('/api/security/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);
    showToast(data.message, true);
    e.target.reset();
    await loadSecurityData();
});

async function resolveIncident(incId) {
    const res = await fetch(`/api/security/incidents/${incId}/resolve`, { method: 'PUT' });
    const data = await res.json();
    if (!res.ok) return showToast(data.error, true);
    showToast(data.message);
    await loadSecurityData();
}

initApp();