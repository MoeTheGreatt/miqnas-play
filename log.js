// Play log: what the game and the page say while someone plays. Off for everyone, unless the page is opened with
// the owner's own link, ?log=<key>; ?log=0 turns it off again. It is kept on the device and sent to the project's
// log by itself. Only the key's holder can add to that log, and the page can never read it.
// No names, accounts, chat or addresses: only the device, the game's numbers and its errors.
(() => {
  const FLAG = 'miqnas-log-on', KEY = 'miqnas-log/', BUDGET = 1800000;
  const HOME = 'https://vvfojsblstilxebvguit.supabase.co/rest/v1/rpc/log_play', PUBLIC = 'sb_publishable_9zbaA0VInpWdNxlI5gbzWw_AFo7gSZR';
  let store, pass;
  try { store = window.localStorage; pass = store.getItem(FLAG); } catch (e) { return; }
  const asked = /[?&]log=([\w-]+)/.exec(location.search);
  if (asked) {
    pass = asked[1] === '0' ? null : asked[1];
    try { pass ? store.setItem(FLAG, pass) : store.removeItem(FLAG); } catch (e) {}
    // The key does not stay in the address bar, where it could be shared by mistake.
    // An icon on the phone's home screen keeps its own storage, so it must carry the key itself: opened with &icon the
    // address stays, and without the manifest the phone saves this very address in the icon.
    if (pass && /[?&]icon\b/.test(location.search) && !navigator.standalone) document.querySelectorAll('link[rel=manifest]').forEach(l => l.remove());
    else try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
  }
  if (!pass || pass.length < 10) return;

  const session = new Date().toISOString().replace(/[:.]/g, '-'), t0 = performance.now();
  let chunk = 0, pending = [], last = {}, full = 0;
  const pieces = () => Object.keys(store).filter(k => k.startsWith(KEY)).sort();
  // Counted once here and kept up to date, so saving stays quick after hours of play.
  let kept = pieces(), size = kept.reduce((n, k) => n + store.getItem(k).length, 0);
  function drop() { const k = kept.shift(); size -= (store.getItem(k) || '').length; store.removeItem(k); }
  function save() {
    if (!pending.length) return;
    const text = pending.join('\n') + '\n', key = KEY + session + '/' + String(chunk).padStart(5, '0');
    while (kept.length && size + text.length > BUDGET) drop();
    for (;;) {
      try { store.setItem(key, text); kept.push(key); size += text.length; chunk++; pending = []; return; }
      catch (e) { if (!kept.length) return; drop(); }
    }
  }
  function write(kind, line) {
    if (kind === 's') {
      // Only what changed since the last second; everything once a minute.
      const now = {}; line.split(' ').forEach(p => { const i = p.indexOf('='); if (i > 0) now[p.slice(0, i)] = p.slice(i + 1); });
      const all = full++ % 60 === 0;
      line = Object.keys(now).filter(k => all || k === 't' || now[k] !== last[k]).map(k => k + '=' + now[k]).join(' ');
      last = now;
    }
    pending.push(kind + ' ' + line);
    if (kind !== 's' || pending.length >= 5) save();
  }
  const page = text => write('page', 'p=' + ((performance.now() - t0) / 1000).toFixed(1) + ' ' + text);
  window.miqnasLog = { on: true, write, page };

  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
  page('start ' + new Date().toString());
  page('device ' + navigator.userAgent);
  page(`screen ${innerWidth}x${innerHeight} dpr=${devicePixelRatio} cores=${navigator.hardwareConcurrency} memory=${navigator.deviceMemory || '?'} standalone=${!!navigator.standalone} online=${navigator.onLine} gpu=${gl ? gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : 'none'} astc=${!!(gl && gl.getExtension('WEBGL_compressed_texture_astc'))} s3tc=${!!(gl && gl.getExtension('WEBGL_compressed_texture_s3tc'))}`);
  if (gl) { const drop = gl.getExtension('WEBGL_lose_context'); if (drop) drop.loseContext(); }

  addEventListener('error', e => page('ERROR ' + (e.message || (e.target && e.target.src)) + ' @ ' + (e.filename || '') + ':' + (e.lineno || '')), true);
  addEventListener('unhandledrejection', e => page('REJECTED ' + String(e.reason && (e.reason.stack || e.reason)).slice(0, 500).replace(/\n/g, ' ')));
  document.addEventListener('webglcontextlost', () => page('GRAPHICS LOST'), true);
  document.addEventListener('webglcontextrestored', () => page('graphics restored'), true);
  document.addEventListener('visibilitychange', () => { page(document.hidden ? 'hidden' : 'shown'); if (document.hidden) deliver(true); });
  addEventListener('pagehide', () => { page('closed'); deliver(true); });
  addEventListener('resize', () => page(`size ${innerWidth}x${innerHeight}`));

  // A log that stops without "closed" or "hidden" is a tab the phone killed.
  const before = pieces().filter(k => !k.startsWith(KEY + session));
  if (before.length) {
    const end = store.getItem(before[before.length - 1]).trim().split('\n').pop();
    if (!/ (closed|hidden)$/.test(end)) page('LAST TIME ENDED SUDDENLY after: ' + end);
  }

  // Send what is not there yet, oldest first. A piece leaves the device once it has arrived, except the newest, which
  // tells the next start how this one ended. Without a connection everything simply waits.
  const sent = new Set();
  let sending = false;
  async function deliver(leaving) {
    if (sending && !leaving) return;
    const batch = []; let length = 0;
    for (const k of kept) {
      if (sent.has(k)) continue;
      const b = store.getItem(k) || '';
      if (batch.length >= 200 || length + b.length > (leaving ? 50000 : 300000)) break;
      length += b.length; batch.push(k);
    }
    if (!batch.length) return;
    sending = true;
    try {
      const answer = await fetch(HOME, {
        method: 'POST', keepalive: !!leaving, headers: { 'Content-Type': 'application/json', apikey: PUBLIC },
        body: JSON.stringify({ k: pass, pieces: batch.map(k => ({ s: k.slice(KEY.length, -6), n: +k.slice(-5), b: store.getItem(k) })) })
      });
      if (answer.ok && await answer.json() >= 0) {
        batch.forEach(k => sent.add(k));
        while (kept.length > 1 && sent.has(kept[0])) { sent.delete(kept[0]); drop(); }
      }
    } catch (e) { } finally { sending = false; }
  }
  setInterval(deliver, 20000, false);
  setTimeout(deliver, 4000, false);

  // For whoever reads the log.
  const GUIDE = `Miqnas play log, format 1. Written for an AI or a developer to read.
Sessions are separated by "=== start time (UTC)"; the last one is the newest.
Each line: kind, then name=value pairs or text. t = seconds since the game started, p = seconds since the page opened.
page  = the browser: device, downloads, errors, hidden/shown, GRAPHICS LOST, LAST TIME ENDED SUDDENLY (the phone killed the tab).
game  = the device as the game sees it. note = scene and focus changes. error = game errors, xN = times seen.
s     = once a second. ONLY FIELDS THAT CHANGED are written; a missing field keeps its last value. All fields are repeated every 60 lines.
long  = one frame over 50 ms and over twice the device's usual pace. All its fields are written.
fps, ms (average frame), worst (longest frame, ms), work / workMax (the game's own main-thread part, ms: a frame much longer than its work waited for the graphics chip or the browser), over33 / over50 (frames over 33 / 50 ms that second)
heap (wasm memory, MB; it never shrinks), used / reserved (Unity memory, MB), scripts (C# memory, MB), textures (MB), gc (collections since the last line)
screen (pixels drawn to), quality (level), scale (render scale), shadows (distance, m), time (game speed, 0 = stopped)
area, x / z (m, east / north), heading (degrees), kmh, mode, foot, paused, shotView, fov, dust (puffs in the air), wind (m/s)
prey, houbara, gazelle (animals alive), falcon (state), season, hour (game clock), plants / plantDraws / cover (drawn)
start, input, physics, pre, update, late, draw in "long": ms of that frame by engine phase (under 1 ms is left out); steps = physics steps in it.
groundTile=1 in "long": the ground collision tile was replaced in that frame. groundMs = ms of its last rebuild. plantsBefore / plants: drawn before / in it. plantBuild / plantDraw: ms preparing / drawing plants.
plantsLate (and the note "plants late") = plants finished only when already in view since the start: popping in, should stay 0.
farDraws, cells, stones: far plant draws, plant cells kept, stones drawn. plantBuildMax / plantDrawMax: worst ms that second.
note "left ground, still in memory": what stayed alive 9 s after leaving a ground and cleaning up (MB in brackets); nothing listed = all gone.
`;
  // It records by itself, with nothing to press. `miqnasLog.text()` gives the whole log with its guide.
  window.miqnasLog.text = () => { save(); return GUIDE + pieces().map(k => (k.endsWith('/00000') ? '\n=== ' + k.slice(KEY.length, -6) + '\n' : '') + store.getItem(k)).join(''); };

  // The owner's time-of-day buttons: only with the log on, and only while the game's menu is open.
  const HOURS = [['الفجر', 6.5], ['الصبح', 9.5], ['العصر', 16.1], ['الليل', 21]];
  let hour = -1, bar = null;
  window.miqnasLog.hour = show => { if (!bar) times(); if (bar.hidden !== !show) bar.hidden = !show; return hour; };
  function times() {
    const css = document.createElement('style');
    css.textContent = `#ptime{position:fixed;z-index:8;top:calc(env(safe-area-inset-top) + 46px);left:50%;transform:translateX(-50%);display:flex;direction:rtl;gap:6px}
#ptime[hidden]{display:none}
#ptime button{width:54px;height:44px;padding:0;border:0;background:none;font:600 13px system-ui,sans-serif;color:#f3e3c3;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
#ptime span{display:block;padding:5px 0;border-radius:8px;background:#201910b0;border:1px solid #c98a3c80}
#ptime #pver{align-self:center;padding:0 4px;font:500 11px system-ui,sans-serif;color:#f3e3c3a0;background:none;border:0;direction:ltr}
#ptime [aria-pressed=true] span{background:#f3c97a;color:#201910}`;
    bar = document.createElement('section'); bar.id = 'ptime'; bar.setAttribute('aria-label', 'وقت التجربة');
    ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup'].forEach(n => bar.addEventListener(n, e => e.stopPropagation()));
    HOURS.forEach(([name, at]) => {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
      const t = document.createElement('span'); t.textContent = name; b.append(t);
      // Pressing the chosen one again goes back to the real time.
      b.onclick = () => { hour = hour === at ? -1 : at; [...bar.querySelectorAll("button")].forEach((c, i) => c.setAttribute('aria-pressed', String(HOURS[i][1] === hour))); page('TIME set to ' + (hour < 0 ? 'server' : hour)); b.blur(); };
      bar.append(b);
    });
    // The release number, so the owner can tell which version he is on.
    const ver = document.createElement('span'); ver.id = 'pver';
    ver.textContent = ((document.querySelector('script[src*="log.js?v="]') || {}).src || '').split('v=')[1] || '';
    bar.append(ver);
    document.head.append(css); document.body.append(bar);
  }
})();
