// ==========================================
// SUPPLIER CREDIT & ACCOUNTS PAYABLE MODULE
// Spark-plan compatible • Multi-tenant scoped by pharmacyId
// ==========================================
// Expects existing globals from app.js:
// db, collection, doc, addDoc, updateDoc, deleteDoc, getDocs, query, where,
// writeBatch, increment, serverTimestamp, onSnapshot,
// currentUserPharmacyId, allMedicines, getSelectedBranch, requireSpecificBranch, logActivity, showToast

let allSuppliers = [], allPurchases = [], allSupplierPayments = [];

window.initSupplierAPListeners = function() {
    if (!currentUserPharmacyId) return;

    onSnapshot(query(collection(db, 'suppliers'), where('pharmacyId', '==', currentUserPharmacyId)), (snap) => {
        allSuppliers = [];
        snap.forEach(d => allSuppliers.push({ id: d.id, ...d.data() }));
        allSuppliers.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        populateSupplierSelects();
        renderSuppliersList();
        renderSupplierDashboard();
    });

    onSnapshot(query(collection(db, 'purchases'), where('pharmacyId', '==', currentUserPharmacyId)), (snap) => {
        allPurchases = [];
        snap.forEach(d => allPurchases.push({ id: d.id, ...d.data() }));
        allPurchases.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        renderSupplierDashboard();
    });

    onSnapshot(query(collection(db, 'supplierPayments'), where('pharmacyId', '==', currentUserPharmacyId)), (snap) => {
        allSupplierPayments = [];
        snap.forEach(d => allSupplierPayments.push({ id: d.id, ...d.data() }));
        allSupplierPayments.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        renderSupplierPaymentsHistory();
        renderSupplierDashboard();
    });
};

function computeSupplierLedger(supplier) {
    const opening = Number(supplier.openingBalance) || 0;
    const supPurchases = allPurchases.filter(p => p.supplierId === supplier.id);
    const totalPurchases = supPurchases.reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);
    const paidAtPurchase = supPurchases.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);
    const extraPayments = allSupplierPayments
        .filter(sp => sp.supplierId === supplier.id)
        .reduce((sum, sp) => sum + (Number(sp.amount) || 0), 0);
    const totalPayments = paidAtPurchase + extraPayments;
    const currentBalance = Math.max(0, opening + totalPurchases - totalPayments);
    return { opening, totalPurchases, totalPayments, currentBalance };
}

function populateSupplierSelects() {
    const ids = ['purSupplierId', 'spSupplierId', 'apDashSupplierFilter'];
    ids.forEach(id => {
        const sel = document.getElementById(id);
        if (!sel) return;
        const prev = sel.value;
        sel.innerHTML = id === 'apDashSupplierFilter'
            ? '<option value="all">All Suppliers</option>'
            : '<option value="">-- Select Supplier --</option>';
        allSuppliers.forEach(s => {
            sel.innerHTML += `<option value="${s.id}">${s.name}</option>`;
        });
        if (prev) sel.value = prev;
    });
    if (typeof window.onSpSupplierChange === 'function') window.onSpSupplierChange();
}

window.saveSupplier = async function() {
    const id = document.getElementById('editSupplierId').value;
    const name = document.getElementById('supName').value.trim();
    const phone = document.getElementById('supPhone').value.trim();
    const address = document.getElementById('supAddress').value.trim();
    const openingBalance = Math.max(0, parseFloat(document.getElementById('supOpeningBalance').value) || 0);
    if (!name) { alert('Supplier name is required.'); return; }

    try {
        if (id) {
            await updateDoc(doc(db, 'suppliers', id), { name, phone, address, openingBalance, updatedAt: serverTimestamp() });
            logActivity(`updated supplier: ${name}`);
        } else {
            await addDoc(collection(db, 'suppliers'), {
                pharmacyId: currentUserPharmacyId,
                name, phone, address, openingBalance,
                currentBalance: openingBalance,
                totalPurchases: 0,
                totalPayments: 0,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
            });
            logActivity(`added supplier: ${name}`);
        }
        resetSupplierForm();
        if (typeof showToast === 'function') showToast('Supplier saved!');
    } catch (e) { alert('Error saving supplier: ' + e.message); }
};

