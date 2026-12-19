/* The stage: a generic mechanical watch drawn on one canvas.
   Scroll takes it apart (exploded view, then a flat tray of components) and puts it back together. */
(function () {
  'use strict';
  var canvas = document.getElementById('stage');
  if (!canvas || !canvas.getContext || !window.Path2D) { document.documentElement.className = ''; return; }
  var ctx = canvas.getContext('2d');

  var TAU = Math.PI * 2;
  var rad = function (d) { return d * Math.PI / 180; };
  var clamp = function (v, a, b) { a = a === undefined ? 0 : a; b = b === undefined ? 1 : b; return v < a ? a : v > b ? b : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var ease = function (t) { return t * t * t * (t * (t * 6 - 15) + 10); };
  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };

  var INK = 'rgba(18,24,38,.72)', INK_SOFT = 'rgba(18,24,38,.28)';
  var STEEL_SIDE = '#7d8794', BRASS = '#c9a253', BRASS_HI = '#e2c57e', BRASS_SIDE = '#8a6c2e';
  var BLUE = '#2e5c9e', BLUE_HI = '#7fa9e8', BLUE_SIDE = '#1e3f70', RUBY = '#b3224e', DIAL = '#16213a';
  var GAP = 0.4;          // spacing between layers in the exploded view, in case radii
  var MS = 0.84;           // movement layout scale inside the case

  /* ---------- geometry ---------- */
  function gearPath(N, rp, p) {
    p = p || new Path2D();
    var m = 2 * rp / N, ro = rp + m, rr = rp - 1.15 * m, step = TAU / N;
    for (var i = 0; i < N; i++) {
      var c = i * step;
      var pts = [[-0.5, rr], [-0.3, rr], [-0.15, ro], [0.15, ro], [0.3, rr]];
      for (var j = 0; j < pts.length; j++) {
        var a = c + pts[j][0] * step, r = pts[j][1];
        if (i === 0 && j === 0) p.moveTo(Math.cos(a) * r, Math.sin(a) * r); else p.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
    }
    p.closePath();
    return p;
  }
  function spokeCuts(p, r1, r2, n, w) {
    var step = TAU / n, m1 = Math.asin(w / r1), m2 = Math.asin(w / r2);
    for (var i = 0; i < n; i++) {
      var a = i * step;
      p.moveTo(Math.cos(a + m2) * r2, Math.sin(a + m2) * r2);
      p.arc(0, 0, r2, a + m2, a + step - m2);
      p.arc(0, 0, r1, a + step - m1, a + m1, true);
      p.closePath();
    }
    return p;
  }
  function ring(ro, ri) { var p = new Path2D(); p.arc(0, 0, ro, 0, TAU); p.moveTo(ri, 0); p.arc(0, 0, ri, 0, TAU, true); return p; }
  function disc(r, x, y) { var p = new Path2D(); p.arc(x || 0, y || 0, r, 0, TAU); return p; }
  function rrect(p, x, y, w, h, r) {
    p.moveTo(x + r, y); p.lineTo(x + w - r, y); p.arcTo(x + w, y, x + w, y + r, r); p.lineTo(x + w, y + h - r);
    p.arcTo(x + w, y + h, x + w - r, y + h, r); p.lineTo(x + r, y + h); p.arcTo(x, y + h, x, y + h - r, r);
    p.lineTo(x, y + r); p.arcTo(x, y, x + r, y, r); p.closePath(); return p;
  }
  function mesh(thA, NA, alpha, NB) { var pa = TAU / NA, pb = TAU / NB; return alpha + Math.PI - pb * (0.5 - (alpha - thA) / pa); }

  // Train layout (movement units), then scaled into the case.
  var POS = {
    barrel: [-0.47, -0.17], center: [0, 0], third: [0.27, -0.32], fourth: [0.60, -0.17],
    escape: [0.52, 0.14], pallet: [0.27, 0.36], balance: [0.02, 0.58]
  };
  Object.keys(POS).forEach(function (k) { POS[k] = [POS[k][0] * MS, POS[k][1] * MS]; });
  var U = 0.0084 * MS;   // pitch radius per tooth
  var dir = function (a, b) { return Math.atan2(POS[b][1] - POS[a][1], POS[b][0] - POS[a][0]); };
  var A_BC = dir('barrel', 'center'), A_CT = dir('center', 'third'), A_TF = dir('third', 'fourth'), A_FE = dir('fourth', 'escape');
  var A_PB = dir('pallet', 'balance');

  /* ---------- paints ---------- */
  var paints = {};
  function lin(key, x0, y0, x1, y1, stops) {
    if (!paints[key]) {
      var g = ctx.createLinearGradient(x0, y0, x1, y1);
      for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
      paints[key] = g;
    }
    return paints[key];
  }
  var steel = function () { return lin('steel', -0.9, -1, 0.9, 1, [[0, '#f6f8fa'], [0.42, '#c2cad3'], [0.6, '#e9edf1'], [1, '#8d98a6']]); };
  var steelFlat = function () { return lin('steelFlat', -0.9, -1, 0.9, 1, [[0, '#eef1f4'], [1, '#aab4bf']]); };
  var stripes = function () {
    var s = [], n = 12;
    for (var i = 0; i <= n; i++) s.push([i / n, i % 2 ? '#c4ccd5' : '#edf0f3']);
    return lin('stripes', -0.8, -0.2, 0.8, 0.2, s);
  };
  var dialPaint = function () {
    if (!paints.dial) {
      if (ctx.createConicGradient) {
        var g = ctx.createConicGradient(-0.6, 0, 0), n = 8;
        for (var i = 0; i <= n; i++) g.addColorStop(i / n, i % 2 ? '#22345a' : '#101a30');
        paints.dial = g;
      } else paints.dial = DIAL;
    }
    return paints.dial;
  };

  function stroke(p, k, w, c) { ctx.lineWidth = (w || 1.1) * k; ctx.strokeStyle = c || INK; ctx.stroke(p); }
  function jewel(x, y, k, s) {
    s = s || 1;
    ctx.beginPath(); ctx.arc(x, y, 0.042 * s, 0, TAU); ctx.fillStyle = BRASS_HI; ctx.fill(); ctx.lineWidth = 0.8 * k; ctx.strokeStyle = INK_SOFT; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 0.026 * s, 0, TAU); ctx.fillStyle = RUBY; ctx.fill();
  }
  function screw(x, y, k, a, r) {
    r = r || 0.038;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = BLUE; ctx.fill(); ctx.lineWidth = 0.9 * k; ctx.strokeStyle = INK; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - Math.cos(a) * r * 0.8, y - Math.sin(a) * r * 0.8); ctx.lineTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
    ctx.lineWidth = Math.max(1.2 * k, r * 0.22); ctx.strokeStyle = '#132a4d'; ctx.stroke();
  }

  /* ---------- parts ---------- */
  var parts = [];
  function add(o) {
    o.ax = o.ax || 0; o.ay = o.ay || 0; o.z0 = o.z0 || 0; o.thick = o.thick || 0; o.ts = o.ts || 1; o.tr = o.tr || 0;
    parts.push(o); return o;
  }

  // Strap, two pieces. Hidden until the tray.
  (function () {
    var a = new Path2D();
    a.moveTo(-0.5, 0); a.lineTo(0.5, 0); a.lineTo(0.44, -2.1); a.lineTo(-0.44, -2.1); a.closePath();
    var aStitch = new Path2D(); aStitch.moveTo(-0.41, -0.12); aStitch.lineTo(-0.36, -2.0); aStitch.moveTo(0.41, -0.12); aStitch.lineTo(0.36, -2.0);
    var keeper = rrect(new Path2D(), -0.49, -1.62, 0.98, 0.14, 0.03);
    var buckle = rrect(new Path2D(), -0.6, -2.5, 1.2, 0.5, 0.12); rrectHole(buckle, -0.46, -2.38, 0.92, 0.26, 0.05);
    function rrectHole(p, x, y, w, h, r) { // counter-clockwise so it cuts a window
      p.moveTo(x + r, y); p.arcTo(x, y, x, y + r, r); p.lineTo(x, y + h - r); p.arcTo(x, y + h, x + r, y + h, r);
      p.lineTo(x + w - r, y + h); p.arcTo(x + w, y + h, x + w, y + h - r, r); p.lineTo(x + w, y + r); p.arcTo(x + w, y, x + w - r, y, r); p.closePath();
    }
    add({ name: 'strapA', ze: -0.2, z0: -0.17, thick: 0.07, ay: -0.93, tx: -3.35, ty: 2.75, tr: rad(90), strap: true, sideFill: BLUE_SIDE,
      sil: a,
      draw: function (k) {
        ctx.fillStyle = BLUE; ctx.fill(a); stroke(a, k);
        ctx.setLineDash([0.07, 0.05]); stroke(aStitch, k, 1.2, 'rgba(214,228,250,.8)'); ctx.setLineDash([]);
        ctx.fillStyle = BLUE_SIDE; ctx.fill(keeper); stroke(keeper, k);
        ctx.fillStyle = steel(); ctx.fill(buckle, 'evenodd'); stroke(buckle, k);
        ctx.beginPath(); ctx.moveTo(0, -2.02); ctx.lineTo(0, -2.46); ctx.lineCap = 'round';
        ctx.lineWidth = 0.075; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 0.075 - 2.2 * k; ctx.strokeStyle = '#e4e8ec'; ctx.stroke(); ctx.lineCap = 'butt';
      } });
    var b = new Path2D();
    b.moveTo(-0.5, 0); b.lineTo(0.5, 0); b.lineTo(0.42, 2.95); b.bezierCurveTo(0.42, 3.25, 0.18, 3.4, 0, 3.4); b.bezierCurveTo(-0.18, 3.4, -0.42, 3.25, -0.42, 2.95); b.closePath();
    var bStitch = new Path2D(); bStitch.moveTo(-0.41, 0.12); bStitch.lineTo(-0.34, 2.95); bStitch.bezierCurveTo(-0.33, 3.2, -0.14, 3.31, 0, 3.31);
    bStitch.bezierCurveTo(0.14, 3.31, 0.33, 3.2, 0.34, 2.95); bStitch.lineTo(0.41, 0.12);
    var holes = new Path2D(); for (var i = 0; i < 6; i++) { holes.moveTo(0.045, 1.55 + i * 0.24); holes.arc(0, 1.55 + i * 0.24, 0.045, 0, TAU); }
    add({ name: 'strapB', ze: -0.2, z0: -0.17, thick: 0.07, ay: 0.93, tx: -0.15, ty: 2.75, tr: rad(-90), strap: true, sideFill: BLUE_SIDE,
      sil: b,
      draw: function (k) {
        ctx.fillStyle = BLUE; ctx.fill(b); stroke(b, k);
        ctx.setLineDash([0.07, 0.05]); stroke(bStitch, k, 1.2, 'rgba(214,228,250,.8)'); ctx.setLineDash([]);
        ctx.fillStyle = '#132a4d'; ctx.fill(holes);
      } });
  })();

  // Case back
  (function () {
    var d = disc(0.93), r1 = disc(0.74), r2 = disc(0.5), notches = new Path2D();
    for (var i = 0; i < 6; i++) { var a = i * TAU / 6 + 0.3; rrect(notches, Math.cos(a) * 0.835 - 0.035, Math.sin(a) * 0.835 - 0.035, 0.07, 0.07, 0.015); }
    add({ name: 'caseback', label: 'case back', ze: -3.75, z0: -0.3, thick: 0.05, tx: 3.6, ty: -3.0, sil: d, sideFill: STEEL_SIDE,
      draw: function (k) {
        ctx.fillStyle = steel(); ctx.fill(d); stroke(d, k);
        stroke(r1, k, 0.9, INK_SOFT); stroke(r2, k, 0.9, INK_SOFT);
        ctx.fillStyle = 'rgba(18,24,38,.5)'; ctx.fill(notches);
      } });
  })();

  // Bridges
  (function () {
    var main = new Path2D();
    main.arc(0, 0, 0.8, rad(165), rad(372));
    main.bezierCurveTo(0.45, -0.1, 0.12, 0.24, -0.25, 0.2);
    main.closePath();
    var bx = POS.balance[0], by = POS.balance[1];
    var cock = new Path2D();
    cock.moveTo(0.8 * Math.cos(rad(138)), 0.8 * Math.sin(rad(138)));
    cock.arc(0, 0, 0.8, rad(138), rad(104), true);
    cock.arc(bx, by, 0.1, rad(80), rad(-110), true);
    cock.quadraticCurveTo(-0.3, 0.33, 0.8 * Math.cos(rad(138)), 0.8 * Math.sin(rad(138)));
    cock.closePath();
    var sil = new Path2D(); sil.addPath(main); sil.addPath(cock);
    var ex = POS.escape[0], ey = POS.escape[1];
    add({ name: 'bridges', label: 'bridges', ze: -2.75, z0: -0.2, thick: 0.06, tx: -1.5, ty: -0.5, sil: sil, sideFill: STEEL_SIDE,
      draw: function (k) {
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(0.69, 0.36); ctx.lineTo(ex, ey);
        ctx.lineWidth = 0.17; ctx.strokeStyle = INK; ctx.stroke(); ctx.lineWidth = 0.17 - 2.2 * k; ctx.strokeStyle = '#dfe4e9'; ctx.stroke();
        ctx.lineCap = 'butt';
        ctx.fillStyle = stripes(); ctx.fill(main); stroke(main, k);
        ctx.fillStyle = steelFlat(); ctx.fill(cock); stroke(cock, k);
        jewel(POS.barrel[0], POS.barrel[1], k, 1.5); jewel(0, 0, k); jewel(POS.third[0], POS.third[1], k); jewel(POS.fourth[0], POS.fourth[1], k);
        jewel(ex, ey, k, 0.9); jewel(bx, by, k, 1.2);
        screw(-0.66, -0.3, k, 0.5); screw(-0.12, -0.7, k, 2.1); screw(0.6, -0.42, k, 1.2); screw(-0.56, 0.1, k, 2.8);
        screw(-0.36, 0.6, k, 0.9); screw(0.66, 0.34, k, 1.9, 0.03);
      } });
  })();

  // Balance and pallet fork
  (function () {
    var rim = ring(0.21, 0.172), arm = rrect(new Path2D(), -0.185, -0.02, 0.37, 0.04, 0.01), hub = disc(0.045);
    var hs = new Path2D();
    for (var i = 0; i <= 150; i++) { var t = i / 150, a = t * TAU * 4.5, r = 0.035 + t * 0.105; if (i) hs.lineTo(Math.cos(a) * r, Math.sin(a) * r); else hs.moveTo(r, 0); }
    add({ name: 'balance', label: 'balance', ze: -1.95, z0: -0.14, thick: 0.03, ax: POS.balance[0], ay: POS.balance[1], tx: -1.35, ty: 0.6, ts: 2.2, sil: rim, silRule: 'evenodd', sideFill: BRASS_SIDE,
      draw: function (k, st) {
        ctx.rotate(st.bal);
        stroke(hs, k, 1.1, BLUE);
        ctx.fillStyle = BRASS_HI; ctx.fill(rim, 'evenodd'); stroke(rim, k);
        ctx.fill(arm); stroke(arm, k, 0.9);
        ctx.fillStyle = BRASS; ctx.fill(hub); stroke(hub, k, 0.9);
        ctx.beginPath(); ctx.arc(0, 0, 0.018, 0, TAU); ctx.fillStyle = RUBY; ctx.fill();
      } });
    var body = new Path2D();
    body.moveTo(-0.075, -0.07); body.lineTo(-0.02, 0); body.lineTo(-0.075, 0.07);
    body.moveTo(-0.02, 0); body.lineTo(0.15, 0);
    body.moveTo(0.15, -0.03); body.lineTo(0.19, -0.03); body.moveTo(0.15, 0.03); body.lineTo(0.19, 0.03); body.moveTo(0.15, -0.03); body.lineTo(0.15, 0.03);
    add({ name: 'pallet', ze: -1.75, z0: -0.14, ax: POS.pallet[0], ay: POS.pallet[1], tx: -2.5, ty: 0.6, ts: 2.2, tr: -A_PB - Math.PI / 2,
      draw: function (k, st) {
        ctx.rotate(A_PB + st.fork);
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.lineWidth = 0.034 + 2 * k; ctx.strokeStyle = INK; ctx.stroke(body);
        ctx.lineWidth = 0.034; ctx.strokeStyle = '#dde2e8'; ctx.stroke(body);
        ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
        ctx.fillStyle = RUBY; ctx.fillRect(-0.092, -0.088, 0.03, 0.03); ctx.fillRect(-0.092, 0.058, 0.03, 0.03);
        ctx.beginPath(); ctx.arc(-0.02, 0, 0.02, 0, TAU); ctx.fillStyle = BRASS_HI; ctx.fill();
      } });
  })();

  // Going train
  function wheel(name, N, Np, ze, tx, ty, key, spokes) {
    var rp = N * U, g = gearPath(N, rp);
    if (spokes) spokeCuts(g, rp * 0.26, rp * 0.76, spokes, rp * 0.075);
    var pin = Np ? gearPath(Np, Np * U) : null;
    var inner = spokes ? null : disc(rp * 0.74), inner2 = spokes ? null : disc(rp * 0.5);
    add({ name: name, ze: ze, z0: -0.1, thick: 0.035, ax: POS[name][0], ay: POS[name][1], tx: tx, ty: ty, ts: 1.75, sil: g, silRule: 'evenodd', sideFill: BRASS_SIDE,
      draw: function (k, st) {
        ctx.rotate(st[key]);
        ctx.fillStyle = BRASS; ctx.fill(g, 'evenodd'); stroke(g, k, 0.9);
        if (inner) {
          ctx.fillStyle = BRASS_HI; ctx.fill(inner); stroke(inner, k, 0.9, INK_SOFT); stroke(inner2, k, 0.9, INK_SOFT);
          for (var i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(Math.cos(i * TAU / 3) * rp * 0.62, Math.sin(i * TAU / 3) * rp * 0.62, rp * 0.045, 0, TAU); ctx.fillStyle = 'rgba(18,24,38,.55)'; ctx.fill(); }
          ctx.beginPath(); ctx.arc(0, 0, rp * 0.16, 0, TAU); ctx.fillStyle = '#dfe4e9'; ctx.fill(); ctx.lineWidth = 0.9 * k; ctx.strokeStyle = INK; ctx.stroke();
          ctx.fillStyle = 'rgba(18,24,38,.6)'; ctx.fillRect(-rp * 0.06, -rp * 0.06, rp * 0.12, rp * 0.12);
        }
        if (pin) { ctx.fillStyle = '#e3e7ec'; ctx.fill(pin); stroke(pin, k, 0.9); ctx.beginPath(); ctx.arc(0, 0, 0.016, 0, TAU); ctx.fillStyle = 'rgba(18,24,38,.7)'; ctx.fill(); }
      } });
  }
  wheel('barrel', 40, 0, -1.45, 0.1, -0.85, 'gBarrel', 0);
  wheel('center', 32, 10, -1.3, 1.4, -0.85, 'gCenter', 5);
  wheel('third', 28, 10, -1.15, 2.55, -0.85, 'gThird', 5);
  wheel('fourth', 24, 8, -1.0, 3.6, -0.85, 'gFourth', 5);
  (function () {
    var ro = 0.13 * MS, rr = ro * 0.74, n = 15, step = TAU / n, g = new Path2D();
    for (var i = 0; i < n; i++) {
      var c = i * step, pts = [[0, ro], [0.14, ro * 0.97], [0.5, rr], [0.82, rr]];
      for (var j = 0; j < 4; j++) { var a = c + pts[j][0] * step, r = pts[j][1]; if (!i && !j) g.moveTo(Math.cos(a) * r, Math.sin(a) * r); else g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    }
    g.closePath(); spokeCuts(g, ro * 0.26, ro * 0.6, 4, ro * 0.08);
    var pin = gearPath(8, 8 * U);
    add({ name: 'escape', ze: -1.15, z0: -0.1, thick: 0.03, ax: POS.escape[0], ay: POS.escape[1], tx: -3.5, ty: 0.6, ts: 2.2, sil: g, silRule: 'evenodd', sideFill: STEEL_SIDE,
      draw: function (k, st) {
        ctx.rotate(st.gEscape);
        ctx.fillStyle = '#e9edf1'; ctx.fill(pin); stroke(pin, k, 0.9);
        ctx.fillStyle = '#cfd6de'; ctx.fill(g, 'evenodd'); stroke(g, k, 0.9);
        ctx.beginPath(); ctx.arc(0, 0, 0.016, 0, TAU); ctx.fillStyle = 'rgba(18,24,38,.7)'; ctx.fill();
      } });
  })();
  var labelTrainZ = -1.2;

  // Mainplate
  (function () {
    var d = disc(0.82), per = new Path2D();
    [[0, 1], [0.2, 7], [0.38, 13], [0.56, 19], [0.72, 25]].forEach(function (rw) {
      for (var i = 0; i < rw[1]; i++) { var a = i * TAU / rw[1] + rw[0] * 3, x = Math.cos(a) * rw[0], y = Math.sin(a) * rw[0]; per.moveTo(x + 0.095, y); per.arc(x, y, 0.095, 0, TAU); }
    });
    add({ name: 'plate', label: 'mainplate', ze: 0.25, z0: -0.06, thick: 0.06, tx: -3.65, ty: -0.5, sil: d, sideFill: STEEL_SIDE,
      draw: function (k) {
        ctx.fillStyle = steelFlat(); ctx.fill(d);
        stroke(per, k, 0.8, 'rgba(18,24,38,.11)');
        stroke(d, k);
        ['barrel', 'center', 'third', 'fourth', 'escape', 'pallet', 'balance'].forEach(function (n) { jewel(POS[n][0], POS[n][1], k, n === 'barrel' ? 1.5 : n === 'pallet' ? 0.7 : 1); });
        screw(-0.2, 0.72, k, 0.4, 0.03); screw(0.7, -0.05, k, 1.7, 0.03); screw(-0.7, 0.3, k, 2.4, 0.03);
      } });
  })();

  // Case middle with lugs and crown
  (function () {
    var body = ring(1.0, 0.87), lugs = new Path2D(), crown = rrect(new Path2D(), 0.97, -0.125, 0.2, 0.25, 0.04), knurl = new Path2D();
    [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(function (s) {
      var x = s[0], y = s[1];
      lugs.moveTo(0.87 * x, 0.49 * y); lugs.lineTo(0.8 * x, 1.2 * y); lugs.quadraticCurveTo(0.79 * x, 1.29 * y, 0.7 * x, 1.29 * y);
      lugs.lineTo(0.6 * x, 1.29 * y); lugs.quadraticCurveTo(0.53 * x, 1.29 * y, 0.53 * x, 1.2 * y); lugs.lineTo(0.5 * x, 0.76 * y); lugs.closePath();
    });
    for (var i = 0; i < 5; i++) { knurl.moveTo(1.02, -0.085 + i * 0.0425); knurl.lineTo(1.15, -0.085 + i * 0.0425); }
    var sil = new Path2D(); sil.addPath(lugs); sil.addPath(crown); sil.addPath(disc(1.0));
    var silOpen = new Path2D(); silOpen.addPath(body);
    add({ name: 'case', label: 'case', ze: 1.25, z0: 0, thick: 0.3, tx: -3.65, ty: -3.0, sideFill: STEEL_SIDE,
      side: function (open) {
        ctx.fill(lugs); ctx.fill(crown);
        if (open) ctx.fill(body, 'evenodd'); else ctx.fill(sil);
      },
      draw: function (k) {
        ctx.fillStyle = steel();
        ctx.fill(lugs); stroke(lugs, k);
        ctx.fill(crown); stroke(crown, k); stroke(knurl, k, 0.8, INK_SOFT);
        ctx.fill(body, 'evenodd'); stroke(body, k);
      } });
  })();

  // Dial
  (function () {
    var d = disc(0.875), ticks = new Path2D(), marks = new Path2D(), seven = new Path2D();
    for (var i = 0; i < 60; i++) {
      if (i % 5 === 0) continue;
      var a = i * TAU / 60; ticks.moveTo(Math.sin(a) * 0.79, -Math.cos(a) * 0.79); ticks.lineTo(Math.sin(a) * 0.835, -Math.cos(a) * 0.835);
    }
    function bar(p, h, off) {
      var a = h * TAU / 12, c = Math.cos(a), s = Math.sin(a), w = 0.028, r0 = 0.6, r1 = 0.8;
      var q = [[-w + off, -r0], [w + off, -r0], [w + off, -r1], [-w + off, -r1]];
      q.forEach(function (pt, j) { var x = pt[0] * c - pt[1] * s, y = pt[0] * s + pt[1] * c; if (j) p.lineTo(x, y); else p.moveTo(x, y); });
      p.closePath();
    }
    for (var h = 1; h < 12; h++) bar(h === 7 ? seven : marks, h, 0);
    bar(marks, 0, -0.042); bar(marks, 0, 0.042);
    add({ name: 'dial', label: 'dial', ze: 2.15, z0: 0.01, thick: 0.025, tx: 1.2, ty: -3.0, sil: d, sideFill: '#0b1222',
      draw: function (k) {
        ctx.fillStyle = dialPaint(); ctx.fill(d); stroke(d, k, 1.1, 'rgba(18,24,38,.9)');
        stroke(ticks, k, 1.3, 'rgba(233,238,244,.6)');
        ctx.fillStyle = '#eef1f4'; ctx.fill(marks);
        ctx.fillStyle = BLUE_HI; ctx.fill(seven);
      } });
  })();

  // Hands
  (function () {
    function hand(len, w) { var p = new Path2D(); p.moveTo(-w, 0.1); p.lineTo(-w, -len + w * 1.6); p.lineTo(0, -len); p.lineTo(w, -len + w * 1.6); p.lineTo(w, 0.1); p.closePath(); return p; }
    function lume(len, w) { var p = new Path2D(); p.rect(-w * 0.38, -len + w * 2.4, w * 0.76, len * 0.55); return p; }
    var hp = hand(0.5, 0.04), hl = lume(0.5, 0.04), mp = hand(0.76, 0.032), ml = lume(0.76, 0.032), cap = disc(0.05);
    add({ name: 'hour', ze: 2.75, z0: 0.03, tx: -0.1, ty: 0.95, ts: 1.05,
      draw: function (k, st, si) {
        ctx.rotate(st.hH * (1 - si)); ctx.fillStyle = '#f1f4f7'; ctx.fill(hp); stroke(hp, k, 1, 'rgba(18,24,38,.8)'); ctx.fillStyle = '#b9c3cf'; ctx.fill(hl);
      } });
    add({ name: 'minute', label: 'hands', ze: 2.9, z0: 0.04, tx: 0.5, ty: 0.95, ts: 1.05,
      draw: function (k, st, si) {
        ctx.rotate(st.hM * (1 - si)); ctx.fillStyle = '#f1f4f7'; ctx.fill(mp); stroke(mp, k, 1, 'rgba(18,24,38,.8)'); ctx.fillStyle = '#b9c3cf'; ctx.fill(ml);
      } });
    add({ name: 'second', ze: 3.05, z0: 0.05, tx: 1.1, ty: 0.95, ts: 1.05,
      draw: function (k, st, si) {
        ctx.rotate(st.hS * (1 - si));
        ctx.beginPath(); ctx.moveTo(0, 0.2); ctx.lineTo(0, -0.8); ctx.lineWidth = Math.max(0.014, 1.6 * k); ctx.strokeStyle = BLUE_HI; ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0.2, 0.035, 0, TAU); ctx.fillStyle = BLUE_HI; ctx.fill();
        ctx.fillStyle = '#eef1f4'; ctx.fill(cap); stroke(cap, k, 1, 'rgba(18,24,38,.8)');
      } });
  })();

  // Loose screws, tray only
  add({ name: 'screws', ze: 3.2, tx: 2.95, ty: 0.6, trayOnly: true,
    draw: function (k) { screw(-0.78, 0, k, 0.4, 0.13); screw(-0.26, 0, k, 1.9, 0.13); screw(0.26, 0, k, 2.6, 0.13); screw(0.78, 0, k, 1.1, 0.13); } });

  // Bezel and crystal
  (function () {
    var b = ring(1.0, 0.875), cham = disc(0.93), glass = disc(0.875), hi = new Path2D();
    hi.arc(0, 0, 0.78, rad(200), rad(262)); hi.arc(0, 0, 0.62, rad(262), rad(200), true); hi.closePath();
    add({ name: 'bezel', label: 'crystal', ze: 3.75, z0: 0.07, thick: 0.07, tx: -1.2, ty: -3.0, sideFill: STEEL_SIDE,
      side: function () { ctx.fill(b, 'evenodd'); },
      draw: function (k) {
        ctx.fillStyle = lin('glass', -0.8, -0.8, 0.8, 0.8, [[0, 'rgba(255,255,255,.2)'], [0.5, 'rgba(255,255,255,.03)'], [1, 'rgba(160,190,230,.12)']]);
        ctx.fill(glass);
        ctx.fillStyle = 'rgba(255,255,255,.1)'; ctx.fill(hi);
        ctx.fillStyle = steel(); ctx.fill(b, 'evenodd'); stroke(b, k); stroke(cham, k, 0.8, INK_SOFT);
      } });
  })();

  parts.sort(function (a, b) { return a.ze - b.ze; });
  parts.forEach(function (p, i) { p.delay = (i / (parts.length - 1)) * 0.32; });
  var labels = parts.filter(function (p) { return p.label; }).map(function (p) { return { text: p.label, z: p.ze }; });
  labels.push({ text: 'gear train', z: labelTrainZ });

  /* ---------- layout ---------- */
  var mqSide = window.matchMedia('(min-width: 760px) and (min-aspect-ratio: 11/10)');
  var mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var svh = document.getElementById('svh');
  var act = document.querySelector('.act'), actCopy = act && act.querySelector('.copy');
  var secWatches = document.getElementById('watches');
  var fades = Array.prototype.slice.call(document.querySelectorAll('.fades'));
  var W = 0, H = 0, VH = 0, dpr = 1, side = false, K = [], T1 = 0, T3 = 0, yUnstick = 1e9;

  function layout() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight; VH = (svh && svh.offsetHeight) || window.innerHeight;
    var cw = Math.round(W * dpr), ch = Math.round(H * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    side = mqSide.matches;
    var w = W, h = VH, tray, unit;
    if (side) {
      tray = { x0: 0.47 * w, x1: 0.975 * w, y0: 0.12 * h, y1: 0.92 * h };
      unit = Math.min((tray.x1 - tray.x0) / 9.9, (tray.y1 - tray.y0) / 8.3);
      K = [
        { cx: 0.71 * w, cy: 0.5 * h, S: Math.min(0.3 * h, 0.2 * w), pitch: 0, yaw: 0, e: 0, s: 0 },
        { cx: 0.66 * w, cy: 0.53 * h, S: Math.min(0.2 * h, 0.15 * w), pitch: 1.13, yaw: 0, e: 1, s: 0 },
        { cx: (tray.x0 + tray.x1) / 2, cy: (tray.y0 + tray.y1) / 2 + 0.35 * unit, S: unit, pitch: 0, yaw: 0, e: 0, s: 1 },
        { cx: 0.7 * w, cy: 0.47 * h, S: Math.min(0.15 * h, 0.105 * w), pitch: 0.92, yaw: -0.62, e: 0, s: 0 }
      ];
    } else {
      tray = { x0: 0.03 * w, x1: 0.97 * w, y0: 0.07 * h, y1: 0.57 * h };
      unit = Math.min((tray.x1 - tray.x0) / 9.9, (tray.y1 - tray.y0) / 8.3);
      K = [
        { cx: 0.5 * w, cy: 0.31 * h, S: Math.min(0.36 * w, 0.2 * h), pitch: 0, yaw: 0, e: 0, s: 0 },
        { cx: 0.39 * w, cy: 0.305 * h, S: Math.min(0.29 * w, 0.13 * h), pitch: 1.13, yaw: 0, e: 1, s: 0 },
        { cx: (tray.x0 + tray.x1) / 2, cy: (tray.y0 + tray.y1) / 2 + 0.35 * unit, S: unit, pitch: 0, yaw: 0, e: 0, s: 1 },
        { cx: 0.5 * w, cy: 0.29 * h, S: Math.min(0.2 * w, 0.085 * h), pitch: 0.92, yaw: -0.62, e: 0, s: 0 }
      ];
    }
    var sy = window.pageYOffset;
    T1 = act.getBoundingClientRect().top + sy;
    T3 = secWatches.getBoundingClientRect().top + sy;
    var stickyTop = parseFloat(getComputedStyle(actCopy).top) || 0;
    yUnstick = T1 + act.offsetHeight - actCopy.offsetHeight - stickyTop;
  }

  /* ---------- state ---------- */
  var u = 0, uInit = false, phase = 0, lastY = 0, lastT = 0, introStart = 0, nyOff = 0, nyAt = 0;
  var st = { bal: 0, fork: 0, hH: 0, hM: 0, hS: 0 };
  var P = {};

  function nyOffset() {
    try {
      var parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(new Date());
      var v = {}; parts.forEach(function (p) { v[p.type] = parseInt(p.value, 10); });
      var now = Date.now();
      nyOff = ((v.hour % 24) * 3600 + v.minute * 60 + v.second) * 1000 - (now % 86400000) + (now % 1000);
    } catch (e) {
      var d = new Date(); nyOff = -d.getTimezoneOffset() * 60000;
    }
    nyAt = Date.now();
  }
  var wrap = function (a) { a = a % TAU; if (a > Math.PI) a -= TAU; if (a < -Math.PI) a += TAU; return a; };

  function target(y) {
    var f1 = clamp((y - (T1 - 0.9 * VH)) / (0.8 * VH));
    var f2 = clamp((y - (T1 + 0.95 * VH)) / (0.9 * VH));
    var f3 = clamp((y - (T3 - 0.8 * VH)) / (0.62 * VH));
    return f1 + f2 + f3;
  }

  function pose(y, now) {
    var i = Math.min(2, Math.floor(u)), t = ease(clamp(u - i));
    var a = K[i], b = K[i + 1];
    var off = clamp(y - yUnstick, 0, 1.05 * VH);
    var k1yaw = -0.75 + 0.55 * (y - (T1 - 0.9 * VH)) / VH;
    var get = function (key, n) { var v = K[n][key]; if (key === 'yaw' && n === 1) v = k1yaw; if (key === 'cy' && n === 2) v -= off; return v; };
    ['cx', 'cy', 'S', 'pitch', 'yaw', 'e', 's'].forEach(function (key) { P[key] = lerp(get(key, i), get(key, i + 1), t); });
    P.sRaw = i === 1 ? clamp(u - 1) : i === 2 ? 1 - clamp(u - 2) : 0;
    P.strap = ease(clamp((u - 1.15) / 0.6));
    P.tray = clamp(1 - Math.abs(u - 2) * 2.2);
    // Opening move: the watch settles together once, on load.
    if (introStart && !mqReduce.matches) {
      var it = clamp((now - introStart) / 1700), r = 1 - easeOut(it), wgt = clamp(1 - u * 3);
      P.e += 0.5 * r * wgt; P.pitch += 0.95 * r * wgt; P.yaw += -0.6 * r * wgt; P.S *= 1 - 0.22 * r * wgt;
      if (it >= 1) introStart = 0;
    }
  }

  function tick(now, dt, y) {
    var reduce = mqReduce.matches;
    if (!reduce) phase += dt * 1.2566 + Math.abs(y - lastY) * 0.0045;
    lastY = y;
    st.gBarrel = -phase / 134.4;
    st.gCenter = mesh(st.gBarrel, 40, A_BC, 10);
    st.gThird = mesh(st.gCenter, 32, A_CT, 10);
    st.gFourth = mesh(st.gThird, 28, A_TF, 8);
    st.gEscape = mesh(st.gFourth, 24, A_FE, 8);
    var sw = reduce ? 0.35 : Math.sin(now / 1000 * TAU * 2.5);
    st.bal = sw * 1.9;
    st.fork = reduce ? 0.12 : 0.13 * (sw > 0 ? 1 : -1) * Math.min(1, Math.abs(sw) * 4);
    if (Date.now() - nyAt > 600000) nyOffset();
    var ms = ((Date.now() + nyOff) % 86400000 + 86400000) % 86400000, sec = ms / 1000;
    var s = reduce ? Math.floor(sec % 60) : Math.floor((sec % 60) * 6) / 6;
    st.hS = wrap(s / 60 * TAU);
    st.hM = wrap((sec % 3600) / 3600 * TAU);
    st.hH = wrap((sec % 43200) / 43200 * TAU);
  }

  /* ---------- render ---------- */
  var sp, cp, sy_, cy_;
  function place(mx, my, z, rot, sc, dy) {
    var X = P.cx + P.S * (mx * cy_ - my * sy_);
    var Y = P.cy + P.S * ((mx * sy_ + my * cy_) * cp - z * sp) + (dy || 0);
    ctx.setTransform(dpr * P.S * cy_, dpr * P.S * sy_ * cp, -dpr * P.S * sy_, dpr * P.S * cy_ * cp, dpr * X, dpr * Y);
    if (rot) ctx.rotate(rot);
    if (sc !== 1) ctx.scale(sc, sc);
  }

  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    sp = Math.sin(P.pitch); cp = Math.cos(P.pitch); sy_ = Math.sin(P.yaw); cy_ = Math.cos(P.yaw);

    // soft ground shadow
    var sh = 0.2 * (1 - P.s);
    if (sh > 0.01) {
      place(0, 0, -4.1 * P.e * GAP - 0.4, 0, 1, P.S * 0.05);
      var g = ctx.createRadialGradient(0, 0, 0.3, 0, 0, 1.5);
      g.addColorStop(0, 'rgba(18,24,38,' + sh + ')'); g.addColorStop(1, 'rgba(18,24,38,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1.5, 0, TAU); ctx.fill();
    }

    for (var n = 0; n < parts.length; n++) {
      var p = parts[n];
      var alpha = p.strap ? P.strap : p.trayOnly ? P.tray : 1;
      if (alpha < 0.01) continue;
      var si = P.s <= 0 ? 0 : P.s >= 1 ? 1 : ease(clamp((P.sRaw - p.delay) / 0.68));
      var mx = lerp(p.ax, p.tx, si), my = lerp(p.ay, p.ty, si);
      var z = p.z0 * (1 - si) + p.ze * P.e * GAP;
      var ls = lerp(1, p.ts, si), lr = p.tr * si;
      var k = 1 / (P.S * ls);
      ctx.globalAlpha = alpha;
      var hpx = p.thick * ls * P.S * sp;
      if (hpx > 0.7 && (p.sil || p.side)) {
        var steps = Math.min(10, Math.ceil(hpx / 4));
        ctx.fillStyle = p.sideFill;
        var open = p.name === 'case' && P.e > 0.25;
        for (var q = steps; q >= 1; q--) {
          place(mx, my, z, lr, ls, hpx * q / steps);
          if (p.side) p.side(open); else ctx.fill(p.sil, p.silRule || 'nonzero');
        }
      }
      place(mx, my, z, lr, ls, 0);
      p.draw(k, st, si);
    }
    ctx.globalAlpha = 1;

    // exploded-view call-outs
    var la = clamp((P.e - 0.82) / 0.18) * clamp(1 - P.s * 10);
    if (la > 0.01) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var fs = side ? 14 : 12;
      ctx.font = '500 ' + fs + 'px Archivo, "Helvetica Neue", Arial, sans-serif';
      ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(18,24,38,' + la + ')'; ctx.strokeStyle = 'rgba(18,24,38,' + (0.45 * la) + ')'; ctx.lineWidth = 1;
      var x0 = P.cx + P.S * 1.2, x1 = P.cx + P.S * (side ? 1.5 : 1.34);
      for (var i = 0; i < labels.length; i++) {
        var ly = Math.round(P.cy - labels[i].z * P.e * GAP * P.S * sp) + 0.5;
        ctx.beginPath(); ctx.moveTo(x0, ly); ctx.lineTo(x1, ly); ctx.stroke();
        ctx.fillText(labels[i].text, x1 + 7, ly);
      }
    }
  }

  function fadeCopy(y) {
    for (var i = 0; i < fades.length; i++) {
      var el = fades[i], o = 1;
      if (!side) { var top = el.getBoundingClientRect().top; o = clamp((top - 0.36 * VH) / (0.14 * VH)); }
      if (el._o !== o) { el._o = o; el.style.opacity = o; el.style.visibility = o === 0 ? 'hidden' : ''; }
    }
  }

  var snapKey = -1, snapTimer = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (now - lastT) / 1000 || 0); lastT = now;
    var y = window.pageYOffset;
    var uT = target(y);
    if (mqReduce.matches) {
      // Reduced motion: no fly-apart. Hold each state and cross-fade between them.
      var key = Math.round(uT);
      if (snapKey === -1) { snapKey = key; u = key; }
      else if (key !== snapKey && !snapTimer) {
        canvas.style.opacity = 0;
        snapTimer = setTimeout(function () { snapKey = Math.round(target(window.pageYOffset)); u = snapKey; canvas.style.opacity = 1; snapTimer = 0; }, 210);
      }
    } else if (!uInit) { u = uT; uInit = true; }
    else u += (uT - u) * (1 - Math.exp(-dt * 11));
    tick(now, dt, y);
    pose(y, now);
    render();
    fadeCopy(y);
  }

  function start() {
    nyOffset(); layout(); lastY = window.pageYOffset;
    if (window.pageYOffset < 20) introStart = performance.now();
    window.addEventListener('resize', layout);
    window.addEventListener('load', layout);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);
    if ('ResizeObserver' in window) new ResizeObserver(layout).observe(document.body);
    requestAnimationFrame(frame);
  }
  start();
})();
