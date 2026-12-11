// ApiHrd.gs — izin/cuti, kontrak, slip gaji, rekrutmen. Dipecah dari Code.gs 2026-11-30, tanpa perubahan logika.

// Admin mencatat izin (rekaman status 'izin', tanpa check-in/out).
function gasRecordIzinAdmin(token, employeeId, date, note) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const emp = findRow_(ss, 'pegawai', employeeId);
  if (!emp) return { ok: false, error: 'Pegawai tidak ditemukan.' };
  const d = date || todayStr_();
  const row = { id: uid_('att_'), employeeId: employeeId, name: emp.name, date: d,
    in: '', checkIn: '', out: '', checkOut: '', status: 'izin', note: note || '',
    lateMinutes: 0, latIn: '', lngIn: '', distIn: '', photoIn: '', photoOut: '',
    latOut: '', lngOut: '', distOut: '' };
  appendRow_(ss, 'absen', row);
  return { ok: true, record: row };
}


// --- Izin/cuti (tk_leaves). Hanya 'cuti' yang memotong saldo.
function leaveDays_(startDate, endDate) {
  return daysBetween_(startDate, endDate) + 1;
}

function leaveBalances_(ss, year) {
  const accrual = num_(getSetting_(ss, 'leave.accrualPerMonth', 1), 1);
  const annualTotal = num_(getSetting_(ss, 'leave.annualTotal', 12), 12);
  const out = {};
  for (const emp of readSheet_(ss, 'pegawai')) {
    if (emp.active === false || String(emp.active).toLowerCase() === 'false') continue;
    let months = 12;
    if (emp.hireDate) {
      const hire = new Date(String(emp.hireDate).slice(0, 10) + 'T00:00:00+07:00');
      const start = new Date(year + '-01-01T00:00:00+07:00');
      if (hire > start) {
        months = Math.max(0, (new Date(year + '-12-31T00:00:00+07:00').getTime() - hire.getTime()) / (86400000 * 30));
        months = Math.floor(months) + 1;
        months = Math.min(12, months);
      }
    }
    const totalDays = Math.min(annualTotal, months * accrual);
    let used = 0;
    for (const lv of readSheet_(ss, 'tk_leaves')) {
      if (String(lv.employeeId) !== String(emp.id) || lv.type !== 'cuti' || lv.status !== 'disetujui') continue;
      if (String(lv.startDate).slice(0, 4) !== String(year)) continue;
      used += num_(lv.days);
    }
    out[String(emp.id)] = { employeeId: emp.id, year: year, totalDays: totalDays,
      usedDays: used, remainingDays: Math.max(0, totalDays - used) };
  }
  return out;
}

function gasLeaveBalances(token, year) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const y = year || todayStr_().slice(0, 4);
  const balances = leaveBalances_(ss, y);
  let rows = Object.keys(balances).map(function (k) { return balances[k]; });
  replaceSheet_(ss, 'tk_leave_balances', rows);
  // Putaran 2: pegawai hanya melihat saldo miliknya (sheet cache tetap berisi semua).
  if (auth.session.role === 'pegawai') {
    rows = rows.filter(function (b) { return String(b.employeeId) === String(auth.session.employeeId); });
  }
  return { ok: true, year: y, balances: rows };
}

function gasLeaveApply(token, leave) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const employeeId = (auth.session.role === 'admin' && leave.employeeId) ? leave.employeeId : auth.session.employeeId;
  if (!leave || !leave.reason) return { ok: false, error: 'Alasan wajib diisi.' };
  if (!leave.startDate || !leave.endDate) return { ok: false, error: 'Tanggal mulai & selesai wajib diisi.' };
  if (leave.endDate < leave.startDate) return { ok: false, error: 'Tanggal selesai tidak boleh sebelum tanggal mulai.' };
  const days = leaveDays_(leave.startDate, leave.endDate);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  // Double-apply ditolak: ada ajuan 'menunggu' lain di rentang tumpang tindih.
  for (const lv of readSheet_(ss, 'tk_leaves')) {
    if (String(lv.employeeId) !== String(employeeId) || lv.status !== 'menunggu') continue;
    if (leave.startDate <= lv.endDate && leave.endDate >= lv.startDate) {
      return { ok: false, error: 'Sudah ada ajuan menunggu di tanggal yang tumpang tindih.' };
    }
  }
  if (leave.type === 'cuti') {
    const bal = leaveBalances_(ss, String(leave.startDate).slice(0, 4))[String(employeeId)];
    if (bal && days > bal.remainingDays) {
      return { ok: false, error: 'Cuti melebihi sisa saldo (' + bal.remainingDays + ' hari).' };
    }
  }
  const row = { id: uid_('lv_'), employeeId: employeeId, type: leave.type || 'izin',
    startDate: leave.startDate, endDate: leave.endDate, days: days,
    reason: leave.reason, status: 'menunggu', createdAt: nowIso_(), decidedAt: '', decidedBy: '' };
  appendRow_(ss, 'tk_leaves', row);
  return { ok: true, leave: row };
}

