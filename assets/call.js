/* PanditCall - call room (Agora RTC) */
(function () {
  'use strict';

  var OPEN_EARLY = 15 * 60 * 1000;   // link itne pehle khulta hai
  var CLOSE_LATE = 10 * 60 * 1000;   // aur itne baad hamesha band
  var LOG_KEY = 'panditcall.calls';

  var data = null;
  var client = null, micTrack = null, camTrack = null;
  var timer = null, endAt = 0, totalSec = 0, startedAt = 0;
  var micOn = true, camOn = true, finished = false, joined = false;
  var remoteCount = 0, remoteHasVideo = false, camMissing = false;
  var discTimer = null;

  function $(id) { return document.getElementById(id); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function mmss(sec) {
    sec = Math.max(0, Math.round(sec));
    return pad(Math.floor(sec / 60)) + ':' + pad(sec % 60);
  }
  function hhmm(ms) {
    var d = new Date(ms), h = d.getHours(), ap = h < 12 ? 'AM' : 'PM', hh = h % 12 || 12;
    return hh + ':' + pad(d.getMinutes()) + ' ' + ap;
  }
  function dayShort(ms) {
    var d = new Date(ms), mo = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return d.getDate() + ' ' + mo[d.getMonth()];
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- link ---------- */
  function parseLink() {
    var h = location.hash.replace(/^#/, '');
    var m = /(?:^|&)r=([^&]+)/.exec(h);
    if (!m) return null;
    try {
      var b = m[1].replace(/-/g, '+').replace(/_/g, '/');
      while (b.length % 4) b += '=';
      var o = JSON.parse(decodeURIComponent(escape(atob(b))));
      if (!o || !o.t || !o.m) return null;
      return o;
    } catch (e) { return null; }
  }
  function closeAt(d) { return d.t + d.m * 60000 + CLOSE_LATE; }
  function appIdOf() { return (data && data.a ? String(data.a) : '').trim(); }
  function tokenOf() { return (data && data.tk ? String(data.tk) : '').trim(); }
  function channelOf() { return 'pc_' + data.i; }

  /* ---------- is phone par call ka record ---------- */
  function readLog() {
    try { return JSON.parse(localStorage.getItem(LOG_KEY) || '{}'); } catch (e) { return {}; }
  }
  function writeLog(id, rec) {
    try {
      var all = readLog();
      all[id] = rec;
      var keys = Object.keys(all);
      if (keys.length > 200) delete all[keys[0]];
      localStorage.setItem(LOG_KEY, JSON.stringify(all));
    } catch (e) {}
  }

  /* ---------- gates ---------- */
  function showGate(id) {
    ['gate-invalid', 'gate-early', 'gate-expired', 'gate-ended', 'gate-join', 'gate-appid', 'room'].forEach(function (g) {
      var el = $(g);
      if (el) el.hidden = (g !== id);
    });
  }
  function kvRows(rows) {
    return rows.map(function (r) {
      return '<div class="kv"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
    }).join('');
  }
  function detailsRows(d) {
    return kvRows([
      ['Pandit', esc(d.p || '-')],
      ['Graahak', esc(d.c || '-')],
      ['Samay', dayShort(d.t) + ', ' + hhmm(d.t)],
      ['Avadhi', d.m + ' minute'],
      ['Call type', d.k === 'audio' ? 'Audio call' : 'Video call']
    ]);
  }

  /* ---------- room state ---------- */
  var BADGE_ICON = {
    info: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="8.6"/><path d="M12 11v5.4M12 7.7v.6"/></svg>',
    dot: '<i class="bdot"></i>',
    warn: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 8v5M12 16.4v.2"/><path d="M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20.2h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>'
  };

  function setState(state, opt) {
    opt = opt || {};
    var b = $('stateBadge');
    var wt = $('waitTitle'), ws = $('waitText'), dots = $('waitDots');
    b.className = 'badge-soon ' + state;

    if (state === 'joining') {
      b.innerHTML = BADGE_ICON.info + 'Jud rahe hain';
      if (!remoteHasVideo) {
        dots.hidden = false;
        wt.textContent = 'Jud rahe hain...';
        ws.textContent = 'Agora se connection ban raha hai. Ek second.';
      }
    } else if (state === 'waiting') {
      b.innerHTML = BADGE_ICON.dot + 'Aap jude hain';
      if (!remoteHasVideo) {
        dots.hidden = false;
        wt.textContent = 'Doosra side ka intezaar hai';
        ws.textContent = data.k === 'audio'
          ? 'Pandit ji ya graahak isi link par aayenge, tab unki aawaz sunai degi.'
          : 'Pandit ji ya graahak isi link par aayenge, tab yahan unka video dikhega.';
      }
    } else if (state === 'connected') {
      b.innerHTML = BADGE_ICON.dot + 'Jud gaya';
      if (!remoteHasVideo) {
        dots.hidden = true;
        wt.textContent = 'Doosra side jud gaya hai';
        ws.textContent = data.k === 'audio'
          ? 'Audio call chal rahi hai. Aawaz sunai de rahi hai?'
          : 'Unka camera abhi band hai. Aawaz aa rahi hai.';
      }
    } else if (state === 'reconnecting') {
      b.innerHTML = BADGE_ICON.warn + 'Reconnect ho raha hai';
      if (!remoteHasVideo) {
        dots.hidden = false;
        wt.textContent = 'Connection dobara ban raha hai...';
        ws.textContent = 'Internet check karo. Khud se judne ki koshish ho rahi hai.';
      }
    } else if (state === 'failed') {
      b.innerHTML = BADGE_ICON.warn + 'Connection nahi bana';
      if (!remoteHasVideo) {
        dots.hidden = true;
        wt.textContent = opt.title || 'Connection nahi bana';
        ws.textContent = opt.text || '';
      }
    }
    $('waitBox').hidden = !!remoteHasVideo;
  }

  function showRemoteVideo(on) {
    remoteHasVideo = !!on;
    $('remotePlayer').hidden = !on;
    $('waitBox').hidden = !!on;
    if (on) {
      $('waitTitle').textContent = '';
      $('waitText').textContent = '';
    }
  }

  /* ---------- media ---------- */
  function trackError(err) {
    var name = (err && (err.name || err.code)) || '';
    if (name === 'NotAllowedError' || name === 'PERMISSION_DENIED') {
      return 'Camera/mic ki permission nahi mili. Browser me allow karke page reload karo.';
    }
    if (name === 'NotFoundError' || name === 'DEVICE_NOT_FOUND') {
      return 'Is device me camera/mic nahi mila.';
    }
    return (err && err.message) ? err.message : 'Camera/mic nahi khula.';
  }

  function failJoin(err) {
    var code = (err && (err.code || err.name)) || '';
    var msg = (err && err.message) || '';
    var title = 'Connection nahi bana';
    var text = 'Agora se connection nahi bana. Internet check karke dobara koshish karo.';
    var appIdProblem = false;
    var showCode = true;
    var tokenProblem = false;

    if (/token/i.test(code) || /token/i.test(msg)) {
      tokenProblem = true;
    } else if (/dynamic use static key|authorized failed/i.test(msg)) {
      title = 'Is App ID me Token chahiye';
      text = 'Aapke Agora project me App Certificate on hai (Secured mode), isliye bina token call jud nahi sakti. Agora Console me naya project Testing mode (sirf App ID) me banao aur wo App ID Settings me daalo.';
      appIdProblem = true;
      showCode = false;
    } else if (code === 'INVALID_VENDOR_KEY' || code === 'INVALID_APP_ID' ||
        /vendor key|app ?id/i.test(msg) || code === 'INVALID_PARAMS') {
      title = 'App ID galat lag raha hai';
      text = 'Agora Console se poora App ID copy karke Settings me daalo. Testing mode wala project hona chahiye.';
      appIdProblem = true;
      showCode = false;
    } else if (code === 'CAN_NOT_GET_GATEWAY_SERVER' || code === 'CAN_NOT_GET_PROXY_SERVER') {
      title = 'Agora server se connection nahi bana';
      text = 'Internet check karo. Agar internet theek hai to App ID galat ho sakta hai.';
    } else if (code === 'INVALID_CHANNEL_NAME') {
      title = 'Room ka naam galat hai';
      text = 'Ye link kharab hai. Naya link banwao.';
    } else if (code === 'PERMISSION_DENIED') {
      title = 'Camera/mic ki permission nahi mili';
      text = 'Browser me camera aur mic allow karke page reload karo.';
    } else if (code === 'OPERATION_ABORTED') {
      title = 'Join radd ho gaya';
      text = 'Dobara koshish karo.';
    }

    if (timer) { clearInterval(timer); timer = null; }
    cleanup();
    if (tokenProblem) {
      showTokenGate(
        'Link ka time khatam',
        'Is link ka call token purana ho gaya hai, isliye call jud nahi saki. Nayi call ke liye naya link banwao.'
      );
      return;
    }
    showAppIdGate(title, text, (showCode && code) ? String(code) : '', appIdProblem);
  }

  function showTokenGate(title, text) {
    showGate('gate-token');
    $('tokenTitle').textContent = title;
    $('tokenText').textContent = text;
    $('tokenCard').innerHTML = data ? detailsRows(data) : '';
    $('tokenCard').hidden = !data;
  }

  function showAppIdGate(title, text, code, appIdProblem) {
    showGate('gate-appid');
    $('appIdTitle').textContent = title;
    $('appIdText').textContent = text;
    $('appIdDetail').textContent = code ? 'Error: ' + code : '';
    $('appIdDetail').hidden = !code;
    $('btnAppIdSettings').textContent = appIdProblem ? 'Settings kholo' : 'Settings kholo';
    $('appIdCard').innerHTML = data ? detailsRows(data) : '';
    $('appIdCard').hidden = !data;
  }

  async function createTracks() {
    micTrack = await window.AgoraRTC.createMicrophoneAudioTrack();
    if (data.k === 'video') {
      try {
        camTrack = await window.AgoraRTC.createCameraVideoTrack({ encoderConfig: '480p_1', optimizationMode: 'detail' });
        camTrack.play('localPlayer');
        $('camOff').hidden = true;
      } catch (e) {
        camTrack = null;
        camMissing = true;
        $('btnCam').classList.add('off');
        $('btnCam').setAttribute('disabled', 'disabled');
        $('localVideoNote').textContent = 'Camera nahi mila, sirf aawaz ja rahi hai.';
        $('localVideoNote').hidden = false;
      }
    }
  }

  function cleanup() {
    try { if (micTrack) { micTrack.stop(); micTrack.close(); } } catch (e) {}
    try { if (camTrack) { camTrack.stop(); camTrack.close(); } } catch (e) {}
    micTrack = null; camTrack = null;
    if (client) {
      try { client.removeAllListeners(); } catch (e) {}
      try { client.leave(); } catch (e) {}
      client = null;
    }
    joined = false;
  }

  /* ---------- room ---------- */
  async function startRoom() {
    var appId = appIdOf();
    if (!appId) {
      showAppIdGate(
        'App ID nahi mila',
        'Is link me Agora App ID nahi hai, isliye call nahi jud sakti. App banao wale phone par Settings me App ID daalo, phir naya link banao.',
        '', true
      );
      return;
    }
    if (!tokenOf()) {
      showTokenGate(
        'Link purana hai',
        'Is link me call token nahi hai, isliye call jud nahi sakti. Vishal ji se naya link banwaein.'
      );
      return;
    }
    if (!window.AgoraRTC) {
      showAppIdGate(
        'Call service load nahi hui',
        'Agora SDK load nahi hua. Internet check karke page reload karo.',
        '', false
      );
      return;
    }

    showGate('room');
    $('roomType').textContent = data.k === 'audio' ? 'AUDIO' : 'VIDEO';
    $('roomType').hidden = false;
    if (data.k === 'audio') {
      $('btnCam').hidden = true;
      $('camOff').hidden = true;
    }

    var leftMs = closeAt(data) - Date.now();
    totalSec = Math.min(data.m * 60, Math.floor(leftMs / 1000));
    if (totalSec <= 0) { showExpired(); return; }
    startedAt = Date.now();
    endAt = startedAt + totalSec * 1000;
    tick();
    timer = setInterval(tick, 250);

    setState('joining');
    showRemoteVideo(false);

    try {
      client = window.AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
      client.on('user-joined', function () { syncRemote(); });
      client.on('user-left', function () { syncRemote(); });
      client.on('user-published', async function (user, mediaType) {
        try {
          await client.subscribe(user, mediaType);
          if (mediaType === 'video' && user.videoTrack) {
            user.videoTrack.play('remotePlayer');
            showRemoteVideo(true);
          }
          if (mediaType === 'audio' && user.audioTrack) {
            user.audioTrack.play();
          }
        } catch (e) { /* subscribe fail: agla event aane par phir koshish */ }
        syncRemote();
      });
      client.on('user-unpublished', function (user, mediaType) {
        if (mediaType === 'video') showRemoteVideo(false);
        syncRemote();
      });
      client.on('connection-state-change', function (cur, prev) {
        if (!joined) return;
        if (cur === 'RECONNECTING') { setState('reconnecting'); }
        else if (cur === 'CONNECTED') { syncRemote(); }
        else if (cur === 'DISCONNECTED') {
          setState('reconnecting');
          if (discTimer) clearTimeout(discTimer);
          discTimer = setTimeout(function () {
            if (finished) return;
            if (client && client.connectionState === 'DISCONNECTED') {
              failJoin({ code: 'DISCONNECTED', message: 'Connection toot gaya.' });
            }
          }, 20000);
        }
      });

      await client.join(appId, channelOf(), tokenOf(), null);
      joined = true;
      await createTracks();
      var pubs = [];
      if (micTrack) pubs.push(micTrack);
      if (camTrack) pubs.push(camTrack);
      if (pubs.length) await client.publish(pubs);
      syncRemote();
    } catch (err) {
      failJoin(err);
      return;
    }

    $('btnMic').addEventListener('click', toggleMic);
    $('btnCam').addEventListener('click', toggleCam);
    $('btnEnd').addEventListener('click', function () { finish('manual'); });

    window.addEventListener('pagehide', cleanup);
    window.addEventListener('beforeunload', cleanup);
  }

  function syncRemote() {
    if (!client) return;
    var users = client.remoteUsers || [];
    remoteCount = users.length;
    if (remoteCount === 0) {
      showRemoteVideo(false);
      setState('waiting');
      return;
    }
    var withVideo = users.filter(function (u) { return u.hasVideo; })[0];
    if (withVideo && withVideo.videoTrack) {
      showRemoteVideo(true);
      setState('connected');
    } else {
      showRemoteVideo(false);
      setState('connected');
    }
  }

  function tick() {
    var rem = endAt - Date.now();
    if (rem <= 0) { finish('time'); return; }
    $('timerText').textContent = mmss(rem / 1000);
    var done = 1 - rem / (totalSec * 1000);
    $('prog').style.width = Math.min(100, Math.max(0, done * 100)) + '%';
  }

  function toggleMic() {
    micOn = !micOn;
    if (micTrack) micTrack.setEnabled(micOn);
    $('btnMic').classList.toggle('off', !micOn);
  }
  function toggleCam() {
    if (data.k === 'audio' || !camTrack) return;
    camOn = !camOn;
    camTrack.setEnabled(camOn);
    $('btnCam').classList.toggle('off', !camOn);
    $('camOff').hidden = camOn;
  }

  function finish(reason) {
    if (finished) return;
    finished = true;
    if (timer) { clearInterval(timer); timer = null; }
    if (discTimer) { clearTimeout(discTimer); discTimer = null; }
    var secs = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
    cleanup();
    writeLog(data.i, { ended: Date.now(), secs: secs, reason: reason, type: data.k });
    showEnded(secs, reason);
  }

  function showEnded(secs, reason) {
    showGate('gate-ended');
    $('endedTitle').textContent = reason === 'time' ? 'Samay poora ho gaya' : 'Call khatam';
    $('endedMsg').textContent = reason === 'time'
      ? 'Aapki ' + data.m + ' minute ki call ka samay poora ho gaya, room khud band ho gaya.'
      : 'Aapne call khatam kar di. Ye link ab band hai.';
    $('endedCard').innerHTML = detailsRows(data) +
      '<div class="kv"><span>Is phone par baat</span><b>' + mmss(secs) + '</b></div>';
  }

  function showExpired() {
    showGate('gate-expired');
    $('expiredCard').innerHTML = detailsRows(data);
  }

  /* ---------- boot ---------- */
  function boot() {
    data = parseLink();
    if (!data) { showGate('gate-invalid'); return; }

    var logged = readLog()[data.i];
    if (logged && logged.ended) {
      showGate('gate-ended');
      $('endedTitle').textContent = 'Ye call khatam ho chuki hai';
      $('endedMsg').textContent = 'Ye link pehle isi phone par chala tha aur ab band hai. Nayi call ke liye naya link banwaein.';
      $('endedCard').innerHTML = detailsRows(data) +
        '<div class="kv"><span>Baat hui</span><b>' + mmss(logged.secs) + '</b></div>';
      return;
    }

    var now = Date.now();
    if (now < data.t - OPEN_EARLY) {
      showGate('gate-early');
      $('earlyCard').innerHTML = detailsRows(data);
      $('earlyMsg').textContent = 'Ye link ' + hhmm(data.t - OPEN_EARLY) + ' par khulega, ' + hhmm(data.t) + ' wali call ke liye.';
      var t = setInterval(function () {
        var ms = (data.t - OPEN_EARLY) - Date.now();
        if (ms <= 0) { clearInterval(t); location.reload(); return; }
        var mins = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
        var txt = mins >= 60 ? Math.floor(mins / 60) + ' ghante ' + (mins % 60) + ' minute' : mins + ' minute';
        $('earlyTick').textContent = 'Khulne me ' + txt + ' ' + pad(s) + ' second';
      }, 1000);
      return;
    }
    if (now > closeAt(data)) { showExpired(); return; }

    showGate('gate-join');
    $('joinCard').innerHTML = detailsRows(data) +
      '<div class="kv"><span>Link chalu</span><b>' + hhmm(data.t - OPEN_EARLY) + ' - ' + hhmm(closeAt(data)) + '</b></div>';
    if (data.k === 'audio') {
      $('joinSub').textContent = 'Neeche wala button dabao, browser mic ki permission maangega.';
    }
    var noAppId = !appIdOf(), noToken = !tokenOf();
    if (noAppId || noToken) {
      $('joinWarn').hidden = false;
      $('joinWarn').textContent = (noAppId && noToken)
        ? 'Ye link purana hai: isme Agora App ID aur call token dono nahi hain. Vishal ji se naya link banwaein.'
        : (noAppId
            ? 'Is link me Agora App ID nahi hai, isliye call jud nahi sakti. Vishal ji se naya link banwaein.'
            : 'Is link me call token nahi hai, isliye call jud nahi sakti. Vishal ji se naya link banwaein.');
      var jb = $('btnJoin');
      jb.disabled = true;
      jb.textContent = 'Call jud nahi sakti';
      $('joinSub').hidden = true;
      $('joinHint').hidden = true;
    }
    $('btnJoin').addEventListener('click', startRoom);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
