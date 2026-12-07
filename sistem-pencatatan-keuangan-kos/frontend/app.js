const SUPABASE_URL = 'https://njgquhvyrcpwuglrneoi.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_po6uYP_1pBuE9Mtpr1Vuwg_NbrK8-K9';
const SESSION_STORAGE_KEY = 'arus-kos-auth-session';

const state = {
  view: 'dashboard',
  rooms: [],
  tenants: [],
  categories: [],
  transactions: [],
  filters: { search: '', tenantSearch: '', flow: '', category: '', month: new Date().toISOString().slice(0, 7) },
  editing: null,
  saving: false,
  formPreset: null,
};

const resourceLabels = {
  rooms: 'Kamar',
  tenants: 'Penghuni',
  categories: 'Operasional',
  transactions: 'Transaksi',
};
const houseLogo = '<svg viewBox="0 0 40 40" aria-hidden="true" focusable="false"><path d="M5 18.5 20 6l15 12.5v15a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z"/><path d="M15 35V23h10v12M11 17h.01M29 17h.01"/></svg>';
const fieldText = (name, value = '', options = {}) => ({ name, value, ...options });
const page = document.querySelector('#page-content');
const dialog = document.querySelector('#editor-dialog');
const formFields = document.querySelector('#form-fields');
const recordForm = document.querySelector('#record-form');
const authScreen = document.querySelector('#auth-screen');
const appShell = document.querySelector('#app-shell');
let toastTimer;

function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]);
}

function formatMoney(value) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value) || 0);
}

function formatInputAmount(value) {
  if (value === undefined || value === null || value === '') return '';
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(value));
}

function todayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function monthName(month) {
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' })
    .format(new Date(`${month}-01T00:00:00`));
}

function monthInputOffset(offset) {
  const date = new Date();
  date.setDate(1);
  date.setMonth(date.getMonth() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function cleanAmount(value) {
  return Number(String(value || '').replace(/[^\d]/g, '')) || 0;
}

function phoneForWhatsApp(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits.startsWith('62') ? digits : `62${digits}`;
}

function formatDate(value) {
  if (!value) return '-';
  return new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T00:00:00`));
}

function setToday() {
  document.querySelector('#today-label').textContent = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date());
}

async function api(resource, method = 'GET', id = '', body) {
  if (method !== 'GET') setSyncStatus('saving');
  const session = await getActiveSession();
  if (!session) {
    if (method !== 'GET') setSyncStatus('error');
    throw new Error('Sesi login berakhir. Silakan masuk kembali.');
  }
  const url = new URL(`/rest/v1/${resource}`, `${SUPABASE_URL}/`);
  url.searchParams.set('select', '*');
  if (id) url.searchParams.set('id', `eq.${id}`);
  if (method === 'GET') url.searchParams.set('order', resource === 'transactions' ? 'transaction_date.desc,created_at.desc' : 'created_at.desc');
  const response = await fetch(url, {
    method,
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${session.access_token}`,
      Accept: 'application/json',
      ...(body || method !== 'GET' ? { 'Content-Type': 'application/json', Prefer: 'return=representation' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (method !== 'GET') setSyncStatus('error');
    throw Object.assign(new Error(result.message || result.error || result.hint || 'Permintaan tidak dapat diproses.'), { status: response.status });
  }
  if (method !== 'GET') setSyncStatus('saved');
  return result;
}

function setSyncStatus(status) {
  const element = document.querySelector('#sync-status');
  if (!element) return;
  const labels = {
    saving: ['Menyimpan...', 'Sinkronisasi data berlangsung'],
    saved: ['Tersimpan', 'Terhubung ke Supabase'],
    error: ['Gagal terhubung', 'Periksa koneksi lalu coba lagi'],
  };
  const [title, detail] = labels[status] || labels.saved;
  element.classList.toggle('sync-error', status === 'error');
  element.classList.toggle('sync-saving', status === 'saving');
  element.querySelector('strong').textContent = title;
  element.querySelector('small').textContent = detail;
}

async function loadData() {
  setSyncStatus('saving');
  try {
    const [rooms, tenants, categories, transactions] = await Promise.all([
      api('rooms'), api('tenants'), api('categories'), api('transactions'),
    ]);
    Object.assign(state, { rooms, tenants, categories, transactions });
    setSyncStatus('saved');
    render();
    return true;
  } catch (error) {
    setSyncStatus('error');
    if (error.status === 401) {
      clearSession();
      showAuthScreen('Sesi login berakhir. Silakan masuk kembali.');
      return;
    }
    page.innerHTML = `<div class="error-state"><strong>Data belum dapat dimuat</strong><p>${escapeHTML(error.message)} Pastikan URL dan publishable key sudah diisi di frontend/app.js, database.sql sudah dijalankan, dan akun admin sudah masuk.</p><button class="button button-primary" data-action="reload">Coba lagi <span aria-hidden="true">↻</span></button></div>`;
    return false;
  }
}

function isSupabaseConfigured() {
  return SUPABASE_URL.startsWith('https://') && !SUPABASE_URL.includes('YOUR-PROJECT-REF')
    && SUPABASE_PUBLISHABLE_KEY.length > 20 && !SUPABASE_PUBLISHABLE_KEY.includes('YOUR_');
}

function readSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) || 'null'); }
  catch { return null; }
}

function saveSession(session) {
  const expiresAt = session.expires_at || Math.floor(Date.now() / 1000) + Number(session.expires_in || 3600);
  const saved = { ...session, expires_at: expiresAt };
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(saved));
  return saved;
}

function clearSession() {
  localStorage.removeItem(SESSION_STORAGE_KEY);
}

async function authRequest(endpoint, payload, accessToken = '') {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/${endpoint}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.msg || result.message || result.error_description || 'Autentikasi Supabase gagal.');
  return result;
}

async function getActiveSession() {
  const session = readSession();
  if (!session?.access_token) return null;
  if (session.expires_at > Math.floor(Date.now() / 1000) + 60) return session;
  if (!session.refresh_token) { clearSession(); return null; }
  try {
    const refreshed = await authRequest('token?grant_type=refresh_token', { refresh_token: session.refresh_token });
    return saveSession({ ...refreshed, user: refreshed.user || session.user });
  } catch {
    clearSession();
    return null;
  }
}

function showAuthScreen(message = '') {
  appShell.hidden = true;
  authScreen.hidden = false;
  if (!isSupabaseConfigured()) {
    authScreen.innerHTML = `<section class="auth-panel"><span class="brand-mark">${houseLogo}</span><span class="eyebrow">KONFIGURASI SUPABASE</span><h1>Hubungkan project</h1><p>Isi <code>SUPABASE_URL</code> dan <code>SUPABASE_PUBLISHABLE_KEY</code> di bagian atas <code>frontend/app.js</code>, kemudian muat ulang halaman.</p></section>`;
    return;
  }
  authScreen.innerHTML = `<section class="auth-panel"><span class="brand-mark">${houseLogo}</span><span class="eyebrow">SAKUKOS · AKUN ADMIN</span><h1>Masuk ke pencatatan</h1><p>Gunakan akun admin yang dibuat di Supabase Authentication.</p>${message ? `<p class="auth-message" role="alert">${escapeHTML(message)}</p>` : ''}<form id="auth-form"><label class="field"><span>Email</span><input name="email" type="email" autocomplete="username" required></label><label class="field"><span>Kata sandi</span><input name="password" type="password" autocomplete="current-password" required></label><button class="button button-primary" type="submit">Masuk <span aria-hidden="true">↗</span></button><p class="form-hint">Pendaftaran akun publik tidak digunakan. Buat akun admin melalui Supabase Dashboard.</p></form></section>`;
  authScreen.querySelector('[name="email"]')?.focus();
}

