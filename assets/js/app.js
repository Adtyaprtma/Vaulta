/* =============================================================
   APP.JS — Dashboard logic: navigasi, form, riwayat, ekspor
   ============================================================= */

(function () {
  'use strict';

  const CATEGORIES = {
    Pemasukan:   ['Gaji', 'Investasi', 'Bonus', 'Freelance', 'Transfer'],
    Pengeluaran: ['Makanan', 'Transport', 'Belanja', 'Tagihan', 'Hiburan', 'Kesehatan'],
  };

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);

  const form = $('#financeForm');
  const inputTanggal = $('#tanggal');
  const inputKategori = $('#kategori');
  const inputJumlah = $('#jumlah');
  const inputKeterangan = $('#keterangan');
  const btnSubmit = $('#btnSubmit');
  const btnText = $('#btnText');
  const pills = $('#categoryPills');
  const searchInput = $('#searchInput');

  const SKELETON = `<li class="history-item" aria-hidden="true">
    <span class="skeleton" style="width:34px;height:34px"></span>
    <div><span class="skeleton sk-line" style="width:40%"></span><span class="skeleton sk-line" style="width:65%"></span></div>
    <span class="skeleton sk-line" style="width:84px"></span></li>`;

  let currentJenis = 'Pemasukan';
  let isSubmitting = false;
  let entries = [];
  let filter = 'all';
  let today = '';
  let lastTotalSaldo = null;
  let balanceHidden = localStorage.getItem('vaulta_hide_balance') === '1';
  let mCategoryChart = null;
  let mCompareChart = null;

  /* ── Init ── */
  function init() {
    const d = new Date();
    today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    inputTanggal.value = today;
    $('#dateChip').textContent = `${today.split('-').reverse().join('/')} · Sesi Aktif`;

    $$('.nav-item[data-page]').forEach((b) => b.addEventListener('click', () => navigateTo(b.dataset.page)));
    $$('.js-new').forEach((b) => b.addEventListener('click', newEntry));
    $$('.js-history').forEach((b) => b.addEventListener('click', () => navigateTo('history')));
    $('#btnCloseEntry').addEventListener('click', entryModal.close);
    $('#mBackEntry')?.addEventListener('click', entryModal.close);
    $('#mHomeAvatarBtn')?.addEventListener('click', () => navigateTo('profile'));
    const openProfileModal = (e) => { $('#profileName').value = localStorage.getItem('vaulta_user') || ''; profileModal.open(e.currentTarget); };
    $('#btnProfile').addEventListener('click', openProfileModal);
    $('#mEditProfileBtn')?.addEventListener('click', openProfileModal);
    $('#mSettingEditProfile')?.addEventListener('click', openProfileModal);
    $('#btnCloseProfile').addEventListener('click', profileModal.close);
    $('#profileForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = $('#profileName').value.trim();
      if (!name) return;
      localStorage.setItem('vaulta_user', name);
      setUser();
      profileModal.close();
      showToast('success', 'Tersimpan!', 'Nama tampilan diperbarui.');
    });
    const setFilter = (val) => {
      filter = val;
      $$('.filter button, .m-filter-pills button').forEach((x) => x.classList.toggle('active', x.dataset.filter === filter));
      renderHistory();
    };
    $$('.filter button, .m-filter-pills button').forEach((b) => b.addEventListener('click', () => setFilter(b.dataset.filter)));
    $$('input[name="jenis"]').forEach((r) => r.addEventListener('change', () => {
      currentJenis = r.value;
      renderPills();
    }));
    const syncSearch = (val) => {
      if (searchInput.value !== val) searchInput.value = val;
      if ($('#mSearchInput') && $('#mSearchInput').value !== val) $('#mSearchInput').value = val;
    };
    searchInput.addEventListener('input', () => {
      syncSearch(searchInput.value);
      // daftar di dashboard hanya 5 baris → pindah ke halaman riwayat agar hasil pencarian terlihat
      if (searchInput.value.trim() && $('#page-dashboard').classList.contains('active')) navigateTo('history');
      renderHistory();
    });
    $('#mSearchInput')?.addEventListener('input', (e) => {
      syncSearch(e.target.value);
      renderHistory();
    });
    $('#btnToggleBalance')?.addEventListener('click', () => {
      balanceHidden = !balanceHidden;
      localStorage.setItem('vaulta_hide_balance', balanceHidden ? '1' : '0');
      updateMobileBalance();
    });
    $('#mStatsPeriod')?.addEventListener('change', renderMobileStats);
    initMobileSettings();
    $('#btnExport').addEventListener('click', exportCsv);
    form.addEventListener('submit', (e) => { e.preventDefault(); submitForm(); });
    bindAmountInput(inputJumlah);

    const setNet = () => { $('#netStatus').textContent = navigator.onLine ? 'Online' : 'Offline'; };
    window.addEventListener('online', setNet);
    window.addEventListener('offline', setNet);
    setNet();

    renderPills();
    bindAuth();
    if (localStorage.getItem('vaulta_token')) { setUser(); loadSession(); loadChart(); } else showLogin();
    setTimeout(() => {
      $('#splashScreen').classList.add('hidden'); // selaras durasi loader
      document.dispatchEvent(new Event('vaulta:ready')); // memulai scroll reveal (motion.js)
    }, 2000);
  }

  /* ── Login / akun ── */
  function showLogin() {
    $('#loginScreen').hidden = false;
    $('#loginUser').focus();
  }

  // Menata satu bulatan avatar: foto (jika ada) atau huruf awal nama
  function applyAvatar(el, name, photo) {
    el.style.backgroundImage = photo ? `url(${photo})` : '';
    el.textContent = photo ? '' : name.charAt(0).toUpperCase();
  }

  function setUser() {
    const name = localStorage.getItem('vaulta_user') || 'User';
    const photo = localStorage.getItem('vaulta_photo') || '';
    $('#userName').textContent = name;
    $('#pageTitle').textContent = `Halo, ${name}! 👋`;
    if ($('#mProfileName')) $('#mProfileName').textContent = name;
    applyAvatar($('#userAvatar'), name, photo);
    applyAvatar($('#profileAvatarPreview'), name, photo);
    if ($('#mHomeAvatar')) applyAvatar($('#mHomeAvatar'), name, photo);
    if ($('#mProfileAvatar')) applyAvatar($('#mProfileAvatar'), name, photo);
    $('#btnRemovePhoto').hidden = !photo;
  }

  function logout() {
    window.api('logout').catch(() => {}); // token dibuang di sisi browser apa pun hasilnya
    localStorage.removeItem('vaulta_token');
    localStorage.removeItem('vaulta_user');
    localStorage.removeItem('vaulta_photo'); // perangkat bisa dipakai bergantian, jangan sisakan foto akun sebelumnya
    sessionStorage.removeItem('vaulta_session'); // jangan sisakan data akun sebelumnya
    entries = [];
    lastTotalSaldo = null;
    searchInput.value = '';
    if ($('#mSearchInput')) $('#mSearchInput').value = '';
    updateSummary();
    renderHistory();
    showLogin();
  }

  // Memampatkan foto ke bujur sangkar kecil agar aman untuk localStorage (foto kamera HP bisa berukuran puluhan MB)
  function resizePhoto(file) {
    return new Promise((resolve, reject) => {
      if (!file.type.startsWith('image/')) return reject(new Error('File harus berupa gambar.'));
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        const SIZE = 160;
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = SIZE; canvas.height = SIZE;
        canvas.getContext('2d').drawImage(
          img,
          (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, // crop tengah jadi persegi
          0, 0, SIZE, SIZE
        );
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Gambar tidak bisa dibaca.')); };
      img.src = url;
    });
  }

  function bindAuth() {
    $('#btnLogout').addEventListener('click', () => { profileModal.close(); logout(); });
    $('#mLogoutBtn')?.addEventListener('click', logout);
    $('#btnChangePhoto').addEventListener('click', () => $('#photoInput').click());
    $('#btnUploadPhoto').addEventListener('click', () => $('#photoInput').click());
    $('#btnRemovePhoto').addEventListener('click', () => {
      localStorage.removeItem('vaulta_photo');
      setUser();
      showToast('success', 'Terhapus', 'Foto profil dihapus.');
    });
    $('#photoInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = ''; // agar memilih file yang sama lagi tetap memicu 'change'
      if (!file) return;
      try {
        localStorage.setItem('vaulta_photo', await resizePhoto(file));
        setUser();
        showToast('success', 'Tersimpan!', 'Foto profil diperbarui.');
      } catch (err) {
        showToast('error', 'Gagal', err.message || 'Foto tidak bisa disimpan.');
      }
    });
    document.addEventListener('vaulta:logout', () => {
      localStorage.removeItem('vaulta_token');
      showLogin();
    });
    $('#loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('#loginBtn');
      const err = $('#loginError');
      err.hidden = true;
      btn.disabled = true;
      btn.textContent = 'Memeriksa…';
      try {
        const out = await window.api('login', { username: $('#loginUser').value, password: $('#loginPass').value });
        localStorage.setItem('vaulta_token', out.token);
        localStorage.setItem('vaulta_user', out.username);
        $('#loginPass').value = '';
        $('#loginScreen').hidden = true;
        setUser();
        loadSession();
        loadChart();
      } catch (ex) {
        err.textContent = ex.message === 'Failed to fetch' ? 'Tidak bisa terhubung ke server.' : ex.message;
        err.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Masuk';
      }
    });
  }

  /* ── Navigasi ── */
  function navigateTo(page) {
    $$('.nav-item[data-page]').forEach((i) => i.classList.toggle('active', i.dataset.page === page));
    $$('.page-section').forEach((s) => s.classList.toggle('active', s.id === `page-${page}`));
    if (page === 'statistics') renderMobileStats();
    window.scrollTo(0, 0);
  }

  /* ── Modal (generik): overlay + dialog, dipakai oleh Input Cepat & Profil ── */
  function createModal(el, focusEl) {
    let trigger = null; // tombol pemicu, agar fokus bisa dikembalikan saat ditutup
    const onKeydown = (e) => { if (e.key === 'Escape') close(); };

    function open(t) {
      trigger = t || null;
      el.hidden = false;
      requestAnimationFrame(() => el.classList.add('open'));
      focusEl?.focus({ preventScroll: true });
      document.addEventListener('keydown', onKeydown);
    }
    function close() {
      el.classList.remove('open');
      document.removeEventListener('keydown', onKeydown);
      setTimeout(() => { el.hidden = true; }, 250); // selaras durasi transisi CSS
      trigger?.focus();
    }
    el.addEventListener('click', (e) => { if (e.target === el) close(); });
    return { open, close };
  }

  const entryModal = createModal($('#entryModal'), inputJumlah);
  const profileModal = createModal($('#profileModal'), $('#profileName'));

  function newEntry(e) {
    if (!localStorage.getItem('vaulta_token')) return; // belum masuk, tidak ada yang bisa dicatat
    entryModal.open(e?.currentTarget);
  }

  /* ── Kategori ── */
  function renderPills() {
    pills.innerHTML = '';
    inputKategori.value = '';
    CATEGORIES[currentJenis].forEach((cat) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill';
      btn.textContent = cat;
      btn.addEventListener('click', () => {
        const wasActive = btn.classList.contains('active');
        pills.querySelectorAll('.active').forEach((p) => p.classList.remove('active'));
        btn.classList.toggle('active', !wasActive);
        inputKategori.value = wasActive ? '' : cat;
      });
      pills.appendChild(btn);
    });
  }

  /* ── Format angka ── */
  function bindAmountInput(el) {
    el.addEventListener('input', () => {
      const raw = el.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
      el.value = formatNumber(raw);
    });
    el.addEventListener('focus', () => setTimeout(() => el.select(), 0));
  }
  function formatNumber(s) { return s.replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function parseAmount(f)  { return parseInt(f.replace(/\./g, ''), 10) || 0; }
  function formatRupiah(n) { return 'Rp ' + formatNumber(String(n)); }

  /* ── Submit ── */
  async function submitForm() {
    if (isSubmitting) return;

    const tanggal = inputTanggal.value;
    const kategori = inputKategori.value.trim();
    const jumlah = parseAmount(inputJumlah.value);
    const keterangan = inputKeterangan.value.trim();

    if (!tanggal) { showToast('error', 'Oops!', 'Silakan pilih tanggal.'); inputTanggal.focus(); return; }
    if (!kategori) { showToast('error', 'Oops!', 'Silakan pilih atau ketik kategori.'); inputKategori.focus(); return; }
    if (jumlah <= 0) { showToast('error', 'Oops!', 'Masukkan jumlah yang valid.'); inputJumlah.focus(); return; }

    const payload = { tanggal, jenis: currentJenis, kategori, jumlah, keterangan };
    setLoading(true);

    try {
      await window.submitTransaction(payload);
      showToast('success', 'Tersimpan!', `${payload.jenis} "${kategori}" sebesar ${formatRupiah(jumlah)} berhasil dicatat.`);
      entries.unshift({ ...payload, id: Date.now() });
      sessionStorage.setItem('vaulta_session', JSON.stringify(entries));
      updateSummary();
      renderHistory();
      renderPills(); // juga mengosongkan kategori
      inputJumlah.value = '';
      inputKeterangan.value = '';
      entryModal.close();
      setTimeout(loadChart, 1500); // beri waktu Apps Script menulis baris baru
    } catch (err) {
      renderHistory(); // buang skeleton
      showToast('error', 'Gagal!', err.message === 'auth' ? 'Sesi berakhir, silakan masuk lagi.' : 'Tidak dapat menyimpan data. Periksa koneksi Anda.');
      console.error('Submit error:', err);
    } finally {
      setLoading(false);
    }
  }

  function setLoading(loading) {
    isSubmitting = loading;
    btnSubmit.disabled = loading;
    btnText.innerHTML = loading ? '<div class="spinner"></div> Menyimpan…' : '+ Simpan Transaksi';
    // placeholder shimmer selama menunggu; diganti oleh renderHistory()
    if (loading) $$('.history').forEach((ul) => {
      ul.querySelector('.empty')?.remove();
      ul.insertAdjacentHTML('afterbegin', SKELETON);
    });
  }

  /* ── Grafik (Chart.js · data dari Google Sheets via doGet) ──
     Memakai SCRIPT_URL dari api.js; jangan dideklarasikan ulang di sini. */
  let financeChart = null;

  async function loadChart() {
    const note = $('#chartNote');
    const showNote = (msg) => { if (!financeChart) { note.hidden = false; note.textContent = msg; } };

    try {
      const data = await window.api('data');
      const c = data && data.chart;
      if (!c || !Array.isArray(c.labels) || !Array.isArray(c.pemasukan) || !Array.isArray(c.pengeluaran)) {
        throw new Error('Format data grafik tidak sesuai');
      }

      // Sisa saldo seluruh data di Sheets (bukan hanya sesi ini)
      const saldo = Number(data.summary && data.summary.saldo);
      if (Number.isFinite(saldo)) {
        lastTotalSaldo = Math.round(saldo);
        $('#totalSaldo').textContent = (saldo < 0 ? '- ' : '') + formatRupiah(Math.abs(lastTotalSaldo));
      }
      note.hidden = true;

      // Riwayat dari Sheets → tabel & pencarian mencakup semua data, bukan hanya sesi tab ini
      if (Array.isArray(data.rows)) {
        entries = data.rows;
        updateSummary();
        renderHistory();
      } else {
        updateMobileBalance();
      }

      if (typeof Chart === 'undefined') { showNote('Library grafik gagal dimuat. Periksa koneksi internet.'); return; } // saldo & riwayat tetap tampil

      // Chart.js error jika canvas dipakai dua kali → perbarui data saja
      if (financeChart) {
        financeChart.data.labels = c.labels;
        financeChart.data.datasets[0].data = c.pemasukan;
        financeChart.data.datasets[1].data = c.pengeluaran;
        financeChart.update();
        return;
      }

      const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
      const chart1 = css('--chart-1'); // seri utama: Pemasukan
      const chart2 = css('--chart-2'); // seri kedua: Pengeluaran
      const dark = css('--dark');
      const onDark = css('--on-dark');
      Chart.defaults.font.family = css('--font');
      Chart.defaults.color = css('--muted');

      financeChart = new Chart($('#financeChart').getContext('2d'), {
        type: 'line',
        data: {
          labels: c.labels,
          datasets: [
            {
              label: 'Pemasukan',
              data: c.pemasukan,
              borderColor: chart1,
              backgroundColor: document.documentElement.classList.contains('dark-mode') ? 'rgba(92, 176, 135, 0.16)' : 'rgba(42, 86, 65, 0.12)',
              fill: true,
              tension: 0.4, // kurva halus
              pointRadius: 4,
              pointBackgroundColor: chart1,
            },
            {
              label: 'Pengeluaran',
              data: c.pengeluaran,
              borderColor: chart2,
              borderDash: [6, 4], // garis putus-putus: tidak bergantung pada warna saja
              backgroundColor: document.documentElement.classList.contains('dark-mode') ? 'rgba(220, 229, 223, 0.10)' : 'rgba(20, 26, 23, 0.06)',
              fill: true,
              tension: 0.4,
              pointRadius: 4,
              pointStyle: 'rectRot',
              pointBackgroundColor: chart2,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 900, easing: 'easeOutQuart' },
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { position: 'top', labels: { font: { size: 12, weight: '500' } } },
            tooltip: { backgroundColor: dark, titleColor: onDark, bodyColor: onDark, cornerRadius: 12, padding: 10, callbacks: { label: (ctx) => `${ctx.dataset.label}: ${formatRupiah(Math.round(ctx.parsed.y))}` } },
          },
          scales: {
            x: { grid: { display: false } }, // tanpa garis grid vertikal
            y: {
              beginAtZero: true,
              grid: { color: css('--line') }, border: { display: false },
              ticks: { callback: (value) => 'Rp ' + Number(value).toLocaleString('id-ID') },
            },
          },
        },
      });
    } catch (err) {
      console.error('Gagal memuat data grafik:', err);
      showNote('Grafik belum bisa dimuat dari Google Sheets.');
    }
  }

  /* ── Ringkasan ── */
  function updateSummary() {
    const sum = (list, jenis) => list.filter((e) => e.jenis === jenis).reduce((t, e) => t + e.jumlah, 0);
    const todays = entries.filter((e) => e.tanggal === today);
    const inc = sum(todays, 'Pemasukan');
    const exp = sum(todays, 'Pengeluaran');

    animateValue($('#todayIncome'), inc);
    animateValue($('#todayExpense'), exp);
    animateValue($('#todayBalance'), inc - exp);

    const totalIn = sum(entries, 'Pemasukan');
    const totalOut = sum(entries, 'Pengeluaran');
    const pct = totalIn + totalOut ? Math.round((totalIn / (totalIn + totalOut)) * 100) : 0;
    $('#flowPct').textContent = `${pct}%`;
    $('#flowBar').style.width = `${pct}%`;
    $('#totalIn').textContent = formatRupiah(totalIn);
    $('#totalOut').textContent = formatRupiah(totalOut);
    if ($('#mTotalIn')) $('#mTotalIn').textContent = formatRupiah(totalIn);
    if ($('#mTotalOut')) $('#mTotalOut').textContent = formatRupiah(totalOut);
    updateMobileBalance(totalIn - totalOut);
    if ($('#page-statistics')?.classList.contains('active')) renderMobileStats();

    $('#sessionCount').textContent = entries.length;
    const badge = $('#navBadge');
    badge.hidden = entries.length === 0;
    badge.textContent = entries.length;
  }

  function updateMobileBalance(fallbackSaldo) {
    const el = $('#mTotalBalance');
    if (!el) return;
    const val = lastTotalSaldo !== null ? lastTotalSaldo : (typeof fallbackSaldo === 'number' ? fallbackSaldo : 0);
    el.textContent = balanceHidden ? 'Rp •••••••' : (val < 0 ? '- ' : '') + formatRupiah(Math.abs(val));
    const btn = $('#btnToggleBalance');
    if (btn) {
      btn.setAttribute('aria-pressed', String(balanceHidden));
      btn.setAttribute('aria-label', balanceHidden ? 'Tampilkan saldo' : 'Sembunyikan saldo');
      const openIc = btn.querySelector('.m-eye-open');
      const closedIc = btn.querySelector('.m-eye-closed');
      if (openIc && closedIc) {
        openIc.hidden = balanceHidden;
        closedIc.hidden = !balanceHidden;
      }
    }
  }

  function initMobileSettings() {
    const toggle = $('#mDarkModeToggle');
    const applyDark = (on) => {
      document.documentElement.classList.toggle('dark-mode', on);
      if (toggle) toggle.checked = on;
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', on ? '#111613' : '#2A5641');
      if (financeChart) {
        const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
        const chart1 = css('--chart-1');
        const chart2 = css('--chart-2');
        financeChart.data.datasets[0].borderColor = chart1;
        financeChart.data.datasets[0].pointBackgroundColor = chart1;
        financeChart.data.datasets[0].backgroundColor = on ? 'rgba(92, 176, 135, 0.16)' : 'rgba(42, 86, 65, 0.12)';
        financeChart.data.datasets[1].borderColor = chart2;
        financeChart.data.datasets[1].pointBackgroundColor = chart2;
        financeChart.data.datasets[1].backgroundColor = on ? 'rgba(220, 229, 223, 0.10)' : 'rgba(20, 26, 23, 0.06)';
        financeChart.options.scales.y.grid.color = css('--line');
        financeChart.update();
      }
    };
    applyDark(localStorage.getItem('vaulta_dark') === '1');
    toggle?.addEventListener('change', (e) => {
      const on = e.target.checked;
      localStorage.setItem('vaulta_dark', on ? '1' : '0');
      applyDark(on);
      if ($('#page-statistics')?.classList.contains('active')) renderMobileStats();
    });
    $('#mSettingCurrency')?.addEventListener('click', () => showToast('success', 'Mata Uang', 'Saat ini menggunakan IDR (Rp - Indonesian Rupiah).'));
    $('#mSettingNotif')?.addEventListener('click', () => showToast('success', 'Notifikasi', 'Pengingat transaksi aktif di perangkat ini.'));
    $('#mSettingAbout')?.addEventListener('click', () => showToast('success', 'Vaulta', 'Personal Finance Tracker · Terhubung ke Google Sheets.'));
  }

  function renderMobileStats() {
    const period = $('#mStatsPeriod')?.value || 'all';
    const monthPrefix = today ? today.slice(0, 7) : '';
    const filtered = entries.filter((e) => {
      if (period === 'today') return e.tanggal === today;
      if (period === 'month') return e.tanggal && e.tanggal.startsWith(monthPrefix);
      return true;
    });

    const expenses = filtered.filter((e) => e.jenis === 'Pengeluaran');
    const totalExp = expenses.reduce((s, e) => s + e.jumlah, 0);
    if ($('#mStatsExpense')) $('#mStatsExpense').textContent = formatRupiah(totalExp);
    if ($('#mStatsSub')) $('#mStatsSub').textContent = `${expenses.length} transaksi keluar`;

    renderInto($('#mStatsHistoryList'), null, filtered, 4);

    if (typeof Chart === 'undefined') return;

    // Donut chart per kategori pengeluaran
    const catMap = {};
    expenses.forEach((e) => {
      const key = e.kategori || 'Lainnya';
      catMap[key] = (catMap[key] || 0) + e.jumlah;
    });
    const sorted = Object.entries(catMap).sort((a, b) => b[1] - a[1]);
    const top = sorted.slice(0, 3);
    const otherSum = sorted.slice(3).reduce((s, x) => s + x[1], 0);
    if (otherSum > 0) top.push(['Other', otherSum]);

    const palette = ['#141A17', '#2A5641', '#4A8268', '#6F7D75'];
    const labels = top.length ? top.map((x) => x[0]) : ['Belum ada data'];
    const values = top.length ? top.map((x) => x[1]) : [1];
    const colors = top.length ? top.map((_, i) => palette[i % palette.length]) : ['#D5DDD8'];

    const legendEl = $('#mCategoryLegend');
    if (legendEl) {
      legendEl.innerHTML = top.length
        ? top.map(([name, val], i) => {
            const pct = totalExp ? Math.round((val / totalExp) * 100) : 0;
            return `<li><i class="m-dot" style="background:${colors[i]}"></i><span>${escapeHtml(name)}</span><span class="m-pct">${pct}%</span></li>`;
          }).join('')
        : '<li class="muted">Belum ada pengeluaran</li>';
    }

    const donutCanvas = $('#mCategoryChart');
    if (donutCanvas) {
      if (mCategoryChart) mCategoryChart.destroy();
      mCategoryChart = new Chart(donutCanvas.getContext('2d'), {
        type: 'doughnut',
        data: { labels, datasets: [{ data: values, backgroundColor: colors, borderWidth: 2, borderColor: getComputedStyle(document.documentElement).getPropertyValue('--m-bg').trim() || '#fff' }] },
        options: { responsive: true, maintainAspectRatio: false, cutout: '62%', plugins: { legend: { display: false } } },
      });
    }

    // Grouped bar chart: Pemasukan vs Pengeluaran (by date)
    const dateMap = {};
    filtered.forEach((e) => {
      const k = e.tanggal || 'N/A';
      if (!dateMap[k]) dateMap[k] = { in: 0, out: 0 };
      if (e.jenis === 'Pemasukan') dateMap[k].in += e.jumlah;
      else dateMap[k].out += e.jumlah;
    });
    const dates = Object.keys(dateMap).sort().slice(-6);
    const barLabels = dates.length ? dates.map((d) => d.slice(5)) : ['—'];
    const inData = dates.length ? dates.map((d) => dateMap[d].in) : [0];
    const outData = dates.length ? dates.map((d) => dateMap[d].out) : [0];
    const isDark = document.documentElement.classList.contains('dark-mode');

    const barCanvas = $('#mCompareChart');
    if (barCanvas) {
      if (mCompareChart) mCompareChart.destroy();
      mCompareChart = new Chart(barCanvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: barLabels,
          datasets: [
            { label: 'Pemasukan', data: inData, backgroundColor: '#2A5641', borderRadius: 4, barPercentage: 0.7 },
            { label: 'Pengeluaran', data: outData, backgroundColor: isDark ? '#E5EAE7' : '#141A17', borderRadius: 4, barPercentage: 0.7 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { display: false }, ticks: { color: isDark ? '#9BA8A0' : '#757575', font: { size: 10 } } },
            y: { beginAtZero: true, grid: { color: isDark ? '#28332C' : '#DCE4DF' }, border: { display: false }, ticks: { display: false } },
          },
        },
      });
    }
  }

  function animateValue(el, target) {
    const dur = 900;
    const start = performance.now();
    const txt = el.textContent;
    const from = (txt.trim().startsWith('-') ? -1 : 1) * (parseInt(txt.replace(/\D/g, ''), 10) || 0);

    function tick(now) {
      const p = Math.min((now - start) / dur, 1);
      const v = Math.round(from + (target - from) * (1 - Math.pow(1 - p, 4)));
      el.textContent = (v < 0 ? '- ' : '') + formatRupiah(Math.abs(v));
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* ── Riwayat ── */
  function visibleEntries() {
    const q = searchInput.value.trim().toLowerCase();
    return entries.filter((e) =>
      (filter === 'all' || e.jenis === filter) &&
      (!q || `${e.kategori} ${e.keterangan} ${e.jenis} ${e.jumlah}`.toLowerCase().includes(q)));
  }

  function renderHistory() {
    const list = visibleEntries();
    renderInto($('#historyList'), $('#historyCount'), list, 5);
    renderInto($('#historyListFull'), $('#historyCountFull'), list, 0);
  }

  function renderInto(listEl, countEl, list, limit) {
    if (!listEl) return;
    if (countEl) countEl.textContent = `${list.length} entri`;
    if (list.length === 0) {
      const searching = searchInput.value.trim() || filter !== 'all';
      listEl.innerHTML = `<li class="empty"><span class="empty-ic">▤</span>
        <b>${searching ? 'Tidak ada hasil' : 'Belum ada transaksi tercatat'}</b>${searching ? 'Coba kata kunci atau filter lain.' : 'Catat transaksi pertama melalui formulir Input Cepat.'}</li>`;
      return;
    }
    listEl.innerHTML = (limit ? list.slice(0, limit) : list).map((e) => {
      const inc = e.jenis === 'Pemasukan';
      return `<li class="history-item ${inc ? 'income' : 'expense'}">
        <span class="hi-icon"><img class="ic" src="assets/images/icons/${inc ? 'icon_income' : 'icon_production'}.svg" alt="" width="18" height="18"></span>
        <div class="hi-body">
          <div class="hi-category">${escapeHtml(e.kategori)}</div>
          <div class="hi-note">${e.keterangan ? escapeHtml(e.keterangan) : '—'}</div>
        </div>
        <span class="hi-date mono">${escapeHtml(e.tanggal)}</span>
        <span class="hi-amount">${inc ? '+' : '−'} ${formatRupiah(e.jumlah)}</span>
      </li>`;
    }).join('');
  }

  function escapeHtml(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

  /* ── Ekspor CSV ── */
  function exportCsv() {
    if (!entries.length) { showToast('error', 'Kosong', 'Belum ada transaksi untuk diekspor.'); return; }
    // awalan ' mencegah formula injection saat dibuka di Excel/Sheets
    const cell = (v) => { v = String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
    const rows = [['Tanggal', 'Jenis', 'Kategori', 'Jumlah', 'Keterangan'],
      ...entries.map((e) => [e.tanggal, e.jenis, e.kategori, e.jumlah, e.keterangan])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rows.map((r) => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
    a.download = `transaksi-${today}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  /* ── Sesi ── */
  function loadSession() {
    try {
      entries = JSON.parse(sessionStorage.getItem('vaulta_session')) || [];
    } catch (_) { entries = []; }
    updateSummary();
    renderHistory();
  }

  /* ── Toast ── */
  function showToast(type, title, message) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <div class="toast-icon">${type === 'success' ? '✓' : '✕'}</div>
      <div class="toast-body">
        <div class="toast-title">${escapeHtml(title)}</div>
        <div class="toast-message">${escapeHtml(message)}</div>
      </div>`;
    $('#toastContainer').appendChild(toast);
    setTimeout(() => {
      toast.classList.add('removing');
      toast.addEventListener('animationend', () => toast.remove(), { once: true });
    }, 4000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
