/* PanditCall - admin dashboard */
(function () {
  'use strict';

  var KEY = 'panditcall.v1';
  var OPEN_EARLY_MIN = 15;   // link khulta hai itne minute pehle
  var CLOSE_LATE_MIN = 10;   // aur itne minute baad band

  /* ---------- Agora token (AccessToken2 / 007), browser me hi banta hai ----------
     App ID + App Certificate se, WebCrypto HMAC-SHA256. Agora ke official
     agora-token AccessToken2.build() se byte-for-byte same output deta hai. */
  function tkU16(n) { var b = new Uint8Array(2); b[0] = n & 255; b[1] = (n >> 8) & 255; return b; }
  function tkU32(n) { var b = new Uint8Array(4); b[0] = n & 255; b[1] = (n >>> 8) & 255; b[2] = (n >>> 16) & 255; b[3] = (n >>> 24) & 255; return b; }
  function tkCat(list) {
    var len = 0, i;
    for (i = 0; i < list.length; i++) len += list[i].length;
    var out = new Uint8Array(len), off = 0;
    for (i = 0; i < list.length; i++) { out.set(list[i], off); off += list[i].length; }
    return out;
  }
  function tkStr(s) { var b = new TextEncoder().encode(String(s)); return tkCat([tkU16(b.length), b]); }
  function tkBytes(b) { return tkCat([tkU16(b.length), b]); }
  function tkB64(bytes) {
    var s = '', i, chunk = 0x8000;
    for (i = 0; i < bytes.length; i += chunk) s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(s);
  }
  function tkHmac(key, msg) {
    return crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
      .then(function (k) { return crypto.subtle.sign('HMAC', k, msg); })
      .then(function (sig) { return new Uint8Array(sig); });
  }
  function tkDeflate(bytes) {
    var cs = new CompressionStream('deflate');
    var w = cs.writable.getWriter();
    w.write(bytes); w.close();
    return new Response(cs.readable).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function buildToken(opt) {
    var appId = String(opt.appId || '').trim();
    var cert = String(opt.cert || '').trim();
    if (!/^[0-9a-fA-F]{32}$/.test(appId)) return Promise.reject(new Error('App ID 32 hex character ka hona chahiye'));
    if (!/^[0-9a-fA-F]{32}$/.test(cert)) return Promise.reject(new Error('App Certificate 32 hex character ka hona chahiye'));
    var channel = String(opt.channel || '');
    if (!channel) return Promise.reject(new Error('channel khaali hai'));
    var expire = Math.floor(opt.expire);
    if (!(expire > 0)) return Promise.reject(new Error('expire galat hai'));
    var issueTs = Math.floor(opt.issueTs || (Date.now() / 1000));
    var salt = opt.salt || (Math.floor(Math.random() * 99999999) + 1);
    var certBytes = new TextEncoder().encode(cert);
    var signKey;
    return tkHmac(tkU32(issueTs), certBytes)
      .then(function (k) { signKey = k; return tkHmac(tkU32(salt), signKey); })
      .then(function (k) {
        signKey = k;
        var priv = tkU16(4), e = expire;
        [1, 2, 3, 4].forEach(function (p) { priv = tkCat([priv, tkU16(p), tkU32(e)]); });
        var service = tkCat([tkU16(1), priv, tkStr(channel), tkStr('')]);
        var info = tkCat([tkStr(appId), tkU32(issueTs), tkU32(expire), tkU32(salt), tkU16(1), service]);
        return tkHmac(signKey, info).then(function (sig) {
          return tkCat([tkBytes(sig), info]);
        });
      })
      .then(tkDeflate)
      .then(function (packed) { return '007' + tkB64(packed); });
  }

  var state = { settings: { pandit: '', appId: '', cert: '' }, rooms: [] };
  var filter = 'all';
  var lastRoom = null;
  var deferredPrompt = null;

  /* ---------- storage ---------- */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && typeof o === 'object') {
          state.settings = Object.assign({ pandit: '', appId: '', cert: '' }, o.settings || {});
          state.rooms = Array.isArray(o.rooms) ? o.rooms : [];
        }
      }
    } catch (e) { /* khaali state se chalu karo */ }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function b64u(str) {
    return btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function hhmm(ms) {
    var d = new Date(ms);
    var h = d.getHours(), m = pad(d.getMinutes());
    var ap = h < 12 ? 'AM' : 'PM';
    var hh = h % 12; if (hh === 0) hh = 12;
    return hh + ':' + m + ' ' + ap;
  }
  function dayShort(ms) {
    var d = new Date(ms);
    var mo = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return d.getDate() + ' ' + mo[d.getMonth()];
  }
  function mmss(sec) {
    if (sec == null) return '--:--';
    return pad(Math.floor(sec / 60)) + ':' + pad(sec % 60);
  }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.classList.remove('on'); }, 2100);
  }
  function newId() {
    var s = 'abcdefghijkmnpqrstuvwxyz23456789', out = '';
    var rnd = new Uint8Array(8);
    (window.crypto || window.msCrypto).getRandomValues(rnd);
    for (var i = 0; i < 8; i++) out += s[rnd[i] % s.length];
    return out;
  }
  function openAt(r) { return r.start - OPEN_EARLY_MIN * 60000; }
  function closeAt(r) { return r.start + r.dur * 60000 + CLOSE_LATE_MIN * 60000; }
  function roomState(r) {
    if (r.status === 'completed') return 'completed';
    if (r.status === 'missed') return 'missed';
    var now = Date.now();
    if (now < r.start) return 'upcoming';
    if (now < closeAt(r)) return 'live';
    return 'due';
  }
  function stateLabel(s) {
    return { completed: 'Completed', missed: 'Missed', upcoming: 'Aayegi', live: 'Live', due: 'Pending' }[s];
  }
  function stateLabelLong(s) {
    return { completed: 'Completed', missed: 'Missed', upcoming: 'Aane wali', live: 'Link diya', due: 'Samay nikal gaya' }[s];
  }
  function stateClass(s) {
    return { completed: 'ok', missed: 'miss', upcoming: 'new', live: 'wait', due: 'new' }[s];
  }
  function channelOf(r) { return 'pc_' + r.id; }
  function callLink(r) {
    /* token link me jaata hai, certificate kabhi nahi */
    var payload = { v: 1, i: r.id, p: r.pandit, c: r.customer, t: r.start, m: r.dur, k: r.type,
                    a: state.settings.appId || '', tk: r.token || '' };
    var base = new URL('call.html', location.href).href;
    return base + '#r=' + b64u(JSON.stringify(payload));
  }
  function hasKeys() {
    return !!((state.settings.appId || '').trim() && (state.settings.cert || '').trim());
  }
  function mintFor(r) {
    var appId = (state.settings.appId || '').trim();
    var cert = (state.settings.cert || '').trim();
    if (!appId || !cert) return Promise.resolve('');
    return buildToken({
      appId: appId, cert: cert, channel: channelOf(r), uid: 0,
      expire: Math.floor(closeAt(r) / 1000)
    }).catch(function () { return ''; });
  }
  function ensureLink(r) {
    if (r.token) return Promise.resolve(callLink(r));
    return mintFor(r).then(function (tk) {
      if (!tk) {
        toast('Settings me Agora App ID aur App Certificate daalo');
        show('settings');
        return '';
      }
      r.token = tk;
      save();
      return callLink(r);
    });
  }
  function typeWord(k) { return k === 'audio' ? 'Audio call' : 'Video call'; }

  /* ---------- form ---------- */
  function setDefaultDateTime() {
    var d = new Date();
    d.setMinutes(Math.ceil((d.getMinutes() + 1) / 15) * 15, 0, 0);
    $('fDate').value = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    $('fTime').value = pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function chosenDur() {
    var custom = parseInt($('fCustom').value, 10);
    if (custom && custom > 0 && custom <= 180) return custom;
    var on = $('segDur').querySelector('.on');
    return on ? parseInt(on.dataset.dur, 10) : 30;
  }
  function chosenType() {
    var on = $('segType').querySelector('.on');
    return on ? on.dataset.type : 'video';
  }
  function startFromForm() {
    var dv = $('fDate').value, tv = $('fTime').value;
    if (!dv || !tv) return null;
    var p = dv.split('-'), q = tv.split(':');
    var d = new Date(+p[0], +p[1] - 1, +p[2], +q[0], +q[1], 0, 0);
    var ms = d.getTime();
    return isNaN(ms) ? null : ms;
  }

  function renderAppIdBanner() {
    var b = $('appIdBanner');
    if (!b) return;
    b.hidden = hasKeys();
    var txt = $('appIdBannerText');
    if (txt) {
      var appId = (state.settings.appId || '').trim();
      var cert = (state.settings.cert || '').trim();
      if (!appId && !cert) txt.innerHTML = '<b>Agora App ID aur App Certificate chahiye.</b> Inke bina call jud nahi sakti. Settings me dono daalo.';
      else if (!appId) txt.innerHTML = '<b>Agora App ID chahiye.</b> Settings me App ID daalo.';
      else txt.innerHTML = '<b>Agora App Certificate chahiye.</b> Iske bina link ka token nahi ban sakta. Settings me Primary certificate daalo.';
    }
  }

  async function generate() {
    if (!hasKeys()) {
      renderAppIdBanner();
      toast('Pehle Settings me Agora App ID aur App Certificate daalo');
      show('settings');
      return;
    }
    var pandit = $('fPandit').value.trim();
    var customer = $('fCustomer').value.trim();
    if (!pandit) { toast('Pandit ka naam likho'); $('fPandit').focus(); return; }
    if (!customer) { toast('Graahak ka naam likho'); $('fCustomer').focus(); return; }
    var start = startFromForm();
    if (!start) { toast('Tareekh aur samay bharo'); return; }

    var room = {
      id: newId(), pandit: pandit, customer: customer,
      start: start, dur: chosenDur(), type: chosenType(),
      created: Date.now(), status: 'auto', actual: null
    };
    var tk = await mintFor(room);
    if (!tk) {
      toast('Token nahi bana. Settings me App ID aur App Certificate check karo.');
      show('settings');
      return;
    }
    room.token = tk;
    state.rooms.push(room);
    save();
    lastRoom = room;
    showSheet(room);
    renderToday();
    renderHistory();
  }

  /* ---------- sheet ---------- */
  async function showSheet(r) {
    var link = await ensureLink(r);
    if (!link) { hideSheet(); return; }
    $('shLink').textContent = link.replace(/^https?:\/\//, '');
    $('shOpen').textContent = hhmm(openAt(r));
    $('shClose').textContent = hhmm(closeAt(r));
    $('shDur').textContent = r.dur + ' min';
    $('shPandit').textContent = r.pandit;
    $('shCust').textContent = r.customer;
    $('shWhen').textContent = dayShort(r.start) + ', ' + hhmm(r.start);
    $('shType').textContent = typeWord(r.type);
    var cb = $('shCopy');
    cb.classList.remove('done');
    cb.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M15 6.5V5.5a2 2 0 0 0-2-2H5.5a2 2 0 0 0-2 2V13a2 2 0 0 0 2 2h1"/></svg>Copy';
    $('backdrop').classList.add('on');
    $('sheet').classList.add('on');
  }
  function hideSheet() {
    $('backdrop').classList.remove('on');
    $('sheet').classList.remove('on');
  }
  function copyLink() {
    if (!lastRoom) return;
    ensureLink(lastRoom).then(function (link) {
      if (!link) return;
    var done = function () {
      var cb = $('shCopy');
      cb.classList.add('done');
      cb.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.8 12.6l4.6 4.6L19.2 7.6"/></svg>Copy ho gaya';
      toast('Link copy ho gaya');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(done, function () { legacyCopy(link); done(); });
    } else { legacyCopy(link); done(); }
    });
  }
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }
  function shareWhatsApp() {
    if (!lastRoom) return;
    var r = lastRoom;
    ensureLink(r).then(function (link) {
    if (!link) return;
    var msg = 'Namaste 🙏\n' +
      r.pandit + ' ji aur ' + r.customer + ' ji,\n' +
      dayShort(r.start) + ' ko ' + hhmm(r.start) + ' par ' + r.dur + ' minute ki ' + (r.type === 'audio' ? 'audio' : 'video') + ' call hai.\n\n' +
      'Is link par tap karke call join karein:\n' + link + '\n\n' +
      'Link sirf is call ke liye hai, samay poora hote hi band ho jayega.';
    window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank');
    });
  }

  /* ---------- today list ---------- */
  function renderToday() {
    var box = $('todayList');
    var now = new Date();
    var todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).getTime();
    var todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).getTime();
    var list = state.rooms.filter(function (r) { return r.start >= todayStart && r.start <= todayEnd; })
      .sort(function (a, b) { return a.start - b.start; }).slice(-3).reverse();
    if (!list.length) {
      box.innerHTML = '<div class="empty" style="padding:22px 16px;font-size:12px"><b style="font-size:13px">Aaj ka koi link nahi</b>Upar form bharo, pehla link ban jayega.</div>';
      return;
    }
    box.innerHTML = list.map(function (r) {
      var s = roomState(r);
      return '<div class="card" style="padding:12px 13px;display:flex;align-items:center;gap:10px">' +
        '<div style="flex:1;min-width:0">' +
          '<div style="font-size:12.5px;font-weight:800">' + hhmm(r.start) + ' &middot; ' + esc(r.customer) + '</div>' +
          '<div style="font-size:11px;color:var(--muted);font-weight:600;margin-top:2px">' + esc(r.pandit) + ' &middot; ' + r.dur + ' min &middot; ' + (r.type === 'audio' ? 'Audio' : 'Video') + '</div>' +
        '</div>' +
        '<span class="pill ' + stateClass(s) + '">' + stateLabel(s) + '</span>' +
      '</div>';
    }).join('');
  }

  /* ---------- history ---------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function rowsFor() {
    var list = state.rooms.slice().sort(function (a, b) { return b.start - a.start; });
    if (filter === 'completed') list = list.filter(function (r) { return roomState(r) === 'completed'; });
    if (filter === 'missed') list = list.filter(function (r) { return roomState(r) === 'missed'; });
    return list;
  }
  function renderHistory() {
    var all = state.rooms;
    $('cAll').textContent = all.length;
    $('cDone').textContent = all.filter(function (r) { return roomState(r) === 'completed'; }).length;
    $('cMiss').textContent = all.filter(function (r) { return roomState(r) === 'missed'; }).length;

    var totalMin = all.filter(function (r) { return roomState(r) === 'completed'; })
      .reduce(function (a, r) { return a + (r.actual ? Math.round(r.actual / 60) : r.dur); }, 0);
    $('sumCalls').textContent = all.length;
    $('sumTime').textContent = totalMin >= 60 ? Math.floor(totalMin / 60) + 'h ' + (totalMin % 60) + 'm' : totalMin + 'm';
    $('sumVideo').textContent = all.filter(function (r) { return r.type === 'video'; }).length;

    var list = rowsFor();
    var box = $('histRows');
    $('histEmpty').classList.toggle('hidden', list.length > 0);
    $('histTable').classList.toggle('hidden', list.length === 0);

    box.innerHTML = list.map(function (r) {
      var s = roomState(r);
      var durTxt = r.actual ? mmss(r.actual) : mmss(r.dur * 60);
      var icon = r.type === 'video'
        ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"><rect x="3" y="6.5" width="12.5" height="11" rx="3"/><path d="M15.5 11.2l5-3.2v8.2l-5-3.2z"/></svg>'
        : '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/></svg>';
      var acts = '';
      if (s === 'due') {
        acts = '<div class="rowact"><button class="mini-act yes" data-yes="' + r.id + '">Hui ✓</button>' +
               '<button class="mini-act no" data-no="' + r.id + '">Nahi</button></div>';
      }
      return '<div class="trow">' +
        '<div class="d">' + dayShort(r.start) + '<small>' + hhmm(r.start) + '</small></div>' +
        '<div class="n"><span>' + esc(r.customer) + '</span><small>' + esc(r.pandit) + '</small></div>' +
        '<div class="t' + (r.status === 'missed' ? ' dash' : '') + '">' + (r.status === 'missed' ? '--:--' : icon + durTxt) + '</div>' +
        '<div><span class="pill ' + stateClass(s) + '">' + stateLabel(s) + '</span>' + acts + '</div>' +
      '</div>';
    }).join('');
  }
  function mark(id, status) {
    var r = state.rooms.filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    r.status = status;
    if (status === 'completed' && r.actual == null) r.actual = r.dur * 60;
    save(); renderHistory(); renderToday();
    toast(status === 'completed' ? 'Call completed mark hui' : 'Call missed mark hui');
  }

  function csv() {
    var list = state.rooms.slice().sort(function (a, b) { return a.start - b.start; });
    if (!list.length) { toast('Abhi koi record nahi'); return; }
    var head = ['Tareekh', 'Samay', 'Pandit', 'Graahak', 'Avadhi (min)', 'Samay (mm:ss)', 'Call type', 'Status', 'Link'];
    var lines = [head.join(',')];
    list.forEach(function (r) {
      var s = roomState(r);
      var d = new Date(r.start);
      lines.push([
        d.getDate() + '-' + pad(d.getMonth() + 1) + '-' + d.getFullYear(),
        hhmm(r.start),
        r.pandit, r.customer,
        r.dur,
        r.actual ? mmss(r.actual) : mmss(r.dur * 60),
        r.type === 'audio' ? 'Audio' : 'Video',
        stateLabelLong(s),
        callLink(r)
      ].map(function (v) {
        v = String(v);
        return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }).join(','));
    });
    var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a');
    var d = new Date();
    a.href = URL.createObjectURL(blob);
    a.download = 'panditcall-hisaab-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '.csv';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
    toast('CSV download ho gaya');
  }

  /* ---------- views ---------- */
  function show(view) {
    ['link', 'history', 'settings'].forEach(function (v) {
      $('view-' + v).classList.toggle('hidden', v !== view);
    });
    Array.prototype.forEach.call($('nav').children, function (b) {
      b.classList.toggle('on', b.dataset.view === view);
    });
    window.scrollTo(0, 0);
  }

  /* ---------- wire up ---------- */
  function init() {
    load();
    setDefaultDateTime();
    $('fPandit').value = state.settings.pandit || '';
    $('sPandit').value = state.settings.pandit || '';
    $('sAppId').value = state.settings.appId || '';
    if ($('sCert')) $('sCert').value = state.settings.cert || '';

    $('segDur').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      Array.prototype.forEach.call(this.children, function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      $('fCustom').value = '';
    });
    $('fCustom').addEventListener('input', function () {
      if (this.value) Array.prototype.forEach.call($('segDur').children, function (x) { x.classList.remove('on'); });
    });
    $('segType').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      Array.prototype.forEach.call(this.children, function (x) { x.classList.remove('on'); });
      b.classList.add('on');
    });

    $('btnGenerate').addEventListener('click', generate);
    $('shCopy').addEventListener('click', copyLink);
    $('shWa').addEventListener('click', shareWhatsApp);
    $('shClose2').addEventListener('click', hideSheet);
    $('backdrop').addEventListener('click', hideSheet);
    $('btnCsv').addEventListener('click', csv);
    $('btnGoHistory').addEventListener('click', function () { show('history'); });

    $('nav').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      show(b.dataset.view);
    });

    $('chips').addEventListener('click', function (e) {
      var b = e.target.closest('.chip'); if (!b) return;
      filter = b.dataset.filter;
      Array.prototype.forEach.call(this.children, function (x) { x.classList.toggle('on', x === b); });
      renderHistory();
    });

    $('histRows').addEventListener('click', function (e) {
      var y = e.target.closest('[data-yes]'), n = e.target.closest('[data-no]');
      if (y) mark(y.dataset.yes, 'completed');
      if (n) mark(n.dataset.no, 'missed');
    });

    $('btnGoSettings').addEventListener('click', function () { show('settings'); });

    $('btnSaveSettings').addEventListener('click', function () {
      state.settings.pandit = $('sPandit').value.trim();
      state.settings.appId = $('sAppId').value.trim();
      state.settings.cert = $('sCert').value.trim();
      save();
      renderAppIdBanner();
      if (state.settings.pandit && !$('fPandit').value) $('fPandit').value = state.settings.pandit;
      toast('Save ho gaya');
    });

    // install prompt
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredPrompt = e;
      $('btnInstall').hidden = false;
      $('installCard').hidden = false;
    });
    function doInstall() {
      if (!deferredPrompt) { toast('Browser menu se "Add to Home screen" dabao'); return; }
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function () { deferredPrompt = null; });
    }
    $('btnInstall').addEventListener('click', doInstall);
    $('btnInstall2').addEventListener('click', doInstall);

    renderAppIdBanner();
    renderToday();
    renderHistory();

    if (location.hash === '#settings') show('settings');
    else if (location.hash === '#history') show('history');

    // har 30 second status refresh
    setInterval(function () { renderToday(); renderHistory(); }, 30000);

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