async function signIn(email, password) {
  const session = await authRequest('token?grant_type=password', { email, password });
  saveSession(session);
  authScreen.hidden = true;
  appShell.hidden = false;
  const emailName = session.user?.email || email;
  document.querySelector('#user-avatar').textContent = emailName.slice(0, 2).toUpperCase();
  document.querySelector('#user-email').textContent = emailName;
  await loadData();
}

async function signOut() {
  const session = readSession();
  if (session?.access_token && isSupabaseConfigured()) {
    try { await authRequest('logout', {}, session.access_token); } catch { /* Local session is still cleared. */ }
  }
  clearSession();
  showAuthScreen();
}

function showToast(message) {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
}

function viewHeading(title, description, action = '') {
  return `<div class="page-heading"><div><span class="eyebrow">PENGELOLAAN KOS</span><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}

function headingAction(label, resource) {
  return `<button class="button button-primary" data-action="create" data-resource="${resource}"><span>Tambah ${label.toLowerCase()}</span><span aria-hidden="true">+</span></button>`;
}

function sumByType(type, month) {
  return state.transactions.filter((item) => item.type === type && (!month || item.transaction_date?.startsWith(month)))
    .reduce((sum, item) => sum + Number(item.amount), 0);
}

function getRoom(id) { return state.rooms.find((item) => item.id === id); }
function getTenant(id) { return state.tenants.find((item) => item.id === id); }
function getCategory(id) { return state.categories.find((item) => item.id === id); }

function getActiveTenants(roomId) {
  const today = todayISO();
  return state.tenants.filter((tenant) => tenant.room_id === roomId
    && tenant.start_date <= today && (!tenant.end_date || tenant.end_date >= today));
}

function getTenantStatus(tenant) {
  if (!tenant.end_date) return { label: 'Aktif', className: 'status-active' };
  const days = Math.ceil((new Date(`${tenant.end_date}T00:00:00`) - new Date(`${todayISO()}T00:00:00`)) / 86400000);
  if (days < 0) return { label: 'Berakhir', className: 'status-ended' };
  if (days <= 7) return { label: 'Segera Berakhir', className: 'status-ending' };
  return { label: 'Aktif', className: 'status-active' };
}

function isTenantInMonth(tenant, month) {
  const start = `${month}-01`;
  const endDate = new Date(`${start}T00:00:00`);
  endDate.setMonth(endDate.getMonth() + 1);
  const end = `${endDate.getFullYear()}-${String(endDate.getMonth() + 1).padStart(2, '0')}-01`;
  return tenant.start_date < end && (!tenant.end_date || tenant.end_date >= start);
}

function isRentCategory(transaction) {
  return transaction.type === 'income' && (getCategory(transaction.category_id)?.name || '').toLocaleLowerCase('id').includes('sewa');
}

function cashflowChart() {
  const months = Array.from({ length: 6 }, (_, index) => monthInputOffset(index - 5));
  const income = months.map((month) => sumByType('income', month));
  const expense = months.map((month) => sumByType('expense', month));
  const max = Math.max(...income, ...expense, 1);
  const width = 660;
  const height = 220;
  const chartTop = 18;
  const chartBottom = 174;
  const chartHeight = chartBottom - chartTop;
  const groupWidth = 72;
  const startX = 28;
  const bars = months.map((month, index) => {
    const x = startX + index * 104;
    const incomeHeight = Math.max(income[index] / max * chartHeight, income[index] ? 3 : 0);
    const expenseHeight = Math.max(expense[index] / max * chartHeight, expense[index] ? 3 : 0);
    const monthShort = new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(new Date(`${month}-01T00:00:00`));
    return `<g class="chart-group">
      <rect x="${x}" y="${chartBottom - incomeHeight}" width="25" height="${incomeHeight}" rx="3" fill="#aacd47"><title>Pemasukan ${monthName(month)}: ${formatMoney(income[index])}</title></rect>
      <rect x="${x + 31}" y="${chartBottom - expenseHeight}" width="25" height="${expenseHeight}" rx="3" fill="#e57b64"><title>Pengeluaran ${monthName(month)}: ${formatMoney(expense[index])}</title></rect>
      <text x="${x + groupWidth / 2}" y="198" text-anchor="middle">${escapeHTML(monthShort)}</text>
      <text class="chart-value" x="${x + 12}" y="${Math.max(chartBottom - incomeHeight - 6, 12)}" text-anchor="middle">${income[index] ? escapeHTML(formatInputAmount(income[index])) : ''}</text>
      <text class="chart-value" x="${x + 43}" y="${Math.max(chartBottom - expenseHeight - 6, 12)}" text-anchor="middle">${expense[index] ? escapeHTML(formatInputAmount(expense[index])) : ''}</text>
    </g>`;
  }).join('');
  return `<div class="cashflow-chart"><div class="chart-legend"><span><i class="legend-income"></i>Pemasukan</span><span><i class="legend-expense"></i>Pengeluaran</span></div><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Grafik perbandingan pemasukan dan pengeluaran enam bulan terakhir"><line x1="18" y1="${chartBottom}" x2="${width - 18}" y2="${chartBottom}" stroke="#e4eae6"/>${bars}</svg></div>`;
}

function rentReminderCard(tenant, room, month) {
  const phone = phoneForWhatsApp(tenant.phone);
  const amount = Number(room?.monthly_price) || 0;
  const message = `Halo ${tenant.name}, kami ingin mengingatkan pembayaran sewa kamar ${room?.name || '-'} untuk bulan ${monthName(month)} sebesar ${formatMoney(amount)}. Jika sudah membayar, pesan ini dapat diabaikan. Terima kasih.`;
  return `<article class="rent-row"><div><strong>${escapeHTML(tenant.name)}</strong><span>${escapeHTML(room?.name || 'Kamar belum ditentukan')} · ${formatMoney(amount)}</span></div><span class="rent-status unpaid">Belum Bayar</span><div class="rent-actions"><button class="button button-primary button-small" type="button" data-action="record-rent" data-tenant-id="${tenant.id}">Catat bayar</button>${phone ? `<a class="button button-quiet button-small" href="https://wa.me/${phone}?text=${encodeURIComponent(message)}" target="_blank" rel="noopener noreferrer">Ingatkan WA</a>` : '<span class="form-hint">Nomor WA belum tersedia</span>'}</div></article>`;
}

function rentTracker(month) {
  const tenants = state.tenants.filter((tenant) => isTenantInMonth(tenant, month));
  if (!tenants.length) return '<div class="summary-empty">Belum ada penghuni aktif pada periode ini.</div>';
  return tenants.map((tenant) => {
    const paid = state.transactions.some((item) => item.tenant_id === tenant.id && item.transaction_date?.startsWith(month) && isRentCategory(item));
    const room = getRoom(tenant.room_id);
    if (paid) return `<article class="rent-row"><div><strong>${escapeHTML(tenant.name)}</strong><span>${escapeHTML(room?.name || 'Kamar belum ditentukan')} · ${formatMoney(room?.monthly_price || 0)}</span></div><span class="rent-status paid">Lunas</span></article>`;
    return rentReminderCard(tenant, room, month);
  }).join('');
}