window.resetSupplierForm = function() {
    document.getElementById('editSupplierId').value = '';
    document.getElementById('supName').value = '';
    document.getElementById('supPhone').value = '';
    document.getElementById('supAddress').value = '';
    document.getElementById('supOpeningBalance').value = '0';
    document.getElementById('btnCancelSupEdit').style.display = 'none';
};

window.editSupplier = function(id) {
    const s = allSuppliers.find(x => x.id === id);
    if (!s) return;
    document.getElementById('editSupplierId').value = s.id;
    document.getElementById('supName').value = s.name || '';
    document.getElementById('supPhone').value = s.phone || '';
    document.getElementById('supAddress').value = s.address || '';
    document.getElementById('supOpeningBalance').value = s.openingBalance || 0;
    document.getElementById('btnCancelSupEdit').style.display = 'inline-block';
};

window.renderSuppliersList = function() {
    const wrap = document.getElementById('suppliersTableWrapper');
    if (!wrap) return;
    const q = (document.getElementById('searchSupplierInput')?.value || '').toLowerCase();
    const filter = document.getElementById('filterSupplierStatus')?.value || 'all';
    const rows = allSuppliers.map(s => ({ ...s, ledger: computeSupplierLedger(s) })).filter(s => {
        const matchQ = !q || (s.name || '').toLowerCase().includes(q) || (s.phone || '').toLowerCase().includes(q);
        const matchF = filter === 'all' || (filter === 'debt' ? s.ledger.currentBalance > 0.01 : s.ledger.currentBalance <= 0.01);
        return matchQ && matchF;
    });
    if (!rows.length) {
        wrap.innerHTML = '<p style="text-align:center; padding:18px; color:var(--text-muted);">No suppliers found.</p>';
        return;
    }
    wrap.innerHTML = `<table class="data-table"><thead><tr><th>Name</th><th>Phone</th><th>Opening</th><th>Purchases</th><th>Paid</th><th>Balance</th><th>Action</th></tr></thead><tbody>` +
        rows.map(s => `<tr>
            <td><strong>${s.name}</strong></td>
            <td>${s.phone || '-'}</td>
            <td>${s.ledger.opening.toFixed(2)}</td>
            <td>${s.ledger.totalPurchases.toFixed(2)}</td>
            <td>${s.ledger.totalPayments.toFixed(2)}</td>
            <td class="${s.ledger.currentBalance > 0.01 ? 'ap-balance-due' : 'ap-balance-ok'}">${s.ledger.currentBalance.toFixed(2)}</td>
            <td><button class="action-btn btn-edit" onclick="editSupplier('${s.id}')">✏️ Edit</button></td>
        </tr>`).join('') + `</tbody></table>`;
};

window.addPurchaseLineRow = function() {
    const container = document.getElementById('purchaseLineRows');
    if (!container) return;
    const rowId = 'pline_' + Date.now() + Math.floor(Math.random() * 100);
    container.insertAdjacentHTML('beforeend', `
        <div class="purchase-line-row" id="${rowId}">
            <input type="text" class="pl-name" placeholder="Medicine name *">
            <input type="text" class="pl-batch" placeholder="Batch *">
            <input type="date" class="pl-expiry" title="Expiry date">
            <input type="number" class="pl-qty" placeholder="Qty" min="1" value="1" oninput="recalcPurchaseTotals()">
            <input type="number" class="pl-cost" placeholder="Unit Cost" min="0" step="0.01" oninput="recalcPurchaseTotals()">
            <input type="number" class="pl-price" placeholder="Sell Price" min="0" step="0.01">
            <button type="button" class="btn btn-danger" style="width:auto; margin-top:0; padding:8px 12px;" onclick="document.getElementById('${rowId}').remove(); recalcPurchaseTotals();">×</button>
        </div>
    `);
};

