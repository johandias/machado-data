"use strict";
/* =========================================================================
   Machado: medidas
   Uma medida é uma conta feita DEPOIS de agrupar. "soma de Resultado dividida
   pela soma de Meta" vale 104% no total e outro número em cada departamento.
   Guardar essa razão em uma coluna e tirar a média dela dá resposta errada,
   porque cada linha pesaria o mesmo, independentemente do tamanho da meta.
   ========================================================================= */
(function (root) {
  const node = typeof module !== "undefined" && module.exports, D = node ? require("./data.js") : root.Data;
  const M = {}, norm = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  M.KINDS = { ratio: "Divisão (A ÷ B)", avgratio: "Média das divisões de cada linha", diff: "Diferença (A − B)", per: "Por unidade (A ÷ quantos K diferentes)", rate: "Proporção de linhas" };
  M.FMTS = { pct: "Porcentagem", num: "Número" };
  /** Agregações que fazem sentido dentro de uma medida. Contagem entra como "linhas". */
  M.AGGS = { sum: "Soma", mean: "Média", median: "Mediana", min: "Mínimo", max: "Máximo" };
  M.ROWS = "\u0000linhas"; // pseudo-coluna: a quantidade de linhas do grupo

  const label = (t, col, how) => (col === M.ROWS ? "quantidade de linhas" : `${M.AGGS[how].toLowerCase()} de ${col}`);
  const OPTXT = { gte: "maior ou igual a", lte: "menor ou igual a", eq: "igual a", ne: "diferente de" };
  /** Um lado da conta. mulA e mulB multiplicam linha a linha antes de somar: custo unitário × quantidade. */
  const side = (t, m, L) => { const col = L === "A" ? m.a : m.b, how = L === "A" ? m.aggA : m.aggB, mul = m["mul" + L]; return mul ? `soma de (${col} × ${mul})` : label(t, col, how); };
  /** Texto da conta, para a pessoa conferir o que a medida faz. */
  M.formula = function (t, m) {
    if (m.kind === "agg" && m.mulA) return side(t, m, "A");
    if (m.kind === "agg") return `${label(t, m.a, m.aggA)}${D.col(t, m.a) && D.col(t, m.a).ref ? `, cada unidade de ${D.col(t, m.a).unit} contada uma vez` : ""}`;
    if (m.kind === "distinct") return `quantos ${m.b} diferentes`;
    if (m.kind === "margem") return `(${side(t, m, "A")} − ${side(t, m, "B")}) ÷ ${side(t, m, "A")}`;
    if (m.kind === "rate" && m.op) return `linhas em que ${m.cat} é ${OPTXT[m.op]} ${m.value}, dividido pelas linhas com ${m.cat} preenchido`;
    if (m.kind === "rate") return `linhas em que ${m.cat} é ${m.value === null ? "vazio" : m.value}, dividido pelo total de linhas`;
    if (m.kind === "avgratio") return `média de (${m.a} ÷ ${m.b}) calculado em cada linha`;
    if (m.kind === "per") return `${label(t, m.a, m.aggA)} ÷ quantos ${m.b} diferentes`;
    return `${side(t, m, "A")} ${m.kind === "diff" ? "−" : "÷"} ${side(t, m, "B")}`;
  };
  M.valid = function (t, m) {
    const has = n => n === M.ROWS || !!D.col(t, n);
    if ((m.mulA && !has(m.mulA)) || (m.mulB && !has(m.mulB))) return false;
    if (m.kind === "agg") return has(m.a);
    if (m.kind === "distinct") return !!D.col(t, m.b);
    if (m.kind === "rate" && m.op) return !!D.col(t, m.cat);
    if (m.kind === "rate") { const c = D.col(t, m.cat); return !!c && c.values.includes(m.value); }
    if (m.kind === "avgratio") return !!D.col(t, m.a) && !!D.col(t, m.b);
    return has(m.a) && (m.kind === "per" ? !!D.col(t, m.b) : has(m.b));
  };
  M.get = (list, id) => list.find(m => m.id === id);

  /** Agrega uma coluna em um conjunto de linhas. Valor repetido por entidade conta uma vez só. */
  M.agg = function (t, name, idx, how, mul) {
    if (name === M.ROWS) return idx.length;
    const c = D.col(t, name); if (!c) return null;
    if (mul) { const k = D.col(t, mul); let s = 0, n = 0; if (!k) return null; for (const i of idx) { const x = c.values[i], y = k.values[i]; if (x !== null && y !== null) { s += x * y; n++; } } return n ? s : null; }
    const v = [], seen = c.ref ? new Set() : null;
    for (const i of idx) { const x = c.values[i]; if (x === null) continue; if (seen) { const u = c.ref[i]; if (u < 0 || seen.has(u)) continue; seen.add(u); } v.push(x); }
    return v.length ? D.aggregate(v, how) : null;
  };
  /** O número da medida para um conjunto de linhas. É isto que cada barra, ponto ou célula recebe. */
  M.value = function (t, m, idx) {
    if (m.kind === "agg") return M.agg(t, m.a, idx, m.aggA, m.mulA);
    if (m.kind === "distinct") { const k = D.col(t, m.b), u = new Set(); for (const i of idx) { const p = D.keyPart(k, i); if (p !== null) u.add(p); } return u.size; }
    if (m.kind === "rate" && m.op) { const c = D.col(t, m.cat), ok = D.filterTest({ op: m.op, a: m.value }); let hit = 0, tot = 0; for (const i of idx) { const v = c.values[i]; if (v === null) continue; tot++; if (ok(v)) hit++; } return tot ? hit / tot : null; }
    if (m.kind === "rate") { const c = D.col(t, m.cat); let hit = 0, tot = 0; for (const i of idx) { const v = c.values[i]; if (v === null && m.value !== null) continue; tot++; if (v === m.value) hit++; } return tot ? hit / tot : null; }
    if (m.kind === "avgratio") { const A = D.col(t, m.a), B = D.col(t, m.b), v = []; for (const i of idx) { const p = A.values[i], q = B.values[i]; if (p === null || q === null || q === 0) continue; v.push(p / q); } return v.length ? D.aggregate(v, "mean") : null; }
    if (m.kind === "per") { const a = M.agg(t, m.a, idx, m.aggA), k = D.col(t, m.b), u = new Set(); for (const i of idx) { const p = D.keyPart(k, i); if (p !== null) u.add(p); } return a === null || !u.size ? null : a / u.size; }
    const a = M.agg(t, m.a, idx, m.aggA, m.mulA), b = M.agg(t, m.b, idx, m.aggB, m.mulB);
    if (a === null || b === null) return null;
    if (m.kind === "margem") return a === 0 ? null : (a - b) / a;
    return m.kind === "diff" ? a - b : b === 0 ? null : a / b;
  };
  M.all = t => Array.from({ length: t.n }, (_, i) => i);
  M.total = (t, m) => M.value(t, m, M.all(t));

  /**
   * Tabela em formato longo: uma categoria diz o que cada linha mede, e as escalas não se comparam
   * (meta de faturamento 50.000 ao lado de meta de satisfação 90). Somar entre elas não significa nada.
   */
  M.longFormat = function (t) {
    const out = [];
    for (const c of t.cols.filter(x => x.use && x.kind === "cat" && x.unique >= 2 && x.unique <= 40 && x.unique < t.n)) {
      const bad = [];
      for (const n of t.cols.filter(x => x.use && x.role === "numeric" && !x.ratio && !x.repeated)) {
        const g = new Map();
        for (let i = 0; i < t.n; i++) { const k = c.values[i], v = n.values[i]; if (k === null || v === null || v <= 0) continue; const a = g.get(k); if (a) a.push(v); else g.set(k, [v]); }
        const ms = [...g.values()].filter(a => a.length >= 2).map(a => D.aggregate(a, "median"));
        if (ms.length < 2) continue; const hi = Math.max(...ms), lo = Math.min(...ms);
        if (hi / lo >= 50) bad.push({ col: n.name, hi, lo, k: hi / lo });
      }
      if (bad.length) out.push({ cat: c.name, cols: bad, k: Math.max(...bad.map(b => b.k)) });
    }
    return out.sort((a, b) => b.k - a.k);
  };
  M.mixes = (t, name) => M.longFormat(t).filter(l => l.cols.some(b => b.col === name));

  /* ---------- Sugestões ---------- */
  const RE = {
    goal: /^(meta|metas|objetivo|orcado|orcamento|previsto|planejado|target|budget)$/,
    real: /^(realizado|resultado|real|executado|efetivo|alcancado|atingido|realizacao)$/,
    cost: /^(custo|custos|despesa|despesas|gasto|gastos|cmv|cpv)$/,
    rev: /^(valor|receita|faturamento|venda|vendas|total|bruto|liquido|preco)$/,
    qty: /^(quantidade|qtd|qtde|volume|unidades|pecas|itens|pedidos)$/,
    good: /^(sim|s|true|1|ok|ativo|ativa|aprovado|aprovada|pago|paga|concluido|concluida|entregue|acima|acima da meta|sucesso|ganho|convertido)$/,
  };
  const hits = (c, re) => D.tokens(c.name).some(x => re.test(x)) || re.test(norm(c.name).replace(/[^a-z ]/g, "").trim());
  const nums = t => t.cols.filter(c => c.use && c.role === "numeric" && c.filled > 2);

  /**
   * Coluna que já guarda uma razão linha a linha (Atingimento = Resultado / Meta).
   * Achar isso importa: a média dessa coluna não é o atingimento do conjunto.
   */
  M.rowRatio = function (t, cap = 8) {
    const cs = nums(t).slice(0, cap), out = [];
    for (const c of cs) for (const a of cs) { if (a === c) continue; for (const b of cs) {
      if (b === c || b === a) continue; const f = [];
      for (let i = 0; i < t.n && f.length < 400; i++) { const x = c.values[i], p = a.values[i], q = b.values[i]; if (x === null || p === null || q === null || q === 0 || p === 0) continue; f.push(x / (p / q)); }
      if (f.length < 8) continue; const k = D.aggregate(f, "median");
      if (!isFinite(k) || k === 0 || f.filter(v => Math.abs(v / k - 1) < 0.005).length < f.length * 0.95) continue;
      if (a.ratio || b.ratio) continue; // dividir por uma razão reconstrói a coluna de origem; não é uma medida
      if (!c.ratio && !(Math.abs(k - 100) < 0.5)) continue; // só vale quando a coluna guardada é mesmo a razão, não um dos lados dela
      out.push({ col: c, a, b, k: Math.abs(k - 100) < 0.5 ? 100 : Math.abs(k - 1) < 0.005 ? 1 : k });
    } }
    return out;
  };
  let seq = 0;
  M.make = o => ({ id: "md" + ++seq, fmt: "num", aggA: "sum", aggB: "sum", ...o });
  const sig = m => [m.kind, m.a, m.aggA, m.b, m.aggB, m.cat, m.value, m.op, m.mulA, m.mulB].join("|");
  M.sig = sig;
  const uniqName = (t, n, taken) => { let s = D.col(t, n) || taken.has(n) ? `${n} (medida)` : n, k = 2; while (taken.has(s)) s = `${n} (medida ${k++})`; taken.add(s); return s; };

  /** Medidas que valem a pena nesta tabela, da mais para a menos evidente. */
  M.suggest = function (t, existing = []) {
    const N = nums(t), out = [], seen = new Set(existing.map(sig)), taken = new Set(existing.map(m => m.name));
    const put = (score, o) => { if (seen.has(sig(o))) return; seen.add(sig(o)); out.push({ score, ...o }); };
    const find = re => N.filter(c => hits(c, re)), one = re => find(re)[0];
    const goal = one(RE.goal), real = one(RE.real) || (goal && (one(RE.rev) || N.find(c => c !== goal && c.agg === "sum")));
    const long = goal && real ? (M.mixes(t, goal.name)[0] || M.mixes(t, real.name)[0]) : null;
    if (goal && real && real !== goal && long) put(104, { kind: "avgratio", a: real.name, b: goal.name, fmt: "pct", ref: 1, name: "Atingimento médio", why: `Cada ${long.cat} mede uma coisa de tamanho diferente, então somar ${goal.name} de todos misturaria unidades. Esta medida calcula o atingimento de cada linha e tira a média, dando o mesmo peso a cada ${long.cat}.` });
    if (goal && real && real !== goal) {
      put(100, { kind: "ratio", a: real.name, b: goal.name, fmt: "pct", ref: 1, name: long ? "Atingimento somado" : "Atingimento da meta", warn: long ? `Só use dentro de um mesmo ${long.cat}: somar ${goal.name} de ${long.cat} diferentes mistura unidades.` : "", why: long ? `Soma tudo antes de dividir, então quem tem meta maior pesa mais. Faz sentido filtrando um ${long.cat} por vez.` : `Divide o que foi feito pelo que foi combinado. Somando os dois antes de dividir, uma meta grande pesa mais que uma pequena, como deve ser.` });
      put(long ? 60 : 92, { kind: "diff", a: real.name, b: goal.name, fmt: "num", name: "Diferença para a meta", warn: long ? `Some apenas dentro de um mesmo ${long.cat}.` : "", why: "Mostra em quanto passou ou faltou, na unidade original. A porcentagem esconde o tamanho." });
    }
    // custo unitário vindo do cadastro: sem multiplicar pela quantidade, a "margem" descontaria uma unidade de cada produto e pronto
    const rev = one(RE.rev), cost = one(RE.cost), qt = one(RE.qty), unit = cost && (cost.repeated || D.tokens(cost.name).some(x => /^unit/.test(x))), mul = unit && qt && qt !== cost && !qt.repeated ? { mulB: qt.name } : {};
    if (rev && cost && rev !== cost && (!unit || mul.mulB)) {
      put(90, { kind: "diff", a: rev.name, b: cost.name, ...mul, fmt: "num", name: "Margem", why: mul.mulB ? `${rev.name} menos ${cost.name} vezes ${mul.mulB}, porque o custo da tabela é o de uma unidade.` : `${rev.name} menos ${cost.name}, somados dentro de cada grupo.` });
      put(88, { kind: "ratio", a: rev.name, b: cost.name, ...mul, fmt: "pct", name: "Margem em relação ao custo", why: "Quantas vezes a receita cobre o custo. Compara grupos de tamanhos diferentes." });
    }
    const qty = one(RE.qty);
    if (rev && qty) put(76, { kind: "ratio", a: rev.name, b: qty.name, fmt: "num", name: `${rev.name} por unidade`, why: `Preço médio de verdade: soma de ${rev.name} dividida pela soma de ${qty.name}, e não a média dos preços de cada linha.` });
    for (const c of t.cols) {
      if (!c.use || c.kind !== "cat" || c.unique !== 2) continue;
      const vals = [...new Set(c.values.filter(v => v !== null))], v = vals.find(x => RE.good.test(norm(x))) || vals[0];
      put(84, { kind: "rate", cat: c.name, value: v, fmt: "pct", name: `% ${v}`, why: `${c.name} só tem dois valores. A proporção de ${q(v)} resume o grupo em um número.` });
    }
    const key = t.cols.find(c => c.use && (c.role === "name" || c.role === "key") && c.unique >= 3 && c.unique < c.filled), big = N.find(c => c.agg === "sum" && !c.repeated);
    if (key && big) put(70, { kind: "per", a: big.name, aggA: "sum", b: key.name, fmt: "num", name: `${big.name} por ${key.name}`, why: `Divide pelo número de ${key.name} diferentes do grupo, não pelo número de linhas.` });
    for (const r of M.rowRatio(t).slice(0, 1)) {
      const nm = r.col.name;
      const mix = M.mixes(t, r.b.name)[0];
      put(96, { kind: mix ? "avgratio" : "ratio", a: r.a.name, b: r.b.name, fmt: r.k === 100 ? "pct" : "num", ref: r.k === 100 ? 1 : undefined, name: `${nm} do conjunto`, replaces: nm, why: `${q(nm)} já é ${r.a.name} dividido por ${r.b.name} em cada linha. ${mix ? `Como cada ${mix.cat} tem escala própria, a medida tira a média dessas divisões: é o mesmo número, mas recalculado a cada grupo do gráfico.` : "Somar essa coluna não significa nada e a média dela ignora o tamanho de cada linha; a medida refaz a divisão depois de agrupar."}` });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 6).map(o => M.make({ ...o, name: uniqName(t, o.name, taken) }));
  };
  const q = s => `“${s}”`;

  if (node) module.exports = M; else root.Measures = M;
})(typeof window !== "undefined" ? window : globalThis);