function transactionRows(items, compact = false) {
  if (!items.length) return `<tr><td class="empty-cell" colspan="${compact ? 4 : 6}">Belum ada transaksi untuk ditampilkan.</td></tr>`;
  return items.map((item) => {
    const category = getCategory(item.category_id);
    const tenant = getTenant(item.tenant_id);
    const room = getRoom(item.room_id);
    return `<tr>
      <td>${formatDate(item.transaction_date)}</td>
      <td><span class="table-name">${escapeHTML(item.description || category?.name || resourceLabels[item.type] || 'Transaksi')}</span>${compact ? '' : `<span class="table-sub">${escapeHTML(category?.name || 'Tanpa kategori')}${room ? ` · ${escapeHTML(room.name)}` : ''}${tenant ? ` · ${escapeHTML(tenant.name)}` : ''}</span>`}</td>
      ${compact ? '' : `<td>${escapeHTML(category?.name || '-')}</td><td>${escapeHTML(tenant?.name || '-')}</td>`}
      <td><span class="type-pill ${item.type === 'expense' ? 'expense' : ''}">${item.type === 'expense' ? 'Keluar' : 'Masuk'}</span></td>
      <td class="amount ${item.type}">${item.type === 'expense' ? '−' : '+'}${formatMoney(item.amount)}</td>
      ${compact ? '' : `<td class="actions-cell"><span class="row-actions"><button class="action-button" data-action="edit" data-resource="transactions" data-id="${item.id}" aria-label="Ubah transaksi" title="Ubah">✎</button><button class="action-button delete" data-action="delete" data-resource="transactions" data-id="${item.id}" aria-label="Hapus transaksi" title="Hapus">×</button></span></td>`}
    </tr>`;
  }).join('');
}

function renderDashboard() {
  const month = state.filters.month;
  const monthLabel = monthName(month);
  const income = sumByType('income', month);
  const expense = sumByType('expense', month);
  const recent = [...state.transactions].sort((a, b) => b.transaction_date.localeCompare(a.transaction_date)).slice(0, 5);
  const occupiedRooms = state.rooms.filter((room) => getActiveTenants(room.id).length).length;
  const currentlyActiveTenants = state.tenants.filter((tenant) => tenant.start_date <= todayISO() && (!tenant.end_date || tenant.end_date >= todayISO())).length;
  const potential = state.rooms.reduce((sum, room) => sum + Number(room.monthly_price || 0), 0);
  const realizedRent = state.transactions.filter((item) => item.transaction_date?.startsWith(month) && isRentCategory(item))
    .reduce((sum, item) => sum + Number(item.amount), 0);
  const vacantPotential = state.rooms.filter((room) => !getActiveTenants(room.id)).reduce((sum, room) => sum + Number(room.monthly_price || 0), 0);
  const progress = potential ? Math.min(realizedRent / potential * 100, 100) : 0;
  const expiring = state.tenants.map((tenant) => ({ tenant, status: getTenantStatus(tenant) }))
    .filter(({ status }) => status.className !== 'status-active');
  const categorySpend = state.categories.filter((category) => category.type === 'expense').map((category) => ({
    ...category,
    total: state.transactions.filter((item) => item.type === 'expense' && item.category_id === category.id && item.transaction_date?.startsWith(month)).reduce((sum, item) => sum + Number(item.amount), 0),
  })).filter((category) => category.total > 0).sort((a, b) => b.total - a.total).slice(0, 5);
  const maxSpend = Math.max(...categorySpend.map((item) => item.total), 1);
  const colors = ['#aacd47', '#6b9ea0', '#e57b64', '#7c9b73', '#8ca7b5'];

  const headingActions = `<div class="heading-tools"><label class="sr-only" for="dashboard-month">Periode ringkasan</label><input class="input-control" id="dashboard-month" type="month" value="${escapeHTML(month)}" aria-label="Pilih periode ringkasan"><button class="button button-primary" type="button" data-action="create" data-resource="transactions"><span>+ Tambah transaksi</span></button></div>`;
  const warning = expiring.length ? `<aside class="notice-banner" role="status"><strong>Perhatian masa sewa</strong><span>${expiring.map(({ tenant, status }) => `${escapeHTML(tenant.name)} · ${status.label.toLocaleLowerCase('id')}${tenant.end_date ? ` (${formatDate(tenant.end_date)})` : ''}`).join(' · ')}</span><button class="text-link" type="button" data-view="tenants">Lihat penghuni →</button></aside>` : '';
  return `${viewHeading('Ringkasan keuangan', 'Pantau arus kas kos dalam satu tampilan.', headingActions)}
    ${warning}
    <div class="kpi-grid">
      <article class="kpi-card" style="--wash:#edf5db;--symbol-color:#597634"><div class="kpi-top"><span>Pemasukan bulan ini</span><span class="kpi-symbol" aria-hidden="true">↗</span></div><strong class="kpi-value">${formatMoney(income)}</strong><div class="kpi-note">${escapeHTML(monthLabel)}</div></article>
      <article class="kpi-card" style="--wash:#fbefeb;--symbol-color:#bf6852"><div class="kpi-top"><span>Pengeluaran bulan ini</span><span class="kpi-symbol" aria-hidden="true">↘</span></div><strong class="kpi-value">${formatMoney(expense)}</strong><div class="kpi-note">${escapeHTML(monthLabel)}</div></article>
      <article class="kpi-card" style="--wash:#e7f0ee;--symbol-color:#3e7770"><div class="kpi-top"><span>Saldo bersih bulan ini</span><span class="kpi-symbol" aria-hidden="true">＝</span></div><strong class="kpi-value">${formatMoney(income - expense)}</strong><div class="kpi-note">${occupiedRooms}/${state.rooms.length} kamar terisi · ${currentlyActiveTenants} penghuni aktif</div></article>
    </div>
    ${income - expense === 0 ? `<div class="empty-guidance"><strong>Saldo periode ini masih ${formatMoney(0)}</strong><span>Mulai dengan mencatat pembayaran sewa atau biaya operasional agar ringkasan keuangan terbentuk.</span><button class="button button-primary button-small" type="button" data-action="create" data-resource="transactions">Catat transaksi</button></div>` : ''}
    <div class="dashboard-grid innovation-grid">
      <section class="panel"><div class="panel-heading"><div><h2>Target & realisasi pendapatan</h2><p>Potensi sewa bulanan seluruh kamar · ${escapeHTML(monthLabel)}</p></div></div><div class="target-panel"><div class="target-values"><div><span>Realisasi sewa</span><strong>${formatMoney(realizedRent)}</strong></div><div><span>Potensi bulanan</span><strong>${formatMoney(potential)}</strong></div></div><div class="bar-track target-track"><div class="bar-fill" style="width:${progress}%;--bar-color:#aacd47"></div></div><div class="target-foot"><span>${Math.round(progress)}% tercapai</span><span>Potensi kamar kosong: <strong>${formatMoney(vacantPotential)}</strong></span></div></div></section>
      <section class="panel"><div class="panel-heading"><div><h2>Pelacak tagihan sewa</h2><p>Status pembayaran penghuni · ${escapeHTML(monthLabel)}</p></div></div><div class="rent-list">${rentTracker(month)}</div></section>
    </div>
    <section class="panel chart-panel"><div class="panel-heading"><div><h2>Tren arus kas</h2><p>Perbandingan enam bulan terakhir</p></div></div>${cashflowChart()}</section>
    <div class="dashboard-grid">
      <section class="panel"><div class="panel-heading"><div><h2>Transaksi terbaru</h2><p>Catatan pemasukan dan pengeluaran kos</p></div><button class="text-link" data-action="navigate" data-view="transactions">Lihat semua →</button></div><div class="table-scroll"><table class="recent-table"><thead><tr><th>TANGGAL</th><th>TRANSAKSI</th><th>ARUS</th><th>NILAI</th></tr></thead><tbody>${transactionRows(recent, true)}</tbody></table></div></section>
      <section class="panel"><div class="panel-heading"><div><h2>Pengeluaran per kategori</h2><p>${escapeHTML(monthLabel)}</p></div></div><div class="category-summary">${categorySpend.length ? categorySpend.map((item, index) => `<div class="category-line"><div class="category-meta"><span>${escapeHTML(item.name)}</span><strong>${formatMoney(item.total)}</strong></div><div class="bar-track"><div class="bar-fill" style="width:${Math.max(item.total / maxSpend * 100, 3)}%;--bar-color:${escapeHTML(item.color || colors[index % colors.length])}"></div></div></div>`).join('') : '<div class="summary-empty">Belum ada pengeluaran pada periode ini.</div>'}</div></section>
    </div>`;
}