function gasLeaveDecide(token, leaveId, approve) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lv = findRow_(ss, 'tk_leaves', leaveId);
  if (!lv) return { ok: false, error: 'Ajuan tidak ditemukan.' };
  if (lv.status !== 'menunggu') return { ok: false, error: 'Ajuan sudah diputuskan.' };
  if (approve && lv.type === 'cuti') {
    // Saldo dicek ulang saat menyetujui (bisa menipis oleh cuti lain).
    const bal = leaveBalances_(ss, String(lv.startDate).slice(0, 4))[String(lv.employeeId)];
    if (bal && num_(lv.days) > bal.remainingDays) {
      return { ok: false, error: 'Saldo cuti sudah menipis (' + bal.remainingDays + ' hari). Ajuan tetap menunggu.' };
    }
  }
  lv.status = approve ? 'disetujui' : 'ditolak';
  lv.decidedAt = nowIso_(); lv.decidedBy = 'Admin';
  upsertRow_(ss, 'tk_leaves', lv);
  return { ok: true, leave: lv };
}


// --- Kontrak: satu pegawai hanya satu kontrak aktif.
function gasCreateContract(token, contract) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  if (!contract || !contract.employeeId) return { ok: false, error: 'Pegawai wajib dipilih.' };
  if (!contract.startDate) return { ok: false, error: 'Tanggal mulai wajib diisi.' };
  if (contract.endDate && contract.endDate < contract.startDate) {
    return { ok: false, error: 'Tanggal berakhir tidak boleh sebelum tanggal mulai.' };
  }
  if (num_(contract.baseSalary) < 0 || num_(contract.allowance) < 0) {
    return { ok: false, error: 'Gaji/tunjangan tidak boleh negatif.' };
  }
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    for (const c of readSheet_(ss, 'tk_contracts')) {
      if (String(c.employeeId) === String(contract.employeeId) && c.status === 'aktif') {
        c.status = 'berakhir'; upsertRow_(ss, 'tk_contracts', c);
      }
    }
    const row = { id: uid_('ct_'), employeeId: contract.employeeId,
      type: contract.type || 'Kontrak', startDate: contract.startDate,
      endDate: contract.endDate || '', baseSalary: round_(contract.baseSalary),
      allowance: round_(contract.allowance), status: 'aktif', createdAt: nowIso_() };
    appendRow_(ss, 'tk_contracts', row);
    return { ok: true, contract: row };
  });
}

function activeContract_(ss, employeeId) {
  const today = todayStr_();
  for (const c of readSheet_(ss, 'tk_contracts')) {
    if (String(c.employeeId) !== String(employeeId) || c.status !== 'aktif') continue;
    if (c.endDate && String(c.endDate).slice(0, 10) < today) continue;
    return c;
  }
  return null;
}

function effectivePay_(ss, emp) {
  const c = activeContract_(ss, emp.id);
  if (c) return { base: num_(c.baseSalary), allowance: num_(c.allowance), source: 'kontrak' };
  return { base: num_(emp.baseSalary), allowance: num_(emp.allowance), source: 'pegawai' };
}


