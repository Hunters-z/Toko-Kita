// ApiGudang.gs — transfer stok, opname, reorder, rekonsiliasi stok. Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.


/* ------------------------------------------------------------------ */
/* Gudang, lot, transfer, opname, reorder (G2 §1-§5).                 */
/* ------------------------------------------------------------------ */
function gasTransferStock(token, productId, qty, fromWarehouseId, fromLocationId, toWarehouseId, toLocationId) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      qty = Math.floor(num_(qty));
      if (qty <= 0) return { ok: false, error: 'Qty harus > 0.' };
      if (String(fromWarehouseId) === String(toWarehouseId) && String(fromLocationId || '') === String(toLocationId || '')) {
        return { ok: false, error: 'Gudang/lokasi asal dan tujuan sama.' };
      }
      const pick = pickFefoLots_(ss, productId, qty, fromWarehouseId);
      if (pick.shortfall > 0) return { ok: false, error: 'Stok lot di gudang asal kurang ' + pick.shortfall + ' unit.' };
      const product = findRow_(ss, 'produk', productId);
      const whName = function (id) { const w = findRow_(ss, 'tk_warehouses', id); return w ? w.name : String(id); };
      // Kurangi lot asal (FEFO), gabung/tambah lot tujuan.
      consumeLots_(ss, pick.picked);
      for (const p of pick.picked) {
        const lot = p.lot;
        const existing = readSheet_(ss, 'tk_lots').filter(function (l) {
          return String(l.lotNumber) === String(lot.lotNumber) &&
            String(l.warehouseId) === String(toWarehouseId) &&
            String(l.locationId || '') === String(toLocationId || '');
        })[0];
        if (existing) {
          existing.qty = num_(existing.qty) + num_(p.qty);
          upsertRow_(ss, 'tk_lots', existing);
        } else {
          appendRow_(ss, 'tk_lots', { id: uid_('lot_'), productId: productId,
            lotNumber: lot.lotNumber, serialNumber: lot.serialNumber, qty: p.qty,
            expiryDate: lot.expiryDate || '', warehouseId: toWarehouseId, locationId: toLocationId || '' });
        }
      }
      // Total stok produk TIDAK berubah — hanya lokasi yang pindah.
      // Dua stock move tipe 'delivery' (keluar + masuk).
      const now = nowIso_();
      appendRow_(ss, 'tk_stock_moves', { id: uid_('mv_'), date: now, productId: productId,
        productName: product ? product.name : '', qty: -qty, type: 'delivery',
        ref: 'Transfer', from: whName(fromWarehouseId), to: whName(toWarehouseId), lot: '', user: sessionUserName_(auth.session) });
      appendRow_(ss, 'tk_stock_moves', { id: uid_('mv_'), date: now, productId: productId,
        productName: product ? product.name : '', qty: qty, type: 'delivery',
        ref: 'Transfer', from: whName(fromWarehouseId), to: whName(toWarehouseId), lot: '', user: sessionUserName_(auth.session) });
      return { ok: true };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}


// Simpan & koreksi opname: produk + opname + moves + lot — SATU call.
// entries: [{productId, physicalStock, zone, lotId}]
function gasApplyOpname(token, entries, opnameDate, warehouse, location) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  if (!Array.isArray(entries) || !entries.length) return { ok: false, error: 'Tidak ada item yang diinput.' };
  try {
    return withLock_(function () {
      const ss = SpreadsheetApp.getActiveSpreadsheet();
      const date = opnameDate || todayStr_();
      const products = getProductsMap_(ss);
      const saved = [];
      for (const e of entries) {
        const p = products[String(e.productId)];
        if (!p) continue;
        const physical = Math.max(0, Math.floor(num_(e.physicalStock)));
        const system = num_(p.stock);
        const diff = physical - system;
        p.stock = physical;
        upsertRow_(ss, 'produk', p);
        appendRow_(ss, 'opname', { id: uid_('op'), date: date, productId: p.id,
          productName: p.name, systemStock: system, physicalStock: physical,
          diff: diff, status: 'applied', zone: e.zone || '', warehouse: warehouse || '',
          location: location || '', lotId: e.lotId || '' });
        if (diff !== 0) {
          appendRow_(ss, 'tk_stock_moves', { id: uid_('mv_'), date: nowIso_(),
            productId: p.id, productName: p.name, qty: diff, type: 'opname',
            ref: 'Opname ' + date, from: diff > 0 ? '' : (warehouse || ''),
            to: diff > 0 ? (warehouse || '') : '', lot: e.lotId || '',
            user: sessionUserName_(auth.session) });
          if (e.lotId) {
            const lot = findRow_(ss, 'tk_lots', e.lotId);
            if (lot) { lot.qty = Math.max(0, num_(lot.qty) + diff); upsertRow_(ss, 'tk_lots', lot); }
          }
        }
        saved.push({ productId: p.id, systemStock: system, physicalStock: physical, diff: diff });
      }
      return { ok: true, saved: saved };
    });
  } catch (e) { return { ok: false, error: e.message }; }
}


// Saran reorder: stok <= minQty (aturan, else minStock). Dihitung ulang tiap
// panggil; sheet tk_reorder_suggestions ikut diperbarui.
function gasReorderSuggestions(token) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const rules = {};
  for (const r of readSheet_(ss, 'tk_reorder_rules')) rules[String(r.productId)] = r;
  const suppliers = {};
  for (const s of readSheet_(ss, 'pemasok')) suppliers[String(s.id)] = s;
  const out = [];
  for (const p of readSheet_(ss, 'produk')) {
    const rule = rules[String(p.id)];
    const minQty = rule ? num_(rule.minQty) : num_(p.minStock);
    if (num_(p.stock) > minQty) continue;
    const suggestedQty = rule ? num_(rule.reorderQty) : Math.max(1, minQty - num_(p.stock) + 1);
    const sup = rule ? suppliers[String(rule.supplierId)] : null;
    out.push({ id: uid_('sg_'), productId: p.id, productName: p.name,
      currentStock: num_(p.stock), minQty: minQty, suggestedQty: suggestedQty,
      supplierId: rule ? rule.supplierId : '', supplierName: sup ? sup.name : '',
      date: todayStr_(), status: 'baru' });
  }
  replaceSheet_(ss, 'tk_reorder_suggestions', out);
  return { ok: true, suggestions: out };
}


// Rekonsiliasi stok: products.stock (sumber kebenaran) vs jumlah lot.
function gasReconcileStock(token) {
  ensureSheets_(SpreadsheetApp.getActiveSpreadsheet());
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lotSum = {};
  const lotWh = {};
  for (const l of readSheet_(ss, 'tk_lots')) {
    lotSum[String(l.productId)] = (lotSum[String(l.productId)] || 0) + num_(l.qty);
    lotWh[String(l.productId) + '|' + String(l.warehouseId)] = (lotWh[String(l.productId) + '|' + String(l.warehouseId)] || 0) + num_(l.qty);
  }
  const rows = [];
  for (const p of readSheet_(ss, 'produk')) {
    const ls = lotSum[String(p.id)] || 0;
    const hasLots = readSheet_(ss, 'tk_lots').some(function (l) { return String(l.productId) === String(p.id); });
    rows.push({ productId: p.id, productName: p.name, systemStock: num_(p.stock),
      lotStock: ls, diff: num_(p.stock) - ls, hasLots: hasLots });
  }
  return { ok: true, rows: rows };
}