function rowActions(resource, id) {
  return `<span class="row-actions"><button class="action-button" data-action="edit" data-resource="${resource}" data-id="${id}" aria-label="Ubah data" title="Ubah">✎</button><button class="action-button delete" data-action="delete" data-resource="${resource}" data-id="${id}" aria-label="Hapus data" title="Hapus">×</button></span>`;
}

function renderTransactions() {
  const search = state.filters.search.trim().toLocaleLowerCase('id');
  const month = state.filters.month;
  const filtered = [...state.transactions].filter((item) => {
    const category = getCategory(item.category_id)?.name || '';
    const tenant = getTenant(item.tenant_id)?.name || '';
    const text = `${item.description || ''} ${category} ${tenant} ${item.type}`.toLocaleLowerCase('id');
    return (!month || item.transaction_date?.startsWith(month))
      && (!search || text.includes(search))
      && (!state.filters.flow || item.type === state.filters.flow)
      && (!state.filters.category || item.category_id === state.filters.category);
  }).sort((a, b) => b.transaction_date.localeCompare(a.transaction_date));
  return `${viewHeading('Transaksi', 'Catat pembayaran sewa dan biaya operasional.', headingAction('Transaksi', 'transactions'))}
    <section class="panel data-panel"><div class="panel-heading"><div><h2>Semua transaksi</h2><p>${filtered.length} catatan ditemukan</p></div><div class="toolbar"><input class="input-control search" id="transaction-search" type="search" placeholder="Cari transaksi..." value="${escapeHTML(state.filters.search)}" aria-label="Cari transaksi"><select class="input-control" id="transaction-flow" aria-label="Filter arus"><option value="">Semua arus</option><option value="income" ${state.filters.flow === 'income' ? 'selected' : ''}>Masuk</option><option value="expense" ${state.filters.flow === 'expense' ? 'selected' : ''}>Keluar</option></select><select class="input-control" id="transaction-category" aria-label="Filter kategori"><option value="">Semua kategori</option>${state.categories.map((category) => `<option value="${category.id}" ${category.id === state.filters.category ? 'selected' : ''}>${escapeHTML(category.name)}</option>`).join('')}</select><input class="input-control" id="transaction-month" type="month" value="${escapeHTML(month)}" aria-label="Filter bulan"></div></div>
    <div class="table-scroll"><table class="data-table"><thead><tr><th>TANGGAL</th><th>KETERANGAN</th><th>KATEGORI</th><th>KAMAR</th><th>PENGHUNI</th><th>ARUS</th><th>NILAI</th><th>BUKTI</th><th></th></tr></thead><tbody>${filtered.length ? filtered.map((item) => {
      const category = getCategory(item.category_id);
      const tenant = getTenant(item.tenant_id);
      const room = getRoom(item.room_id);
      return `<tr><td>${formatDate(item.transaction_date)}</td><td><span class="table-name">${escapeHTML(item.description || '-')}</span></td><td>${escapeHTML(category?.name || '-')}</td><td>${escapeHTML(room?.name || '-')}</td><td>${escapeHTML(tenant?.name || '-')}</td><td><span class="type-pill ${item.type === 'expense' ? 'expense' : ''}">${item.type === 'expense' ? 'Keluar' : 'Masuk'}</span></td><td class="amount ${item.type}">${item.type === 'expense' ? '−' : '+'}${formatMoney(item.amount)}</td><td>${item.type === 'income' ? `<button class="text-link" type="button" data-action="receipt" data-id="${item.id}">Kuitansi</button>` : '—'}</td><td class="actions-cell">${rowActions('transactions', item.id)}</td></tr>`;
    }).join('') : '<tr><td class="empty-cell" colspan="9">Tidak ada transaksi yang cocok.</td></tr>'}</tbody></table></div><div class="table-foot">Nilai ditampilkan dalam Rupiah (IDR)</div></section>`;
}

function renderRooms() {
  const rows = [...state.rooms].sort((a, b) => a.name.localeCompare(b.name, 'id'));
  return `${viewHeading('Kamar', 'Kelola kamar dan harga sewa per bulan.', headingAction('Kamar', 'rooms'))}
    <section class="panel data-panel"><div class="panel-heading"><div><h2>Daftar kamar</h2><p>${rows.length} kamar terdaftar</p></div></div><div class="table-scroll"><table class="data-table"><thead><tr><th>NAMA KAMAR</th><th>HARGA SEWA / BULAN</th><th>STATUS PENGHUNI</th><th>CATATAN</th><th></th></tr></thead><tbody>${rows.length ? rows.map((room) => {
      const occupants = getActiveTenants(room.id);
      return `<tr><td class="table-name">${escapeHTML(room.name)}</td><td class="amount">${formatMoney(room.monthly_price)}</td><td><span class="occupancy-pill ${occupants.length ? 'occupied' : 'vacant'}">${occupants.length ? 'Terisi' : 'Kosong'}</span>${occupants.map((tenant) => `<span class="table-sub occupant-name">${escapeHTML(tenant.name)}</span>`).join('')}</td><td>${escapeHTML(room.description || '-')}</td><td class="actions-cell">${rowActions('rooms', room.id)}</td></tr>`;
    }).join('') : '<tr><td class="empty-cell" colspan="5">Belum ada kamar. Tambahkan data kamar pertama.</td></tr>'}</tbody></table></div></section>`;
}

function renderTenants() {
  const search = state.filters.tenantSearch.trim().toLocaleLowerCase('id');
  const rows = [...state.tenants].filter((tenant) => `${tenant.name} ${tenant.phone || ''} ${getRoom(tenant.room_id)?.name || ''}`.toLocaleLowerCase('id').includes(search)).sort((a, b) => a.name.localeCompare(b.name, 'id'));
  return `${viewHeading('Penghuni', 'Simpan informasi penyewa dan masa tinggal.', headingAction('Penghuni', 'tenants'))}
    <section class="panel data-panel"><div class="panel-heading"><div><h2>Daftar penghuni</h2><p>${rows.length} penghuni ditemukan</p></div><input class="input-control search" id="tenant-search" type="search" placeholder="Cari nama, telepon, atau kamar..." value="${escapeHTML(state.filters.tenantSearch)}" aria-label="Cari penghuni"></div><div class="table-scroll"><table class="data-table"><thead><tr><th>NAMA</th><th>TELEPON</th><th>KAMAR</th><th>MULAI SEWA</th><th>AKHIR SEWA</th><th>STATUS</th><th></th></tr></thead><tbody>${rows.length ? rows.map((tenant) => {
      const status = getTenantStatus(tenant);
      const whatsapp = phoneForWhatsApp(tenant.phone);
      return `<tr><td class="table-name">${escapeHTML(tenant.name)}</td><td>${whatsapp ? `<a class="phone-link" href="https://wa.me/${whatsapp}" target="_blank" rel="noopener noreferrer" aria-label="Hubungi ${escapeHTML(tenant.name)} melalui WhatsApp">${escapeHTML(tenant.phone)}</a>` : '-'}</td><td>${escapeHTML(getRoom(tenant.room_id)?.name || 'Belum ditentukan')}</td><td>${formatDate(tenant.start_date)}</td><td>${formatDate(tenant.end_date)}</td><td><span class="tenant-status ${status.className}">${status.label}</span></td><td class="actions-cell">${rowActions('tenants', tenant.id)}</td></tr>`;
    }).join('') : '<tr><td class="empty-cell" colspan="7">Belum ada penghuni yang cocok. Tambahkan data penghuni pertama.</td></tr>'}</tbody></table></div></section>`;
}

