"use strict";
/* =========================================================================
   Machado: análises e achados
   Transforma os cálculos em afirmações ordenadas por importância. Cada achado
   leva o método, o tamanho da amostra e um gráfico que o comprova.
   ========================================================================= */
(function (root) {
  const node = typeof module !== "undefined" && module.exports, S = node ? require("./stats.js") : root.Stats, D = node ? require("./data.js") : root.Data, C = node ? require("./charts.js") : root.Charts, Me = node ? require("./measures.js") : root.Measures;
  const A = {}, { num, pct, short } = C, q = s => `“${s}”`;
  A.nums = t => t.cols.filter(c => c.use && c.role === "numeric" && c.unique > 1);
  /** Categorias úteis para agrupar. "codigo_produto" sai quando "produto" diz a mesma coisa com nome legível. */
  const catCache = new WeakMap();
  A.cats = function (t, max = 30) {
    let all = catCache.get(t);
    if (!all) {
      const cs = t.cols.filter(c => c.use && (c.role === "categorical" || c.role === "name") && c.unique >= 2), code = c => D.tokens(c.name).some(x => /^(id|cod|codigo|code|sku)$/.test(x));
      const same = (a, b) => { if (a.unique !== b.unique) return false; const m = new Map(), r = new Map(); for (let i = 0; i < t.n; i++) { const x = a.values[i], y = b.values[i]; if (x === null || y === null) continue; if (!m.has(x)) { if (r.has(y)) return false; m.set(x, y); r.set(y, x); } else if (m.get(x) !== y) return false; } return m.size > 1; };
      all = cs.filter((c, i) => !cs.some((o, j) => i !== j && same(c, o) && ((code(c) && !code(o)) || (code(c) === code(o) && j < i)))); catCache.set(t, all);
    }
    return all.filter(c => c.unique <= max);
  };
  A.dates = t => t.cols.filter(c => c.use && c.role === "date" && c.unique > 1);
  A.entities = t => t.cols.filter(c => (c.role === "key" || c.role === "name") && c.unique >= 5 && c.unique <= c.filled / 2);
  A.labelCol = t => t.cols.find(c => c.role === "name") || t.cols.find(c => c.role === "key");
  A.pLabel = p => (p < 0.001 ? "p < 0,001" : `p = ${num(p, 3)}`);

  /** Valores de uma coluna contando cada unidade uma vez. */
  A.unitValues = function (c) { const v = [], i0 = [], seen = c.ref && new Set(); for (let i = 0; i < c.values.length; i++) { if (c.values[i] === null) continue; if (seen) { if (c.ref[i] < 0 || seen.has(c.ref[i])) continue; seen.add(c.ref[i]); } v.push(c.values[i]); i0.push(i); } return { v, idx: i0 }; };
  /** Emparelha duas colunas na unidade certa: se uma delas se repete por entidade, a outra é resumida pela média da entidade. */
  A.pair = function (t, a, b) {
    const own = b.kind !== "num" && b.ref && !a.ref && new Set(b.ref).size === b.unique, refs = own ? [] : [a, b].filter(c => c.ref), x = [], y = [], idx = [];
    if (!refs.length) { for (let i = 0; i < t.n; i++) if (a.values[i] !== null && b.values[i] !== null) { x.push(a.values[i]); y.push(b.values[i]); idx.push(i); } return { x, y, idx, unit: null, by: null }; }
    const size = c => new Set(c.ref).size, r = b.kind !== "num" && b.ref ? (a.ref && A.fixedIn(t, b, a) ? a : b) : refs.sort((p, z) => size(p) - size(z))[0], loose = b.kind !== "num" && !b.ref, g = new Map();
    for (let i = 0; i < t.n; i++) { const u = r.ref[i], p = a.values[i], z = b.values[i]; if (u < 0 || p === null || z === null) continue; const k = loose ? u + "|" + z : u, e = g.get(k); if (!e) g.set(k, { i, n: 1, x: a.kind === "num" ? p : p, y: z }); else { e.n++; if (a.kind === "num") e.x += p; if (b.kind === "num") e.y += z; } }
    for (const e of g.values()) { x.push(a.kind === "num" ? e.x / e.n : e.x); y.push(b.kind === "num" ? e.y / e.n : e.y); idx.push(e.i); }
    return { x, y, idx, unit: r.unit, by: r };
  };
  /** A coluna tem um só valor dentro de cada unidade? Só então pode colorir ou explicar a unidade inteira. */
  A.fixedIn = function (t, c, u) { const m = new Map(); for (let i = 0; i < t.n; i++) { const k = u.ref[i]; if (k < 0) continue; if (!m.has(k)) m.set(k, c.values[i]); else if (m.get(k) !== c.values[i]) return false; } return true; };
  A.sameMonth = (t, a, b) => { for (let i = 0; i < t.n; i++) if (a.values[i] !== null && b.values[i] !== null && D.periodStart(a.values[i], "month") !== D.periodStart(b.values[i], "month")) return false; return true; };
  A.histSpec = function (v, xLabel) { const d = S.describe(v), h = S.histogramClipped(v); return { type: "hist", ...h, xLabel, refs: [{ label: "mediana", value: d.median }, { label: "média", value: d.mean }] }; };
  /** Janela recente contra a anterior de mesmo tamanho; com ciclo conhecido, compara ciclos inteiros. */
  A.UNITS = { day: "dias", week: "semanas", month: "meses", quarter: "trimestres", year: "anos" };
  const SING = { dias: "dia", semanas: "semana", meses: "mês", trimestres: "trimestre", anos: "ano" }, FEM = u => u === "semanas";
  /** "nos últimos 7 dias", "na última semana": concordância certa em texto corrido. */
  A.janela = (L, u) => (L === 1 ? `${FEM(u) ? "na última" : "no último"} ${SING[u]}` : `${FEM(u) ? "nas últimas" : "nos últimos"} ${L} ${u}`);
  A.janelaAnt = (L, u) => (L === 1 ? `${FEM(u) ? "a anterior" : "o anterior"}` : `${FEM(u) ? "as" : "os"} ${L} anteriores`);
  A.janelaTit = (L, u) => (L === 1 ? `${FEM(u) ? "Última" : "Último"} ${SING[u]} menos ${FEM(u) ? "a anterior" : "o anterior"}` : `${FEM(u) ? "Últimas" : "Últimos"} ${L} ${u} menos ${A.janelaAnt(L, u)}`);
  /** As duas janelas comparadas: os últimos L períodos contra os L anteriores. opt permite mudar a data, o período e o tamanho. */
  A.window = function (t, opt = {}) {
    const d = (opt.date && D.col(t, opt.date)) || A.dates(t).filter(c => !c.ref).sort((a, b) => b.unique - a.unique)[0]; if (!d || d.kind !== "date") return null;
    const p = opt.p && D.SEASON[opt.p] !== undefined ? opt.p : D.bestPeriod(d), s = D.series(t, d.name, null, "count", p); if (!s) return null;
    const n = s.values.length - (s.partial ? 1 : 0), auto = D.SEASON[p] && n >= 2 * D.SEASON[p] ? D.SEASON[p] : Math.floor(n / 2);
    const L = Math.max(1, Math.min(opt.L ? +opt.L : auto, Math.floor(n / 2))); if (L < (opt.L ? 1 : 3)) return null;
    return { d, p, n, L, end: D.nextPeriod(s.at[n - 1], p), mid: s.at[n - L], beg: s.at[n - 2 * L], unit: A.UNITS[p] };
  };
  /** Reparte a diferença entre as duas janelas pelas categorias, para um par escolhido. Conta exata, não estimativa. */
  A.driverOne = function (t, numName, catName, opt = {}) {
    const m = D.col(t, numName), c = D.col(t, catName), w = A.window(t, opt); if (!m || !c || !w || m.kind !== "num") return null;
    const side = Int8Array.from(w.d.values, v => (v === null || v < w.beg || v >= w.end ? 0 : v < w.mid ? 1 : 2));
    const g = new Map(); let a = 0, b = 0, na = 0, nb = 0;
    for (let i = 0; i < t.n; i++) { const v = m.values[i], k = c.values[i]; if (!side[i] || v === null || k === null) continue; if (side[i] === 1) na++; else nb++; const e = g.get(k) || { label: k, a: 0, b: 0 }; if (side[i] === 1) { e.a += v; a += v; } else { e.b += v; b += v; } g.set(k, e); }
    if (!g.size) return null; const items = [...g.values()].map(e => ({ ...e, value: e.b - e.a })).sort((x, y) => (y.value - x.value) * (Math.sign(b - a) || 1)), top = items[0];
    return { m, c, w, a, b, na, nb, items, top, share: b - a ? top.value / (b - a) : 0, base: a ? top.a / a : 0 };
  };
  /** Quem puxou a mudança, varrendo os pares que valem a pena contar. */
  A.drivers = function (t, skip = new Set(), opt = {}) {
    const out = []; if (!A.window(t, opt)) return out;
    for (const m of A.nums(t).filter(c => c.agg === "sum" && !c.repeated && !skip.has(c.name))) for (const c of A.cats(t, 30)) {
      const x = A.driverOne(t, m.name, c.name, opt); if (!x) continue;
      if (x.na < 30 || x.nb < 30 || !(x.a > 0) || Math.abs(x.b / x.a - 1) < 0.05 || x.items.length < 2) continue;
      if (x.share >= 0.3 && x.share - x.base >= 0.12) out.push(x);
    }
    return out.sort((x, y) => y.share - y.base - (x.share - x.base));
  };
  /** O texto e o gráfico do achado de janela, usados tanto na lista quanto quando o leitor ajusta a janela. */
  A.driverCard = function (x) {
    const up = x.b > x.a, sg = v => (v >= 0 ? "+" : "\u2212") + short(Math.abs(v)), rel = x.a ? Math.abs(x.b / x.a - 1) : null;
    return {
      title: `${q(x.top.label)} puxou a ${up ? "alta" : "queda"} de ${x.m.name}`,
      text: `${q(x.m.name)} ${up ? "subiu" : "caiu"}${rel === null ? "" : ` ${pct(rel, 1)}`} ${A.janela(x.w.L, x.w.unit)}. ${x.share <= 1 ? `${pct(x.share)} dessa mudança vem de ${q(x.top.label)}.` : `${q(x.top.label)} mudou mais que o conjunto inteiro: os outros grupos andaram no sentido contrário e amorteceram o total.`} Antes ele fazia ${pct(x.base)} do total.`,
      how: `Soma de ${q(x.m.name)} ${A.janela(x.w.L, x.w.unit)} menos ${A.janelaAnt(x.w.L, x.w.unit)}, repartida por ${q(x.c.name)}. É conta direta, não teste estatístico.`,
      act: `Comece por ${q(x.top.label)} ao investigar o que mudou.`,
      chart: { title: `Mudança de ${x.m.name} por ${x.c.name}`, sub: A.janelaTit(x.w.L, x.w.unit), spec: { type: "bar", items: x.items.length > 14 ? [...x.items.slice(0, 7), ...x.items.slice(-7)] : x.items }, stats: [["Antes", short(x.a)], ["Depois", short(x.b)], ["Mudança", sg(x.b - x.a)], [`Parte de ${x.top.label}`, sg(x.top.value)]] },
    };
  };

  /** Todas as correlações com correção para múltiplos testes. "Derivada": uma coluna é conta feita com a outra. */
  A.correlations = function (t, limit = 24) {
    const cs = A.nums(t).slice(0, limit), pairs = [];
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      if (cs[j].ref && !cs[i].ref) pairs.push(one(cs[j], cs[i])); else pairs.push(one(cs[i], cs[j])); // atributo da entidade vai no eixo x
    }
    function one(ca, cb) {
      const p = A.pair(t, ca, cb), r = S.pearson(p.x, p.y), s = S.spearman(p.x, p.y); if (!r || !s || r.n < 5) return { a: ca.name, b: cb.name, r: null };
      const k = []; for (let m = 0; m < p.x.length; m++) if (p.x[m] !== 0 && p.y[m] !== 0) k.push(p.y[m] / p.x[m]); const md = k.length >= 8 ? S.median(k) : null, fixed = md !== null && k.length > p.x.length * 0.3 && k.filter(v => Math.abs(v / md - 1) < 0.01).length > k.length * 0.97;
      return { a: ca.name, b: cb.name, r: r.r, rho: s.r, p: Math.max(r.p, s.p), lo: r.lo, hi: r.hi, n: r.n, slope: r.slope, intercept: r.intercept, unit: p.unit, ratio: fixed ? md : null, sdx: S.sd(p.x), derived: fixed || (Math.abs(r.r) > 0.9999 && r.n >= 8) };
    }
    const ok = pairs.filter(p => p.r !== null), fq = S.fdr(ok.map(p => p.p)); ok.forEach((p, i) => (p.q = fq[i])); return { cols: cs.map(c => c.name), pairs, valid: ok.sort((x, y) => Math.abs(y.rho) - Math.abs(x.rho)) };
  };
  A.boxGroups = function (gs, labels) { return gs.map(({ k, v, idx }) => { const s = S.sorted(v), q1 = S.quantile(s, .25), q3 = S.quantile(s, .75), w = 1.5 * (q3 - q1); let lo = Infinity, hi = -Infinity; const out = []; v.forEach((z, i) => { if (z < q1 - w || z > q3 + w) out.push({ v: z, label: labels && idx ? labels.values[idx[i]] : "" }); else { lo = Math.min(lo, z); hi = Math.max(hi, z); } }); return { label: k, n: v.length, q1, median: S.quantile(s, .5), q3, lo, hi, out }; }); };
  A.groupsOf = function (t, numC, catC) { const p = A.pair(t, numC, catC), g = new Map(); p.x.forEach((v, i) => { const e = g.get(p.y[i]); if (e) { e.v.push(v); e.idx.push(p.idx[i]); } else g.set(p.y[i], { k: p.y[i], v: [v], idx: [p.idx[i]] }); }); return { groups: [...g.values()].map(e => ({ ...e, median: S.median(e.v), mean: S.mean(e.v) })).sort((a, b) => b.median - a.median || b.mean - a.mean), unit: p.unit }; };
  /** A categoria é só um rótulo para faixas do número? ("Acima da meta" é atingimento ≥ 100%.) Então não há descoberta. */
  A.tautology = function (groups) {
    if (groups.length < 2) return false;
    const r = groups.map(g => ({ lo: D.aggregate(g.v, "min"), hi: D.aggregate(g.v, "max") })).sort((a, b) => a.lo - b.lo); // sem espalhar o vetor: grupo grande estouraria a pilha
    for (let i = 1; i < r.length; i++) if (r[i].lo < r[i - 1].hi) return false;
    return true;
  };
  A.differences = function (t) {
    const mix = new Map((Me ? Me.longFormat(t) : []).map(l => [l.cat, new Set(l.cols.map(c => c.col))]));
    const out = []; for (const n of A.nums(t).slice(0, 20)) for (const c of A.cats(t).slice(0, 12)) { const { groups, unit } = A.groupsOf(t, n, c), g = groups.filter(x => x.v.length >= 3); if (g.length < 2) continue; const r = S.compareGroups(g.map(x => x.v)); if (!r) continue; const m = mix.get(c.name); out.push({ num: n.name, cat: c.name, groups: g, unit, mixed: !!(m && m.has(n.name)), tauto: A.tautology(g), ...r }); }
    const f = S.fdr(out.map(o => o.p)); out.forEach((o, i) => (o.q = f[i])); return out.sort((a, b) => b.omega2 - a.omega2);
  };
  /**
   * Força de associação entre colunas de qualquer tipo, na mesma escala de 0 a 1.
   * Número x número: Spearman em módulo. Número x categoria: raiz de ômega². Categoria x categoria: V de Cramér corrigido.
   * Todas as três respondem à mesma pergunta: sabendo uma, quanto se sabe da outra.
   */
  A.assoc = function (t, limit = 14) {
    const ns = A.nums(t).slice(0, limit), cs = A.cats(t, 30).filter(c => c.role === "categorical" || c.unique <= 12).slice(0, limit);
    const cols = [...ns.map(c => ({ c, kind: "num" })), ...cs.map(c => ({ c, kind: "cat" }))], pairs = [];
    for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) {
      const a = cols[i], b = cols[j]; if (a.c.name === b.c.name) continue;
      let v = null, p = null, test = "", n = 0, extra = null;
      if (a.kind === "num" && b.kind === "num") { const P = A.pair(t, a.c, b.c); if (P.x.length >= 5) { const r = S.spearman(P.x, P.y); if (r) { v = Math.abs(r.r); p = r.p; n = r.n; test = "Spearman"; extra = { rho: r.r }; } } }
      else if (a.kind === "cat" && b.kind === "cat") { const P = A.pair(t, a.c, b.c); const r = P.x.length >= 5 ? S.cramer(P.x, P.y) : null; if (r) { v = r.v; p = r.p; n = r.n; test = "V de Cramér"; } }
      else { const nu = a.kind === "num" ? a : b, ca = a.kind === "num" ? b : a; const { groups } = A.groupsOf(t, nu.c, ca.c), g = groups.filter(x => x.v.length >= 3); if (g.length >= 2) { const r = S.compareGroups(g.map(x => x.v)); if (r) { v = Math.sqrt(Math.max(0, r.omega2)); p = r.p; n = r.n; test = "Kruskal-Wallis"; extra = { omega2: r.omega2, k: r.k }; } } }
      if (v === null || !isFinite(v)) continue;
      pairs.push({ a: a.c.name, b: b.c.name, ka: a.kind, kb: b.kind, v: Math.min(1, v), p, n, test, ...extra });
    }
    const f = S.fdr(pairs.map(x => x.p)); pairs.forEach((x, i) => (x.q = f[i]));
    const names = cols.map(x => x.c.name), kind = Object.fromEntries(cols.map(x => [x.c.name, x.kind]));
    const find = (a, b) => pairs.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a)) || null;
    return { names, kind, pairs: pairs.sort((x, y) => y.v - x.v), find, matrix: names.map(a => names.map(b => (a === b ? 1 : (find(a, b) || { v: null }).v))) };
  };
  /** Anomalias: por coluna (desvio robusto, que os próprios extremos não distorcem) e por combinação de colunas. */
  A.anomalies = function (t) {
    const rows = new Map(), lab = A.labelCol(t), put = (i, why, w) => { const e = rows.get(i) || { i, why: [], score: 0 }; e.why.push(why); e.score = Math.max(e.score, w); rows.set(i, e); }, per = [];
    for (const c of A.nums(t)) { const { v, idx } = A.unitValues(c), d = S.describe(v); if (!d || d.n < 12 || c.unique < 6) continue; const sc = 1.4826 * d.mad || d.iqr / 1.349; if (!sc) continue; const lo = d.q1 - 3 * d.iqr, hi = d.q3 + 3 * d.iqr, lg = d.min > 0 && d.skew > 1.5, L = lg ? v.map(Math.log) : null, dl = lg ? S.describe(L) : null, sl = lg ? 1.4826 * dl.mad || dl.iqr / 1.349 : 0; let k = 0; // o que varia em proporção (preço, venda) é julgado em escala logarítmica
      v.forEach((x, m) => { const z = lg && sl > 0 ? (L[m] - dl.median) / sl : (x - d.median) / sc; if (d.iqr > 0 && Math.abs(z) > 4.5 && (x < lo || x > hi)) { k++; put(idx[m], `${c.name} = ${num(x)} (mediana ${num(d.median)})`, Math.abs(z)); } }); if (k) per.push({ col: c.name, count: k, share: k / d.n }); }
    const cs = A.nums(t).filter(c => !c.ref && c.missing < 0.2).slice(0, 12); if (cs.length >= 2) { const idx = []; for (let i = 0; i < t.n && idx.length < 20000; i++) if (cs.every(c => c.values[i] !== null)) idx.push(i); if (idx.length) { const m = S.mahalanobis(idx.map(i => cs.map(c => c.values[i]))); if (m) m.d2.forEach((d, k) => { if (d > m.cut && !rows.has(idx[k])) { const z = m.Z[k].map((v, j) => [Math.abs(v), j]).sort((a, b) => b[0] - a[0]).slice(0, 2); put(idx[k], `combinação incomum: ${z.map(([, j]) => `${cs[j].name} = ${num(cs[j].values[idx[k]])}`).join(" com ")}`, Math.sqrt(d / m.df)); } }); } }
    return { rows: [...rows.values()].sort((a, b) => b.score - a.score).map(r => ({ ...r, label: lab && lab.values[r.i] !== null ? lab.values[r.i] : `linha ${r.i + 1}` })), per, labelName: lab ? lab.name : "Linha" };
  };
  /** Por que falta valor? Se o vazio acompanha uma categoria, é regra de negócio e não erro. */
  A.missingCause = function (t, c) {
    let best = null; for (const k of A.cats(t, 20)) { if (k === c) continue; const g = new Map(); let n = 0; for (let i = 0; i < t.n; i++) { if (k.values[i] === null) continue; n++; const e = g.get(k.values[i]) || [0, 0]; e[0]++; if (c.values[i] === null) e[1]++; g.set(k.values[i], e); } let right = 0; const filled = [], empty = []; for (const [v, [a, m]] of g) { right += Math.max(m, a - m); (m > a / 2 ? empty : filled).push(v); } if (n && filled.length && empty.length && right / n > 0.985 && (!best || k.unique < best.k)) best = { cat: k.name, filled, empty, k: k.unique }; } return best;
  };
  const list = (a, n = 3) => { const s = a.slice(0, n).map(q); return a.length > n ? `${s.join(", ")} e mais ${a.length - n}` : s.length > 1 ? s.slice(0, -1).join(", ") + " e " + s[s.length - 1] : s[0]; };
  A.quality = function (t) {
    const o = []; for (const c of t.cols) { if (c.role === "ignore") continue; if (c.missing > 0.02 && c.filled) { const w = A.missingCause(t, c); o.push(w ? { level: "ok", col: c.name, what: `${pct(c.missing, 1)} vazio`, text: `Só tem valor quando ${q(w.cat)} é ${list(w.filled)}. O vazio acompanha uma regra, não parece erro de preenchimento.` } : { level: c.missing > 0.2 ? "alto" : "medio", col: c.name, what: `${pct(c.missing, 1)} vazio`, text: "Os vazios não seguem nenhuma categoria. As contas usam só as linhas preenchidas." }); } if (c.invalid > 0) o.push({ level: "alto", col: c.name, what: `${num(c.invalid)} ilegíveis`, text: `Havia conteúdo que não pôde ser lido como ${D.ROLES[c.role].toLowerCase()} e ficou de fora.` }); if (c.role === "key" && c.unique < c.filled && c.unique > c.filled * 0.95) o.push({ level: "medio", col: c.name, what: `${num(c.filled - c.unique)} repetidos`, text: "Quase todos os códigos são únicos, então as repetições podem ser lançamentos duplicados." }); }
    if (t.n <= 3e5) { const s = new Set(); let d = 0; for (let i = 0; i < t.n; i++) { const k = t.cols.map(c => c.values[i]).join("\u0001"); if (s.has(k)) d++; else s.add(k); } if (d) o.push({ level: "alto", col: "Linhas", what: `${num(d)} idênticas`, text: "Linhas iguais em todas as colunas. Confira se a exportação duplicou registros, porque elas inflam os totais." }); } return o.sort((a, b) => "alto medio ok".indexOf(a.level) - "alto medio ok".indexOf(b.level));
  };
  const PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"], WD = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  A.seasonName = (ms, p) => { const d = new Date(ms); return p === "month" ? PT[d.getUTCMonth()] : p === "day" ? WD[d.getUTCDay()] : p === "quarter" ? `${Math.floor(d.getUTCMonth() / 3) + 1}º trimestre` : "semana " + (Math.floor((ms - Date.UTC(d.getUTCFullYear(), 0, 1)) / 6048e5) + 1); };
  const un = u => (u ? ` Conta uma vez cada unidade de ${q(u)}.` : "");

  /** Cada achado leva em `ev` a evidência em números (colunas, n, q, efeito, grupos, valores): quem decide a partir dele não precisa raspar o texto. */
  A.findings = function (t) {
    const F = [], add = (cat, score, title, text, how, act, chart, edit, ev) => F.push({ cat, score, title, text, how, act, chart, edit, ev }), cor = A.correlations(t), lab = A.labelCol(t), derived = new Set(cor.valid.filter(p => p.derived).map(p => p.b));
    const isD = n => derived.has(n), pts = (a, b) => { const p = A.pair(t, D.col(t, a), D.col(t, b)); return p.x.map((x, i) => ({ x, y: p.y[i], label: lab ? lab.values[p.idx[i]] : `linha ${p.idx[i] + 1}` })); };
    /* contas embutidas */
    cor.valid.filter(p => p.derived).slice(0, 3).forEach(p => { const small = p.ratio !== null && Math.abs(p.ratio) <= 1, [x, y, k] = p.ratio === null || small ? [p.a, p.b, p.ratio] : [p.b, p.a, 1 / p.ratio]; add("Estrutura", 46, k !== null ? `${y} é sempre ${pct(k, 1)} de ${x}` : `${p.a} e ${p.b} medem a mesma coisa`, `Uma coluna é conta feita a partir da outra. Não é descoberta sobre o negócio, e por isso as duas não aparecem como correlação nem servem para prever uma à outra.`, `${num(p.n)} pares comparados, r = ${num(p.r)}.`, "Use só uma delas nas suas análises.", undefined, undefined, { tipo: "derivada", colunas: [p.a, p.b], n: p.n, q: null, efeito: p.r, valores: { razao: p.ratio } }); });
    /* correlações */
    const cat = A.cats(t, 12); cor.valid.filter(p => !p.derived && !isD(p.a) && !isD(p.b) && p.q < 0.05 && p.n >= 10 && Math.abs(p.rho) >= 0.3 && Math.sign(p.r) === Math.sign(p.rho)).slice(0, 4).forEach(p => {
      const step = S.niceStep(p.sdx * 0.6), ca = D.col(t, p.a), cb = D.col(t, p.b); let flip = null, gone = null; const P = A.pair(t, ca, cb);
      for (const g of cat) { const m = new Map(); P.idx.forEach((i, k) => { const v = g.values[i]; if (v === null) return; const e = m.get(v) || { x: [], y: [] }; e.x.push(P.x[k]); e.y.push(P.y[k]); m.set(v, e); }); const X = [], Y = []; for (const e of m.values()) { if (e.x.length < 4) continue; const mx = S.mean(e.x), my = S.mean(e.y); e.x.forEach((v, i) => { X.push(v - mx); Y.push(e.y[i] - my); }); } const w = X.length >= 12 ? S.pearson(X, Y) : null;
        if (!w) { if (X.length >= 12 && m.size >= 2 && Math.abs(p.r) >= 0.5 && !gone) gone = { r: 0, flat: true, g: g.name, k: m.size }; continue; }
        if (Math.sign(w.r) !== Math.sign(p.r) && Math.abs(w.r) >= 0.25 && w.p < 0.01 && (!flip || Math.abs(w.r) > Math.abs(flip.r))) flip = { ...w, g: g.name, vals: [...m.keys()].slice(0, 3) };
        else if (Math.abs(p.r) >= 0.5 && Math.abs(w.r) < Math.abs(p.r) * 0.45 && m.size >= 2 && (!gone || Math.abs(w.r) < Math.abs(gone.r))) gone = { ...w, g: g.name, k: m.size }; }
      const s = Math.abs(p.rho), w = s >= .7 ? "forte" : s >= .5 ? "clara" : "moderada", chart = { title: `${p.b} conforme ${p.a}`, sub: p.unit ? `Cada ponto é uma unidade de ${p.unit}` : "Cada ponto é uma linha", spec: { type: "scatter", points: pts(p.a, p.b), xLabel: p.a, yLabel: p.b, fit: { slope: p.slope, intercept: p.intercept } }, stats: [["Pearson", num(p.r)], ["Spearman", num(p.rho)], ["Variação explicada", pct(p.r * p.r)], ["Pares", num(p.n)], ["Significância", A.pLabel(p.q)]] }, ev = (tipo, x) => ({ tipo, colunas: [p.a, p.b], n: p.n, q: p.q, efeito: p.rho, valores: { r: p.r, inclinacao: p.slope, passo: step, unidade: p.unit, ...x } });
      /* a relação só existe porque os grupos têm escalas diferentes: dentro de cada um ela some */
      if (!flip && gone && gone.g) { add("Relação", 72, `${p.a} e ${p.b} só parecem ligadas porque ${gone.g} mistura escalas diferentes`, `No conjunto todo a correlação é de ${num(p.r)}, mas ${gone.flat ? `dentro de cada ${q(gone.g)} as duas quase não variam` : `dentro de cada ${q(gone.g)} ela cai para ${num(gone.r)}`}. O que o gráfico mostra é a diferença de tamanho entre os ${gone.k} grupos, não uma relação entre as duas colunas.`, `Correlação calculada depois de centrar cada coluna na média do seu ${q(gone.g)}, ${num(p.n)} observações.`, `Analise ${q(p.a)} e ${q(p.b)} dentro de um ${gone.g} por vez.`, chart, { kind: "scatter", num: p.b, num2: p.a }, ev("escala", { grupo: gone.g, rDentro: gone.r })); return; }
      if (flip) { const gc = D.col(t, flip.g); if (gc.unique <= 3) { chart.spec.groups = [...new Set(gc.values.filter(v => v !== null))]; const PP = P.idx; chart.spec.points.forEach((o, i) => (o.g = gc.values[PP[i]])); } add("Relação", 78 + s * 10, `A relação entre ${p.a} e ${p.b} se inverte dentro de cada ${flip.g}`, `No total, as duas ${p.r > 0 ? "sobem juntas" : "andam em sentidos opostos"} (r = ${num(p.r)}). Separando por ${q(flip.g)}, o sentido muda (r = ${num(flip.r)}). A mistura dos grupos cria uma impressão falsa.`, `Paradoxo de Simpson, ${num(p.n)} observações, ${A.pLabel(flip.p)}.${un(p.unit)}`, `Compare sempre dentro do mesmo ${flip.g}.`, chart, { kind: "scatter", num: p.b, num2: p.a }, ev("simpson", { grupo: flip.g, rDentro: flip.r })); return; }
      /* dois atributos do mesmo cadastro dizem menos do que um fato: perdem pontos */
      add("Relação", 30 + s * 55 - (ca.ref && cb.ref ? 24 : 0), `${p.a} e ${p.b} ${p.r > 0 ? "crescem juntas" : "andam em sentidos opostos"}`, `Relação ${w}. Em média, cada ${num(step)} a mais em ${q(p.a)} acompanha ${num(Math.abs(p.slope * step))} ${p.slope > 0 ? "a mais" : "a menos"} em ${q(p.b)}. Os números da medição estão ao lado do gráfico.`, `Pearson ${num(p.r)} (95%: ${num(p.lo)} a ${num(p.hi)}), Spearman ${num(p.rho)}, ${num(p.n)} observações, ${A.pLabel(p.q)} após correção para vários testes.${un(p.unit)}`, "É associação, não prova de causa. Um teste controlado diria se mexer em uma muda a outra.", chart, { kind: "scatter", num: p.b, num2: p.a }, ev("relacao", { cadastro: !!(ca.ref && cb.ref) }));
    });
    /* diferenças entre grupos */
    const used = new Map(); A.differences(t).filter(d => d.q < 0.05 && d.omega2 >= 0.06 && !derived.has(d.num) && !d.mixed && !d.tauto).forEach(d => { if ((used.get(d.num) || 0) >= 1 || (used.get("c" + d.cat) || 0) >= 2 || used.size > 14) return; used.set(d.num, 1); used.set("c" + d.cat, (used.get("c" + d.cat) || 0) + 1); const a = d.groups[0], b = d.groups[d.groups.length - 1], gs = d.groups.length > 12 ? [...d.groups.slice(0, 6), ...d.groups.slice(-6)] : d.groups; add("Grupos", 32 + Math.min(1, d.omega2 * 1.4) * 52 - (D.col(t, d.num).ref && D.col(t, d.cat).ref ? 30 : 0), `${d.num} muda conforme ${d.cat}: ${a.k} lidera`, `${q(a.k)} tem a maior mediana e ${q(b.k)} a menor${b.median > 0 && a.median / b.median >= 1.15 ? `, ${num(a.median / b.median, 1)} vezes abaixo` : ""}. ${q(d.cat)} acompanha ${pct(d.omega2)} da variação de ${q(d.num)}.`, `Kruskal-Wallis ${A.pLabel(d.q)} após correção, ômega² = ${num(d.omega2)}, ${num(d.n)} observações em ${d.k} grupos.${un(d.unit)}`, `Compare ${q(d.num)} sempre dentro do mesmo grupo: a média geral esconde essa distância.`, { title: `${d.num} por ${d.cat}`, sub: gs.length < d.groups.length ? "Os 6 maiores e os 6 menores grupos" : "Caixa: metade central. Traço grosso: mediana", spec: { type: "box", groups: A.boxGroups(gs, lab), xLabel: d.num }, stats: [[`Mediana em ${a.k}`, num(a.median)], [`Mediana em ${b.k}`, num(b.median)], ["ômega²", num(d.omega2)], ["Grupos", num(d.k)], ["Significância", A.pLabel(d.q)]] }, { kind: "box", num: d.num, cat: d.cat }, { tipo: "diferenca", colunas: [d.num, d.cat], n: d.n, q: d.q, efeito: d.omega2, grupos: d.groups.map(g => ({ nome: g.k, n: g.v.length, mediana: g.median, media: g.mean })), valores: { unidade: d.unit, cadastro: !!(D.col(t, d.num).ref && D.col(t, d.cat).ref) } }); });
    /* concentração */
    const ent = t.cols.filter(c => c.use && (["name", "categorical", "key"].includes(c.role)) && c.unique >= 5 && c.unique <= Math.max(200, t.n / 3) && c.unique < c.filled), conc = []; for (const c of ent) for (const m of A.nums(t).filter(x => x.agg === "sum" && !x.repeated && !isD(x.name) && x.values.every(v => v === null || v >= 0))) { const g = [...D.groupValues(t, c.name, m.name)].map(([k, v]) => ({ label: k, value: S.sum(v) })).filter(x => x.value > 0).sort((a, b) => b.value - a.value), tot = S.sum(g.map(x => x.value)); if (g.length < 5) continue; const k = Math.max(1, Math.round(g.length * 0.2)), sh = S.sum(g.slice(0, k).map(x => x.value)) / tot; if (sh >= 0.5 || g[0].value / tot >= Math.max(0.35, 2 / g.length)) conc.push({ c, m, g, k, sh, tot }); }
    conc.sort((a, b) => b.sh - a.sh).slice(0, 2).forEach(x => add("Concentração", 35 + x.sh * 45, `${x.k === 1 ? q(x.g[0].label) : `${x.k} de ${x.g.length} em ${x.c.name}`} ${x.k === 1 ? "responde" : "respondem"} por ${pct(x.sh)} de ${x.m.name}`, `O maior, ${q(x.g[0].label)}, soma ${short(x.g[0].value)} de ${short(x.tot)}. Perder um desses pesa mais do que ganhar vários dos pequenos.`, `Soma de ${q(x.m.name)} por ${q(x.c.name)}, índice de Gini ${num(S.gini(x.g.map(i => i.value)))}.`, "Acompanhe esses de perto e meça o risco de depender deles.", { title: `Concentração de ${x.m.name} por ${x.c.name}`, sub: "Barras: participação. Linha: acumulado", spec: { type: "pareto", items: x.g.slice(0, 25) } }, undefined, { tipo: "concentracao", colunas: [x.m.name, x.c.name], n: x.g.length, q: null, efeito: x.sh, grupos: x.g.slice(0, 25).map(g => ({ nome: g.label, soma: g.value })), valores: { total: x.tot, quantos: x.k, participacao: x.sh, maior: x.g[0].value / x.tot } }));
    /* tempo */
    const trends = [], seasons = [], dts = A.dates(t).filter(c => !c.ref).sort((a, b) => b.unique - a.unique);
    A.drivers(t, derived).slice(0, 1).forEach(x => { const c = A.driverCard(x); add("Tempo", 52 + Math.min(1, (x.share - x.base) * 1.5) * 34, c.title, c.text, c.how, c.act, c.chart, { kind: "win", num: x.m.name, cat: x.c.name, date: x.w.d.name, p: x.w.p, L: x.w.L }, { tipo: "mudanca", colunas: [x.m.name, x.c.name], n: x.na + x.nb, q: null, efeito: x.a ? x.b / x.a - 1 : null, grupos: x.items.map(i => ({ nome: i.label, antes: i.a, depois: i.b, mudanca: i.value })), valores: { antes: x.a, depois: x.b, data: x.w.d.name, periodo: x.w.p, janela: x.w.L, puxou: x.top.label, parte: x.share } }); });
    for (const d of dts.filter((c, i) => !dts.slice(0, i).some(o => A.sameMonth(t, o, c))).slice(0, 2)) { const p = D.bestPeriod(d), ms = [null, ...A.nums(t).filter(c => !c.ref && !derived.has(c.name)).slice(0, 5)]; for (const m of ms) { const s = D.series(t, d.name, m && m.name, m ? m.agg : "count", p); if (!s) continue; const y = s.partial ? s.values.slice(0, -1) : s.values, at = s.at.slice(0, y.length), nm = m ? `${m.name} (${D.AGGS[s.how].toLowerCase()})` : "Quantidade de registros"; if (y.length < 8 || s.gaps > y.length * 0.3) continue; const L = s.labels.slice(0, y.length), per = D.PERIODS[p].toLowerCase(), sea = D.SEASON[p], dec = S.decompose(y, sea), adj = dec ? y.map((v, i) => v - dec.seasonal[i % sea]) : y, tr = S.trend(adj), md = S.mean(y), chg = tr && tr.intercept > 0 ? tr.slope * (y.length - 1) / tr.intercept : null;
      if (tr && tr.p < 0.01 && chg !== null && Math.abs(chg) >= 0.1) trends.push([nm, "Tempo", 42 + Math.min(1, Math.abs(chg)) * 38, `${nm} ${chg > 0 ? "subiu" : "caiu"} cerca de ${pct(Math.abs(chg))} no período`, `De ${L[0]} a ${L[L.length - 1]}, o movimento é constante, não um pulo isolado.${dec ? " A conta já desconta a variação sazonal." : ""} O ritmo por ${per} está ao lado do gráfico.`, `Teste de Mann-Kendall com inclinação de Sen, ${A.pLabel(tr.p)}, ${y.length} períodos.${s.partial ? " O último período está incompleto e ficou de fora." : ""}`, "Veja a projeção em Previsões.", { title: `${nm} por ${per}`, sub: "Linha tracejada: tendência", spec: { type: "line", labels: L, series: [{ name: nm, values: y }, { name: "Tendência", values: y.map((_, i) => tr.intercept + tr.slope * i), color: "var(--ink2)", dash: true }] }, stats: [[`Ritmo por ${per}`, (tr.slope > 0 ? "+" : "\u2212") + num(Math.abs(tr.slope), 1)], ["Variação no período", pct(chg)], ["Períodos", num(y.length)], ["Significância", A.pLabel(tr.p)]] }, { kind: "line", num: m ? m.name : "", agg: m ? s.how : "count", date: d.name, period: p }, { tipo: "tendencia", colunas: [m ? m.name : null, d.name], n: y.length, q: tr.p, efeito: chg, valores: { inclinacao: tr.slope, periodo: p, agg: m ? s.how : "count", primeiro: at[0], ultimo: at[at.length - 1] } }]);
      if (dec && dec.strength >= 0.5 && md > 0 && (Math.max(...dec.seasonal) - Math.min(...dec.seasonal)) / md >= 0.1) { const wt = m && s.how === "sum" ? 1 : 0, o = dec.seasonal.map((v, i) => ({ v, n: A.seasonName(at[i], p), at: at[i] })), by = [...o].sort((a, b) => b.v - a.v), ord = p === "month" || p === "quarter" ? [...o].sort((a, b) => new Date(a.at).getUTCMonth() - new Date(b.at).getUTCMonth()) : p === "day" ? [...o].sort((a, b) => (new Date(a.at).getUTCDay() + 6) % 7 - (new Date(b.at).getUTCDay() + 6) % 7) : o; seasons.push([nm, "Tempo", 48 + dec.strength * 34 + wt * 3, `${nm} tem época certa: pico em ${by[0].n}`, `${by[0].n[0].toUpperCase() + by[0].n.slice(1)} fica ${pct(by[0].v / md)} acima da média e ${by[by.length - 1].n} fica ${pct(-by[by.length - 1].v / md)} abaixo, ciclo após ciclo.`, `Decomposição sazonal em ${num(y.length / sea, 1)} ciclos; a época responde por ${pct(dec.strength)} da variação em torno da tendência.`, `Compare ${per} com o mesmo ${per} do ciclo anterior, não com o imediatamente anterior.`, sea <= 12 ? { title: `Efeito da época em ${nm}`, sub: `Diferença em relação à média, por ${per}`, spec: { type: "bar", items: ord.map(x => ({ label: x.n, value: x.v })) } } : null, undefined, { tipo: "epoca", colunas: [m ? m.name : null, d.name], n: y.length, q: null, efeito: dec.strength, grupos: by.map(x => ({ nome: x.n, mudanca: x.v })), valores: { periodo: p, media: md, agg: m ? s.how : "count", ciclos: y.length / sea, pico: by[0].n, vale: by[by.length - 1].n, acima: by[0].v / md, abaixo: -by[by.length - 1].v / md } }]); } } }
    const merge = (a, k) => a.sort((x, y) => y[2] - x[2]).slice(0, k).forEach((x, i) => { const rest = i === 0 && k === 1 ? a.slice(1).map(z => z[0]) : []; add(x[1], x[2], x[3], x[4] + (rest.length ? ` O mesmo padrão aparece em ${list(rest)}.` : ""), x[5], x[6], x[7], x[8], x[9]); }); merge(trends.filter(x => / subiu /.test(x[3])), 1); merge(trends.filter(x => / caiu /.test(x[3])), 1); merge(seasons, 1);
    /* anomalias */
    const an = A.anomalies(t); if (an.rows.length) { const top = an.rows[0], few = an.rows.length <= Math.max(3, t.n * 0.03), c = an.per.sort((a, b) => a.share - b.share)[0]; let chart = null; if (c) { const col = D.col(t, c.col), u = A.unitValues(col), bad = new Set(an.rows.map(r => r.i)); chart = { title: `Valores fora do padrão em ${c.col}`, sub: "Destacados em vermelho", spec: { type: "scatter", points: u.v.map((v, i) => ({ x: i + 1, y: v, hl: bad.has(u.idx[i]), label: lab ? lab.values[u.idx[i]] : "" })).sort((a, b) => a.hl - b.hl), hlOnly: true, xLabel: "ordem no arquivo", yLabel: c.col } }; if (chart.spec.points.length > 1500) chart.spec.points = [...chart.spec.points.filter(p => !p.hl).filter((_, i, a) => i % Math.ceil(a.length / 1200) === 0), ...chart.spec.points.filter(p => p.hl).slice(-300)]; } add("Anomalia", few ? 66 : 44, an.rows.length === 1 ? `1 registro foge do padrão: ${top.label}` : `${num(an.rows.length)} registros fogem do padrão`, `O mais distante é ${q(top.label)}: ${top.why[0]}.${few ? "" : " São muitos para serem todos erros: pode haver um grupo com comportamento próprio."}`, "Desvio robusto (mediana e MAD) por coluna e distância de Mahalanobis para combinações.", "Confira se é erro de digitação ou caso especial. A lista completa está em Análises, Anomalias.", chart, undefined, { tipo: "anomalia", colunas: an.per.map(p => p.col), n: an.rows.length, q: null, efeito: an.rows.length / t.n, valores: { linhas: an.rows.slice(0, 50).map(r => ({ i: r.i, rotulo: r.label, motivos: r.why })), rotulo: an.labelName } }); }
    /* forma da distribuição */
    const mixed = new Set((Me ? Me.longFormat(t) : []).flatMap(l => l.cols.map(c => c.col)));
    A.nums(t).filter(c => !derived.has(c.name) && !mixed.has(c.name)).map(c => { const v = A.unitValues(c).v; return { c, v, d: S.describe(v) }; }).filter(x => x.d && x.d.n >= 20 && x.d.min >= 0 && x.d.median > 0 && x.d.mean / x.d.median >= 1.3).sort((a, b) => b.d.mean / b.d.median - a.d.mean / a.d.median).slice(0, 2).forEach(({ c, v, d }) => add("Distribuição", 34 + Math.min(20, (d.mean / d.median - 1) * 20), `A média de ${c.name} engana`, `Metade das linhas fica bem abaixo da média: poucos valores altos puxam a conta para cima. Média, mediana e assimetria estão ao lado do gráfico.`, `Assimetria ${num(d.skew)}, ${num(d.n)} valores.`, "Para falar do caso típico, use a mediana.", { title: `Distribuição de ${c.name}`, sub: "Quantas linhas em cada faixa", spec: A.histSpec(v, c.name), stats: [["Média", num(d.mean)], ["Mediana", num(d.median)], ["Desvio", num(d.sd)], ["Assimetria", num(d.skew)], ["Valores", num(d.n)]] }, { kind: "hist", num: c.name }, { tipo: "distribuicao", colunas: [c.name], n: d.n, q: null, efeito: d.mean / d.median, valores: { media: d.mean, mediana: d.median, assimetria: d.skew } }));
    /* categorias associadas */
    const cc = A.cats(t, 15).filter(c => c.role === "categorical"), as = []; for (let i = 0; i < cc.length; i++) for (let j = i + 1; j < cc.length; j++) { const p = A.pair(t, cc[i], cc[j]), r = S.cramer(p.x, p.y); if (r) as.push({ a: cc[i], b: cc[j], P: p, ...r }); } const fq = S.fdr(as.map(x => x.p)); as.map((x, i) => ({ ...x, q: fq[i] })).filter(x => x.q < 0.01 && x.v >= 0.25 && x.v < 0.98 && x.n >= 5 * x.r * x.c / 2).sort((a, b) => b.v - a.v).slice(0, 2).forEach(x => { const rows = [...new Set(x.P.x)], cols = [...new Set(x.P.y)], M = rows.map(r => { const tot = x.P.x.filter(v => v === r).length; return cols.map(c => x.P.x.reduce((s, v, i) => s + (v === r && x.P.y[i] === c), 0) / tot); }); add("Grupos", 34 + x.v * 40, `${x.a.name} e ${x.b.name} não são independentes`, `A mistura de ${q(x.b.name)} muda conforme ${q(x.a.name)}. Comparar um sem considerar o outro pode levar à conclusão errada.`, `V de Cramér corrigido ${num(x.v)}, qui-quadrado ${A.pLabel(x.q)}, ${num(x.n)} observações.${un(x.P.unit)}`, "Cruze as duas em Explorar.", { title: `Composição de ${x.b.name} em cada ${x.a.name}`, sub: "Percentual dentro da linha", spec: { type: "heat", mode: "seq", rows, cols, values: M, fmt: v => pct(v) } }, { kind: "cross", cat: x.a.name, split: x.b.name }, { tipo: "categorias", colunas: [x.a.name, x.b.name], n: x.n, q: x.q, efeito: x.v, valores: { unidade: x.P.unit } }); });
    /* formato longo: cada linha mede uma coisa diferente */
    (Me ? Me.longFormat(t) : []).slice(0, 1).forEach(l => { const b = l.cols.sort((x, y) => y.k - x.k)[0], cs = l.cols.map(x => x.col); add("Estrutura", 74, `As linhas de ${l.cat} medem coisas de tamanhos muito diferentes`, `A mediana de ${q(b.col)} vai de ${num(b.lo)} a ${num(b.hi)} conforme ${q(l.cat)}, ${num(b.k, 0)} vezes maior. Somar ${list(cs)} juntando ${l.cat} diferentes mistura unidades, e o total resultante não mede nada.`, `Comparação das medianas de ${list(cs)} entre os ${D.col(t, l.cat).unique} valores de ${q(l.cat)}.`, `Filtre um ${l.cat} por vez, ou use uma medida de proporção (em Medidas) que não dependa da escala.`, { title: `${b.col} típico em cada ${l.cat}`, sub: "Mediana de cada grupo, para comparar as escalas", spec: { type: "bar", items: [...D.groupIdx(t, l.cat, b.col)].map(([k, idx]) => ({ label: k, value: S.median(idx.map(i => D.col(t, b.col).values[i])) })).sort((x, y) => y.value - x.value).slice(0, 14) } }, undefined, { tipo: "formato_longo", colunas: [l.cat, ...cs], n: t.n, q: null, efeito: b.k, valores: { menor: b.lo, maior: b.hi } }); });
    /* vazios com regra */
    t.cols.filter(c => c.use && c.missing > 0.15 && c.filled > 4).slice(0, 8).forEach(c => { const w = A.missingCause(t, c); if (w) add("Estrutura", 40, `${c.name} só existe quando ${w.cat} é ${w.filled.length > 2 ? `um de ${w.filled.length} valores` : list(w.filled)}`, `Os ${pct(c.missing)} vazios seguem ${q(w.cat)}: não é falha de preenchimento. A média de ${q(c.name)} vale só para ${list(w.filled)}.`, `Regra conferida em ${num(t.n)} linhas, com pelo menos 98,5% de acerto.`, "Não preencha esses vazios com zero.", undefined, undefined, { tipo: "vazio_com_regra", colunas: [c.name, w.cat], n: t.n, q: null, efeito: c.missing, valores: { so: w.filled } }); });
    const cnt = {}; return F.sort((a, b) => b.score - a.score).filter(f => (cnt[f.cat] = (cnt[f.cat] || 0) + 1) <= 4).slice(0, 16);
  };
  if (node) module.exports = A; else root.Insights = A;
})(typeof window !== "undefined" ? window : globalThis);