window.onPurchasePaymentTypeChange = function() {
    const type = document.getElementById('purPaymentType')?.value;
    const total = calcPurchaseLineSum();
    const paidInput = document.getElementById('purAmountPaid');
    if (!paidInput) return;
    if (type === 'paid') paidInput.value = total.toFixed(2);
    else if (type === 'unpaid') paidInput.value = '0';
    recalcPurchaseTotals();
};

function calcPurchaseLineSum() {
    let total = 0;
    document.querySelectorAll('#purchaseLineRows .purchase-line-row').forEach(r => {
        const q = parseFloat(r.querySelector('.pl-qty')?.value) || 0;
        const c = parseFloat(r.querySelector('.pl-cost')?.value) || 0;
        total += q * c;
    });
    return total;
}

window.recalcPurchaseTotals = function() {
    const total = calcPurchaseLineSum();
    const paid = Math.max(0, parseFloat(document.getElementById('purAmountPaid')?.value) || 0);
    const bal = Math.max(0, total - paid);
    document.getElementById('purSummaryTotal').innerText = `ETB ${total.toFixed(2)}`;
    document.getElementById('purSummaryPaid').innerText = `ETB ${paid.toFixed(2)}`;
    document.getElementById('purSummaryBalance').innerText = `ETB ${bal.toFixed(2)}`;
};

window.saveSupplierPurchase = async function() {
    const branch = requireSpecificBranch('ግዢ ለመመዝገብ');
    if (!branch) return;
    const supplierId = document.getElementById('purSupplierId').value;
    const date = document.getElementById('purDate').value || new Date().toISOString().split('T')[0];
    const paymentMethod = document.getElementById('purPaymentMethod').value;
    const notes = document.getElementById('purNotes').value.trim();
    if (!supplierId) { alert('Please select a supplier.'); return; }
    const supplier = allSuppliers.find(s => s.id === supplierId);
    const rows = Array.from(document.querySelectorAll('#purchaseLineRows .purchase-line-row'));
    if (!rows.length) { alert('Add at least one medicine line.'); return; }

    const items = [];
    for (const r of rows) {
        const medicineName = r.querySelector('.pl-name').value.trim();
        const batch = r.querySelector('.pl-batch').value.trim() || '-';
        const expiry = r.querySelector('.pl-expiry').value || '-';
        const quantity = parseInt(r.querySelector('.pl-qty').value, 10) || 0;
        const unitCost = parseFloat(r.querySelector('.pl-cost').value) || 0;
        const sellingPrice = parseFloat(r.querySelector('.pl-price').value) || 0;
        if (!medicineName || quantity <= 0) { alert('Invalid medicine name or quantity.'); return; }
        items.push({ medicineName, batch, expiry, quantity, unitCost, sellingPrice, lineTotal: quantity * unitCost });
    }

    const totalAmount = items.reduce((sum, i) => sum + i.lineTotal, 0);
    const amountPaid = parseFloat(document.getElementById('purAmountPaid').value) || 0;
    if (amountPaid < 0 || amountPaid > totalAmount) { alert('Payment must be between 0 and total purchase amount.'); return; }
    const outstandingBalance = totalAmount - amountPaid;
    const paymentStatus = outstandingBalance === 0 ? 'paid' : (amountPaid > 0 ? 'partial' : 'unpaid');

    try {
        const batch = writeBatch(db);
        const purchaseRef = doc(collection(db, 'purchases'));
        batch.set(purchaseRef, {
            pharmacyId: currentUserPharmacyId, supplierId, supplierName: supplier?.name || '',
            branch, date, items, totalAmount, amountPaid, outstandingBalance,
            paymentStatus, paymentMethod, notes,
            createdAt: serverTimestamp(), updatedAt: serverTimestamp()
        });

        for (const item of items) {
            const existing = allMedicines.find(m =>
                (m.name || '').toLowerCase() === item.medicineName.toLowerCase() &&
                (m.batch || '-').toLowerCase() === item.batch.toLowerCase() &&
                m.branch === branch
            );
            if (existing) {
                batch.update(doc(db, 'medicines', existing.id), {
                    quantity: increment(item.quantity),
                    cost: item.unitCost,
                    price: item.sellingPrice > 0 ? item.sellingPrice : existing.price,
                    expiry: item.expiry !== '-' ? item.expiry : existing.expiry,
                    supplier: supplier?.name || existing.supplier
                });
            } else {
                const newMedRef = doc(collection(db, 'medicines'));
                batch.set(newMedRef, {
                    pharmacyId: currentUserPharmacyId, type: 'medicine', category: 'Uncategorized', subcategory: '',
                    name: item.medicineName, batch: item.batch, expiry: item.expiry,
                    supplier: supplier?.name || '-', cost: item.unitCost, price: item.sellingPrice,
                    quantity: item.quantity, branch, createdAt: serverTimestamp()
                });
            }
            const phRef = doc(collection(db, 'purchaseHistory'));
            batch.set(phRef, {
                pharmacyId: currentUserPharmacyId, purchaseId: purchaseRef.id,
                name: item.medicineName, batch: item.batch, branch,
                supplier: supplier?.name || '-', addedQty: item.quantity,
                cost: item.unitCost, price: item.sellingPrice, date,
                type: 'Supplier Purchase', createdAt: serverTimestamp()
            });
        }

        await batch.commit();
        logActivity(`saved supplier purchase (${items.length} items, Total: ${totalAmount.toFixed(2)} ETB)`);
        document.getElementById('purchaseLineRows').innerHTML = '';
        document.getElementById('purNotes').value = '';
        document.getElementById('purAmountPaid').value = '0';
        recalcPurchaseTotals();
        alert('✅ Purchase saved and stock updated immediately!');
    } catch (e) { alert('Error saving purchase: ' + e.message); }
};