function renderCategories() {
  const month = state.filters.month;
  const monthLabel = monthName(month);
  const rows = [...state.categories].map((category) => ({
    ...category,
    spending: state.transactions.filter((item) => item.category_id === category.id && item.type === 'expense' && item.transaction_date?.startsWith(month))
      .reduce((sum, item) => sum + Number(item.amount), 0),
    count: state.transactions.filter((item) => item.category_id === category.id && item.transaction_date?.startsWith(month)).length,
  })).sort((a, b) => b.spending - a.spending || a.name.localeCompare(b.name, 'id'));
  const totalSpending = rows.reduce((sum, category) => sum + category.spending, 0);
  return `${viewHeading('Operasional', 'Kelola kategori kos dan pantau pengeluaran setiap bulan.', headingAction('Kategori operasional', 'categories'))}
    <section class="panel data-panel"><div class="panel-heading"><div><h2>Ringkasan operasional</h2><p>${rows.length} kategori · total pengeluaran ${escapeHTML(monthLabel)}: <strong>${formatMoney(totalSpending)}</strong></p></div><label class="eyebrow period-control" for="operations-month">PERIODE <input class="input-control" id="operations-month" type="month" value="${escapeHTML(month)}" aria-label="Pilih periode operasional"></label></div><div class="table-scroll"><table class="data-table"><thead><tr><th>NAMA OPERASIONAL</th><th>JENIS</th><th>TRANSAKSI</th><th>TOTAL PENGELUARAN BULAN INI</th><th></th></tr></thead><tbody>${rows.length ? rows.map((category) => {
      return `<tr><td class="table-name"><span class="color-dot" style="background:${escapeHTML(category.color || '#aacd47')}"></span>${escapeHTML(category.name)}</td><td><span class="type-pill ${category.type === 'expense' ? 'expense' : ''}">${category.type === 'expense' ? 'Pengeluaran' : 'Pemasukan'}</span></td><td>${category.count} transaksi</td><td class="amount ${category.spending ? 'expense' : ''}">${category.type === 'expense' ? formatMoney(category.spending) : '—'}</td><td class="actions-cell">${category.owner_id ? rowActions('categories', category.id) : '<span class="built-in-label">Bawaan</span>'}</td></tr>`;
    }).join('') : '<tr><td class="empty-cell" colspan="5">Belum ada kategori operasional.</td></tr>'}</tbody></table></div><div class="table-foot">Total per kategori mengikuti periode yang dipilih.</div></section>`;
}

function renderReport() {
  const month = state.filters.month;
  const monthLabel = monthName(month);
  const entries = state.transactions.filter((item) => item.transaction_date?.startsWith(month))
    .sort((a, b) => b.transaction_date.localeCompare(a.transaction_date) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  const income = entries.filter((item) => item.type === 'income').reduce((sum, item) => sum + Number(item.amount), 0);
  const expense = entries.filter((item) => item.type === 'expense').reduce((sum, item) => sum + Number(item.amount), 0);
  const categoryTotals = state.categories.map((category) => ({
    ...category,
    total: entries.filter((item) => item.category_id === category.id).reduce((sum, item) => sum + Number(item.amount), 0),
  })).filter((category) => category.total > 0).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'id'));
  const categorizedTotal = categoryTotals.reduce((sum, category) => sum + category.total, 0);
  return `${viewHeading('Laporan keuangan', 'Rekap arus kas kos berdasarkan periode.', '<div class="heading-tools"><button class="button button-quiet" type="button" data-action="export-csv">Ekspor CSV</button><button class="button button-primary print-button" type="button" data-action="print">Cetak laporan <span aria-hidden="true">✓</span></button></div>')}
    <div class="report-controls"><label class="eyebrow" for="report-month">PERIODE LAPORAN</label><input class="input-control" id="report-month" type="month" value="${escapeHTML(month)}" aria-label="Pilih periode laporan"><div class="report-period-print"><span>Periode laporan</span><strong>${escapeHTML(monthLabel)}</strong></div></div>
    <div class="kpi-grid report-kpis"><article class="kpi-card" style="--wash:#edf5db;--symbol-color:#597634"><div class="kpi-top"><span>Total pemasukan</span><span class="kpi-symbol">↗</span></div><strong class="kpi-value">${formatMoney(income)}</strong></article><article class="kpi-card" style="--wash:#fbefeb;--symbol-color:#bf6852"><div class="kpi-top"><span>Total pengeluaran</span><span class="kpi-symbol">↘</span></div><strong class="kpi-value">${formatMoney(expense)}</strong></article><article class="kpi-card" style="--wash:#e7f0ee;--symbol-color:#3e7770"><div class="kpi-top"><span>Saldo bersih</span><span class="kpi-symbol">＝</span></div><strong class="kpi-value">${formatMoney(income - expense)}</strong></article></div>
    <section class="panel chart-panel report-chart"><div class="panel-heading"><div><h2>Tren arus kas</h2><p>Perbandingan enam bulan terakhir</p></div></div>${cashflowChart()}</section>
    <section class="panel data-panel category-recap"><div class="panel-heading"><div><h2>Rekap per kategori</h2><p>Total transaksi dan proporsi dari ${formatMoney(categorizedTotal)} pada ${escapeHTML(monthLabel)}</p></div></div><div class="category-summary">${categoryTotals.length ? categoryTotals.map((category) => `<div class="category-line"><div class="category-meta"><span><i class="color-dot" style="background:${escapeHTML(category.color || '#aacd47')}"></i>${escapeHTML(category.name)} <small>${category.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}</small></span><strong>${formatMoney(category.total)} · ${categorizedTotal ? Math.round(category.total / categorizedTotal * 100) : 0}%</strong></div><div class="bar-track"><div class="bar-fill" style="width:${categorizedTotal ? category.total / categorizedTotal * 100 : 0}%;--bar-color:${escapeHTML(category.color || '#aacd47')}"></div></div></div>`).join('') : '<div class="summary-empty">Belum ada transaksi berkategori pada periode ini.</div>'}</div></section>
    <section class="panel data-panel report-table-panel"><div class="panel-heading"><div><h2>Rincian transaksi</h2><p>${entries.length} transaksi · ${escapeHTML(monthLabel)}</p></div></div><div class="table-scroll"><table class="data-table"><thead><tr><th>TANGGAL</th><th>KETERANGAN</th><th>KATEGORI</th><th>KAMAR</th><th>PENGHUNI</th><th>ARUS</th><th>NILAI</th></tr></thead><tbody>${entries.length ? entries.map((item) => `<tr><td>${formatDate(item.transaction_date)}</td><td><span class="table-name">${escapeHTML(item.description || '-')}</span></td><td>${escapeHTML(getCategory(item.category_id)?.name || '-')}</td><td>${escapeHTML(getRoom(item.room_id)?.name || '-')}</td><td>${escapeHTML(getTenant(item.tenant_id)?.name || '-')}</td><td><span class="type-pill ${item.type === 'expense' ? 'expense' : ''}">${item.type === 'expense' ? 'Keluar' : 'Masuk'}</span></td><td class="amount ${item.type}">${item.type === 'expense' ? '−' : '+'}${formatMoney(item.amount)}</td></tr>`).join('') : '<tr><td class="empty-cell" colspan="7">Tidak ada transaksi pada periode ini.</td></tr>'}</tbody></table></div><div class="table-foot">SakuKos · Nilai dalam Rupiah (IDR)</div></section>`;
}

