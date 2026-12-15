/* PanditCall - call room */
/* ------------------------------------------------------------------
   TODO (agle step): asli audio/video call judne par

   1) call.html me ye line add karo:
      <script src="https://download.agora.io/sdk/release/AgoraRTC_N-4.24.10.js"></script>

   2) startRoom() ke andar, askMedia() ke baad:
      var appId = data.a || (window.PC_CONFIG && window.PC_CONFIG.agoraAppId);
      client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
      await client.join(appId, 'pc_' + data.i, null, null);      // testing mode = token null
      micTrack = await AgoraRTC.createMicrophoneAudioTrack();
      camTrack = (data.k === 'audio') ? null : await AgoraRTC.createCameraVideoTrack({ encoderConfig: '480p_1' });
      await client.publish([micTrack, camTrack].filter(Boolean));

   3) doosre side ka video .stage me dikhao:
      client.on('user-published', async function (user, mediaType) {
        await client.subscribe(user, mediaType);
        if (mediaType === 'video') user.videoTrack.play('remoteStage');
        if (mediaType === 'audio') user.audioTrack.play();
      });

   4) finish() me client.leave() aur dono tracks close karo.
      Timer waisa hi rahega: room khulte hi chalu, avadhi poore hote hi band.

   Testing mode (App ID only) me token ki zarurat nahi. Production ke liye
   token server chahiye (Cloudflare Worker, free tier).
   ------------------------------------------------------------------ */
(function () {
  'use strict';

  var OPEN_EARLY = 15 * 60 * 1000;   // 15 min pehle khulta hai
  var CLOSE_LATE = 10 * 60 * 1000;   // 10 min baad band
  var LOG_KEY = 'panditcall.calls';

  var data = null, stream = null, timer = null, endAt = 0, totalSec = 0, startedAt = 0;
  var micOn = true, camOn = true, finished = false;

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

  /* ---------- local call log (sirf is phone par) ---------- */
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
    ['gate-invalid', 'gate-early', 'gate-expired', 'gate-ended', 'gate-join', 'room'].forEach(function (g) {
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

  /* ---------- room ---------- */
  function askMedia() {
    var want = data.k === 'audio' ? { audio: true } : { video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 1280 } }, audio: true };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      mediaProblem('Is browser me camera/mic support nahi hai.');
      return Promise.resolve(null);
    }
    return navigator.mediaDevices.getUserMedia(want).then(function (s) {
      stream = s;
      var v = $('localVideo');
      if (data.k !== 'audio' && s.getVideoTracks().length) {
        v.srcObject = s;
        v.play().catch(function () {});
        // pehla frame aate hi preview dikhao, usse pehle avatar
        v.addEventListener('playing', function () {
          if (v.videoWidth > 0) { $('camOff').hidden = true; v.style.opacity = '1'; }
        });
        setTimeout(function () {
          if (v.videoWidth > 0) { $('camOff').hidden = true; v.style.opacity = '1'; }
        }, 900);
      } else {
        v.style.display = 'none';
        $('camOff').hidden = false;
        $('btnCam').classList.add('off');
        $('btnCam').style.opacity = '.4';
      }
      return s;
    }).catch(function (err) {
      mediaProblem(err && err.name === 'NotAllowedError'
        ? 'Camera/mic ki permission nahi mili. Browser me allow karke page reload karo.'
        : 'Camera/mic nahi mila. Device me koi doosra app use kar raha ho to band karo.');
      return null;
    });
  }
  function mediaProblem(msg) {
    $('callFoot').textContent = msg;
    $('camOff').hidden = false;
    $('localVideo').style.display = 'none';
  }

  function startRoom() {
    showGate('room');
    $('roomType').textContent = data.k === 'audio' ? 'AUDIO' : 'VIDEO';
    $('roomType').hidden = false;
    if (data.k === 'audio') {
      $('btnCam').hidden = true;
      $('waitText').textContent = 'Pandit ji ya graahak isi link par aayenge, tab unki aawaz yahan sunai degi.';
    }

    var leftMs = closeAt(data) - Date.now();
    totalSec = Math.min(data.m * 60, Math.floor(leftMs / 1000));
    if (totalSec <= 0) { showExpired(); return; }
    startedAt = Date.now();
    endAt = startedAt + totalSec * 1000;

    askMedia();

    tick();
    timer = setInterval(tick, 250);

    $('btnMic').addEventListener('click', toggleMic);
    $('btnCam').addEventListener('click', toggleCam);
    $('btnEnd').addEventListener('click', function () { finish('manual'); });

    window.addEventListener('pagehide', function () { stopTracks(); });
    window.addEventListener('beforeunload', function () { stopTracks(); });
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
    if (stream) stream.getAudioTracks().forEach(function (t) { t.enabled = micOn; });
    $('btnMic').classList.toggle('off', !micOn);
  }
  function toggleCam() {
    if (data.k === 'audio') return;
    camOn = !camOn;
    if (stream) stream.getVideoTracks().forEach(function (t) { t.enabled = camOn; });
    $('btnCam').classList.toggle('off', !camOn);
    $('camOff').hidden = camOn && $('localVideo').videoWidth > 0;
    $('localVideo').style.opacity = camOn ? '1' : '0';
  }
  function stopTracks() {
    if (stream) {
      stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
      stream = null;
    }
  }

  function finish(reason) {
    if (finished) return;
    finished = true;
    if (timer) clearInterval(timer);
    var secs = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
    stopTracks();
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
    $('btnJoin').addEventListener('click', startRoom);
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