window.onSpSupplierChange = function() {
    const id = document.getElementById('spSupplierId')?.value;
    const el = document.getElementById('spCurrentBalance');
    if (!el) return;
    const sup = allSuppliers.find(s => s.id === id);
    el.value = sup ? `ETB ${computeSupplierLedger(sup).currentBalance.toFixed(2)}` : 'ETB 0.00';
};

window.saveSupplierPayment = async function() {
    const supplierId = document.getElementById('spSupplierId').value;
    const date = document.getElementById('spDate').value || new Date().toISOString().split('T')[0];
    const amount = parseFloat(document.getElementById('spAmount').value);
    const paymentMethod = document.getElementById('spMethod').value;
    const note = document.getElementById('spNote').value.trim();
    if (!supplierId || isNaN(amount) || amount <= 0) { alert('Select supplier and enter a valid payment amount.'); return; }
    const supplier = allSuppliers.find(s => s.id === supplierId);

    // FIFO allocation to oldest outstanding purchases
    const unpaid = allPurchases
        .filter(p => p.supplierId === supplierId && (Number(p.outstandingBalance) || 0) > 0.01)
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    let remaining = amount;
    const allocations = [];
    const batch = writeBatch(db);
    for (const p of unpaid) {
        if (remaining <= 0) break;
        const due = Number(p.outstandingBalance) || 0;
        const alloc = Math.min(remaining, due);
        const newBal = due - alloc;
        const newStatus = newBal <= 0.01 ? 'paid' : 'partial';
        batch.update(doc(db, 'purchases', p.id), {
            outstandingBalance: Math.max(0, newBal),
            paymentStatus: newStatus,
            updatedAt: serverTimestamp()
        });
        allocations.push({ purchaseId: p.id, purchaseDate: p.date || '', allocatedAmount: alloc });
        remaining -= alloc;
    }

    const spRef = doc(collection(db, 'supplierPayments'));
    batch.set(spRef, {
        pharmacyId: currentUserPharmacyId, supplierId, supplierName: supplier?.name || '',
        branch: getSelectedBranch(), date, amount, paymentMethod, note, allocations,
        createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });

    try {
        await batch.commit();
        logActivity(`recorded supplier payment of ${amount.toFixed(2)} ETB to ${supplier?.name || supplierId}`);
        document.getElementById('spAmount').value = '';
        document.getElementById('spNote').value = '';
        onSpSupplierChange();
        alert('✅ Supplier payment recorded (FIFO allocated)!');
    } catch (e) { alert('Error: ' + e.message); }
};