function render() {
  const renderers = { dashboard: renderDashboard, transactions: renderTransactions, rooms: renderRooms, tenants: renderTenants, categories: renderCategories, reports: renderReport };
  const labels = { dashboard: 'Ringkasan', transactions: 'Transaksi', rooms: 'Kamar', tenants: 'Penghuni', categories: 'Operasional', reports: 'Laporan' };
  document.querySelector('#page-crumb').textContent = labels[state.view];
  document.querySelectorAll('.nav-item[data-view]').forEach((button) => {
    const active = button.dataset.view === state.view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  page.innerHTML = renderers[state.view]();
}

function selectOptions(items, selected, emptyLabel, labelKey = 'name') {
  return `<option value="">${emptyLabel}</option>${items.map((item) => `<option value="${item.id}" ${item.id === selected ? 'selected' : ''}>${escapeHTML(item[labelKey])}</option>`).join('')}`;
}

function fieldMarkup({ name, label, value = '', type = 'text', inputMode, options, full = false, required = false, placeholder = '', hint = '', min, step }) {
  const className = `field${full ? ' full' : ''}`;
  let control;
  if (options) control = `<select id="field-${name}" name="${name}" ${required ? 'required' : ''}>${options}</select>`;
  else if (type === 'textarea') control = `<textarea id="field-${name}" name="${name}" placeholder="${escapeHTML(placeholder)}" ${required ? 'required' : ''}>${escapeHTML(value)}</textarea>`;
  else control = `<input id="field-${name}" name="${name}" type="${type}" value="${escapeHTML(value)}" placeholder="${escapeHTML(placeholder)}" ${inputMode ? `inputmode="${inputMode}"` : ''} ${required ? 'required' : ''}${min !== undefined ? ` min="${min}"` : ''}${step ? ` step="${step}"` : ''}>`;
  const presets = name === 'color' ? `<div class="color-presets" aria-label="Warna preset">${['#aacd47', '#6b9ea0', '#e57b64', '#7c9b73', '#d8aa53'].map((color) => `<button type="button" class="color-swatch" data-color="${color}" style="--swatch:${color}" aria-label="Pilih warna ${color}" title="${color}"></button>`).join('')}</div>` : '';
  return `<div class="${className}"><label for="field-${name}">${label}${required ? ' *' : ''}</label>${control}${presets}${hint ? `<span class="form-hint">${hint}</span>` : ''}</div>`;
}

function fieldsFor(resource, record = {}) {
  const today = todayISO();
  if (resource === 'rooms') return [
    fieldText('name', record.name, { label: 'Nama kamar', required: true, placeholder: 'Contoh: Kamar A-01' }),
    fieldText('monthly_price', formatInputAmount(record.monthly_price), { label: 'Harga sewa per bulan (Rp)', type: 'text', inputMode: 'decimal', required: true, placeholder: 'Contoh: 1.000.000' }),
    fieldText('description', record.description, { label: 'Catatan', type: 'textarea', full: true, placeholder: 'Informasi tambahan (opsional)' }),
  ];
  if (resource === 'tenants') return [
    fieldText('name', record.name, { label: 'Nama lengkap', required: true }),
    fieldText('phone', record.phone, { label: 'Nomor telepon', type: 'tel', placeholder: '08xxxxxxxxxx' }),
    fieldText('room_id', record.room_id, { label: 'Kamar', full: true, options: roomOptions(record.room_id, true) }),
    fieldText('start_date', record.start_date || today, { label: 'Mulai sewa', type: 'date', required: true }),
    fieldText('end_date', record.end_date, { label: 'Akhir sewa', type: 'date' }),
  ];
  if (resource === 'categories') return [
    fieldText('name', record.name, { label: 'Nama kategori', required: true, placeholder: 'Contoh: Listrik' }),
    fieldText('type', record.type || 'expense', { label: 'Jenis arus', required: true, options: `<option value="income" ${record.type === 'income' ? 'selected' : ''}>Pemasukan</option><option value="expense" ${record.type !== 'income' ? 'selected' : ''}>Pengeluaran</option>` }),
    fieldText('color', record.color || '#aacd47', { label: 'Warna kategori', type: 'color' }),
  ];
  const preset = state.formPreset || {};
  const values = { ...preset, ...record };
  const type = values.type || 'income';
  const availableCategories = state.categories.filter((category) => category.type === type);
  return [
    fieldText('type', type, { label: 'Jenis arus', required: true, options: `<option value="income" ${type === 'income' ? 'selected' : ''}>Pemasukan</option><option value="expense" ${type === 'expense' ? 'selected' : ''}>Pengeluaran</option>` }),
    fieldText('room_id', values.room_id, { label: 'Kamar sewa', options: roomOptions(values.room_id), hint: type === 'income' ? 'Pilih kamar untuk mengisi harga sewa otomatis.' : 'Pilih kamar terkait (opsional).' }),
    fieldText('amount', formatInputAmount(values.amount), { label: 'Jumlah (Rp)', type: 'text', inputMode: 'numeric', required: true, placeholder: 'Contoh: 1.000.000' }),
    fieldText('transaction_date', values.transaction_date || today, { label: 'Tanggal transaksi', type: 'date', required: true }),
    fieldText('category_id', values.category_id, { label: 'Operasional / kategori', required: true, options: selectOptions(availableCategories, values.category_id, 'Pilih kategori') }),
    fieldText('tenant_id', values.tenant_id, { label: 'Penghuni terkait', options: selectOptions(state.tenants, values.tenant_id, 'Tidak terkait penghuni') }),
    fieldText('description', values.description, { label: 'Keterangan', type: 'textarea', full: true, placeholder: 'Contoh: Pembayaran sewa bulan ini', required: true }),
  ];
}

function roomOptions(selected = '', showOccupancy = false) {
  return `<option value="">Pilih kamar${showOccupancy ? ' (opsional)' : ''}</option>${state.rooms.map((room) => {
    const occupant = getActiveTenants(room.id)[0];
    const label = `${room.name} · ${formatMoney(room.monthly_price)}${showOccupancy && occupant ? ` · Terisi: ${occupant.name}` : showOccupancy ? ' · Kosong' : ''}`;
    return `<option value="${room.id}" ${room.id === selected ? 'selected' : ''}>${escapeHTML(label)}</option>`;
  }).join('')}`;
}

function updateRoomFieldVisibility(type) {
  const roomField = formFields.querySelector('[name="room_id"]')?.closest('.field');
  if (!roomField) return;
  roomField.hidden = false;
  const hint = roomField.querySelector('.form-hint');
  if (hint) hint.textContent = type === 'income'
    ? 'Pilih kamar untuk mengisi harga sewa otomatis.'
    : 'Opsional untuk biaya yang terkait dengan kamar.';
}

function openEditor(resource, record = null) {
  state.editing = { resource, id: record?.id || null };
  const label = resourceLabels[resource];
  document.querySelector('#dialog-eyebrow').textContent = `DATA ${label.toUpperCase()}`;
  document.querySelector('#dialog-title').textContent = `${record ? 'Ubah' : 'Tambah'} ${label.toLowerCase()}`;
  document.querySelector('#form-error').textContent = '';
  document.querySelector('#record-form button[type="submit"] span:first-child').textContent = record ? 'Simpan perubahan' : 'Simpan data';
  formFields.innerHTML = fieldsFor(resource, record || {}).map(fieldMarkup).join('');
  if (resource === 'categories') document.querySelector('#field-type').value = record?.type || 'expense';
  if (resource === 'transactions') {
    updateRoomFieldVisibility(record?.type || state.formPreset?.type || 'income');
    updateTransactionCategoryOptions(record?.type || state.formPreset?.type || 'income');
  }
  state.formPreset = null;
  document.querySelector('#record-form button[type="submit"]').disabled = false;
  state.saving = false;
  dialog.showModal();
  formFields.querySelector('input, select, textarea')?.focus();
}

function closeEditor() {
  if (state.saving) return;
  dialog.close();
  state.editing = null;
  state.formPreset = null;
  recordForm.reset();
}

function navigate(view) {
  if (!['dashboard', 'transactions', 'rooms', 'tenants', 'categories', 'reports'].includes(view)) return;
  state.view = view;
  render();
}

document.body.addEventListener('click', async (event) => {
  const control = event.target.closest('[data-action], [data-view], [data-color]');
  const sidebar = document.querySelector('.sidebar');
  if (!control) {
    if (sidebar.classList.contains('drawer-open') && !event.target.closest('.sidebar')) {
      sidebar.classList.remove('drawer-open');
      document.querySelector('.menu-toggle').setAttribute('aria-expanded', 'false');
    }
    if (!event.target.closest('.user-menu')) {
      document.querySelector('#user-dropdown').hidden = true;
      document.querySelector('#user-avatar').setAttribute('aria-expanded', 'false');
    }
    return;
  }
  if (control.dataset.color) {
    const colorInput = formFields.querySelector('[name="color"]');
    if (colorInput) colorInput.value = control.dataset.color;
    return;
  }
  if (control.dataset.view) {
    navigate(control.dataset.view);
    sidebar.classList.remove('drawer-open');
    document.querySelector('.menu-toggle').setAttribute('aria-expanded', 'false');
    return;
  }
  const { action, resource, id, view } = control.dataset;
  if (action === 'toggle-menu') {
    const open = sidebar.classList.toggle('drawer-open');
    control.setAttribute('aria-expanded', String(open));
  }
  if (action === 'close-menu') {
    sidebar.classList.remove('drawer-open');
    document.querySelector('.menu-toggle').setAttribute('aria-expanded', 'false');
  }
  if (action === 'toggle-user-menu') {
    const menu = document.querySelector('#user-dropdown');
    menu.hidden = !menu.hidden;
    control.setAttribute('aria-expanded', String(!menu.hidden));
  }
  if (action === 'close-dialog') closeEditor();
  if (action === 'navigate') navigate(view);
  if (action === 'reload') loadData();
  if (action === 'logout') signOut();
  if (action === 'print') window.print();
  if (action === 'create') { state.formPreset = null; openEditor(resource); }
  if (action === 'record-rent') {
    const tenant = getTenant(control.dataset.tenantId);
    if (tenant) {
      const room = getRoom(tenant.room_id);
      const category = state.categories.find((item) => item.type === 'income' && item.name.toLocaleLowerCase('id').includes('sewa'));
      state.formPreset = {
        type: 'income', tenant_id: tenant.id, room_id: tenant.room_id, amount: room?.monthly_price || '',
        category_id: category?.id || '', description: `Pembayaran Sewa ${tenant.name} Bulan ${monthName(state.filters.month)}`,
      };
      openEditor('transactions');
    }
  }
  if (action === 'receipt') {
    const transaction = state.transactions.find((item) => item.id === id);
    if (transaction) openReceipt(transaction);
  }
  if (action === 'export-csv') exportReportCSV();
  if (action === 'edit') {
    const record = state[resource].find((item) => item.id === id);
    if (record) openEditor(resource, record);
  }
  if (action === 'delete') {
    const record = state[resource].find((item) => item.id === id);
    const name = record?.name || record?.description || 'data ini';
    if (!window.confirm(`Hapus ${resourceLabels[resource].toLowerCase()} "${name}"?`)) return;
    try {
      await api(resource, 'DELETE', id);
      await loadData();
      showToast(`${resourceLabels[resource]} berhasil dihapus.`);
    } catch (error) { setSyncStatus('error'); showToast(error.message); }
  }
});

function updateTransactionCategoryOptions(type, selected = formFields.querySelector('[name="category_id"]')?.value || '') {
  const categorySelect = formFields.querySelector('[name="category_id"]');
  if (!categorySelect) return;
  const filtered = state.categories.filter((category) => category.type === type);
  categorySelect.innerHTML = selectOptions(filtered, selected, 'Pilih kategori');
  if (![...categorySelect.options].some((option) => option.value === selected)) categorySelect.value = '';
}

formFields.addEventListener('input', (event) => {
  if (!['amount', 'monthly_price'].includes(event.target.name)) return;
  const digits = event.target.value.replace(/\D/g, '');
  event.target.value = digits ? new Intl.NumberFormat('id-ID').format(Number(digits)) : '';
});

recordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!state.editing || state.saving) return;
  const { resource, id } = state.editing;
  const payload = Object.fromEntries(new FormData(recordForm).entries());
  const formError = document.querySelector('#form-error');
  formError.textContent = '';
  if (resource === 'rooms' && state.rooms.some((room) => room.name.trim().toLocaleLowerCase('id') === String(payload.name || '').trim().toLocaleLowerCase('id') && room.id !== id)) {
    formError.textContent = 'Nama kamar sudah digunakan. Gunakan nama yang berbeda.';
    return;
  }
  if (resource === 'tenants' && payload.end_date && payload.end_date < payload.start_date) {
    formError.textContent = 'Akhir sewa tidak boleh lebih awal dari mulai sewa.';
    return;
  }
  if (resource === 'transactions' && !payload.category_id) {
    formError.textContent = 'Kategori wajib dipilih.';
    return;
  }
  for (const key of ['monthly_price', 'amount']) {
    if (payload[key] === undefined) continue;
    const amount = cleanAmount(payload[key]);
    const minimum = key === 'amount' ? 1 : 0;
    if (!Number.isFinite(amount) || amount < minimum) {
      formError.textContent = 'Masukkan nominal yang valid, misalnya 1.000.000.';
      return;
    }
    payload[key] = amount;
  }
  for (const key of ['room_id', 'tenant_id', 'category_id', 'end_date']) if (payload[key] === '') payload[key] = null;
  const submitButton = recordForm.querySelector('button[type="submit"]');
  const submitLabel = submitButton.querySelector('span:first-child');
  state.saving = true;
  submitButton.disabled = true;
  submitLabel.textContent = 'Menyimpan...';
  try {
    await api(resource, id ? 'PATCH' : 'POST', id, payload);
    const refreshed = await loadData();
    dialog.close();
    state.editing = null;
    showToast(refreshed ? `${resourceLabels[resource]} berhasil ${id ? 'diperbarui' : 'ditambahkan'}.` : 'Data tersimpan, tetapi tampilan belum berhasil diperbarui.');
  } catch (error) {
    formError.textContent = error.message;
    setSyncStatus('error');
  } finally {
    state.saving = false;
    submitButton.disabled = false;
    submitLabel.textContent = id ? 'Simpan perubahan' : 'Simpan data';
  }
});

