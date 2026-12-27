"use strict";
/* =========================================================================
   Machado: motor estatístico
   Só matemática: não conhece tela, tabela nem arquivo. Roda no navegador e
   no Node (é assim que os testes em tests/ o exercitam).
   ========================================================================= */
(function (root) {
  const S = {};

  /* ---------- Gerador aleatório com semente: mesmo dado, mesmo resultado ---------- */
  S.rng = function (seed = 20260101) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  S.shuffle = function (n, rand) {
    const idx = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    return idx;
  };

  /* ---------- Funções especiais e distribuições ---------- */
  const LG = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  function lgamma(x) {
    let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t);
    let s = 1.000000000190015;
    for (const c of LG) s += c / ++y;
    return -t + Math.log(2.5066282746310005 * s / x);
  }
  function betacf(a, b, x) {
    const FP = 1e-300; let c = 1, d = 1 - (a + b) * x / (a + 1);
    if (Math.abs(d) < FP) d = FP; d = 1 / d; let h = d;
    for (let m = 1; m <= 300; m++) {
      const m2 = 2 * m;
      let aa = m * (b - m) * x / ((a - 1 + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; h *= d * c;
      aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + 1 + m2));
      d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d;
      const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-13) break;
    }
    return h;
  }
  S.ibeta = function (x, a, b) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  };
  function gammaQ(a, x) { // cauda superior
    if (x <= 0) return 1;
    if (x < a + 1) {
      let ap = a, sum = 1 / a, del = sum;
      for (let n = 0; n < 1000; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 1e-14) break; }
      return 1 - sum * Math.exp(-x + a * Math.log(x) - lgamma(a));
    }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (let i = 1; i < 1000; i++) {
      const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
      c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-14) break;
    }
    return Math.exp(-x + a * Math.log(x) - lgamma(a)) * h;
  }
  S.chi2P = (x, k) => (k <= 0 ? 1 : gammaQ(k / 2, x / 2));
  S.tP = (t, df) => (df <= 0 || !isFinite(t) ? (isFinite(t) ? 1 : 0) : S.ibeta(df / (df + t * t), df / 2, 0.5)); // bicaudal
  S.fP = (f, d1, d2) => (f <= 0 || d1 <= 0 || d2 <= 0 ? 1 : isFinite(f) ? S.ibeta(d2 / (d2 + d1 * f), d2 / 2, d1 / 2) : 0);
  S.normP = z => { const p = gammaQ(0.5, z * z / 2); return z === 0 ? 1 : p; }; // bicaudal
  S.tInv = function (conf, df) { // valor crítico bicaudal, ex.: conf=0.95
    let lo = 0, hi = 1000; const alpha = 1 - conf;
    for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (S.tP(m, df) > alpha) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };
  S.chi2Inv = function (p, k) { // quantil: P(X<=q)=p
    let lo = 0, hi = k * 20 + 200;
    for (let i = 0; i < 90; i++) { const m = (lo + hi) / 2; if (1 - S.chi2P(m, k) < p) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };

  /* ---------- Descritiva ---------- */
  const sum = a => { let s = 0; for (const v of a) s += v; return s; };
  const mean = a => (a.length ? sum(a) / a.length : NaN);
  S.sum = sum; S.mean = mean;
  S.sorted = a => Float64Array.from(a).sort();
  S.quantile = function (sorted, q) {
    if (!sorted.length) return NaN;
    const pos = (sorted.length - 1) * q, b = Math.floor(pos), r = pos - b;
    return b + 1 < sorted.length ? sorted[b] + r * (sorted[b + 1] - sorted[b]) : sorted[b];
  };
  S.median = a => S.quantile(S.sorted(a), 0.5);
  S.sd = function (a) { if (a.length < 2) return 0; const m = mean(a); let s = 0; for (const v of a) s += (v - m) ** 2; return Math.sqrt(s / (a.length - 1)); };

  S.describe = function (nums) {
    const n = nums.length; if (!n) return null;
    const s = S.sorted(nums), m = mean(nums);
    let m2 = 0, m3 = 0, m4 = 0, zeros = 0, neg = 0;
    for (const v of nums) { const d = v - m; m2 += d * d; m3 += d ** 3; m4 += d ** 4; if (v === 0) zeros++; if (v < 0) neg++; }
    const sd = n > 1 ? Math.sqrt(m2 / (n - 1)) : 0, vp = m2 / n;
    const q1 = S.quantile(s, .25), med = S.quantile(s, .5), q3 = S.quantile(s, .75);
    const mad = S.median(s.map(v => Math.abs(v - med)));
    const skew = vp > 0 ? (m3 / n) / vp ** 1.5 : 0, kurt = vp > 0 ? (m4 / n) / (vp * vp) - 3 : 0;
    const jb = n / 6 * (skew * skew + kurt * kurt / 4);
    const half = n > 1 ? S.tInv(0.95, n - 1) * sd / Math.sqrt(n) : 0;
    return {
      n, sum: sum(nums), mean: m, sd, median: med, min: s[0], max: s[n - 1], q1, q3, iqr: q3 - q1, p5: S.quantile(s, .05), p95: S.quantile(s, .95),
      mad, skew, kurt, cv: m !== 0 ? sd / Math.abs(m) : null, zeros: zeros / n, negatives: neg / n, ciLo: m - half, ciHi: m + half,
      normalP: n >= 8 && vp > 0 ? S.chi2P(jb, 2) : null,
    };
  };
  S.histogram = function (nums, forced) {
    if (!nums.length) return null;
    const s = S.sorted(nums), min = s[0], max = s[s.length - 1];
    if (min === max) return [{ lo: min, hi: max, count: nums.length }];
    const iqr = S.quantile(s, .75) - S.quantile(s, .25), n = nums.length; // Freedman-Diaconis com piso de Sturges
    const fd = iqr > 0 ? (max - min) / (2 * iqr / Math.cbrt(n)) : 0;
    const target = forced || Math.max(Math.ceil(Math.log2(n) + 1), Math.min(30, Math.round(fd)));
    const step = S.niceStep((max - min) / target), lo = Math.floor(min / step) * step;
    const k = Math.max(1, Math.floor((max - lo) / step + 1e-9) + 1), bins = [];
    for (let i = 0; i < k; i++) bins.push({ lo: +(lo + i * step).toPrecision(12), hi: +(lo + (i + 1) * step).toPrecision(12), count: 0 });
    for (const v of nums) bins[Math.min(k - 1, Math.floor((v - lo) / step + 1e-9))].count++;
    return bins;
  };
  /** Histograma legível quando poucos valores extremos esticariam o eixo: corta a cauda e diz quantos ficaram além. */
  S.histogramClipped = function (nums) {
    const n = nums.length; if (n < 30) return { bins: S.histogram(nums), above: 0, below: 0 };
    const s = S.sorted(nums), a = S.quantile(s, .01), b = S.quantile(s, .99), w = b - a, hi = b + w * .5, lo = a - w * .5;
    if (!(w > 0) || (s[n - 1] <= hi && s[0] >= lo)) return { bins: S.histogram(nums), above: 0, below: 0 };
    const v = nums.filter(x => x >= lo && x <= hi); let above = 0, below = 0; for (const x of nums) { if (x > hi) above++; else if (x < lo) below++; }
    return { bins: S.histogram(v), above, below, total: n };
  };
  S.niceStep = function (raw) {
    if (!(raw > 0)) return 1;
    const p = 10 ** Math.floor(Math.log10(raw)), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  };

  /* ---------- Associação ---------- */
  S.ranks = function (a) {
    const idx = Array.from(a, (_, i) => i).sort((i, j) => a[i] - a[j]), r = new Array(a.length);
    for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && a[idx[j + 1]] === a[idx[i]]) j++; const v = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k]] = v; i = j + 1; }
    return r;
  };
  S.pearson = function (x, y) {
    const n = x.length; if (n < 3) return null;
    const mx = mean(x), my = mean(y); let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
    if (sxx <= 1e-24 * (1 + mx * mx) * n || syy <= 1e-24 * (1 + my * my) * n) return null; // coluna constante não tem correlação
    const r = Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)));
    const p = Math.abs(r) > 1 - 1e-12 ? 0 : S.tP(r * Math.sqrt((n - 2) / (1 - r * r)), n - 2);
    let lo = null, hi = null;
    if (n > 3 && Math.abs(r) < 1) { const z = Math.atanh(r), se = 1.959964 / Math.sqrt(n - 3); lo = Math.tanh(z - se); hi = Math.tanh(z + se); }
    return { r, n, p, lo, hi, slope: sxy / sxx, intercept: my - sxy / sxx * mx };
  };
  S.spearman = function (x, y) { const c = S.pearson(S.ranks(x), S.ranks(y)); return c && { r: c.r, n: c.n, p: c.p }; };
  /** Correção de Benjamini-Hochberg: testar muitos pares gera falsos achados; isto os controla. */
  S.fdr = function (ps) {
    const m = ps.length, o = ps.map((p, i) => i).sort((a, b) => ps[b] - ps[a]), q = new Array(m); let min = 1;
    o.forEach((i, k) => { min = Math.min(min, ps[i] * m / (m - k)); q[i] = min; });
    return q;
  };
  /** V de Cramér com correção de viés (Bergsma, 2013) e qui-quadrado. */
  S.cramer = function (a, b) {
    const ia = new Map(), ib = new Map(), n = a.length;
    for (let i = 0; i < n; i++) { if (!ia.has(a[i])) ia.set(a[i], ia.size); if (!ib.has(b[i])) ib.set(b[i], ib.size); }
    const r = ia.size, c = ib.size; if (n < 5 || r < 2 || c < 2) return null;
    const t = new Map(), rt = new Float64Array(r), ct = new Float64Array(c);
    for (let i = 0; i < n; i++) { const x = ia.get(a[i]), y = ib.get(b[i]); rt[x]++; ct[y]++; const k = x * c + y; t.set(k, (t.get(k) || 0) + 1); }
    let s = 0; for (const [k, o] of t) s += o * o / (rt[Math.floor(k / c)] * ct[k % c]);
    const chi2 = n * (s - 1), df = (r - 1) * (c - 1), phi = Math.max(0, chi2 / n - df / (n - 1));
    const rc = r - (r - 1) ** 2 / (n - 1), cc = c - (c - 1) ** 2 / (n - 1), den = Math.min(rc, cc) - 1;
    return { v: den > 0 ? Math.min(1, Math.sqrt(phi / den)) : 0, chi2, df, p: S.chi2P(chi2, df), n, r, c };
  };
  /** Diferença entre grupos: ANOVA (com ômega², sem viés) e Kruskal-Wallis (sem supor normalidade). */
  S.compareGroups = function (groups) {
    const g = groups.filter(x => x.length > 1), k = g.length; if (k < 2) return null;
    const all = g.flat(), n = all.length, gm = mean(all); if (n - k < 2) return null;
    let ssb = 0, ssw = 0; for (const x of g) { const m = mean(x); ssb += x.length * (m - gm) ** 2; for (const v of x) ssw += (v - m) ** 2; }
    if (ssb + ssw <= 0) return null;
    const msw = ssw / (n - k), F = msw > 0 ? (ssb / (k - 1)) / msw : Infinity;
    const omega2 = Math.max(0, (ssb - (k - 1) * msw) / (ssb + ssw + msw));
    const r = S.ranks(all), cnt = new Map(); for (const v of all) cnt.set(v, (cnt.get(v) || 0) + 1);
    let H = 0, o = 0; for (const x of g) { let s = 0; for (let i = 0; i < x.length; i++) s += r[o + i]; o += x.length; H += s * s / x.length; }
    H = 12 / (n * (n + 1)) * H - 3 * (n + 1);
    let ties = 0; for (const c of cnt.values()) ties += c ** 3 - c; const corr = 1 - ties / (n ** 3 - n); if (corr > 0) H /= corr;
    return { n, k, F, pAnova: S.fP(F, k - 1, n - k), omega2, H, p: S.chi2P(H, k - 1) };
  };
  S.gini = function (vals) {
    const s = S.sorted(vals.filter(v => v >= 0)), n = s.length, t = sum(s); if (n < 2 || t <= 0) return null;
    let c = 0; for (let i = 0; i < n; i++) c += (i + 1) * s[i]; return 2 * c / (n * t) - (n + 1) / n;
  };

  /* ---------- Álgebra ---------- */
  /** Autovalores/autovetores de matriz simétrica (Jacobi). */
  S.eigSym = function (M) {
    const n = M.length, A = M.map(r => r.slice()), V = M.map((_, i) => M.map((_, j) => +(i === j)));
    for (let it = 0; it < 100; it++) {
      let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] ** 2; if (off < 1e-20) break;
      for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
        if (Math.abs(A[p][q]) < 1e-15) continue;
        const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = (th >= 0 ? 1 : -1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b; }
        for (let k = 0; k < n; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b; }
        for (let k = 0; k < n; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - s * b; V[k][q] = s * a + c * b; }
      }
    }
    const o = A.map((_, i) => i).sort((i, j) => A[j][j] - A[i][i]);
    return { values: o.map(i => A[i][i]), vectors: o.map(i => V.map(r => r[i])) };
  };
  /** Inversa de matriz simétrica positiva definida via Cholesky; null se singular. */
  function cholInv(M) {
    const n = M.length, L = M.map(() => new Float64Array(n));
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let s = M[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (s <= 1e-14) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
    const Li = M.map(() => new Float64Array(n));
    for (let c = 0; c < n; c++) for (let i = c; i < n; i++) { let s = +(i === c); for (let k = c; k < i; k++) s -= L[i][k] * Li[k][c]; Li[i][c] = s / L[i][i]; }
    return M.map((_, i) => M.map((_, j) => { let s = 0; for (let k = Math.max(i, j); k < n; k++) s += Li[k][i] * Li[k][j]; return s; }));
  }
  S.standardize = function (X) { // X: linhas x colunas
    const p = X[0].length, mu = [], sd = [];
    for (let j = 0; j < p; j++) { const c = X.map(r => r[j]); mu.push(mean(c)); sd.push(S.sd(c) || 1); }
    return { Z: X.map(r => r.map((v, j) => (v - mu[j]) / sd[j])), mu, sd };
  };
  S.pca = function (Z) {
    const n = Z.length, p = Z[0].length, C = Array.from({ length: p }, () => new Array(p).fill(0));
    for (const r of Z) for (let i = 0; i < p; i++) for (let j = i; j < p; j++) C[i][j] += r[i] * r[j];
    for (let i = 0; i < p; i++) for (let j = i; j < p; j++) C[j][i] = C[i][j] /= (n - 1);
    const e = S.eigSym(C), tot = sum(e.values.map(v => Math.max(0, v)));
    return { ...e, explained: e.values.map(v => Math.max(0, v) / tot), project: r => e.vectors.map(v => { let s = 0; for (let i = 0; i < p; i++) s += v[i] * r[i]; return s; }) };
  };

  /** Regressão linear múltipla (mínimos quadrados). Descarta colunas redundantes e mede R² fora da amostra (PRESS). */
  S.ols = function (X, y, names) {
    const n = y.length, keep = [], dropped = [], Q = [new Array(n).fill(1 / Math.sqrt(n))];
    const { Z, mu, sd } = S.standardize(X);
    for (let j = 0; j < names.length; j++) {
      const c = Z.map(r => r[j]), norm0 = Math.sqrt(sum(c.map(v => v * v)));
      for (let pass = 0; pass < 2; pass++) for (const q of Q) { let d = 0; for (let i = 0; i < n; i++) d += q[i] * c[i]; for (let i = 0; i < n; i++) c[i] -= d * q[i]; }
      const nm = Math.sqrt(sum(c.map(v => v * v)));
      if (norm0 < 1e-12 || nm / norm0 < 1e-5 || Q.length >= n - 2) { dropped.push(names[j]); continue; }
      Q.push(c.map(v => v / nm)); keep.push(j);
    }
    const p = keep.length, df = n - p - 1; if (!p || df < 1) return null;
    const G = keep.map(a => keep.map(b => { let s = 0; for (const r of Z) s += r[a] * r[b]; return s; })), Gi = cholInv(G); if (!Gi) return null;
    const my = mean(y), g = keep.map(a => { let s = 0; for (let i = 0; i < n; i++) s += Z[i][a] * (y[i] - my); return s; });
    const b = Gi.map(r => { let s = 0; for (let k = 0; k < p; k++) s += r[k] * g[k]; return s; });
    let sse = 0, sst = 0, press = 0; const fitted = [];
    for (let i = 0; i < n; i++) {
      let f = my; for (let k = 0; k < p; k++) f += b[k] * Z[i][keep[k]]; fitted.push(f);
      let h = 0; for (const q of Q) h += q[i] * q[i];
      const e = y[i] - f; sse += e * e; sst += (y[i] - my) ** 2; press += (e / Math.max(1e-9, 1 - h)) ** 2;
    }
    const s2 = sse / df, sy = Math.sqrt(sst / (n - 1)) || 1;
    const coefs = keep.map((j, k) => { const se = Math.sqrt(s2 * Gi[k][k]), t = b[k] / se; return { name: names[j], b: b[k] / sd[j], se: se / sd[j], t, p: S.tP(t, df), beta: b[k] / sy, vif: Gi[k][k] * (n - 1) }; });
    const r2 = sst > 0 ? 1 - sse / sst : 0;
    return { n, p, coefs, dropped, intercept: my - sum(coefs.map((c, k) => c.b * mu[keep[k]])), r2, adjR2: 1 - (1 - r2) * (n - 1) / df, q2: sst > 0 ? 1 - press / sst : 0, rmse: Math.sqrt(s2), F: (sst - sse) / p / s2, pF: S.fP((sst - sse) / p / s2, p, df), fitted };
  };

  /* ---------- Segmentação ---------- */
  function kmeansOnce(Z, k, rand) {
    const n = Z.length, p = Z[0].length, d2 = (a, b) => { let s = 0; for (let j = 0; j < p; j++) s += (a[j] - b[j]) ** 2; return s; };
    const C = [Z[Math.floor(rand() * n)].slice()], best = Z.map(z => d2(z, C[0]));
    while (C.length < k) { const t = sum(best); let u = rand() * t, i = 0; while (i < n - 1 && (u -= best[i]) > 0) i++; C.push(Z[i].slice()); Z.forEach((z, j) => { best[j] = Math.min(best[j], d2(z, C[C.length - 1])); }); }
    const lab = new Int32Array(n).fill(-1); let inertia = 0;
    for (let it = 0; it < 60; it++) {
      let ch = 0; inertia = 0;
      for (let i = 0; i < n; i++) { let bi = 0, bd = Infinity; for (let c = 0; c < k; c++) { const d = d2(Z[i], C[c]); if (d < bd) { bd = d; bi = c; } } if (lab[i] !== bi) { lab[i] = bi; ch++; } inertia += bd; }
      if (!ch) break;
      const cnt = new Array(k).fill(0), N = C.map(() => new Array(p).fill(0));
      for (let i = 0; i < n; i++) { cnt[lab[i]]++; for (let j = 0; j < p; j++) N[lab[i]][j] += Z[i][j]; }
      for (let c = 0; c < k; c++) if (cnt[c]) C[c] = N[c].map(v => v / cnt[c]);
    }
    return { labels: Array.from(lab), centers: C, inertia };
  }
  S.silhouette = function (Z, labels, k, rand) {
    const n = Z.length, pick = n > 400 ? S.shuffle(n, rand).slice(0, 400) : Z.map((_, i) => i); let tot = 0, m = 0;
    for (const i of pick) {
      const s = new Array(k).fill(0), c = new Array(k).fill(0);
      for (const j of pick) if (j !== i) { let d = 0; for (let q = 0; q < Z[i].length; q++) d += (Z[i][q] - Z[j][q]) ** 2; s[labels[j]] += Math.sqrt(d); c[labels[j]]++; }
      m++; if (!c[labels[i]]) continue;
      const a = s[labels[i]] / c[labels[i]]; let b = Infinity; for (let g = 0; g < k; g++) if (g !== labels[i] && c[g]) b = Math.min(b, s[g] / c[g]);
      if (isFinite(b)) tot += (b - a) / Math.max(a, b || 1e-12);
    }
    return m ? tot / m : 0;
  };
  /** k-means++ escolhendo o número de grupos pela silhueta. */
  S.segment = function (X, kFixed) {
    const rand = S.rng(7), { Z } = S.standardize(X), n = Z.length, maxK = Math.min(5, Math.floor(n / 5)); if (maxK < 2) return null;
    const tries = []; let best = null;
    for (let k = kFixed || 2; k <= (kFixed || maxK); k++) {
      let r = null; for (let t = 0; t < 6; t++) { const c = kmeansOnce(Z, k, rand); if (!r || c.inertia < r.inertia) r = c; }
      r.k = k; r.silhouette = S.silhouette(Z, r.labels, k, rand); tries.push({ k, silhouette: r.silhouette });
      if (!best || r.silhouette > best.silhouette + 0.01) best = r;
    }
    const pca = S.pca(Z), pts = Z.map(z => pca.project(z)).map(v => [v[0], v[1] || 0]);
    return { ...best, tries, points: pts, explained: pca.explained.slice(0, 2), loadings: pca.vectors.slice(0, 2) };
  };
  /** Anomalia multivariada: distância de Mahalanobis nos componentes principais. */
  S.mahalanobis = function (X) {
    const n = X.length, p = X[0].length; if (n < 5 * p || n < 15 || p < 2) return null;
    const { Z } = S.standardize(X), pca = S.pca(Z), use = pca.values.map((v, i) => (v > 1e-6 ? i : -1)).filter(i => i >= 0);
    const d2 = Z.map(z => { const s = pca.project(z); let t = 0; for (const i of use) t += s[i] * s[i] / pca.values[i]; return t; });
    return { d2, cut: S.chi2Inv(0.999, use.length), df: use.length, Z };
  };

  /* ---------- Séries temporais ---------- */
  /** Mann-Kendall com inclinação de Sen: tendência sem supor linha reta nem normalidade. */
  S.trend = function (y) {
    const n = y.length; if (n < 6) return null;
    let s = 0; const sl = [], cnt = new Map();
    for (let i = 0; i < n; i++) { cnt.set(y[i], (cnt.get(y[i]) || 0) + 1); for (let j = i + 1; j < n; j++) { s += Math.sign(y[j] - y[i]); sl.push((y[j] - y[i]) / (j - i)); } }
    let v = n * (n - 1) * (2 * n + 5); for (const c of cnt.values()) v -= c * (c - 1) * (2 * c + 5); v /= 18; if (v <= 0) return null;
    const z = s === 0 ? 0 : (s - Math.sign(s)) / Math.sqrt(v), slope = S.median(sl);
    return { tau: s / (n * (n - 1) / 2), z, p: S.normP(z), slope, intercept: S.median(y.map((q, i) => q - slope * i)), n };
  };
  /** Decomposição clássica aditiva. Exige ao menos dois ciclos completos. */
  S.decompose = function (y, m) {
    const n = y.length; if (m < 2 || n < 2 * m) return null;
    const tr = new Array(n).fill(null), h = Math.floor(m / 2);
    for (let i = h; i < n - h; i++) { let s = 0; if (m % 2) { for (let k = -h; k <= h; k++) s += y[i + k]; } else { s = (y[i - h] + y[i + h]) / 2; for (let k = -h + 1; k < h; k++) s += y[i + k]; } tr[i] = s / m; }
    const b = Array.from({ length: m }, () => []); y.forEach((v, i) => { if (tr[i] !== null) b[i % m].push(v - tr[i]); });
    if (b.some(x => !x.length)) return null;
    let idx = b.map(mean); const c = mean(idx); idx = idx.map(v => v - c);
    const det = [], res = []; y.forEach((v, i) => { if (tr[i] !== null) { det.push(v - tr[i]); res.push(v - tr[i] - idx[i % m]); } });
    const vd = S.sd(det) ** 2, vr = S.sd(res) ** 2;
    return { trend: tr, seasonal: idx, strength: vd > 0 ? Math.max(0, 1 - vr / vd) : 0 };
  };
  const GRID = [0.05, 0.2, 0.4, 0.6, 0.8];
  function holt(y, a, b, phi, h) { let l = y[0], t = y[1] - y[0], sse = 0; for (let i = 1; i < y.length; i++) { const f = l + phi * t, e = y[i] - f; sse += e * e; const l0 = l; l = f + a * e; t = b * (l - l0) + (1 - b) * phi * t; } const o = []; let d = 0, ph = 1; for (let i = 0; i < h; i++) { ph *= phi; d += ph; o.push(l + d * t); } return { sse, o }; }
  function hw(y, m, a, b, g, h) {
    const l0 = mean(y.slice(0, m)), t0 = (mean(y.slice(m, 2 * m)) - l0) / m, s = y.slice(0, m).map((v, i) => v - l0 - t0 * (i - (m - 1) / 2)); let l = l0 + t0 * (m - 1) / 2, t = t0, sse = 0;
    for (let i = m; i < y.length; i++) { const si = s[i % m], f = l + t + si, e = y[i] - f; sse += e * e; const p = l; l = l + t + a * e; t = t + b * (l - p - t); s[i % m] = si + g * e; }
    return { sse, o: Array.from({ length: h }, (_, i) => l + (i + 1) * t + s[(y.length + i) % m]) };
  }
  const MODELS = {
    "Repete o último valor": { min: 2, f: (y, h) => Array(h).fill(y[y.length - 1]) },
    "Média histórica": { min: 2, f: (y, h) => Array(h).fill(mean(y)) },
    "Repete o ciclo anterior": { min: m => m + 1, season: true, f: (y, h, m) => Array.from({ length: h }, (_, i) => y[y.length - m + (i % m)]) },
    "Ciclo anterior mais crescimento": { min: m => 2 * m, season: true, f: (y, h, m) => { const n = y.length, g = mean(y.slice(n - m).map((v, i) => v - y[n - 2 * m + i])); return Array.from({ length: h }, (_, i) => y[n - m + (i % m)] + g * (1 + Math.floor(i / m))); } },
    "Tendência linear": { min: 5, f: (y, h) => { const c = S.pearson(y.map((_, i) => i), y); const n = y.length; return c ? Array.from({ length: h }, (_, i) => c.intercept + c.slope * (n + i)) : Array(h).fill(mean(y)); } },
    "Suavização exponencial": { min: 5, f: (y, h) => { let b = null; for (const a of GRID) { let l = y[0], s = 0; for (let i = 1; i < y.length; i++) { const e = y[i] - l; s += e * e; l += a * e; } if (!b || s < b.s) b = { s, l }; } return Array(h).fill(b.l); } },
    "Holt amortecido": { min: 7, f: (y, h) => { let b = null; for (const a of GRID) for (const g of GRID) for (const p of [0.85, 0.95]) { const r = holt(y, a, g, p, h); if (!b || r.sse < b.sse) b = r; } return b.o; } },
    "Holt-Winters sazonal": { min: m => 2 * m + 2, season: true, f: (y, h, m) => { let b = null; for (const a of GRID) for (const c of [0.02, 0.1, 0.3]) for (const g of [0.05, 0.2, 0.5]) { const r = hw(y, m, a, c, g, h); if (!b || r.sse < b.sse) b = r; } return b.o; } },
  };
  /**
   * Previsão com validação por origem móvel: cada modelo prevê o passado sem ver o futuro,
   * vence o de menor erro, e a faixa vem dos erros que ele realmente cometeu.
   */
  S.forecast = function (y, h, m) {
    const n = y.length; if (n < 8) return { error: `São ${n} períodos. A previsão exige pelo menos 8.` };
    const bh = Math.min(h, Math.max(1, Math.floor(n / 4))), res = [], need = M => (typeof M.min === "function" ? M.min(m) : M.min);
    // todos os modelos são julgados nos mesmos trechos; fica de fora quem precisa de tanto histórico que sobraria pouco para testar
    const able = Object.entries(MODELS).filter(([, M]) => !(M.season && !(m > 1)) && need(M) <= n - Math.max(4, Math.min(bh + 2, Math.ceil(n * 0.25))));
    const start = Math.max(5, n - Math.max(bh + 3, Math.floor(n * 0.4)), ...able.map(([, M]) => need(M)));
    for (const [name, M] of able) {
      const errs = Array.from({ length: bh }, () => []); let ape = [];
      for (let o = start; o < n; o++) { const f = M.f(y.slice(0, o), bh, m); for (let k = 0; k < bh && o + k < n; k++) { const e = y[o + k] - f[k]; errs[k].push(e); if (y[o + k] !== 0) ape.push(Math.abs(e / y[o + k])); } }
      const all = errs.flat(); if (all.length < 3) continue;
      res.push({ name, mae: mean(all.map(Math.abs)), rmse: Math.sqrt(mean(all.map(e => e * e))), mape: ape.length === all.length ? mean(ape) : null, errs, count: all.length });
    }
    if (!res.length) return { error: "Período curto demais para validar qualquer modelo." };
    const best = [...res].sort((a, b) => a.mae - b.mae)[0];
    const naive = res.find(r => r.name === "Repete o último valor"), values = MODELS[best.name].f(y, h, m);
    let prev = 0; const sig = Array.from({ length: h }, (_, k) => { const e = best.errs[k]; let s = e && e.length >= 3 ? Math.sqrt(mean(e.map(v => v * v))) : best.rmse * Math.sqrt((k + 1) / Math.max(1, (bh + 1) / 2)); s = Math.max(s, prev); prev = s; return s; });
    const nonNeg = y.every(v => v >= 0), cl = v => (nonNeg ? Math.max(0, v) : v);
    return { model: best.name, values: values.map(cl), lo: values.map((v, k) => cl(v - 1.2816 * sig[k])), hi: values.map((v, k) => cl(v + 1.2816 * sig[k])), mae: best.mae, rmse: best.rmse, mape: best.mape, gain: naive && naive.mae > 0 ? 1 - best.mae / naive.mae : null, ranking: res.sort((a, b) => a.mae - b.mae).map(({ errs, ...r }) => r), tested: best.count };
  };

  /* ---------- Modelos supervisionados ---------- */
  function ridgeFit(X, Y) { // Y: linhas x K
    const { Z, mu, sd } = S.standardize(X), n = Z.length, p = mu.length, K = Y[0].length, my = Array.from({ length: K }, (_, k) => mean(Y.map(r => r[k])));
    const G = Array.from({ length: p }, () => new Array(p).fill(0)), g = Array.from({ length: p }, () => new Array(K).fill(0));
    for (let i = 0; i < n; i++) for (let a = 0; a < p; a++) { for (let b = a; b < p; b++) G[a][b] += Z[i][a] * Z[i][b]; for (let k = 0; k < K; k++) g[a][k] += Z[i][a] * (Y[i][k] - my[k]); }
    for (let a = 0; a < p; a++) for (let b = 0; b < a; b++) G[a][b] = G[b][a];
    let best = null;
    for (const lam of [0.001, 0.01, 0.1, 0.5, 2]) { // penalização escolhida por validação cruzada generalizada
      const Gi = cholInv(G.map((r, i) => r.map((v, j) => v + (i === j ? lam * n : 0)))); if (!Gi) continue;
      const B = Gi.map(r => my.map((_, k) => { let s = 0; for (let j = 0; j < p; j++) s += r[j] * g[j][k]; return s; }));
      let tr = 1, sse = 0; for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) tr += Gi[a][b] * G[b][a];
      for (let i = 0; i < n; i++) for (let k = 0; k < K; k++) { let f = my[k]; for (let j = 0; j < p; j++) f += Z[i][j] * B[j][k]; sse += (Y[i][k] - f) ** 2; }
      const gcv = sse / Math.max(1e-9, (1 - Math.min(0.999, tr / n)) ** 2); if (!best || gcv < best.gcv) best = { gcv, B };
    }
    return x => my.map((m, k) => { let f = m; for (let j = 0; j < p; j++) f += (x[j] - mu[j]) / sd[j] * best.B[j][k]; return f; });
  }
  /** Floresta aleatória. O mesmo critério (redução de soma de quadrados) serve a números e, com alvo 0/1 por classe, equivale ao índice de Gini. */
  function forestFit(X, Y, rand, trees = 60) {
    const n = X.length, p = X[0].length, K = Y[0].length, NB = 24, mtry = Math.max(1, Math.ceil(p / 3)), minLeaf = Math.max(2, Math.round(n / 250));
    const cuts = [], bin = [];
    for (let j = 0; j < p; j++) { const s = S.sorted(X.map(r => r[j])), c = []; for (let b = 1; b < NB; b++) { const v = S.quantile(s, b / NB); if (v < s[n - 1] && (!c.length || v > c[c.length - 1])) c.push(v); } cuts.push(c); bin.push(Uint8Array.from(X, r => { let b = 0; while (b < c.length && r[j] > c[b]) b++; return b; })); }
    const leaf = idx => { const m = new Array(K).fill(0); for (const i of idx) for (let k = 0; k < K; k++) m[k] += Y[i][k]; return { v: m.map(s => s / idx.length) }; };
    const grow = (idx, depth) => {
      if (depth >= 12 || idx.length < 2 * minLeaf) return leaf(idx);
      const tot = new Array(K).fill(0); for (const i of idx) for (let k = 0; k < K; k++) tot[k] += Y[i][k];
      const base = sum(tot.map(t => t * t)) / idx.length; let best = null; const feats = S.shuffle(p, rand);
      for (let q = 0, seen = 0; q < p && seen < mtry; q++) {
        const j = feats[q], nb = cuts[j].length + 1; if (nb < 2) continue; seen++;
        const c = new Float64Array(nb), s = new Float64Array(nb * K), bj = bin[j]; for (const i of idx) { const b = bj[i]; c[b]++; for (let k = 0; k < K; k++) s[b * K + k] += Y[i][k]; }
        let nl = 0; const sl = new Array(K).fill(0);
        for (let b = 0; b < nb - 1; b++) { nl += c[b]; for (let k = 0; k < K; k++) sl[k] += s[b * K + k]; const nr = idx.length - nl; if (nl < minLeaf || nr < minLeaf) continue; let a = 0; for (let k = 0; k < K; k++) a += sl[k] * sl[k] / nl + (tot[k] - sl[k]) ** 2 / nr; if (a - base > 1e-12 * Math.abs(base) + 1e-15 && (!best || a > best.a)) best = { a, j, b }; }
      }
      if (!best) return leaf(idx);
      const L = [], R = []; for (const i of idx) (bin[best.j][i] <= best.b ? L : R).push(i);
      return { j: best.j, c: cuts[best.j][best.b], l: grow(L, depth + 1), r: grow(R, depth + 1) };
    };
    const forest = []; for (let t = 0; t < trees; t++) forest.push(grow(Array.from({ length: n }, () => Math.floor(rand() * n)), 0));
    return x => { const o = new Array(K).fill(0); for (let t of forest) { while (t.l) t = x[t.j] <= t.c ? t.l : t.r; for (let k = 0; k < K; k++) o[k] += t.v[k]; } return o.map(v => v / forest.length); };
  }
  /** Transforma colunas mistas em números. Aprende só com o treino, para não vazar informação do teste. */
  function encoder(feats, idx) {
    const parts = feats.map(f => {
      if (f.kind === "cat") { const c = new Map(); for (const i of idx) { const v = f.values[i]; if (v !== null) c.set(v, (c.get(v) || 0) + 1); } const lv = [...c].sort((a, b) => b[1] - a[1]).slice(0, 10).map(e => e[0]); return { size: lv.length, enc: v => lv.map(l => +(v === l)) }; }
      const nums = []; for (const i of idx) if (f.values[i] !== null) nums.push(f.values[i]); const md = nums.length ? S.median(nums) : 0, miss = nums.length < idx.length;
      return { size: miss ? 2 : 1, enc: v => (miss ? [v === null ? md : v, +(v === null)] : [v === null ? md : v]) };
    });
    return row => { const o = []; for (let k = 0; k < feats.length; k++) for (const v of parts[k].enc(row[k])) o.push(v); return o.length ? o : [0]; };
  }
  /**
   * Compara linha de base, modelo linear e floresta por validação cruzada e devolve o vencedor
   * já treinado. feats: [{name, kind:'num'|'cat', values}], y: números ou rótulos.
   */
  S.supervised = function (feats, y, task) {
    const rand = S.rng(11); let idx = y.map((v, i) => (v === null ? -1 : i)).filter(i => i >= 0); const total = idx.length;
    if (total < 20) return { error: `São ${total} linhas com valor. Este modelo exige pelo menos 20.` };
    if (total > 4000) { const s = S.shuffle(total, rand); idx = s.slice(0, 4000).map(i => idx[i]); }
    let classes = null; const cls = task === "class";
    if (cls) { const c = new Map(); for (const i of idx) c.set(y[i], (c.get(y[i]) || 0) + 1); classes = [...c].filter(e => e[1] >= 5).sort((a, b) => b[1] - a[1]).slice(0, 8).map(e => e[0]); idx = idx.filter(i => classes.includes(y[i])); if (classes.length < 2) return { error: "É preciso ter ao menos duas categorias com 5 ou mais linhas cada." }; }
    const n = idx.length, T = i => (cls ? classes.map(c => +(c === y[i])) : [y[i]]), rowOf = i => feats.map(f => f.values[i]);
    const reps = n < 150 ? 3 : 1, KF = 5, out = { linear: [], forest: [], base: [] }, imp = { linear: feats.map(() => []), forest: feats.map(() => []) };
    const lossOf = (p, i) => (cls ? +(classes[p.indexOf(Math.max(...p))] !== y[i]) : (p[0] - y[i]) ** 2);
    for (let r = 0; r < reps; r++) {
      const order = S.shuffle(n, rand);
      for (let f = 0; f < KF; f++) {
        const te = [], tr = []; order.forEach((o, q) => (q % KF === f ? te : tr).push(idx[o]));
        const enc = encoder(feats, tr), X = tr.map(i => enc(rowOf(i))), Y = tr.map(T), avg = Y[0].map((_, k) => mean(Y.map(v => v[k])));
        const fits = { linear: ridgeFit(X, Y), forest: forestFit(X, Y, rand, n > 1500 ? 30 : 45), base: () => avg };
        for (const m of Object.keys(fits)) for (const i of te) out[m].push({ i, p: fits[m](enc(rowOf(i))) });
        if (r === 0) for (const m of ["linear", "forest"]) { const b0 = mean(te.map(i => lossOf(fits[m](enc(rowOf(i))), i))); feats.forEach((ft, k) => { const pm = S.shuffle(te.length, rand); imp[m][k].push(mean(te.map((i, q) => { const row = rowOf(i); row[k] = ft.values[te[pm[q]]]; return lossOf(fits[m](enc(row)), i); })) - b0); }); }
      }
    }
    const score = o => {
      if (cls) { const pr = o.map(e => classes[e.p.indexOf(Math.max(...e.p))]), hit = classes.map(() => 0), tot = classes.map(() => 0); o.forEach((e, q) => { const c = classes.indexOf(y[e.i]); tot[c]++; if (pr[q] === y[e.i]) hit[c]++; }); return { acc: sum(hit) / o.length, bal: mean(hit.map((h, c) => h / tot[c])) }; }
      const obs = o.map(e => y[e.i]), my = mean(obs), sse = sum(o.map(e => (e.p[0] - y[e.i]) ** 2)), sst = sum(obs.map(v => (v - my) ** 2)); return { mae: mean(o.map(e => Math.abs(e.p[0] - y[e.i]))), rmse: Math.sqrt(sse / o.length), r2: sst > 0 ? 1 - sse / sst : 0 };
    };
    const sc = { base: score(out.base), linear: score(out.linear), forest: score(out.forest) }, val = m => (cls ? sc[m].bal : -sc[m].rmse);
    const winner = val("forest") > val("linear") ? "forest" : "linear", useful = cls ? sc[winner].bal > sc.base.bal + 0.05 : sc[winner].r2 > 0.05;
    const enc = encoder(feats, idx), X = idx.map(i => enc(rowOf(i))), Y = idx.map(T), model = winner === "forest" ? forestFit(X, Y, rand, 90) : ridgeFit(X, Y);
    const raw = imp[winner].map(a => Math.max(0, mean(a))), rt = sum(raw), first = out[winner].slice(0, n);
    const abs = cls ? null : S.sorted(out[winner].map(e => Math.abs(e.p[0] - y[e.i])));
    return {
      task, n, total, classes, winner, useful, scores: sc, importance: feats.map((f, k) => ({ name: f.name, value: rt > 0 ? raw[k] / rt : 0 })).sort((a, b) => b.value - a.value),
      predicted: first.map(e => ({ i: e.i, obs: y[e.i], pred: cls ? classes[e.p.indexOf(Math.max(...e.p))] : e.p[0] })), band: abs ? S.quantile(abs, 0.8) : null, predict: row => model(enc(row)),
    };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = S; else root.Stats = S;
})(typeof window !== "undefined" ? window : globalThis);
