// مدقّق المتشابهات: يقارن ما سمعه المحرّك حرفًا حرفًا بنص الآية، ويبحث عن الموضع المشابه في المصحف كله.
// المحرّك نفسه يتساهل مع الكلمة إن كان لها شبيه («نرزقهم» في الأنعام)، فيُكمل دون تنبيه؛ وهذا الملف يسدّ ذلك.
// لا يعتمد على الصفحة ولا على الواجهة: يعمل في المتصفح (QMSim) وفي node للاختبار.
(function (root) {
  'use strict';
  const VS = 'aiu', VL = 'AIU';
  const isV = c => VS.includes(c) || VL.includes(c);
  // أحرف متقاربة المخرج: قد يخطئ السمع بينها، فلا يُعدّ إبدالها وحده خطأً تامًّا
  const NEAR = ['ءع', 'هح', 'سصزث', 'تطد', 'دض', 'ذظزث', 'قك', 'غخ', 'نںم'];
  const FREE = ['نں'];
  const subTab = new Map();
  function sub(a, b) {
    if (a === b) return 0;
    const k = a + b; let v = subTab.get(k);
    if (v !== undefined) return v;
    if (isV(a) && isV(b)) {
      const la = VL.includes(a), lb = VL.includes(b);
      v = a.toLowerCase() === b.toLowerCase() ? 0.35 : la && lb ? 0.9 : la || lb ? 0.6 : 0.4;
    } else if (isV(a) !== isV(b)) v = (a === 'و' && b.toLowerCase() === 'u') || (b === 'و' && a.toLowerCase() === 'u') || (a === 'ي' && b.toLowerCase() === 'i') || (b === 'ي' && a.toLowerCase() === 'i') ? 0.5 : 1.3;
    else v = FREE.some(g => g.includes(a) && g.includes(b)) ? 0.05 : NEAR.some(g => g.includes(a) && g.includes(b)) ? 0.6 : 1;
    subTab.set(k, v); return v;
  }
  const gap = c => VS.includes(c) ? 0.3 : VL.includes(c) ? 0.6 : 1;   // حرف زائد أو ناقص
  function edit(a, b) {
    let p = new Float64Array(b.length + 1), q = new Float64Array(b.length + 1);
    for (let j = 1; j <= b.length; j++) p[j] = p[j - 1] + gap(b[j - 1]);
    for (let i = 1; i <= a.length; i++) {
      const ga = gap(a[i - 1]); q[0] = p[0] + ga;
      for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j - 1] + sub(a[i - 1], b[j - 1]), p[j] + ga, q[j - 1] + gap(b[j - 1]));
      [p, q] = [q, p];
    }
    return p[b.length];
  }

  function index(ref) {
    const N = ref.ayahs.length, start = new Uint32Array(N + 1), P = [], K = [], ay = [], su = [], ids = new Map(), at = new Map(), F = [], T = [];
    ref.ayahs.forEach((x, i) => {
      start[i] = P.length;
      const p = x.p.split('|');
      x.w.forEach((w, n) => {
        const s = (x.waqf[n] && x.waqf[n][0]) || p[n]; let id = ids.get(s); if (id === undefined) { id = ids.size; ids.set(s, id); at.set(id, []); }
        at.get(id).push(P.length); K.push(id); ay.push(i); su.push(x.s); P.push(p[n]); T.push(w);
        const f = [p[n]]; for (const y of [...(x.waqf[n] || []), ...(x.iso[n] || []), n === x.w.length - 1 ? x.we : null]) if (y && !f.includes(y)) f.push(y);
        F.push(f);
      });
    });
    start[N] = P.length;
    const chars = new Map((ref.inventory.vocab || []).map(v => [v.char, v.id]));
    const basm = ref.ayahs[0].p.replace(/\|/g, '');
    return { ref, N, start, open: ['ءaعUذuبiلAهiمiنaشaيطAنiرaجIم', basm], P, K, ay, su, at, F, T, chars, n: P.length };
  }
  const wordOf = (X, g) => ({ i: X.ay[g], n: g - X.start[X.ay[g]] + 1 });

  // ---------- المحاذاة ----------
  // H: ما سُمع (أحرف). تُحاذى مع كلمات المصحف [lo, hi) بدءًا من الكلمة g0، مع السماح بالرجوع لإعادة كلمات، وبتجاوز كلمات.
  const BACK = 1.1, FARB = 0.06, FARA = 2, MID = 0.5, SKIP = 2.6, SKIPW = 0.25;
  function align(X, H, g0, lo, hi, freeStart) {
    let nR = 0; const ws = []; for (let g = lo; g < hi; g++) { ws.push(nR); nR += X.P[g].length; } ws.push(nR);
    const R = new Array(nR), wr = new Int32Array(nR + 1);
    for (let g = lo, r = 0; g < hi; g++) for (const c of X.P[g]) { R[r] = c; wr[r++] = g - lo; }
    wr[nR] = hi - lo - 1;
    const W = nR + 1, nH = H.length, op = new Int8Array((nH + 1) * W), fr = new Int32Array((nH + 1) * W);
    let S = new Float64Array(W).fill(Infinity), Q = new Float64Array(W);
    const starts = new Uint8Array(W); ws.forEach((r, k) => { starts[r] = lo + k < X.n && X.start[X.ay[lo + k]] === lo + k ? 2 : 1; });
    S[ws[g0 - lo]] = 0;
    // البداية: من الكلمة المنتظرة، أو قريبًا منها، بعد كلام ليس من الآية (استعاذة مثلًا) لا يزيد على freeStart حرفًا
    const beg = freeStart ? ws.slice(0, -1).map((r, k) => { const g = lo + k, d = Math.abs(g - g0); return X.ay[g] < X.ay[g0] ? 6 + 0.05 * d : Math.min(0.8, 0.15 * d) + (X.ay[g] - X.ay[g0]) * 5; }) : null;
    let junk = 0;
    const begin = h => { for (let k = 0; k < beg.length; k++) { const v = beg[k] + junk; if (v < S[ws[k]]) { S[ws[k]] = v; op[h * W + ws[k]] = 6; } } };
    if (beg) begin(0);
    const jumps = h => {   // رجوع إلى أول كلمة سابقة، أو تجاوز إلى أول كلمة تالية؛ ثم حذف أحرف
      const o = h * W;
      let bi = -1, bv = Infinity;   // للرجوع: أفضل موضع بعد r
      for (let r = nR; r >= 0; r--) {
        if (starts[r]) bv += FARB;
        if (starts[r] && bi > r && bv < S[r]) { S[r] = bv; op[o + r] = 4; fr[o + r] = bi; }
        if (starts[r] === 2) bv += FARA;   // إلى الآية التي قبلها
        const v = S[r] + BACK + (starts[r] ? 0 : MID); if ((h || !beg) && op[o + r] !== 4 && op[o + r] !== 6 && v < bv) { bv = v; bi = r; }
      }
      let si = -1, sv = Infinity;   // للتجاوز: أفضل أول كلمة قبل r
      for (let r = 0; r <= nR; r++) {
        if (r) { const v = S[r - 1] + gap(R[r - 1]); if (v < S[r]) { S[r] = v; op[o + r] = 3; } }
        if (starts[r]) {
          if (si >= 0 && sv + SKIPW < S[r]) { S[r] = sv + SKIPW; op[o + r] = 5; fr[o + r] = si; }
          sv += SKIPW; if (op[o + r] !== 5 && S[r] + SKIP < sv) { sv = S[r] + SKIP; si = r; }
        }
      }
    };
    jumps(0);
    for (let h = 1; h <= nH; h++) {
      const c = H[h - 1].p, o = h * W, gi = gap(c);
      for (let r = 0; r <= nR; r++) {
        let v = S[r] + gi, k = 2;
        if (r) { const m = S[r - 1] + sub(c, R[r - 1]); if (m <= v) { v = m; k = 1; } }
        Q[r] = v; op[o + r] = k;
      }
      [S, Q] = [Q, S];
      if (beg && h <= freeStart) { junk += gi * 0.5; begin(h); }
      jumps(h);
    }
    let e = 0; for (let r = 1; r <= nR; r++) if (S[r] < S[e]) e = r;
    const steps = []; let h = nH, r = e;
    while (h > 0 || op[h * W + r]) {
      const k = op[h * W + r]; if (!k || k === 6) break;
      const f = fr[h * W + r];   // والرابع: كلفة الخطوة
      steps.push([k, h, r, k === 1 ? sub(H[h - 1].p, R[r - 1]) : k === 2 ? gap(H[h - 1].p) : k === 3 ? gap(R[r - 1]) : k === 4 ? BACK + (starts[f] ? 0 : MID) : SKIP + SKIPW * (r > f ? wr[r - 1] - wr[f] + 1 : 0)]);
      if (k === 1) { h--; r--; } else if (k === 2) h--; else if (k === 3) r--; else r = f;
      if (h < 0 || r < 0) break;
    }
    steps.reverse();
    return { cost: S[e], end: e, steps, ws, wr, nR };
  }
  // المسار كلمةً كلمة: {g, a, b: ما سُمع منها [a, b)، full: قُرئت كلها، c: كلفتها}، وما زاد بينها {g: -1}
  function visits(X, H, A, lo) {
    const out = []; let cur = null, h = 0;
    const open = (w, a) => { cur = { g: lo + w, a, b: a, from: -1, to: -1, full: false }; out.push(cur); };
    let extra = null;
    for (const [k, hh, r] of A.steps) {
      if (k === 1 || k === 3) {
        const w = A.wr[r - 1];
        if (!cur || cur.g !== lo + w || r - 1 <= cur.to - 1) { extra = null; open(w, k === 1 ? hh - 1 : hh); }
        if (cur.from < 0) cur.from = r - 1; cur.to = r;
        if (k === 1) { cur.b = hh; }
        if (r === A.ws[w + 1]) cur.full = cur.from === A.ws[w];
        if (r === A.ws[w + 1]) { cur.done = true; }
      } else if (k === 2) {
        if (cur && !cur.done) cur.b = hh;
        else { if (!extra) { extra = { g: -1, a: hh - 1, b: hh, next: -1 }; out.push(extra); } extra.b = hh; }
      } else if (k === 4) { if (cur && !cur.done) cur.cut = true; cur = null; extra = null; out.push({ jump: 1 }); }
      else if (k === 5) { cur = null; extra = null; out.push({ skip: 1 }); }
      h = hh;
    }
    for (const v of out) if (v.g >= 0) { const s = H.slice(v.a, v.b).map(x => x.p).join(''); v.s = s; v.c = v.done ? Math.min(...X.F[v.g].map(f => edit(s, f))) : 0; }
      else if (v.g === -1) { v.s = H.slice(v.a, v.b).map(x => x.p).join(''); v.c = edit(v.s, ''); }
    return out;
  }

  // ---------- احتمال ما سُمع (CTC) ----------
  // صفوف أعلى k احتمالات لكل إطار (٤٠ ملّي ثانية). تُضاف علامة حدّ الكلمة إلى الفراغ
  function rows() {
    const m = new Map(); let last = -1;
    return {
      add(po, size) {
        const k = po.k;
        for (let f = 0; f < po.nFrames; f++) {
          const r = new Float64Array(size + 1).fill(-1); let sum = 0, n = 0;
          for (let j = 0; j < k; j++) { const id = po.ids[f * k + j], p = po.probs[f * k + j]; if (r[id] < 0) { r[id] = p; sum += p; n++; } }
          const rest = Math.max(1e-7, (1 - sum) / Math.max(1, size + 1 - n));
          for (let j = 0; j <= size; j++) if (r[j] < 0) r[j] = rest;
          r[0] += r[1]; for (let j = 0; j <= size; j++) r[j] = Math.log(Math.max(1e-7, r[j]));
          m.set(po.startFrame + f, r); last = Math.max(last, po.startFrame + f);
        }
      },
      row: f => m.get(f), get last() { return last; },
      drop(f) { for (const k of m.keys()) { if (k >= f) break; m.delete(k); } },
    };
  }
  const lse = (a, b) => a === -Infinity ? b : b === -Infinity ? a : a > b ? a + Math.log1p(Math.exp(b - a)) : b + Math.log1p(Math.exp(a - b));
  function nll(fr, X, text, from, to) {
    const L = [...text].map(c => X.chars.get(c)), n = 2 * L.length + 1;
    let a = new Float64Array(n).fill(-Infinity), b = new Float64Array(n), first = true;
    for (let f = from; f < to; f++) {
      const r = fr.row(f); if (!r) continue;
      if (first) { a[0] = r[0]; if (n > 1) a[1] = r[L[0]]; first = false; continue; }
      for (let j = 0; j < n; j++) {
        let v = lse(a[j], j ? a[j - 1] : -Infinity);
        if (j & 1 && j > 1 && L[j >> 1] !== L[(j >> 1) - 1]) v = lse(v, a[j - 2]);
        b[j] = v + (j & 1 ? r[L[j >> 1]] : r[0]);
      }
      [a, b] = [b, a];
    }
    return -(n > 1 ? lse(a[n - 1], a[n - 2]) : a[0]);
  }

  // ---------- المواضع المشابهة ----------
  const text = (X, a, b) => { let s = ''; for (let g = a; g < b; g++) s += X.P[g]; return s; };
  // كلمات متتالية متطابقة من a وb في الاتجاه dir (وقد تعبر إلى الآية التالية في السورة نفسها)
  function runs(X, a, b, dir, cap) {
    let n = 0;
    while (n < cap && a >= 0 && b >= 0 && a < X.n && b < X.n && X.K[a] === X.K[b] && (!n || (X.su[a] === X.su[a - dir] && X.su[b] === X.su[b - dir]))) { n++; a += dir; b += dir; }
    return n;
  }
  // أين يُقرأ ما سُمع (s) بين ما قبل الكلمة x وما بعد الكلمة y؟ يُعاد أفضلها: {q, m, c, l, r, places}
  function similar(X, s, x, y) {
    const L = x - 1, Rr = y + 1, out = [], want = y - x + 1, seen = new Set();
    const own = text(X, x, y + 1);
    const inSu = (g, h) => g >= 0 && h >= 0 && g < X.n && h < X.n && X.su[g] === X.su[h], ends = g => g + 1 >= X.n || X.ay[g + 1] !== X.ay[g];
    const tryAt = q => {   // q: أول كلمات الموضع المشابه
      if ((q >= x && q <= Rr) || q < 0 || q >= X.n || seen.has(q)) return; seen.add(q);   // الموضع نفسه ليس مشابهًا له
      const l = inSu(q, q - 1) && inSu(x, L) ? runs(X, L, q - 1, -1, 8) : 0;
      let best = null, t = '';
      for (let m = 0; m <= want + 4; m++) {
        if (m) { if (q + m - 1 >= X.n || X.ay[q + m - 1] !== X.ay[q]) break; t += X.P[q + m - 1]; }
        if (t.length > s.length + 8) break;
        const r = inSu(q, q + m) && inSu(x, Rr) ? runs(X, Rr, q + m, 1, 8) : 0;
        if (r ? l + r < 3 : !(l >= 2 && m && ((ends(y) && ends(q + m - 1)) || m >= 2 || l >= 3))) continue;   // أو كلاهما آخر الآية، أو طال التشابه قبلها
        if (edit(t, own) < 0.3) continue;   // وردت فيه بلفظها
        let c = edit(s, t); if (m) for (const f of X.F[q + m - 1].slice(1)) c = Math.min(c, edit(s, t.slice(0, t.length - X.P[q + m - 1].length) + f));
        if (!best || c < best.c - 1e-6 || (c < best.c + 1e-6 && r > best.r)) best = { q, m, c, l, r };
      }
      if (best) out.push(best);
    };
    if (inSu(x, L)) for (const p of X.at.get(X.K[L])) if (inSu(p, p + 1)) tryAt(p + 1);
    if (inSu(x, Rr)) for (const p of X.at.get(X.K[Rr])) for (let m = 0; m <= Math.max(3, want + 2); m++) { const q = p - m; if (inSu(q, p)) tryAt(q); }
    return out;
  }
  const pick = ok => {
    if (!ok.length) return null;
    const c = Math.min(...ok.map(o => o.c));
    const top = ok.filter(o => o.c <= c + 0.35).sort((a, b) => (b.l + b.r) - (a.l + a.r) || a.c - b.c);
    return { ...top[0], places: top.filter(o => o.l + o.r >= Math.min(3, top[0].l + top[0].r)).map(o => o.q) };
  };

  // هل ما سُمع قبل الكلمة x زيادةٌ حقًّا، أم إعادة لما قبلها (أو بداية لها) سُمعت ناقصة؟ كلما صغر الناتج كان أقرب إلى الإعادة
  function again(X, s, x) {
    const MISS = 0.5; let best = Infinity, lo = x, hi = x, w = 0;   // الحرف الساقط أخفّ من المبدل
    while (lo > 0 && x - lo < 4 && X.su[lo - 1] === X.su[x]) lo--;
    if (hi < X.n) hi++;
    for (const c of s) w += gap(c);
    for (let g0 = lo; g0 < hi; g0++) {
      const t = text(X, g0, hi), n = t.length, cum = new Float64Array(n + 1); let p = new Float64Array(n + 1), q = new Float64Array(n + 1);
      for (let j = 1; j <= n; j++) { cum[j] = cum[j - 1] + gap(t[j - 1]); p[j] = p[j - 1] + MISS * gap(t[j - 1]); }
      for (const c of s) {
        const g = gap(c); q[0] = p[0] + g;
        for (let j = 1; j <= n; j++) q[j] = Math.min(p[j - 1] + sub(c, t[j - 1]), p[j] + g, q[j - 1] + MISS * gap(t[j - 1]));
        [p, q] = [q, p];
      }
      for (let j = 1; j <= n; j++) best = Math.min(best, p[j] / ((w + cum[j]) / 2));
    }
    return best;
  }

  // أقرب تفسير لما سُمع (T) على أنه قراءة صحيحة من أول الكلمة g0 إلى أول الكلمة g1، وصلًا أو وقفًا، مع الرجوع لإعادة كلمات:
  // {c: ما لا يُفسَّر منه، P: لفظ ذلك التفسير، x..y: الكلمات التي لم تُقرأ (y قبل x: زيادة قبل x)، s: ما سُمع مكانها}
  function explain(X, T, g0, g1) {
    let lo = Math.min(g0, g1); for (let n = 0; n < 4 && lo > 0 && X.su[lo - 1] === X.su[g1]; n++) lo--;
    let hi = g1; while (hi < X.n && hi - g1 < 3 && X.su[hi] === X.su[g1]) hi++;   // وقد يتقدم قليلًا ثم يعيد
    const ch = [''], pre = [[]], word = [lo], join = new Map([[lo, 0]]);   // عُقد: أحرف الكلمات بأوجهها، وعقدة عند أول كل كلمة
    const node = (c, p, g) => { ch.push(c); pre.push(p); word.push(g); return ch.length - 1; };
    for (let g = lo; g < hi; g++) {
      const w = X.P[g], main = [join.get(g)], ends = [];
      for (const c of w) main.push(node(c, [main[main.length - 1]], -1));
      ends.push(main[main.length - 1]);
      for (const f of X.F[g].slice(1)) { let k = 0; while (k < w.length && k < f.length && w[k] === f[k]) k++; let u = main[k]; for (const c of f.slice(k)) u = node(c, [u], -1); ends.push(u); }
      join.set(g + 1, node('', ends, g + 1));
    }
    const N = ch.length, D = [], O = [], U = [];
    const relax = (d, o, u) => {
      for (let pass = 0; pass < 2; pass++) {
        for (let j = 1; j < N; j++) for (const p of pre[j]) { const v = d[p] + (ch[j] ? gap(ch[j]) : 0); if (v < d[j] - 1e-9) { d[j] = v; o[j] = 3; u[j] = p; } }
        // الرجوع: إلى أول كلمة، أو إلى وسطها بكلفة أكبر
        let b = -1; for (let j = N - 1; j >= 0; j--) { const k = ch[j] ? 1 : 0.3; if (b > j && d[b] + k < d[j] - 1e-9) { d[j] = d[b] + k; o[j] = 4; u[j] = b; } if (b < 0 || d[j] < d[b]) b = j; }
      }
    };
    for (let i = 0; i <= T.length; i++) {
      const d = new Float64Array(N).fill(Infinity), o = new Uint8Array(N), u = new Int32Array(N), z = D[i - 1], c = T[i - 1];
      if (!i) d[join.get(g0)] = 0;
      else for (let j = 0; j < N; j++) {
        d[j] = z[j] + gap(c); o[j] = 2; u[j] = j;
        if (ch[j]) { const v = z[pre[j][0]] + sub(c, ch[j]); if (v <= d[j]) { d[j] = v; o[j] = 1; u[j] = pre[j][0]; } }
      }
      relax(d, o, u); D.push(d); O.push(o); U.push(u);
    }
    let i = T.length, j = join.get(g1), P = ''; const c = D[i][j], path = [];
    for (let n = 0; n < 4 * (T.length + N); n++) {
      const o = O[i][j]; path.push([i, j, o]); if (!o) break;
      if ((o === 1 || o === 3) && ch[j]) P = ch[j] + P;
      const p = U[i][j]; if (o < 3) i--; j = p;
    }
    path.reverse();
    let k0 = 0; path.forEach(([i, j], k) => { if (!ch[j] && D[i][j] <= 0.5 && word[j] >= word[path[k0][1]]) k0 = k; });
    let k1 = path.length - 1; for (let k = k1; k >= k0; k--) { const [i, j, o] = path[k]; if (c - D[i][j] > 0.5) break; if (!ch[j]) k1 = k; if (o === 4) break; }
    return { c, P, x: word[path[k0][1]], y: word[path[k1][1]] - 1, s: T.slice(path[k0][0], path[k1][0]) };
  }

  // ---------- المتابعة ----------
  const OK = 0.35;            // كلفة كلمة تُعدّ مقروءة صحيحة
  // T مقروءة من الكلمة q (وقد لا تكتمل آخرها): {c, m: كلمات سُمعت كاملة}
  function prefix(X, T, q) {
    let t = ''; const e = []; for (let g = q; g < X.n && X.su[g] === X.su[q] && t.length < T.length + 6; g++) { t += X.P[g]; e.push(t.length); }
    let p = new Float64Array(t.length + 1), n = new Float64Array(t.length + 1);
    for (let j = 1; j <= t.length; j++) p[j] = p[j - 1] + gap(t[j - 1]);
    for (let i = 1; i <= T.length; i++) {
      const g = gap(T[i - 1]); n[0] = p[0] + g;
      for (let j = 1; j <= t.length; j++) n[j] = Math.min(p[j - 1] + sub(T[i - 1], t[j - 1]), p[j] + g, n[j - 1] + gap(t[j - 1]));
      [p, n] = [n, p];
    }
    let b = 0; for (let j = 1; j <= t.length; j++) if (p[j] < p[b]) b = j;
    return { c: p[b], m: e.filter(x => x <= b).length };
  }
  function session(X, g0, H0, freeStart) {
    let H = (H0 || []).slice(), anchor = g0, free = freeStart || 0, seen = -1, last = null, drift = null, from = -1;   // [from, anchor]: قُرئت متتابعة ثم حُذفت من السجلّ
    const fr = rows(), told = new Map(); let now = -1;
    const memo = new Map();
    const find = (s, x, y) => { const k = x + ',' + y + s; if (!memo.has(k)) { if (memo.size > 300) memo.clear(); memo.set(k, pick(similar(X, s, x, y))); } return memo.get(k); };
    const strOf = (a, b) => { let s = ''; for (let k = a; k < b; k++) s += H[k].p; return s; };
    function look() {
      const surah0 = X.su[anchor]; let lo = anchor, hi = anchor;
      while (lo > 0 && anchor - lo < 24 && X.su[lo - 1] === surah0) lo--;
      const want = Math.ceil(H.length / 3) + 14; while (hi < X.n && hi - anchor < want && X.su[hi] <= surah0 + 1) hi++;
      const A = align(X, H, anchor, lo, hi, free), V = visits(X, H, A, lo);
      const good = V.filter(v => v.g >= 0 && v.done && !v.cut && v.c < OK), by = new Map();
      good.forEach((v, k) => { v.k = k; if (!by.has(v.g)) by.set(v.g, []); by.get(v.g).push(v); });
      // حيث وصلتَ قراءةً متصلة: كلمتان متتاليتان صحيحتان، أو كلمة طويلة
      let top = null; for (let k = 0; k < good.length; k++) { const v = good[k], p = good[k - 1]; v.solid = (p && v.g === p.g + 1 && v.a - p.b <= 1 && v.b - p.a >= 6) || v.b - v.a >= 7; if (v.solid && (!top || v.g > top.g)) top = v; }
      const end = good.filter(v => v.solid).at(-1);   // آخر ما قُرئ صحيحًا، وكم سُمع بعده
      good.forEach(v => { v.t = H[Math.min(v.a, H.length - 1)].start; });
      return { A, V, good, by, top, lo, pos: end ? { g: top.g, last: end.g, first: good.find(v => v.solid).g, lag: H.length - end.b } : null };
    }
    // حكم موضع مشكوك فيه: بين الكلمة الصحيحة l وما بعدها r، والمتوقع بينهما [x, y]
    function judge(x, y, l, r) {
      const a = l ? l.b : 0, b = r.a; let best = null;
      const score = (x1, y1, a1, b1, S, pre, post, f0, f1) => nll(fr, X, pre + text(X, x1, y1 + 1) + post, f0, f1) - nll(fr, X, pre + (S ? text(X, S.q, S.q + S.m) : '') + post, f0, f1);
      const F = k => H[Math.max(0, Math.min(H.length - 1, k))];
      for (const [d1, d2] of [[0, 0], [1, 0], [0, 1]]) {
        if (d1 && !l) continue;
        const x1 = x - d1, y1 = y + d2, a1 = d1 ? l.a : a, b1 = d2 ? r.b : b, s = strOf(a1, b1);
        const S = find(s, x1, y1); if (!S) continue;
        const rc = edit(s, text(X, x1, y1 + 1));
        const m = score(x1, y1, a1, b1, S, l && !d1 ? X.P[x - 1] : '', d2 ? '' : X.P[y + 1], F(d1 ? a1 : l ? l.a : a1).start - 2, F(d2 ? b1 - 1 : r.b - 1).end + 3);
        const o = { x: x1, y: y1, s, rc, S, m, k: S.c - rc * 0.5 - (S.l + S.r) * 0.02 };
        if (!best || o.k < best.k) best = o;
      }
      const s = strOf(a, b), rc = edit(s, text(X, x, y + 1)), res = [];
      if (best) {
        const { S, m } = best;
        // فرق حرف أو حرفين (تستطع وتسطع): القراءة الصحيحة تُسمع بلفظها تمامًا، فإن لم تطابقه وكانت أقرب إلى شبيهها
        // والسياق متفق قبلها وبعدها، فهي هو
        // وإن كان لفظ الآية أقرب احتمالًا فلا يُقبل إلا بتشابه كلمتين قبلها وكلمتين بعدها («ماذا» قد تُسمع «ما» لخفاء الذال)
        const thin = m < 0 && Math.min(S.l, S.r) < 2;
        const near = !thin && S.l && S.r && S.l + S.r >= 4 && best.rc >= 0.6 && S.c <= 1 && ((best.rc - S.c >= 0.2 && m >= -7) || (best.rc - S.c >= 0.05 && m >= -3));
        if (near || best.rc - S.c >= 0.5 && ((S.c <= 0.4 && m >= (S.l ? 5 : 10)) || (S.l && S.c <= best.rc * 0.5 && m >= 15)))
          return { kind: S.m && best.y >= best.x ? 'swap' : S.m ? 'add' : 'omit', x: best.x, y: best.y, s: best.s, alt: S, m, rc: best.rc };
      }
      // كلمة أو كلمات سقطت، وبقي ما حولها
      if (y >= x && l && y - x < 12) {
        let o = null;
        for (let i = x; i <= y; i++) for (let j = i; j <= y; j++) { const c = edit(s, text(X, x, i) + text(X, j + 1, y + 1)); if (!o || c < o.c) o = { i, j, c }; }
        if (rc - o.c >= 2.2 && o.c <= Math.max(1, rc * 0.3)) {
          const f0 = F(l.a).start - 2, f1 = F(r.b - 1).end + 3;
          const m = nll(fr, X, text(X, x - 1, y + 2), f0, f1) - nll(fr, X, text(X, x - 1, o.i) + text(X, o.j + 1, y + 2), f0, f1);
          if (m >= 15) return { kind: 'omit', x: o.i, y: o.j, s, alt: null, m, rc };
        }
      }
      return null;
    }
    // ما بين كلمتين مستقرّتين: أهو غريب عن الآية؟ (الكلفة لما سُمع، والاحتمال لما في الصوت)
    const odd = new Map();
    function strange(l, r) {
      const T = strOf(l.b, r.a), key = l.g + ',' + r.g + ',' + H[l.b - 1].start + T; if (odd.has(key)) return odd.get(key);
      if (odd.size > 200) odd.clear();
      let e = explain(X, T, l.g + 1, r.g);
      if (e.c < 2 || e.c < 0.2 * e.s.length || X.open.some(p => edit(e.s, p) <= p.length * 0.3)) e = null;
      else {
        const f0 = H[l.a].start - 2, f1 = H[r.b - 1].end + 3, a = X.P[l.g], b = X.P[r.g];
        e.m = nll(fr, X, a + e.P + b, f0, f1) - nll(fr, X, a + T + b, f0, f1);
        if (!(e.m >= 16 || (e.c >= 3.2 && e.m >= 14))) e = null;   // أعلى ما بلغته تلاوة صحيحة 11 مع كلفة 2
      }
      odd.set(key, e); return e;
    }
    function check(end) {
      if (H.length === seen && !end) return []; seen = H.length;
      if (free) for (const p of X.open) {   // الاستعاذة والبسملة قبل القراءة
        if (H.length < p.length) continue;
        let n = p.length, c = Infinity; for (let k = p.length - 3; k <= p.length + 4 && k <= H.length; k++) { const v = edit(strOf(0, k), p); if (v < c) { c = v; n = k; } }
        if (c <= p.length * 0.2) H = H.slice(n);
      }
      if (H.length < 4) return [];
      const L = last = look(), { good, by, top } = L, out = [];
      if (!top) return out;
      const first = good.find(v => v.solid) || top;
      const say = f => {
        // «منها شفاعة ولا يؤخذ منها»: الكلمة الأولى قُرئت، والساقط ما بعدها
        while (f.kind === 'omit' && f.y + 1 < X.n && X.ay[f.y + 1] === X.ay[f.x] && X.K[f.x] === X.K[f.y + 1] && (!f.alt || X.K[f.alt.q] === X.K[f.x])) { f.x++; f.y++; if (f.alt) f.alt = { ...f.alt, q: f.alt.q + 1, places: f.alt.places.map(p => p + 1) }; } const id = f.kind + f.x; if (told.has(id) && H[0].start <= told.get(id)) return; told.set(id, H[H.length - 1].start); out.push(f); };
      for (let x = first.g; x <= top.g;) {
        const G = by.get(x);
        if (G) {
          const v = G[G.length - 1], n = good[v.k + 1];
          if (n && n.g === x + 1 && n.g <= top.g && n.a > v.b && edit(strOf(v.b, n.a), '') >= 0.9 && (n.g < top.g || n.b - n.a >= 6 || end)) { const f = judge(x + 1, x, v, n); if (f) say(f); }
          x++; continue;
        }
        let y = x; while (y + 1 <= top.g && !by.has(y + 1)) y++;
        const l = by.get(x - 1) ? by.get(x - 1).at(-1) : null, r = (by.get(y + 1) || []).find(v => !l || v.k > l.k);
        if (r && l && (y + 1 < top.g || r.b - r.a >= 6 || end)) { const f = judge(x, y, l, r); if (f) say(f); }
        x = y + 1;
      }
      // كلام ليس من الآية ولا من شبيه لها: زيد فيها، أو حلّ محل كلمة منها. ومن رجع فصحّح نفسه لا يُنبَّه
      const firm = good.filter(v => v.solid);
      for (let k = 1; k < firm.length; k++) {
        const l = firm[k - 1], r = firm[k];
        if (r.g <= l.g || r.g - l.g > 12 || (r.g === l.g + 1 && r.a <= l.b) || r.a - l.b > 45 || !(H.length - r.b >= 3 || r.b - r.a >= 6 || end) || X.su[l.g] !== X.su[r.g]) continue;
        const e = strange(l, r); if (!e || good.some(v => v.k > r.k && v.g <= Math.max(e.x, l.g))) continue;
        if ([...told].some(([id, t]) => Math.abs(+id.replace(/\D+/, '') - e.x) <= 1 && H[0].start <= t)) continue;
        say({ kind: e.y < e.x ? 'add' : edit(e.s, '') >= 1.3 ? 'swap' : 'omit', x: e.x, y: Math.max(e.x - 1, e.y), s: e.s, alt: null, m: e.m, rc: e.c, odd: true });
      }
      // أكملتَ من موضع آخر: ما بعد آخر كلمة صحيحة لا يوافق الآية، ويوافق موضعًا مشابهًا
      if (!drift) {
        const st = L.A.steps, cum = new Float64Array(H.length + 1); let c = 0, j = 0;
        for (const s of st) { c += s[3]; cum[s[1]] = c; }
        let best = null; const all = [];
        for (let k = good.length - 1, n = 0; k >= 0 && n < 8; k--, n++) {
          const u = good[k], T = strOf(u.b, H.length), pc = c - cum[u.b];
          if (T.length < 7 || pc < 3) continue; if (T.length > 60) break;
          for (const p of X.at.get(X.K[u.g])) {
            if (p === u.g || p + 1 >= X.n || X.su[p + 1] !== X.su[p]) continue;
            const l = runs(X, u.g, p, -1, 8), fw = runs(X, u.g + 1, p + 1, 1, 30); if (l + fw < 2) continue;
            if (sub(T[0], X.P[p + 1][0]) > 0.6 && sub(T[1], X.P[p + 1][1] || '') > 0.6) continue;
            const z = prefix(X, T, p + 1), sv = pc - z.c;
            if (z.m < 2 + fw || z.c > 0.4 + 0.03 * T.length || sv < 3) continue;
            const v = sv + (l + fw) * 0.1; all.push({ k, p, c: z.c }); if (!best || v > best.v + 0.5 || (v > best.v - 1e-9 && k > best.k)) best = { v, k, u, q: p + 1, l, m: z.m, c: z.c, pc };
          }
        }
        if (best) {
          // أول كلمة يختلف فيها الموضعان
          let x = best.u.g + 1, q = best.q; const q0 = q; while (best.m > 1 && x + 1 < X.n && X.K[x] === X.K[q]) { x++; q++; best.m--; best.l++; }
          drift = best; best.q = q; say({ kind: 'drift', x, y: x, s: '', alt: { q: best.q, m: best.m, l: best.l, r: 0, c: best.c, places: [q, ...all.filter(o => o.k === best.k && o.c <= best.c + 0.35 && o.p + 1 !== q0).map(o => o.p + 1 + q - q0).filter(g => g < X.n && X.K[g] === X.K[q])] }, m: best.pc - best.c, rc: best.pc });
        }
      }
      // ما استقر من القراءة لا يُعاد فحصه
      let k = top.k; while (k > 0 && good[k - 1].g === good[k].g - 1 && good[k].a - good[k - 1].b <= 1) k--;
      if (top.k - k >= 6 && good.length - 1 === top.k) { const v = good[top.k - 5], g = good[k].g; if (!(from >= 0 && from <= g && g <= anchor)) from = g; anchor = v.g; H = H.slice(v.a); free = 0; fr.drop(H[0].start - 10); for (const [id, t] of told) if (t < H[0].start) told.delete(id); }
      return out;
    }
    return {
      push(cells) { for (const e of cells) { for (const p of e.phonemes) if (p.p !== '|' && X.chars.has(p.p)) { H.push(p); now = p.start; } if (e.posteriors && e.posteriors.nFrames) fr.add(e.posteriors, X.ref.inventory.size - 1); } },
      check,
      // من هنا يُنتظر أن تقرأ (بعد التوقف عند خطأ مثلًا): يبدأ الفحص من جديد مما يُسمع بعد الآن
      at(g) { anchor = g; H = []; free = 40; seen = -1; drift = null; last = null; from = -1; told.clear(); },
      // هل قُرئت الكلمات [x, y] صحيحة بعد الإطار t؟ (وإن كان y قبل x: هل قُرئت x بعد التي قبلها دون زيادة؟)
      read(x, y, t) {
        if (!last) return false;
        const ok = g => (last.by.get(g) || []).filter(v => v.t > t), next = v => last.good[v.k + 1], prev = v => last.good[v.k - 1];
        if (y < x) return ok(x).some(v => prev(v) && prev(v).g === x - 1 && prev(v).t > t && v.a - prev(v).b <= 1);
        for (let g = x; g <= y; g++) if (!ok(g).length) return false;
        // من الكلمة التي قبلها، أو منها مع كلمتين بعدها: فقد ترد الكلمة نفسها في الآية الشبيهة وأنت تكملها
        const on = (v, n) => { for (let k = 0; k < n; k++) { const w = next(v); if (!w || w.g !== v.g + 1 || w.a - v.b > 1) return false; v = w; } return true; };
        return ok(x).some(v => (v.solid && prev(v) && prev(v).g === x - 1 && prev(v).t > t && v.a - prev(v).b <= 1) || on(v, X.start[X.ay[x]] === x ? 1 : 2));
      },
      // حكم المحرّك على الكلمة x (أو على want: نص كلمات تبدأ بها) بأنها خطأ: هل سُمعت حروفها مطابقة للآية في آخر مرور عليها؟
      // وللزائدة: هل وُصلت بما قبلها بلا زيادة؟
      right(x, want, added) {
        if (!last) return false;
        const V = last.V, at = g => { const v = V.filter(v => v.g === g).at(-1); return v && v.done && !v.cut && v.c <= 0.2 ? v : null; };
        const v = at(x), p = v && V[V.indexOf(v) - 1]; if (!v || (p && p.g === -1 && p.c >= 0.3)) return false;   // «فإذا» مكان «إذا»: زيادة قبلها
        if (added) return !!p && p.g === x - 1 && !!p.done && p.c < OK && v.a - p.b <= 0;
        for (let g = x, n = 0; ; g++) {
          const u = g < X.n && at(g); if (!u) return false;
          n += X.P[g].length; if (n < (want || '').length - 1) continue;
          const z = V[V.indexOf(u) + 1]; return !(z && z.g === -1 && z.c >= 0.9);
        }
      },
      // هل سُمعت الكلمات [x, y] كلها متتابعة بعد التي قبلها؟ يُغتفر حرف واحد في كلمة منها إن سُمعت غيرها مطابقة
      passed(x, y) {
        if (!last || y < x) return false;
        const V = last.V; let k = V.length - 1, off = 0;
        while (k >= 0 && V[k].g !== y) k--;
        for (let g = y; g >= x - 1; g--, k--) {
          if (from >= 0 && from < x && g <= anchor) break;
          const v = V[k]; if (!v || v.g !== g || !v.done || v.cut || v.c > 1) return false;
          if (g >= x && v.c > 0.2) off++;
        }
        return off === 0 || (off === 1 && y > x);
      },
      get now() { return now; }, get pos() { return last && last.pos; },
      get last() { return last; }, get heard() { return H; }, get anchor() { return anchor; },
    };
  }
  const api = { index, wordOf, align, visits, edit, sub, gap, rows, nll, similar, pick, text, prefix, again, explain, session };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.QMSim = api;
})(typeof window !== 'undefined' ? window : globalThis);