authScreen.addEventListener('submit', async (event) => {
  if (event.target.id !== 'auth-form') return;
  event.preventDefault();
  const submitButton = event.target.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  submitButton.textContent = 'Memeriksa akun...';
  const formData = new FormData(event.target);
  try {
    await signIn(formData.get('email'), formData.get('password'));
  } catch (error) {
    showAuthScreen(error.message);
  }
});

function openReceipt(transaction) {
  const tenant = getTenant(transaction.tenant_id);
  const room = getRoom(transaction.room_id);
  const receiptDialog = document.querySelector('#receipt-dialog');
  const message = `KUITANSI PEMBAYARAN - SAKUKOS\nTanggal: ${formatDate(transaction.transaction_date)}\nPenghuni: ${tenant?.name || '-'}\nKamar: ${room?.name || '-'}\nNominal: ${formatMoney(transaction.amount)}\nKeterangan: ${transaction.description || '-'}`;
  receiptDialog.innerHTML = `<div class="receipt-card"><div class="receipt-head"><span class="brand-mark">${houseLogo}</span><button class="icon-button" type="button" data-action="close-receipt" aria-label="Tutup kuitansi">×</button></div><span class="eyebrow">BUKTI PEMBAYARAN</span><h2 id="receipt-title">Kuitansi</h2><strong class="receipt-paid">LUNAS</strong><dl><div><dt>Nama kos</dt><dd>SakuKos</dd></div><div><dt>Tanggal</dt><dd>${formatDate(transaction.transaction_date)}</dd></div><div><dt>Penghuni</dt><dd>${escapeHTML(tenant?.name || '-')}</dd></div><div><dt>Kamar</dt><dd>${escapeHTML(room?.name || '-')}</dd></div><div class="receipt-amount"><dt>Nominal</dt><dd>${formatMoney(transaction.amount)}</dd></div><div class="receipt-description"><dt>Keterangan</dt><dd>${escapeHTML(transaction.description || '-')}</dd></div></dl><div class="receipt-actions"><button class="button button-quiet" type="button" data-action="receipt-copy" data-message="${escapeHTML(message)}">Salin teks WA</button><button class="button button-primary" type="button" data-action="receipt-print">Cetak / Simpan PDF</button></div></div>`;
  receiptDialog.showModal();
}