window.renderSupplierPaymentsHistory = function() {
    const wrap = document.getElementById('supplierPaymentsHistoryWrapper');
    if (!wrap) return;
    if (!allSupplierPayments.length) {
        wrap.innerHTML = '<p style="text-align:center; padding:16px; color:var(--text-muted);">No supplier payments yet.</p>';
        return;
    }
    wrap.innerHTML = `<table class="data-table"><thead><tr><th>Date</th><th>Supplier</th><th>Method</th><th>Amount</th><th>Note</th></tr></thead><tbody>` +
        allSupplierPayments.map(p => `<tr><td>${p.date || '-'}</td><td><strong>${p.supplierName || '-'}</strong></td><td>${p.paymentMethod || '-'}</td><td style="color:#059669; font-weight:700;">${(Number(p.amount) || 0).toFixed(2)}</td><td>${p.note || '-'}</td></tr>`).join('') +
        `</tbody></table>`;
};

window.renderSupplierDashboard = function() {
    const supFilter = document.getElementById('apDashSupplierFilter')?.value || 'all';
    const start = document.getElementById('apDashStartDate')?.value;
    const end = document.getElementById('apDashEndDate')?.value;

    const filteredPurchases = allPurchases.filter(p => {
        if (supFilter !== 'all' && p.supplierId !== supFilter) return false;
        if (start && p.date < start) return false;
        if (end && p.date > end) return false;
        return true;
    });
    const filteredPayments = allSupplierPayments.filter(p => {
        if (supFilter !== 'all' && p.supplierId !== supFilter) return false;
        if (start && p.date < start) return false;
        if (end && p.date > end) return false;
        return true;
    });

    const totalPur = filteredPurchases.reduce((s, p) => s + (Number(p.totalAmount) || 0), 0);
    const totalPaid = filteredPurchases.reduce((s, p) => s + (Number(p.amountPaid) || 0), 0) + filteredPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const debtSuppliers = allSuppliers.map(s => ({ ...s, ledger: computeSupplierLedger(s) })).filter(s => s.ledger.currentBalance > 0.01);
    const totalDebt = debtSuppliers.reduce((s, x) => s + x.ledger.currentBalance, 0);

    const elP = document.getElementById('apTotalPurchases'); if (elP) elP.innerText = `ETB ${totalPur.toFixed(2)}`;
    const elPd = document.getElementById('apTotalPaid'); if (elPd) elPd.innerText = `ETB ${totalPaid.toFixed(2)}`;
    const elD = document.getElementById('apTotalDebt'); if (elD) elD.innerText = `ETB ${totalDebt.toFixed(2)}`;
    const elC = document.getElementById('apSuppliersWithDebt'); if (elC) elC.innerText = String(debtSuppliers.length);
};

// Expiry guard helper (prevents selling expired stock in POS)
window.isMedicineExpired = function(med) {
    if (!med || !med.expiry || med.expiry === '-') return false;
    const exp = new Date(med.expiry);
    if (isNaN(exp.getTime())) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return exp < today;
};
