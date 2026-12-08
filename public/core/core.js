// Core: the behavior every game shares, and nothing else.
// It reads the address, fits the frame to the window, keeps a small record, plays sounds, draws effects,
// runs the tutorial and the self-test, and measures a screen against the size rules.
// Every color, face and shape belongs to the game. One global: Core.
(function (root) {
  'use strict';
  var doc = root.document;
  var W = 390, H = 512;
  var Core = { H: H };

  // ---- the address: #day=3&w=320&embed=1&mute=1&demo=play&tut=0 -------------------------------
  var DEMOS = ['start', 'play', 'result', 'community', 'tutorial', 'help', 'selftest'];
  function readOpts() {
    var raw = {};
    String(root.location.hash || '').replace(/^#/, '').split('&').forEach(function (p) {
      if (!p) return;
      var i = p.indexOf('=');
      try { raw[decodeURIComponent(i < 0 ? p : p.slice(0, i))] = i < 0 ? '1' : decodeURIComponent(p.slice(i + 1)); } catch (e) {}
    });
    var day = parseInt(raw.day, 10);
    return {
      day: day >= 1 ? day : 0,
      // The narrow layout, when the address asks for it or the window is so narrow that the wide one would be drawn small.
      w: raw.w === '320' || (raw.w !== '390' && root.innerWidth > 0 && root.innerWidth < 364) ? 320 : W,
      embed: !!raw.embed && raw.embed !== '0',
      mute: !!raw.mute && raw.mute !== '0',
      demo: DEMOS.indexOf(raw.demo) >= 0 ? raw.demo : '',
      tut: raw.tut === '0' ? 'off' : raw.tut === '1' ? 'on' : '',
      raw: raw
    };
  }
  Core.opts = readOpts();
  var calm = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  // still: draw end states only. True on any demo address (a picture, which must never wait) and for a player who
  // asked for less motion (who still needs time to see what happened). Core.opts.demo tells the two apart: only a
  // demo address skips a pause or hides a word.
  Core.still = calm || !!Core.opts.demo;
  // A new address means a new page: every option is read once, at the top.
  root.addEventListener('hashchange', function () { root.location.reload(); });

  // The day to play, from 1 to count. With no day in the address it is day 1.
  Core.day = function (count) { var d = Core.opts.day || 1; return count ? (d - 1) % count + 1 : d; };

  // ---- small tools ---------------------------------------------------------------------------
  // Calls fn after ms of drawn frames, so it waits while the page is hidden. Returns a function that cancels it.
  Core.after = function (ms, fn) {
    var start = null, live = true;
    function tick(now) {
      if (!live) return;
      if (start === null) start = now;
      if (now - start >= ms) { live = false; fn(); } else root.requestAnimationFrame(tick);
    }
    root.requestAnimationFrame(tick);
    return function () { live = false; };
  };
  // The same, but at once on a demo address: use it for a pause that is only there to be watched, so a demo jump and
  // the self-test never wait for it. A player who asked for less motion still gets the pause.
  Core.soon = function (ms, fn) { if (Core.opts.demo) { fn(); return function () {}; } return Core.after(ms, fn); };
  // By the clock, not by frames: it fires while the page is hidden too.
  Core.wait = function (ms) { return new Promise(function (res) { root.setTimeout(res, ms); }); };
  // Calls fn(n) every ms of drawn frames, n counting from 0: a ticker for sprite frames and blinking cursors.
  // It rests while the page is hidden and never runs when still. Returns a function that stops it.
  Core.every = function (ms, fn) {
    if (Core.still) return function () {};
    if (!(ms > 0)) ms = 16;
    var live = true, last = null, n = 0;
    function tick(now) {
      if (!live) return;
      if (last === null || now - last > ms * 4 + 100) last = now;   // the first frame, or back from being hidden
      while (live && now - last >= ms) { last += ms; fn(n++); }
      if (live) root.requestAnimationFrame(tick);
    }
    root.requestAnimationFrame(tick);
    return function () { live = false; };
  };
  // A point on a circle, for laying things round a dial. 0 degrees is at the top and the angle grows clockwise.
  Core.polar = function (cx, cy, r, deg) { var a = (deg - 90) * Math.PI / 180; return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }; };
  // A dice that rolls the same every time: a function giving 0 to 1.
  Core.seeded = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  var loose = Core.seeded(20261208);   // for things that only need to differ: a burst, a pitch
  function between(r) { return typeof r === 'number' ? r : r[0] + (r[1] - r[0]) * loose(); }
  function pick(list) { return list[Math.floor(loose() * list.length) % list.length]; }
  function make(tag, cls) { var e = doc.createElement(tag); if (cls) e.className = cls; return e; }
  // How many words are in a line. A word has a letter or a digit in it, so "?" and a dash are not words.
  function wordsIn(s) { return String(s == null ? '' : s).split(/\s+/).filter(function (w) { return /[A-Za-z0-9\u00C0-\u024F]/.test(w); }).length; }

  // A small record kept in the browser. In the real build this is the player's row on the server.
  // On a demo address nothing is read or written, so a picture is always the same.
  var KEY = 'gotd-prototypes';
  var mem = {};   // what was set in this visit, for a browser that refuses to keep anything
  function readStore() { var s = null; try { s = JSON.parse(root.localStorage.getItem(KEY)); } catch (e) {} return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; }
  Core.store = {
    get: function (k, fallback) { if (Core.opts.demo) return fallback; var s = readStore(); return k in mem ? mem[k] : k in s ? s[k] : fallback; },
    set: function (k, v) { if (Core.opts.demo) return; mem[k] = v; try { var s = readStore(); s[k] = v; root.localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  };

  // ---- the frame -----------------------------------------------------------------------------
  var frame = null, scale = 1;
  function fit() {
    if (!frame) return;
    var el = doc.documentElement, s = Math.min(el.clientWidth / Core.opts.w, el.clientHeight / H);
    scale = Math.max(0.4, Math.min(s, 3));
    if (Math.abs(scale - 1) < 0.015) scale = 1;
    frame.style.transform = scale === 1 ? '' : 'scale(' + scale + ')';
    sizeLayer();
  }
  // Sets the frame's width, marks it still or not, and scales it to fill the window it is in.
  Core.mount = function (el) {
    frame = el || doc.getElementById('frame');
    frame.setAttribute('data-w', String(Core.opts.w));
    frame.style.width = Core.opts.w + 'px';
    frame.classList.toggle('still', Core.still);
    fit();
    root.addEventListener('resize', fit);
    return frame;
  };
  Core.scale = function () { return scale; };
  // Where something is, in frame pixels. Takes an element, a selector, a list of elements, a point { x, y }, a region
  // { x, y, w, h } that is already in frame pixels, or a list that mixes them. Gives { x, y, w, h, cx, cy }.
  // Things that are not drawn are left out. With nothing left it gives the middle of the frame.
  Core.box = function (t) {
    var mid = { x: Core.opts.w / 2, y: H / 2, w: 0, h: 0, cx: Core.opts.w / 2, cy: H / 2 };
    if (!t || !frame) return mid;
    if (typeof t === 'string') t = frame.querySelectorAll(t);
    var list = t.getBoundingClientRect || typeof t.length !== 'number' ? [t] : Array.prototype.slice.call(t), f = frame.getBoundingClientRect();
    var l = Infinity, tp = Infinity, r = -Infinity, b = -Infinity;
    list.forEach(function (e) {
      var x, y, w, h, q;
      if (!e) return;
      if (e.getBoundingClientRect) {
        if (e.getClientRects && !e.getClientRects().length) return;
        q = e.getBoundingClientRect();
        x = (q.left - f.left) / scale - frame.clientLeft; y = (q.top - f.top) / scale - frame.clientTop; w = q.width / scale; h = q.height / scale;
      } else { x = +e.x || 0; y = +e.y || 0; w = +e.w || 0; h = +e.h || 0; }
      l = Math.min(l, x); tp = Math.min(tp, y); r = Math.max(r, x + w); b = Math.max(b, y + h);
    });
    if (l === Infinity) return mid;
    return { x: l, y: tp, w: r - l, h: b - tp, cx: (l + r) / 2, cy: (tp + b) / 2 };
  };
  // Where a tap landed, in frame pixels. Never read clientX or offsetX yourself: they are wrong at every scale but 1.
  Core.point = function (ev) {
    if (!frame || !ev) return { x: 0, y: 0 };
    var f = frame.getBoundingClientRect();
    return { x: (ev.clientX - f.left) / scale - frame.clientLeft, y: (ev.clientY - f.top) / scale - frame.clientTop };
  };

  // ---- sound ---------------------------------------------------------------------------------
  // Sounds are recorded samples carried as text in the game's sounds.js. They are decoded when the page loads,
  // and nothing is heard until the first tap.
  var AC = root.AudioContext || root.webkitAudioContext, OAC = root.OfflineAudioContext || root.webkitOfflineAudioContext;
  var snd = { ctx: null, out: null, buffers: {}, pending: {}, muted: Core.opts.mute || !!Core.store.get('mute', false), level: 0.9, touched: false, live: [], lastTake: {}, gen: {}, jobs: [] };
  var CLIMB = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];   // a five-note scale in semitones: any two steps sound well together
  function bytes(uri) {
    var b = root.atob(uri.slice(uri.indexOf(',') + 1)), u = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return u.buffer;
  }
  function decode(ctx, buf) {
    return new Promise(function (res, rej) { var p = ctx.decodeAudioData(buf, res, rej); if (p && p.catch) p.catch(function () {}); });
  }
  function wake() {
    if (!AC || Core.opts.demo) return null;
    if (!snd.ctx) {
      try { snd.ctx = new AC(); } catch (e) { return null; }
      snd.out = snd.ctx.createGain();
      snd.out.gain.value = snd.muted ? 0 : snd.level;
      var squash = snd.ctx.createDynamicsCompressor();
      snd.out.connect(squash); squash.connect(snd.ctx.destination);
    }
    // Any state but running is woken: a phone leaves the context "interrupted" after a call, and only a tap brings it back.
    if (snd.ctx.state !== 'running' && snd.ctx.state !== 'closed' && !doc.hidden) { var p = snd.ctx.resume(); if (p && p.catch) p.catch(function () {}); }
    return snd.ctx;
  }
  ['pointerup', 'click', 'keydown'].forEach(function (name) { doc.addEventListener(name, function () { snd.touched = true; if (!snd.muted) wake(); }, true); });
  doc.addEventListener('visibilitychange', function () {
    if (!snd.ctx) return;
    var p = doc.hidden ? snd.ctx.suspend() : snd.ctx.resume();
    if (p && p.catch) p.catch(function () {});
  });
  Core.sound = {
    // map: { name: 'data:audio/wav;base64,...' }, the SOUNDS global from sounds.js. Gives a promise of the names that
    // are ready. It never fails: a sound that will not decode is left out and named in the console.
    load: function (map) {
      if (!OAC || !map || Core.opts.demo) return Promise.resolve([]);
      var off;
      try { off = new OAC(1, 1, 44100); } catch (e) { return Promise.resolve([]); }
      var all = Promise.all(Object.keys(map).map(function (name) {
        var job;
        try { job = decode(off, bytes(map[name])); } catch (e) { job = Promise.reject(e); }
        return snd.pending[name] = job.then(
          function (b) { snd.buffers[name] = b; delete snd.pending[name]; },
          function () { delete snd.pending[name]; if (root.console && root.console.warn) root.console.warn('Core.sound: "' + name + '" did not decode'); });
      })).then(function () { return Object.keys(snd.buffers); });
      snd.jobs.push(all);
      return all;
    },
    // name: one sound, or a list of takes of the same sound. From a list one is picked, never the same twice running.
    // o: vol 0 to 1, rate, semi (semitones up or down), vary (0.06 means 6 per cent either way), delay in ms,
    //    solo (an earlier voice of this sound is faded out first, so quick taps do not pile up)
    play: function (name, o) {
      o = o || {};
      if (Array.isArray(name)) {
        if (!name.length) return;
        var key = name.join('|'), k = Math.floor(loose() * name.length) % name.length;
        if (name.length > 1 && name[k] === snd.lastTake[key]) k = (k + 1) % name.length;
        snd.lastTake[key] = name[k];
        name = name[k];
      }
      if (snd.muted || !snd.touched) return;
      var ctx = wake();
      if (!ctx) return;
      var buf = snd.buffers[name];
      if (!buf) {
        if (snd.pending[name] && !o.late) {   // still decoding: play it when it is ready, unless it is stopped first
          var later = { late: true }, q, gen = snd.gen[name] || 0;
          for (q in o) later[q] = o[q];
          snd.pending[name].then(function () { if ((snd.gen[name] || 0) === gen) Core.sound.play(name, later); });
        }
        return;
      }
      if (o.solo) Core.sound.stop(name);
      var src = ctx.createBufferSource(), g = ctx.createGain();
      var rate = (o.rate || 1) * Math.pow(2, (o.semi || 0) / 12);
      if (o.vary) rate *= 1 + (loose() * 2 - 1) * o.vary;
      src.buffer = buf;
      src.playbackRate.value = rate;
      g.gain.value = o.vol == null ? 1 : o.vol;
      src.connect(g); g.connect(snd.out);
      var voice = { name: name, src: src, g: g };
      snd.live.push(voice);
      src.onended = function () { var at = snd.live.indexOf(voice); if (at >= 0) snd.live.splice(at, 1); };
      src.start(ctx.currentTime + (o.delay || 0) / 1000);
    },
    // A run of right moves: the same sound one step higher each time. n counts from 0 and holds at the top step.
    climb: function (name, n, o) {
      var c = {}, k;
      for (k in (o || {})) c[k] = o[k];
      c.semi = (c.semi || 0) + CLIMB[Math.max(0, Math.min(CLIMB.length - 1, n | 0))];
      Core.sound.play(name, c);
    },
    // Fades out every voice of one sound, or of every sound when no name is given. Voices still waiting on a delay go too.
    stop: function (name) {
      Object.keys(snd.pending).forEach(function (p) { if (!name || p === name) snd.gen[p] = (snd.gen[p] || 0) + 1; });   // a play still waiting on its decode is called off too
      if (!snd.ctx) return;
      var now = snd.ctx.currentTime;
      snd.live.slice().forEach(function (v) {
        if (name && v.name !== name) return;
        try { v.g.gain.setTargetAtTime(0, now, 0.012); v.src.stop(now + 0.08); } catch (e) {}
        var at = snd.live.indexOf(v);
        if (at >= 0) snd.live.splice(at, 1);
      });
    },
    // A phrase of notes whose picture keeps time. notes: [{ name, at (ms from the start), semi, vol }]. Every note is
    // laid out up front, and onNote(i, note) is called as each falls due: by the sound's own clock while it runs, by
    // drawn frames when the game is muted or not yet woken by a tap. On a demo address every note is called at once.
    // Returns a function that stops the sound and the calls.
    phrase: function (notes, onNote) {
      var order = (notes || []).map(function (n, i) { return { n: n, i: i, at: +n.at || 0 }; }).sort(function (p, q) { return p.at - q.at || p.i - q.i; });
      function call(p) { if (onNote) onNote(p.i, p.n); }
      if (Core.opts.demo) { order.forEach(call); return function () {}; }
      var ctx = !snd.muted && snd.touched ? wake() : null, t0 = ctx ? ctx.currentTime : 0, next = 0, live = true, last = null, shown = 0;
      if (ctx) order.forEach(function (p) { Core.sound.play(p.n.name, { delay: p.at, semi: p.n.semi, vol: p.n.vol }); });
      root.requestAnimationFrame(function tick(now) {
        if (!live) return;
        if (last !== null) shown += Math.min(100, now - last);   // a long gap is the page coming back from being hidden
        last = now;
        var ms = ctx && ctx.state === 'running' ? (ctx.currentTime - t0) * 1000 : shown;
        while (live && next < order.length && order[next].at <= ms) call(order[next++]);
        if (live && next < order.length) root.requestAnimationFrame(tick);
      });
      return function () {
        if (!live) return;
        live = false;
        if (ctx) order.forEach(function (p) { [].concat(p.n.name).forEach(function (name) { Core.sound.stop(name); }); });
      };
    },
    has: function (name) { return !!(snd.buffers[name] || snd.pending[name]); },
    // The names that are decoded and ready to play.
    ready: function () { return Object.keys(snd.buffers); },
    mute: function (on) {
      snd.muted = !!on;
      Core.store.set('mute', snd.muted);
      if (snd.out) snd.out.gain.value = snd.muted ? 0 : snd.level;
      if (!snd.muted && snd.touched) wake();
      return snd.muted;
    },
    toggle: function () { return Core.sound.mute(!snd.muted); }
  };
  Object.defineProperty(Core.sound, 'muted', { get: function () { return snd.muted; } });
  // True when a sound played now would be heard: not muted, woken by a tap, and the context running. It turns true a
  // moment after the first tap, not inside it.
  Object.defineProperty(Core.sound, 'audible', { get: function () { return !snd.muted && snd.touched && !!snd.ctx && snd.ctx.state === 'running'; } });

  // ---- ready ---------------------------------------------------------------------------------
  // Core.ready: a promise that settles when every face the page declares has loaded and every sound given to
  // Core.sound.load has decoded or failed. It never fails, and it stops waiting after six seconds. Each time it is
  // read it covers what has been asked for so far, so read it after the sounds are handed over.
  function faces() {
    var jobs = [];
    if (!doc.fonts) return Promise.resolve();
    try { doc.fonts.forEach(function (f) { if (f.status === 'unloaded') jobs.push(f.load().then(null, function () {})); }); } catch (e) {}
    return Promise.all(jobs).then(function () { return doc.fonts.ready; });
  }
  Object.defineProperty(Core, 'ready', { get: function () {
    var all = Promise.all([faces()].concat(snd.jobs)).then(null, function () {});
    return new Promise(function (res) {
      var late = root.setTimeout(res, 6000);
      all.then(function () { root.clearTimeout(late); res(); });
    });
  } });

  // ---- effects -------------------------------------------------------------------------------
  // One canvas over the frame for particles, and a few motions for elements. Shape, color, size, gravity and
  // stepped motion are all options, so each game's burst is made of its own material.
  var fx = { canvas: null, g: null, parts: [], running: false, last: 0, dpr: 1 };
  var MAX_PARTS = 400;
  // The canvas is as large as the frame is drawn, so it is sized again whenever the frame is fitted to its window.
  function sizeLayer() {
    if (!fx || !fx.canvas || !frame) return;
    fx.dpr = Math.min(3, (root.devicePixelRatio || 1) * Math.max(1, scale));
    var w = Math.round(frame.clientWidth * fx.dpr), h = Math.round(frame.clientHeight * fx.dpr);
    if (fx.canvas.width !== w || fx.canvas.height !== h) { fx.canvas.width = w; fx.canvas.height = h; }
  }
  // A game that redraws the whole frame takes the canvas out with it, so it is put back whenever it is wanted.
  function layer() {
    if (!frame) return null;
    if (!fx.canvas) {
      fx.canvas = make('canvas', 'fx-layer');
      fx.canvas.setAttribute('aria-hidden', 'true');
      fx.g = fx.canvas.getContext('2d');
    }
    if (!fx.canvas.isConnected) { frame.appendChild(fx.canvas); sizeLayer(); }
    return fx.canvas;
  }
  function star(g, r) {
    g.beginPath();
    for (var i = 0; i < 10; i++) { var a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); }
    g.closePath(); g.fill();
  }
  function drawPart(g, p) {
    var k = p.age / p.life, alpha = !p.fade || k < p.hold ? 1 : 1 - (k - p.hold) / (1 - p.hold);
    var s = p.size * (1 - k * p.shrink) * (1 + k * p.grow), x = p.x, y = p.y;
    if (p.step) { x = Math.round(x / p.step) * p.step; y = Math.round(y / p.step) * p.step; s = Math.max(p.step, Math.round(s / p.step) * p.step); }
    if (s <= 0 || alpha <= 0) return;
    g.globalAlpha = alpha; g.fillStyle = p.color; g.strokeStyle = p.color;
    if (p.shape === 'ring') { g.lineWidth = p.line; g.beginPath(); g.arc(x, y, s / 2, 0, 6.2832); g.stroke(); return; }
    if (p.shape === 'circle') { g.beginPath(); g.arc(x, y, s / 2, 0, 6.2832); g.fill(); return; }
    if (p.shape === 'line') {
      g.lineWidth = Math.max(1, s / 3); g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - p.vx * 0.05, y - p.vy * 0.05); g.stroke(); return;
    }
    if (p.shape === 'square' && p.step) { g.fillRect(x - s / 2, y - s / 2, s, s); return; }
    g.save(); g.translate(x, y);
    if (!p.step) g.rotate(p.rot);
    if (p.shape === 'square') g.fillRect(-s / 2, -s / 2, s, s);
    else if (p.shape === 'rect') { g.scale(1, Math.cos(p.age / 1000 * p.flip + p.seed * 6.2832)); g.fillRect(-s / 2, -s * 0.3, s, s * 0.6); }
    else if (p.shape === 'tri') { g.beginPath(); g.moveTo(0, -s / 2); g.lineTo(s / 2, s / 2); g.lineTo(-s / 2, s / 2); g.closePath(); g.fill(); }
    else if (p.shape === 'star') star(g, s / 2);
    else if (p.shape === 'spark') { g.fillRect(-s / 2, -s / 10, s, s / 5); g.fillRect(-s / 10, -s / 2, s / 5, s); }
    else if (p.shape === 'text') { g.font = p.font.replace('%', String(Math.round(s))); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.glyph, 0, 0); }
    else if (p.shape === 'image' && p.img && p.img.complete && p.img.naturalWidth) { g.imageSmoothingEnabled = !p.step; g.drawImage(p.img, -s / 2, -s / 2, s, s); }
    g.restore();
  }
  function loop(now) {
    var g = fx.g, dt = Math.min(0.05, (now - fx.last) / 1000 || 0.016), keep = [];
    fx.last = now;
    g.setTransform(fx.dpr, 0, 0, fx.dpr, 0, 0);
    g.clearRect(0, 0, frame.clientWidth, frame.clientHeight);
    for (var i = 0; i < fx.parts.length; i++) {
      var p = fx.parts[i];
      p.age += dt * 1000;
      if (p.age < 0) { keep.push(p); continue; }
      if (p.age >= p.life) continue;
      var d = Math.pow(p.drag, dt * 60);
      p.vy += p.g * dt; p.vx *= d; p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.sway) p.x += Math.sin(p.age / 1000 * p.sway + p.seed * 6.2832) * p.swing * dt;
      drawPart(g, p);
      keep.push(p);
    }
    g.globalAlpha = 1;
    fx.parts = keep;
    if (keep.length) root.requestAnimationFrame(loop); else fx.running = false;
  }
  function run() { if (!fx.running) { fx.running = true; fx.last = root.performance.now(); root.requestAnimationFrame(loop); } }
  var BURST = { count: 16, colors: ['#ffffff'], shape: 'square', size: [5, 10], speed: [90, 260], angle: -90, spread: 360, gravity: 600,
    drag: 0.985, life: [450, 800], spin: 8, fade: true, hold: 0.5, shrink: 0, grow: 0, step: 0, line: 3, delay: 0, stagger: 0,
    area: false, sway: 0, swing: 0, flip: 9, font: '700 %px sans-serif' };
  function withDefaults(o) { var out = {}, k; for (k in BURST) out[k] = BURST[k]; for (k in (o || {})) out[k] = o[k]; return out; }
  function emit(x, y, o, i) {
    if (fx.parts.length >= MAX_PARTS) return;
    var ang = (o.angle + (loose() - 0.5) * o.spread) * Math.PI / 180, sp = between(o.speed);
    fx.parts.push({ x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, g: o.gravity, drag: o.drag, life: between(o.life),
      age: -o.delay - i * o.stagger, size: between(o.size), rot: loose() * 6.2832, vr: (loose() - 0.5) * 2 * o.spin,
      color: pick(o.colors), shape: o.shapes ? pick(o.shapes) : o.shape, fade: o.fade, hold: o.hold, shrink: o.shrink, grow: o.grow,
      step: o.step, line: o.line, sway: o.sway, swing: o.swing, flip: o.flip, seed: loose(), font: o.font,
      glyph: o.glyphs ? pick(o.glyphs) : '', img: o.images ? pick(o.images) : null });
  }
  Core.fx = {
    // A burst from a thing or a point. See BURST above for every option; shapes: square, rect, circle, ring, tri, star,
    // spark, line, text (with glyphs and font), image (with images). step snaps motion to a grid for pixel art.
    burst: function (at, o) {
      if (Core.still || !frame || !layer()) return;
      o = withDefaults(o);
      var b = Core.box(at), n = Math.min(o.count, 160);
      for (var i = 0; i < n; i++) emit(b.cx + (o.area ? (loose() - 0.5) * b.w : 0), b.cy + (o.area ? (loose() - 0.5) * b.h : 0), o, i);
      run();
    },
    // Pieces falling from the top of the frame, for a win.
    confetti: function (o) {
      if (Core.still || !frame || !layer()) return;
      o = withDefaults(Object.assign({ count: 90, shapes: ['rect', 'square', 'circle'], size: [7, 13], speed: [40, 160], angle: 90, spread: 70,
        gravity: 260, drag: 0.99, life: [1700, 2600], spin: 10, hold: 0.8, sway: 5, swing: 50, stagger: 7 }, o || {}));
      var n = Math.min(o.count, 200);
      for (var i = 0; i < n; i++) emit(loose() * frame.clientWidth, -12 - loose() * 50, o, i);
      run();
    },
    // One ring that opens and fades, for a tap or a right answer.
    ring: function (at, o) {
      if (Core.still || !frame || !layer()) return;
      o = Object.assign({ color: '#ffffff', size: 24, to: 90, ms: 420, line: 4 }, o || {});
      var b = Core.box(at);
      emit(b.cx, b.cy, withDefaults({ colors: [o.color], shape: 'ring', size: o.size, speed: 0, gravity: 0, life: o.ms, grow: o.to / o.size - 1, hold: 0.2, line: o.line, step: o.step || 0 }), 0);
      run();
    },
    clear: function () { fx.parts = []; },
    // Calls fn after ms, or at a tap in the frame, whichever comes first: a celebration that a tap may skip. A tap in
    // the first min ms (300) does not skip, so the tap that won is not the tap that skips. The skipping tap still
    // lands on whatever is under it, so refuse moves once the day is over. On a demo address fn is called at once.
    // Returns a function that calls it off.
    hold: function (ms, fn, min) {
      if (Core.opts.demo || !frame) { fn(); return function () {}; }
      var done = false, cancel = null, t0 = root.performance.now();
      function go() {
        if (done) return;
        done = true;
        frame.removeEventListener('click', tap, true);
        if (cancel) cancel();
        fn();
      }
      function tap() { if (root.performance.now() - t0 >= (min == null ? 300 : min)) go(); }
      frame.addEventListener('click', tap, true);
      cancel = Core.after(ms, go);
      return function () { if (!done) { done = true; frame.removeEventListener('click', tap, true); cancel(); } };
    },
    // The element squashes and springs back. It moves the scale property, so a transform of the game's own is left
    // alone. o: scale, ms, and steps for pixel art: the squash shows at once and the motion jumps, never glides.
    pop: function (el, o) {
      if (Core.still || !el || !el.animate) return;
      o = o || {};
      var k = o.scale || 0.88;
      el.animate({ scale: [1, k, 1 + (1 - k) * 0.6, 1] }, { duration: o.ms || 190, easing: o.steps ? 'steps(' + (o.steps | 0) + ', start)' : 'ease-out' });
    },
    // A refused move. It moves the translate property. o.steps, for pixel art: that many jumps between whole pixels.
    shake: function (el, px, ms, o) {
      if (Core.still || !el || !el.animate) return;
      px = px || 6;
      var n = o && o.steps ? o.steps | 0 : 0, keys = ['0 0', px + 'px 0', -px + 'px 0', px * 0.6 + 'px 0', -px * 0.4 + 'px 0', '0 0'], j;
      if (n > 0) {
        for (keys = ['0 0'], j = 1; j < n; j++) keys.push(Math.round(px * (j % 2 ? 1 : -1) * (1 - (j - 1) / n)) + 'px 0');
        keys.push('0 0');
      }
      el.animate({ translate: keys }, { duration: ms || 300, easing: n > 0 ? 'steps(' + n + ', start)' : 'ease-out' });
    },
    // Puts a class on for ms, then takes it off: a flash of the game's own design. A second flash of the same class
    // starts the time again. On a demo address it comes straight off.
    flash: function (el, cls, ms) {
      if (!el) return;
      el.classList.add(cls);
      var turn = el['_flash' + cls] = (el['_flash' + cls] || 0) + 1;
      Core.after(Core.opts.demo ? 0 : (ms || 300), function () { if (el['_flash' + cls] === turn) el.classList.remove(cls); });
    },
    // A word or number that rises from a thing and fades. The game styles the class. o: rise, ms, and steps for pixel
    // art (it sits on whole pixels and steps up without fading). For a player who asked for less motion the word
    // shows without the rise. On a demo address there is none.
    float: function (at, text, cls, o) {
      if (Core.opts.demo || !frame) return null;
      o = o || {};
      var b = Core.box(at), el = make('div', 'fx-float' + (cls ? ' ' + cls : '')), ms = o.ms || 800, n = o.steps | 0, rise = o.rise || 44;
      el.textContent = text;
      frame.appendChild(el);
      var half = el.offsetWidth / 2 + 6, x = Math.max(half, Math.min(frame.clientWidth - half, b.cx)), y = Math.max(24, b.y);
      el.style.left = x + 'px'; el.style.top = y + 'px';
      if (n > 0) {
        el.style.translate = '0 0';
        el.style.left = Math.round(x - el.offsetWidth / 2) + 'px'; el.style.top = Math.round(y - el.offsetHeight / 2) + 'px';
      }
      if (Core.still || !el.animate) { root.setTimeout(function () { el.remove(); }, ms + 400); return el; }
      var a = n > 0 ? el.animate({ translate: ['0 0', '0 ' + -Math.round(rise / n) * n + 'px'] }, { duration: ms, easing: 'steps(' + n + ', end)' })
        : el.animate({ translate: ['-50% -50%', '-50% calc(-50% - ' + rise + 'px)'], opacity: [0, 1, 1, 0], scale: [0.6, 1.12, 1, 1] }, { duration: ms, easing: 'ease-out' });
      a.onfinish = a.oncancel = function () { el.remove(); };
      return el;
    },
    // Counts the first number shown in el up or down to a value: "0 of 6" counts to "3 of 6" with a fmt that writes
    // the rest. A second count on the same element takes over from the first. When still it jumps to the end.
    countUp: function (el, to, ms, fmt) {
      fmt = fmt || function (n) { return String(n); };
      var m = /-?\d+(\.\d+)?/.exec(String(el.textContent).replace(/,/g, '')), from = m ? parseFloat(m[0]) : 0, turn = el._count = (el._count || 0) + 1;
      if (Core.still || from === to) { el.textContent = fmt(to); return; }
      var start = null, dur = ms || 500;
      (function tick(now) {
        if (el._count !== turn) return;
        if (start === null) start = now === undefined ? root.performance.now() : now;
        var k = Math.min(1, ((now === undefined ? start : now) - start) / dur);
        el.textContent = fmt(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
        if (k < 1) root.requestAnimationFrame(tick);
      })();
    },
    // Things slide from where they were to where they are. It notes where each element is, calls change() (reorder
    // the same nodes, do not rebuild them), then moves each from its old place to its new one with the translate
    // property. o: ms (260), ease, and steps for pixel art. Gives a promise that settles when the slide is over.
    // When still it only calls change().
    move: function (els, change, o) {
      o = o || {};
      var list = Array.prototype.slice.call(typeof els === 'string' ? frame.querySelectorAll(els) : els && els.nodeType ? [els] : els || []);
      var was = list.map(function (e) { return e.getClientRects().length ? Core.box(e) : null; });
      change();
      if (Core.still) return Promise.resolve();
      var ms = o.ms || 260, n = o.steps | 0;
      return Promise.all(list.map(function (e, i) {
        if (e._move) { try { e._move.cancel(); } catch (err) {} e._move = null; }   // an earlier slide ends where it had got to
        if (!was[i] || !e.animate || !e.getClientRects().length) return null;
        var now = Core.box(e), dx = was[i].x - now.x, dy = was[i].y - now.y, keys = [dx + 'px ' + dy + 'px', '0 0'], j;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return null;
        if (n > 0) for (keys = [], j = 0; j <= n; j++) keys.push(Math.round(dx * (1 - j / n)) + 'px ' + Math.round(dy * (1 - j / n)) + 'px');
        var a = e._move = e.animate({ translate: keys }, { duration: ms, easing: n > 0 ? 'steps(' + n + ', start)' : (o.ease || 'ease-out') });
        return a.finished.then(function () { if (e._move === a) e._move = null; }, function () {});
      })).then(function () {});
    },
    // Moves a number over time: a needle that sweeps, a bar that grows. o: from (0), to (1), ms (400), ease (a
    // function of 0 to 1), steps, tick(value), done(). When still it calls tick(to) and done() at once.
    // Returns a function that stops it where it is.
    tween: function (o) {
      var from = o.from == null ? 0 : o.from, to = o.to == null ? 1 : o.to, ease = o.ease || function (k) { return 1 - Math.pow(1 - k, 3); };
      if (Core.still) { if (o.tick) o.tick(to); if (o.done) o.done(); return function () {}; }
      var start = null, live = true;
      root.requestAnimationFrame(function step(now) {
        if (!live) return;
        if (start === null) start = now;
        var raw = Math.min(1, (now - start) / (o.ms || 400)), k = o.steps ? Math.ceil(raw * o.steps) / o.steps : raw;
        if (o.tick) o.tick(from + (to - from) * ease(k));
        if (raw < 1) root.requestAnimationFrame(step); else { live = false; if (o.done) o.done(); }
      });
      return function () { live = false; };
    }
  };

  // ---- words that must fit ---------------------------------------------------------------------
  // How many lines the text in el takes, as it is laid out now. 0 when it is not drawn.
  Core.lines = function (el) {
    var rects = [], walk = doc.createTreeWalker(el, 4), range = doc.createRange(), node, n = 0, bottom = -Infinity;
    while ((node = walk.nextNode())) {
      range.selectNodeContents(node);
      Array.prototype.forEach.call(range.getClientRects(), function (q) { if (q.width > 0 && q.height > 0) rects.push(q); });
    }
    rects.sort(function (p, q) { return p.top - q.top; });
    rects.forEach(function (q) { if ((q.top + q.bottom) / 2 >= bottom) { n++; bottom = q.bottom; } });
    return n;
  };
  // Steps the size of el's text down, a pixel at a time and never under min (16), until it fits its box on one line.
  // Gives the size it ended on, or 0 when it does not fit even at min. It starts again from the style sheet's size
  // each time, and el needs a width of its own.
  Core.fitText = function (el, min) {
    el.style.fontSize = '';
    el.style.whiteSpace = 'nowrap';
    var px = parseFloat(root.getComputedStyle(el).fontSize);
    min = min || 16;
    while (el.scrollWidth > el.clientWidth + 1 && px > min) { px = Math.max(min, px - 1); el.style.fontSize = px + 'px'; }
    return el.scrollWidth > el.clientWidth + 1 ? 0 : px;
  };

  // ---- the tutorial --------------------------------------------------------------------------
  // The game lays out a tiny practice puzzle, then hands over the steps. Each step points at something and says
  // one short sentence. The player makes the move. Core places the parts; the game gives them their look.
  //   Core.tutorial({ steps: [{ at, say, wait, play, lead, ms, done, enter, place, hand, handAt, pad, next }],
  //                   onDone, onStep, go, skip, next, doneSay, hand, tip, allow })
  //   at     a selector, a function that gives the thing, an element, a list, or a region { x, y, w, h } in frame
  //          pixels for a board that is one canvas. It is asked again on every frame, so the ring follows a thing that
  //          moves. Give a selector or a function, never an element the game is going to redraw.
  //   say    one sentence of eight words or fewer. Three steps at most, 24 words in all.
  //   wait   'tap' (the default): a tap on the thing pointed at. 'next': a Next button.
  //          'watch': the hand makes the move itself. It rests on the thing for lead ms (700), presses, play() makes
  //          the move the way a tap would, and after ms (1300) the step moves on. A tap anywhere moves on at once.
  //          When still the move is made at once and a Next button stands in for the timing.
  //   play   for a watched step: makes the move on the practice board. It may call click() on the thing, now or a
  //          moment later.
  //   done   for a step that takes several taps: a function that says when the step is finished. Once the player has
  //          made a move it is asked on every frame, so keep it cheap.
  //   enter  called when the step opens, to set the practice board up
  //   handAt where the fingertip rests, as parts of the thing's box: [0.92, 0.3] is near the right edge, a third down
  //   hand   in the config: the game's own pointer, as SVG markup or the address of a picture, or false for none.
  //          tip says where the fingertip is in that picture: [12, 4] unless given.
  //   allow  in the config: a selector for things that take a tap at any time, such as the sound button
  function targetsOf(s) {
    var t = typeof s.at === 'function' ? s.at() : s.at;
    if (typeof t === 'string') t = frame.querySelectorAll(t);
    if (!t) return [];
    if (!t.nodeType && typeof t.length === 'number') t = Array.prototype.slice.call(t);
    return (Array.isArray(t) ? t : [t]).filter(function (e) { return e && (!e.getClientRects || e.getClientRects().length); });   // only what is drawn
  }
  var HAND = '<svg viewBox="0 0 56 56" aria-hidden="true"><path d="M13 4c3 0 5 2 5 5v14l3-1c2-1 4 0 5 2 2-2 5-1 6 1 2-1 5 0 6 3l3 12c1 6-2 12-9 12H21c-3 0-5-2-7-5L5 32c-2-3 1-6 4-4l4 4V9c0-3 0-5 0-5z" fill="#fff" stroke="#111" stroke-width="3" stroke-linejoin="round"/></svg>';
  var tutOpen = null;
  Core.tutorial = function (cfg) {
    if (tutOpen) return tutOpen;   // one at a time: a second call gives back the one that is open
    cfg = cfg || {};
    var steps = cfg.steps || [], i = -1, over = false, atEnd = false, stopTimer = null, played = true, playing = false, acted = false;
    var doneSay = cfg.doneSay || 'That is the whole game.', tip = cfg.tip || [12, 4];
    var el = make('div', 'tut'), veil = make('div', 'tut-veil'), ring = make('div', 'tut-ring'), hand = make('div', 'tut-hand'), bubble = make('div', 'tut-bubble');
    var say = make('p', 'tut-say'), row = make('div', 'tut-row'), count = make('span', 'tut-count');
    var skip = make('button', 'tut-skip'), next = make('button', 'tut-next');
    skip.type = next.type = 'button';
    skip.textContent = cfg.skip || 'Skip';
    bubble.setAttribute('role', 'status');
    if (cfg.hand !== false) {
      if (typeof cfg.hand === 'string' && cfg.hand.charAt(0) !== '<') hand.style.backgroundImage = 'url("' + cfg.hand + '")';
      else hand.innerHTML = cfg.hand || HAND;
    }
    if (cfg.hand == null) el.setAttribute('data-stock', 'hand');   // the stand-in hand is in use, and the audit says so
    // How long the tutorial is, for the audit: the steps, the words in all of them, and the longest sentence.
    var counts = steps.map(function (s) { return wordsIn(s.say); });
    el.setAttribute('data-steps', String(steps.length));
    el.setAttribute('data-words', String(counts.reduce(function (a, b) { return a + b; }, 0)));
    el.setAttribute('data-most', String(Math.max.apply(null, counts.concat([wordsIn(doneSay)]))));
    row.appendChild(count); row.appendChild(skip); row.appendChild(next);
    bubble.appendChild(say); bubble.appendChild(row);
    el.appendChild(veil); el.appendChild(ring); el.appendChild(hand); el.appendChild(bubble);
    frame.appendChild(el);
    frame.classList.add('in-tutorial');

    // Writes a style only when it has changed, since the parts are placed again on every frame.
    function put(e, prop, v) { e._put = e._put || {}; if (e._put[prop] !== v) { e._put[prop] = v; e.style[prop] = v; } }
    function show1(e, on) { if (e.hidden === on) e.hidden = !on; }
    function place() {
      if (over) return;
      var s = steps[i], list = !atEnd && s ? targetsOf(s) : [], fw = frame.clientWidth, fh = frame.clientHeight, pad = s && s.pad != null ? s.pad : 6;
      var b = list.length ? Core.box(list) : null, showHand = !!b && cfg.hand !== false && !(s && s.hand === false), hx = 0, hy = 0, hh = 56;
      show1(ring, !!b); show1(veil, !b); show1(hand, showHand);   // with nothing to point at, the veil dims the whole frame
      // A tap step with nothing to point at (a thing not drawn yet, a selector that matches nothing) can still be left.
      if (!atEnd && s && s.wait !== 'next' && s.wait !== 'watch') show1(next, !b);
      if (b) {
        put(ring, 'left', (b.x - pad) + 'px'); put(ring, 'top', (b.y - pad) + 'px');
        put(ring, 'width', (b.w + pad * 2) + 'px'); put(ring, 'height', (b.h + pad * 2) + 'px');
      }
      if (showHand) {   // the fingertip is at hx, hy; the hand itself hangs below and to the right of it
        var ha = s.handAt, hw = hand.offsetWidth || 56;
        hh = hand.offsetHeight || 56;
        hx = ha ? b.x + b.w * ha[0] : b.cx + Math.min(b.w * 0.2, 22);
        hy = ha ? b.y + b.h * ha[1] : b.cy + Math.min(b.h * 0.2, 18);
        hx = Math.max(tip[0], Math.min(hx, fw - (hw - tip[0]) - 2)); hy = Math.max(tip[1], Math.min(hy, fh - (hh - tip[1]) - 10));   // the hand never hangs out of the frame
        put(hand, 'left', (hx - tip[0]) + 'px'); put(hand, 'top', (hy - tip[1]) + 'px');
      }
      var bh = bubble.offsetHeight, top;
      if (!b) top = (fh - bh) / 2;
      else if (s.place === 'above' || (s.place !== 'below' && b.cy > fh / 2)) top = b.y - pad - 12 - bh;
      else top = Math.max(b.y + b.h + pad + 12, showHand ? hy - tip[1] + hh + 6 : 0);
      top = Math.max(8, Math.min(fh - bh - 8, top));
      if (b) {   // keep the bubble off every thing pointed at: the nearest clear band, when there is one
        var rows = list.map(function (e) { return Core.box(e); }).sort(function (p, q) { return p.y - q.y; });
        var hit = function (y) { return rows.some(function (r) { return y < r.y + r.h + pad && y + bh > r.y - pad; }); };
        if (hit(top)) {
          var best = null, edge = 8;
          rows.concat([{ y: fh - 8 + pad + 12, h: 0 }]).forEach(function (r) {
            var hi = r.y - pad - 12 - bh;   // the band above this thing runs from edge to hi
            if (hi >= edge) { var y = Math.max(edge, Math.min(hi, top)); if (best === null || Math.abs(y - top) < Math.abs(best - top)) best = y; }
            edge = Math.max(edge, r.y + r.h + pad + 12);
          });
          if (best !== null) top = best;
        }
      }
      put(bubble, 'top', Math.round(top) + 'px');
      el._at = b ? rows : [];   // what is pointed at, kept for the audit
    }
    // Calls off whatever the open step has waiting: the hand's own move, or the nudge.
    function quiet() { if (stopTimer) { stopTimer(); stopTimer = null; } }
    // The watched move, made once. Taps the game makes on its own board while it plays are let through.
    function press() {
      var s = steps[i];
      if (played || !s) return;
      played = true;
      if (!hand.hidden) Core.fx.pop(hand, { scale: 0.82, ms: 240 });
      playing = true;
      try { if (s.play) s.play(); } finally { playing = false; }
      place();
    }
    // Leaves the open step. A watched move not yet made is made first, so the board is where the next step expects it.
    function advance() { if (over || atEnd) return; press(); show(i + 1); }
    // A player who waits is shown the hand again, every four seconds.
    function nudge() {
      stopTimer = Core.after(4000, function () {
        stopTimer = null;
        if (over || atEnd) return;
        if (!hand.hidden) Core.fx.pop(hand, { scale: 1.25, ms: 260 });
        nudge();
      });
    }
    function show(n) {
      quiet();
      i = n; acted = false;
      if (i >= steps.length) return end();
      var s = steps[i], watch = s.wait === 'watch';
      if (s.enter) s.enter();
      el.setAttribute('data-step', String(i + 1));
      el.setAttribute('data-wait', s.wait || 'tap');
      say.textContent = s.say;
      count.textContent = (i + 1) + '/' + steps.length;
      next.hidden = !(s.wait === 'next' || (watch && Core.still));
      next.className = 'tut-next';
      next.textContent = s.next || cfg.next || 'Next';
      place();
      if (watch) {
        played = false;
        // When still the move is made at once, so a demo picture and a player who asked for less motion both see it.
        if (Core.still) press();
        else stopTimer = Core.after(s.lead == null ? 700 : s.lead, function () {
          press();
          stopTimer = Core.after(s.ms == null ? 1300 : s.ms, function () { stopTimer = null; if (!over && !atEnd) show(i + 1); });
        });
      } else if (s.wait !== 'next' && !Core.still) nudge();
      if (cfg.onStep) cfg.onStep(i, s);
    }
    // The last screen: no ring, no hand, one button.
    function end() {
      atEnd = true;
      el.setAttribute('data-step', 'go');
      el.setAttribute('data-wait', 'go');
      say.textContent = doneSay;
      count.hidden = true; skip.hidden = true;
      next.hidden = false; next.className = 'tut-go'; next.setAttribute('data-main', '');
      next.textContent = cfg.go || 'Play today';
      place();
      if (cfg.onStep) cfg.onStep(steps.length, null);
    }
    function close(skipped) {
      if (over) return;
      over = true; tutOpen = null;
      quiet();
      frame.removeEventListener('click', guard, true);
      frame.classList.remove('in-tutorial');
      el.remove();
      if (cfg.onDone) cfg.onDone(!!skipped);
    }
    // Only the thing pointed at, the tutorial's own buttons and whatever cfg.allow names take a tap.
    function guard(ev) {
      if (over || playing) return;
      var t = ev.target;
      if (t === skip || skip.contains(t)) { ev.stopPropagation(); close(true); return; }
      if (t === next || next.contains(t)) { ev.stopPropagation(); if (atEnd) close(false); else advance(); return; }
      if (cfg.allow && t.closest && t.closest(cfg.allow)) return;
      var s = steps[i];
      if (!atEnd && s && s.wait === 'watch') {
        if (!ev.isTrusted) return;   // the game's own move, made a moment after play() was called
        ev.stopPropagation(); ev.preventDefault(); advance(); return;
      }
      if (!atEnd && s && s.wait !== 'next' && targetsOf(s).some(function (e) {
        if (e.contains) return e === t || e.contains(t);
        var p = Core.point(ev);   // a region: the tap must land inside it
        return p.x >= e.x && p.x <= e.x + (e.w || 0) && p.y >= e.y && p.y <= e.y + (e.h || 0);
      })) {
        var at = i;
        acted = true;
        root.setTimeout(function () {             // after the game's own listener has taken the tap
          if (over || i !== at) return;
          if (!s.done || s.done()) show(at + 1); else place();
        }, 0);
        return;
      }
      ev.stopPropagation(); ev.preventDefault();
      if (!hand.hidden) Core.fx.pop(hand, { scale: 1.25, ms: 260 });
    }
    frame.addEventListener('click', guard, true);
    show(0);
    // On every frame: the ring and the hand follow a thing that moves, a finished step is noticed without one more
    // tap, and the layer is put back if the game redrew the frame.
    (function follow() {
      if (over) return;
      root.requestAnimationFrame(follow);
      if (!el.isConnected) { frame.appendChild(el); frame.classList.add('in-tutorial'); }
      var s = steps[i];
      if (!atEnd && s && s.done && acted && s.wait !== 'watch' && s.done()) show(i + 1); else place();
    })();
    return tutOpen = { place: place, next: advance, close: close, el: el };
  };
  // Whether to open on the tutorial: on a first visit, or when the address asks for it.
  Core.wantsTutorial = function (slug) {
    if (Core.opts.demo) return Core.opts.demo === 'tutorial' || Core.opts.demo === 'help';
    if (Core.opts.tut) return Core.opts.tut === 'on';
    return !Core.store.get('tut:' + slug, false);
  };
  Core.tutorialSeen = function (slug) { Core.store.set('tut:' + slug, true); };

  // ---- talking to the page that holds the game ----------------------------------------------
  // Tells the page that holds the game something, as a message { type: 'rgod-' + type, ...data }, when embedded.
  // The end of a day is Core.report('done', { score: n, mark: m }). The mark is 1, 2 or 3: how well the day went, in
  // the same three steps for every game.
  Core.report = function (type, data) {
    var msg = {}, k;
    for (k in (data || {})) msg[k] = data[k];
    msg.type = 'rgod-' + type;
    if (type === 'done' && [1, 2, 3].indexOf(msg.mark) < 0 && root.console && root.console.warn) root.console.warn('Core.report: a done report needs a mark of 1, 2 or 3');
    if (!Core.opts.embed || !root.parent || root.parent === root) return;
    try { root.parent.postMessage(msg, '*'); } catch (e) {}
  };
  Core.reportDay = function (n) { Core.report('day', { day: n }); };
  // Copies a line of text, such as a result to share. Gives a promise of true or false. A window that is refused the
  // clipboard, as an inner frame can be, falls back on the old copy command, which works inside a tap.
  Core.copy = function (text) {
    function old() {
      var t, ok = false;
      try {
        t = doc.createElement('textarea');
        t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;left:0;top:0;opacity:0';
        doc.body.appendChild(t); t.select(); t.setSelectionRange(0, t.value.length);
        ok = !!doc.execCommand('copy');
      } catch (e) {}
      if (t && t.parentNode) t.parentNode.removeChild(t);
      return ok;
    }
    try {
      if (root.navigator.clipboard && root.navigator.clipboard.writeText) {
        return root.navigator.clipboard.writeText(text).then(function () { return true; }, old);
      }
    } catch (e) {}
    return Promise.resolve(old());
  };

  // ---- measuring a screen against the size rules --------------------------------------------
  // Gives a list of what is wrong, in plain words; an empty list when all is well. Sizes are frame pixels as drawn:
  // a transform or a scaled picture between a thing and the frame is taken into account.
  //   o.words    the most words allowed outside the board on this screen (a word has a letter or a digit in it)
  //   o.goal     true on the first screen and in play: a goal line marked data-goal must be in view
  //   o.cells    regions { x, y, w, h } of a board drawn as one element, held to the size of a cell
  //   o.minText 16, o.minLetter 8, o.minLabel 20, o.minGoal 20, o.minTap 48, o.minCell 40, o.minGap 8, o.contrast 4.5
  // Core.audit.defaults holds settings a game sets once, such as { minText: 18 }. Whatever is passed wins over them.
  // Core.audit.last holds what the last audit measured. Audit a screen that is still: a live one is caught mid-motion.
  var TAPS = 'button, [role="button"], a[href], [data-tap]';
  var xParts = {}, xCanvas = null;
  if (doc.fonts && doc.fonts.addEventListener) doc.fonts.addEventListener('loadingdone', function () { xParts = {}; });
  // How tall a lower-case x is in a face, as a part of its size. Measured once for each face, weight and style.
  function xPart(cs) {
    var key = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontFamily, part = 0, g;
    if (key in xParts) return xParts[key];
    try {
      xCanvas = xCanvas || doc.createElement('canvas');
      g = xCanvas.getContext('2d');
      g.font = '10px serif';
      g.font = cs.fontStyle + ' ' + cs.fontWeight + ' 100px ' + cs.fontFamily;
      if (/100px/.test(g.font)) part = g.measureText('x').actualBoundingBoxAscent / 100;
    } catch (e) {}
    return xParts[key] = part > 0 ? part : 0;
  }
  Core.audit = function (o) {
    var set = {}, d = Core.audit.defaults || {}, k;
    for (k in d) set[k] = d[k];
    for (k in (o || {})) if (o[k] != null) set[k] = o[k];
    o = set;
    // A motion that has only just begun is measured at its end, so an audit made in the same task as a tap is true.
    // One that has no end is taken off: when still, nothing should be moving.
    if (Core.still && doc.getAnimations) doc.getAnimations().forEach(function (a) { try { a.finish(); } catch (e) { try { a.cancel(); } catch (e2) {} } });
    var bad = [], f = frame.getBoundingClientRect(), fw = frame.clientWidth, fh = frame.clientHeight, words = 0, least = 0, low = 0, painters = null;
    var minText = o.minText || 16, minLetter = o.minLetter || 8, minLabel = o.minLabel || 20, minGoal = o.minGoal || 20;
    var minTap = o.minTap || 48, minCell = o.minCell || 40, minGap = o.minGap || 8, minContrast = o.contrast || 4.5;
    function r1(n) { return Math.round(n * 10) / 10; }
    function seen(e) {
      if (!e.getClientRects().length) return false;
      if (e.checkVisibility) return e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true });
      var cs = root.getComputedStyle(e);
      return cs.visibility !== 'hidden' && +cs.opacity !== 0;
    }
    function outside(r) { var t = 1.5 * scale; return r.left < f.left - t || r.right > f.right + t || r.top < f.top - t || r.bottom > f.bottom + t; }
    function name(e) { return String(e.getAttribute('aria-label') || e.textContent || e.getAttribute('class') || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 28); }
    // How much smaller or larger a thing is drawn than it is laid out: every transform, scale and zoom between it and the frame.
    function drawn(e) {
      var k = 1, a, cs, m;
      for (a = e; a && a !== frame; a = a.parentElement) {
        cs = root.getComputedStyle(a);
        if (cs.transform && cs.transform !== 'none' && root.DOMMatrix) { m = new root.DOMMatrix(cs.transform); k *= Math.sqrt(m.a * m.a + m.b * m.b); }
        if (cs.scale && cs.scale !== 'none') k *= parseFloat(cs.scale) || 1;
        if (cs.zoom && cs.zoom !== 'normal') k *= parseFloat(cs.zoom) || 1;
      }
      return k;
    }
    // The size a piece of text is drawn at. Inside an SVG the picture's own scaling counts too.
    function size(e, cs) {
      var px = parseFloat(cs.fontSize), g = e.ownerSVGElement ? e : e.closest('foreignObject'), m = g && g.getScreenCTM ? g.getScreenCTM() : null;
      return m ? px * Math.sqrt(m.a * m.a + m.b * m.b) / scale : px * drawn(e);
    }
    // The nearest box round a thing that hides what overflows it.
    function clipOf(e) {
      for (var a = e; a && a !== frame; a = a.parentElement) { var cs = root.getComputedStyle(a); if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') return a; }
      return null;
    }
    // The part of a box that no box of the game's own cuts off, starting from the clipping box c.
    function cut(r, c) {
      var box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom }, q;
      while (c) {
        q = c.getBoundingClientRect();
        box.left = Math.max(box.left, q.left); box.top = Math.max(box.top, q.top); box.right = Math.min(box.right, q.right); box.bottom = Math.min(box.bottom, q.bottom);
        c = clipOf(c.parentElement);
      }
      return box;
    }
    function shown(e) { return cut(e.getBoundingClientRect(), clipOf(e.parentElement)); }
    function rgb(str) { var m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(str || ''); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null; }
    function lum(c) { var v = c.slice(0, 3).map(function (x) { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }
    function paints(cs) { var c = rgb(cs.backgroundColor); return cs.backgroundImage !== 'none' || !c || c[3] > 0; }
    // The plain ground a piece of text sits on, or null when a picture, a gradient or a see-through layer makes it unknowable.
    function paper(e) {
      for (var a = e; a; a = a === frame ? null : a.parentElement) {
        var cs = root.getComputedStyle(a), c = rgb(cs.backgroundColor), j, ps;
        for (j = 0; j < 2; j++) { ps = root.getComputedStyle(a, j ? '::after' : '::before'); if (ps.content !== 'none' && ps.content !== 'normal' && paints(ps)) return null; }
        if (cs.backgroundImage !== 'none' || !c || (c[3] > 0 && c[3] < 1)) return null;
        if (c[3] === 1) return { el: a, c: c };
      }
      return null;
    }
    // Whether anything else is painted where a piece of text is: a picture, a canvas, a panel laid over it.
    function crowded(e, ground, rr) {
      if (!painters) painters = Array.prototype.filter.call(frame.querySelectorAll('*'), function (p) {
        return !p.closest('.fx-layer') && seen(p) && (/^(canvas|img|svg|video|picture)$/i.test(p.tagName) || (!p.ownerSVGElement && paints(root.getComputedStyle(p))));
      });
      return painters.some(function (p) {
        if (p.contains(e) || e.contains(p) || p.contains(ground)) return false;
        var q = p.getBoundingClientRect();
        return q.left < rr.right - 1 && q.right > rr.left + 1 && q.top < rr.bottom - 1 && q.bottom > rr.top + 1;
      });
    }
    function contrast(e, cs, rr, s) {
      if (e.ownerSVGElement || cs.textShadow !== 'none' || parseFloat(cs.webkitTextStrokeWidth) > 0) return;   // an outline or a shadow is judged by eye
      var ink = rgb(cs.webkitTextFillColor) || rgb(cs.color), p = paper(e);
      if (!ink || ink[3] !== 1 || !p || crowded(e, p.el, rr)) return;
      var a = lum(ink), b = lum(p.c), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < minContrast - 0.05) bad.push('contrast ' + ratio.toFixed(1) + ' to 1, under ' + minContrast + ': "' + s.slice(0, 24) + '"');
    }
    var walker = doc.createTreeWalker(frame, 4), node;
    while ((node = walker.nextNode())) {
      var s = node.nodeValue.replace(/\s+/g, ' ').trim(), e = node.parentElement;
      if (!s || !e || /^(SCRIPT|STYLE|TITLE|DESC)$/i.test(e.tagName) || !seen(e)) continue;
      var cs = root.getComputedStyle(e), px = size(e, cs), clip = clipOf(e), cr = clip ? clip.getBoundingClientRect() : null;
      if (!(px > 0) || (cr && (cr.width <= 2 * scale || cr.height <= 2 * scale))) continue;   // not drawn: a label kept for screen readers only
      var say = '"' + s.slice(0, 24) + '"', onBoard = !!e.closest('[data-board]');
      if (!least || px < least) least = px;
      if (px < minText - 0.5) bad.push('text under ' + minText + ' px: ' + r1(px) + ' px ' + say);
      else if (px < minLabel - 0.5 && !onBoard && e.closest(TAPS)) bad.push('button label under ' + minLabel + ' px: ' + r1(px) + ' px ' + say);
      if (s !== s.toUpperCase() && cs.textTransform !== 'uppercase') {   // lower-case letters: how tall they are drawn
        var part = xPart(cs), tall = part * px;
        if (part && (!low || tall < low)) low = tall;
        if (part && tall < minLetter - 0.05) bad.push('letters under ' + minLetter + ' px tall: ' + r1(tall) + ' px in ' + cs.fontFamily.split(',')[0].replace(/["']/g, '').trim() +
          ' at ' + r1(px) + ' px, which needs ' + Math.ceil(minLetter / part - 0.01) + ' px ' + say);
      }
      var range = doc.createRange(); range.selectNodeContents(node);
      var rr = range.getBoundingClientRect(), t = 1.5 * scale, v = 0.35 * px * scale;
      contrast(e, cs, rr, s);
      var vis = cut(rr, clip);   // what a box of its own cuts off inside the frame is not outside the frame
      if (rr.width && vis.right > vis.left && vis.bottom > vis.top && outside(vis)) bad.push('text outside the frame: ' + say);
      else if (rr.width && cr && !e.closest('[data-bleed]') && (rr.right > cr.right + t || rr.left < cr.left - t || rr.bottom > cr.bottom + v || rr.top < cr.top - v)) bad.push('text cut off by its own box: ' + say);
      if (!onBoard) words += wordsIn(s);
    }
    if (o.words && words > o.words) bad.push(words + ' words outside the board, the budget is ' + o.words);
    var taps = Array.prototype.filter.call(frame.querySelectorAll(TAPS), seen);
    taps.forEach(function (b) {
      var r = b.getBoundingClientRect(), w = r.width / scale, h = r.height / scale;
      var need = b.closest('[data-board]') ? minCell : minTap;
      if (w < need - 0.5 || h < need - 0.5) bad.push('target under ' + need + ' px: ' + Math.round(w) + ' by ' + Math.round(h) + ' "' + name(b) + '"');
      if (outside(r)) bad.push('target outside the frame: "' + name(b) + '"');
    });
    // A board drawn as one element has no cells to find, so the game says where they are.
    var cells = o.cells || [], small = cells.filter(function (c) { return !(c.w >= minCell - 0.5 && c.h >= minCell - 0.5); });
    var lost = cells.filter(function (c) { return c.x < -1.5 || c.y < -1.5 || c.x + c.w > fw + 1.5 || c.y + c.h > fh + 1.5; });
    if (small.length) bad.push(small.length + ' of ' + cells.length + ' cells under ' + minCell + ' px: ' + Math.round(small[0].w) + ' by ' + Math.round(small[0].h) + ' at ' + Math.round(small[0].x) + ', ' + Math.round(small[0].y));
    if (lost.length) bad.push(lost.length + ' of ' + cells.length + ' cells outside the frame: at ' + Math.round(lost[0].x) + ', ' + Math.round(lost[0].y));
    // Targets outside the board keep a gap between them.
    var apart = taps.filter(function (b) { return !b.closest('[data-board]'); });
    apart.forEach(function (a, i) {
      var ra = a.getBoundingClientRect();
      apart.slice(i + 1).forEach(function (b) {
        if (a.contains(b) || b.contains(a) || !!a.closest('.tut') !== !!b.closest('.tut')) return;
        var rb = b.getBoundingClientRect(), gap = Math.max(Math.max(ra.left - rb.right, rb.left - ra.right), Math.max(ra.top - rb.bottom, rb.top - ra.bottom)) / scale;
        if (gap > -0.5 && gap < minGap - 0.5) bad.push('targets ' + Math.round(gap) + ' px apart: "' + name(a) + '" and "' + name(b) + '"');
      });
    });
    // One main button. On the tutorial's last screen its own button is the one that counts: the board is under the veil.
    var veiled = frame.querySelector('.tut[data-step="go"]');
    var mains = Array.prototype.filter.call(frame.querySelectorAll('[data-main]'), function (b) { return seen(b) && (!veiled || veiled.contains(b)); });
    if (mains.length > 1) bad.push(mains.length + ' main buttons in view');
    mains.forEach(function (b) {
      var r = b.getBoundingClientRect(), w = r.width / scale, h = r.height / scale;
      if (h < 55.5 || w < 159.5) bad.push('main button under 160 by 56: ' + Math.round(w) + ' by ' + Math.round(h));
    });
    // A goal line that a box of its own cuts down to nothing is a label for screen readers, not a goal line in view.
    var goal = Array.prototype.filter.call(frame.querySelectorAll('[data-goal]'), function (g) {
      var c = clipOf(g), q = c ? c.getBoundingClientRect() : null;
      return seen(g) && wordsIn(g.textContent) > 0 && !outside(g.getBoundingClientRect()) && !(q && (q.width <= 2 * scale || q.height <= 2 * scale));
    })[0];
    if (goal) {
      var gw = wordsIn(goal.textContent), gp = size(goal, root.getComputedStyle(goal));
      if (gw > 8) bad.push('goal line of ' + gw + ' words, eight at most');
      if (gp < minGoal - 0.5) bad.push('goal line under ' + minGoal + ' px: ' + r1(gp) + ' px');
    } else if (o.goal) bad.push('no goal line in view: mark it data-goal and keep it on screen all game');
    var tut = frame.querySelector('.tut');
    if (tut) {
      var sayEl = tut.querySelector('.tut-say'), sp = sayEl && seen(sayEl) ? size(sayEl, root.getComputedStyle(sayEl)) : 0;
      var bub = tut.querySelector('.tut-bubble'), bb = bub && seen(bub) ? Core.box(bub) : null, deep = 0;
      if (sp && sp < 19.5) bad.push('tutorial sentence under 20 px: ' + r1(sp) + ' px');
      if (+tut.getAttribute('data-most') > 8) bad.push('a tutorial sentence of ' + tut.getAttribute('data-most') + ' words, eight at most');
      if (+tut.getAttribute('data-steps') > 3) bad.push(tut.getAttribute('data-steps') + ' tutorial steps, three at most');
      if (+tut.getAttribute('data-words') > 24) bad.push(tut.getAttribute('data-words') + ' words in the tutorial steps, 24 at most');
      if (tut.hasAttribute('data-stock') && seen(tut.querySelector('.tut-hand'))) bad.push('the tutorial shows the stand-in hand: pass the game\'s own as hand, or hand: false');
      (bb && tut._at || []).forEach(function (r) {
        var ox = Math.min(r.x + r.w, bb.x + bb.w) - Math.max(r.x, bb.x), oy = Math.min(r.y + r.h, bb.y + bb.h) - Math.max(r.y, bb.y);
        if (ox > 2 && oy > 2) deep = Math.max(deep, oy);
      });
      if (deep) bad.push('the tutorial bubble covers ' + Math.round(deep) + ' px of the thing it points at');
    }
    if (frame.querySelector('a[href^="#"]')) bad.push('a link to # reloads the game: use a button');
    // Nothing leaves the frame, apart from art that bleeds off on purpose under data-bleed.
    var past = Array.prototype.filter.call(frame.querySelectorAll('*'), function (e) {
      if (e.ownerSVGElement || e.closest('[data-bleed], .fx-layer, .fx-float, .tut-ring') || !seen(e)) return false;
      var r = shown(e);
      return r.right - r.left > 0 && r.bottom - r.top > 0 && outside(r);
    })[0];
    if (past) bad.push('past the edge of the frame: "' + name(past) + '"');
    if (frame.scrollTop || frame.scrollLeft) bad.push('the frame has scrolled: ' + Math.round(frame.scrollLeft) + ' across, ' + Math.round(frame.scrollTop) + ' down');
    Core.audit.last = { words: words, text: r1(least), letters: r1(low), mains: mains.length };
    return bad;
  };
  Core.audit.defaults = {};

  // ---- the self-test -------------------------------------------------------------------------
  // Core.selftest(function (step, expect) { step('name', function () { expect(cond, 'what went wrong'); }); });
  // Steps run in order; a step may return a promise, which has eight seconds to settle. The first step waits for
  // Core.ready, so sizes are measured in the real faces. The last line logged is SELFTEST PASS or SELFTEST FAIL: ...
  Core.selftest = function (register) {
    var steps = [], finished = false, n = 0;
    function finish(line) { if (finished) return; finished = true; doc.title = line; root.console.log(line); }
    function fail(s, e) { finish('SELFTEST FAIL: ' + s.name + ': ' + (e && e.message ? e.message : e)); }
    function expect(cond, what) { if (!cond) throw new Error(what); }
    register(function (name, fn) { steps.push({ name: name, fn: fn }); }, expect);
    function run() {
      if (finished) return;
      if (n >= steps.length) { finish('SELFTEST PASS'); return; }
      var s = steps[n++], r;
      try { r = s.fn(); } catch (e) { fail(s, e); return; }
      if (r && typeof r.then === 'function') {
        var late = root.setTimeout(function () { fail(s, 'the step did not finish in 8 s'); }, 8000);
        r.then(function () { root.clearTimeout(late); root.setTimeout(run, 20); }, function (e) { root.clearTimeout(late); fail(s, e); });
      } else root.setTimeout(run, 20);
    }
    Core.ready.then(run);
  };

  root.Core = Core;
})(window);