function exportReportCSV() {
  const month = state.filters.month;
  const rows = state.transactions.filter((item) => item.transaction_date?.startsWith(month))
    .sort((a, b) => b.transaction_date.localeCompare(a.transaction_date));
  const quote = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const csv = [
    ['Tanggal', 'Keterangan', 'Kategori', 'Kamar', 'Penghuni', 'Arus', 'Nominal (IDR)'],
    ...rows.map((item) => [item.transaction_date, item.description, getCategory(item.category_id)?.name || '', getRoom(item.room_id)?.name || '', getTenant(item.tenant_id)?.name || '', item.type === 'income' ? 'Pemasukan' : 'Pengeluaran', item.amount]),
  ].map((row) => row.map(quote).join(';')).join('\r\n');
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `sakukos-${month}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

document.querySelector('#receipt-dialog').addEventListener('click', async (event) => {
  const control = event.target.closest('[data-action]');
  if (!control) {
    if (event.target === event.currentTarget) event.currentTarget.close();
    return;
  }
  if (control.dataset.action === 'close-receipt') event.currentTarget.close();
  if (control.dataset.action === 'receipt-print') {
    document.body.classList.add('receipt-print');
    window.print();
    document.body.classList.remove('receipt-print');
  }
  if (control.dataset.action === 'receipt-copy') {
    try {
      await navigator.clipboard.writeText(control.dataset.message);
      showToast('Teks kuitansi disalin.');
    } catch (error) {
      showToast(`Tidak dapat menyalin teks kuitansi: ${error.message}`);
    }
  }
});

formFields.addEventListener('change', (event) => {
  if (event.target.name !== 'type' || state.editing?.resource !== 'transactions') return;
  updateRoomFieldVisibility(event.target.value);
  updateTransactionCategoryOptions(event.target.value);
});

formFields.addEventListener('change', (event) => {
  if (state.editing?.resource !== 'transactions') return;
  const category = getCategory(formFields.querySelector('[name="category_id"]')?.value);
  if (event.target.name === 'tenant_id') {
    const tenant = getTenant(event.target.value);
    const roomInput = formFields.querySelector('[name="room_id"]');
    if (tenant && roomInput) {
      roomInput.value = tenant.room_id || '';
      const room = getRoom(tenant.room_id);
      if (category?.name.toLocaleLowerCase('id').includes('sewa') && room) formFields.querySelector('[name="amount"]').value = formatInputAmount(room.monthly_price);
    }
  }
  if (event.target.name === 'room_id') {
    const room = getRoom(event.target.value);
    const tenantSelect = formFields.querySelector('[name="tenant_id"]');
    if (room && document.querySelector('#field-type').value === 'income') {
      if (category?.name.toLocaleLowerCase('id').includes('sewa')) formFields.querySelector('[name="amount"]').value = formatInputAmount(room.monthly_price);
      if (tenantSelect) {
        const activeTenant = getActiveTenants(room.id)[0];
        tenantSelect.value = activeTenant?.id || '';
      }
    } else if (!room && tenantSelect) {
      tenantSelect.value = '';
    }
  }
  if (event.target.name === 'category_id' && category?.name.toLocaleLowerCase('id').includes('sewa')) {
    const room = getRoom(formFields.querySelector('[name="room_id"]')?.value);
    if (room) formFields.querySelector('[name="amount"]').value = formatInputAmount(room.monthly_price);
  }
});

page.addEventListener('input', (event) => {
  if (event.target.id === 'transaction-search' || event.target.id === 'tenant-search') {
    const isTenantSearch = event.target.id === 'tenant-search';
    if (isTenantSearch) state.filters.tenantSearch = event.target.value;
    else state.filters.search = event.target.value;
    const cursor = event.target.selectionStart;
    page.innerHTML = isTenantSearch ? renderTenants() : renderTransactions();
    const search = document.querySelector(isTenantSearch ? '#tenant-search' : '#transaction-search');
    search.focus();
    search.setSelectionRange(cursor, cursor);
  }
});

page.addEventListener('change', (event) => {
  if (event.target.id === 'transaction-flow') {
    state.filters.flow = event.target.value;
    render();
  }
  if (event.target.id === 'transaction-category') {
    state.filters.category = event.target.value;
    render();
  }
  if (event.target.id === 'transaction-month') {
    state.filters.month = event.target.value;
    render();
  }
  if (event.target.id === 'tenant-search') {
    state.filters.tenantSearch = event.target.value;
    render();
  }
  if (event.target.id === 'dashboard-month') {
    state.filters.month = event.target.value || new Date().toISOString().slice(0, 7);
    render();
  }
  if (event.target.id === 'operations-month' || event.target.id === 'report-month') {
    state.filters.month = event.target.value || new Date().toISOString().slice(0, 7);
    render();
  }
});

dialog.addEventListener('click', (event) => {
  if (event.target === dialog) closeEditor();
});
dialog.addEventListener('cancel', (event) => {
  if (state.saving) event.preventDefault();
});

async function startApp() {
  setToday();
  if (!isSupabaseConfigured()) {
    showAuthScreen();
    return;
  }
  const session = await getActiveSession();
  if (!session) {
    showAuthScreen();
    return;
  }
  const emailName = session.user?.email || 'Admin';
  document.querySelector('#user-avatar').textContent = emailName.slice(0, 2).toUpperCase();
  document.querySelector('#user-email').textContent = emailName;
  authScreen.hidden = true;
  appShell.hidden = false;
  await loadData();
}

startApp();