// --- Slip gaji (G5 §8). Bonus/potongan DISIMPAN di sheet gaji (temuan G5 #4).
function gasPayrollCompute(token, month) {
  const auth = requireAuth_(token, ['admin', 'pegawai']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const m = month || todayStr_().slice(0, 7);
  const normalHours = num_(getSetting_(ss, 'overtime.normalHoursPerDay', 8), 8);
  const multiplier = num_(getSetting_(ss, 'overtime.multiplier', 1.5), 1.5);
  const ratePerHour = getSetting_(ss, 'overtime.ratePerHour', '');
  const lateFine = num_(getSetting_(ss, 'overtime.lateFine', 10000), 10000);
  const HOURS_PER_MONTH = 173;
  const rates = {};
  for (const r of readSheet_(ss, 'tk_salaries')) rates[String(r.role)] = num_(r.rate);
  const DEFAULT_RATE = { 'Kasir': 120000, 'Gudang': 110000, 'Manager': 220000 };
  const slips = [];
  for (const emp of readSheet_(ss, 'pegawai')) {
    if (emp.active === false || String(emp.active).toLowerCase() === 'false') continue;
    if (auth.session.role === 'pegawai' && auth.session.employeeId !== String(emp.id)) continue;
    const recs = readSheet_(ss, 'absen').filter(function (r) {
      return String(r.employeeId) === String(emp.id) &&
        String(r.date || String(r.in || '').slice(0, 10)).slice(0, 7) === m;
    });
    let hadir = 0, telat = 0, izinHari = 0, otHours = 0;
    for (const r of recs) {
      if (r.status === 'izin') { izinHari++; continue; }
      if (r.status === 'terlambat') telat++;
      if (r.status === 'hadir' || r.status === 'terlambat') hadir++;
      if (r.checkIn && r.checkOut && r.status !== 'izin') {
        const durH = (new Date(r.checkOut).getTime() - new Date(r.checkIn).getTime()) / 3600000;
        const normal = normalHours;
        otHours += Math.max(0, Math.floor((durH - normal) * 2) / 2);
      }
    }
    const pay = effectivePay_(ss, emp);
    const dailyRate = rates[String(emp.role)] != null ? rates[String(emp.role)]
      : (DEFAULT_RATE[emp.role] != null ? DEFAULT_RATE[emp.role] : 100000);
    const base = pay.source === 'kontrak' ? pay.base : hadir * dailyRate;
    const allowance = pay.source === 'kontrak' ? pay.allowance : 0;
    const otRate = ratePerHour !== '' ? num_(ratePerHour) : (pay.base / HOURS_PER_MONTH) * multiplier;
    const otPay = Math.round(otHours * otRate);
    const dendaTelat = telat * lateFine;
    const prev = findRow_(ss, 'gaji', String(emp.id) + '-' + m);
    const bonus = prev ? num_(prev.bonus) : 0;
    const potonganLain = prev ? num_(prev.potonganLain) : 0;
    const total = Math.round(base + allowance + otPay + bonus - (potonganLain + dendaTelat));
    const row = { id: String(emp.id) + '-' + m, employeeId: emp.id, bulan: m,
      jumlah: total, base: Math.round(base), allowance: Math.round(allowance),
      otHours: otHours, otPay: otPay, lateFine: dendaTelat, bonus: bonus,
      potonganLain: potonganLain, total: total, hadir: hadir, telat: telat, izinHari: izinHari };
    upsertRow_(ss, 'gaji', row);
    slips.push({ employeeId: emp.id, name: emp.name, role: emp.role, month: m,
      base: row.base, allowance: row.allowance, otHours: otHours, otPay: otPay,
      lateFine: dendaTelat, bonus: bonus, potonganLain: potonganLain,
      hadir: hadir, telat: telat, izinHari: izinHari, total: total,
      paySource: pay.source });
  }
  return { ok: true, month: m, slips: slips };
}

function gasPayrollSetAdjustments(token, employeeId, month, bonus, potonganLain) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const row = findRow_(ss, 'gaji', String(employeeId) + '-' + month);
  if (!row) return { ok: false, error: 'Slip belum dihitung untuk bulan ini. Hitung dulu.' };
  row.bonus = round_(bonus); row.potonganLain = round_(potonganLain);
  row.total = Math.round(num_(row.base) + num_(row.allowance) + num_(row.otPay) + row.bonus - (row.potonganLain + num_(row.lateFine)));
  row.jumlah = row.total;
  upsertRow_(ss, 'gaji', row);
  return { ok: true, slip: row };
}


// --- Rekrutmen: angkat pelamar jadi pegawai (PIN awal acak, bukan 1234).
function gasRecruitHire(token, applicantId) {
  const auth = requireAuth_(token, ['admin']);
  if (!auth.ok) return auth;
  return withLock_(function () {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const apl = findRow_(ss, 'tk_recruitment_applicants', applicantId);
    if (!apl) return { ok: false, error: 'Pelamar tidak ditemukan.' };
    if (apl.stage !== 'Diterima') return { ok: false, error: 'Pelamar belum di tahap Diterima.' };
    if (apl.employeeId) return { ok: false, error: 'Pelamar sudah jadi pegawai.' };
    const job = findRow_(ss, 'tk_recruitment_jobs', apl.jobId);
    if (!job) return { ok: false, error: 'Lowongan sudah tidak ada.' };
    let username = String(apl.name).toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') || 'pegawai';
    const taken = {};
    for (const e of readSheet_(ss, 'pegawai')) taken[String(e.username || '').toLowerCase()] = true;
    let n = 1, uname = username;
    while (taken[uname]) { n++; uname = username + n; }
    let pin = '';
    do { pin = String(Math.floor(1000 + Math.random() * 9000)); } while (pin === '1234');
    const emp = { id: 'e' + Date.now(), name: apl.name, role: job.title,
      department: job.department || '', hireDate: todayStr_(), contractType: 'Kontrak',
      baseSalary: num_(job.salaryOffer), allowance: 0, phone: apl.phone || '', address: '',
      username: uname, pin: hashPin_(pin), active: true, mustChangePin: true };
    appendRow_(ss, 'pegawai', emp);
    apl.employeeId = emp.id; apl.stage = 'Diterima';
    upsertRow_(ss, 'tk_recruitment_applicants', apl);
    return { ok: true, employee: emp, pinAwal: pin,
      note: 'Sampaikan PIN awal ini ke pegawai dan minta segera mengganti PIN.' };
  });
}
