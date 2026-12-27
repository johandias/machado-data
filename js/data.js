"use strict";
/* =========================================================================
   Machado: dados
   Leitura de valores, detecção de colunas, relacionamento entre tabelas e
   montagem do conjunto que as análises consomem. Sem tela aqui.
   ========================================================================= */
(function (root) {
  const D = {};
  const isNull = v => v === null || v === undefined || (typeof v === "string" && (v.trim() === "" || /^(null|n\/a|#n\/d|#n\/a|nan|-)$/i.test(v.trim())));
  D.isNull = isNull;
  const strip = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const norm = s => strip(s).trim().toLowerCase();
  /** "dataAdmissao", "DATA_ADMISSÃO" e "data admissao" viram [data, admissao]. */
  const tokens = s => strip(String(s).replace(/([a-zà-ú])([A-ZÀ-Ú])/g, "$1 $2")).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  D.tokens = tokens;

  D.ROLES = { numeric: "Número", categorical: "Categoria", name: "Nome", date: "Data", key: "Código", text: "Texto livre", ignore: "Ignorar" };
  const T_KEY = new Set("id pk fk codigo cod code matricula matric cpf cnpj rg chave key sku uuid".split(" "));
  const T_KEY1 = new Set("protocolo documento registro pedido nf contrato".split(" ")); // só contam no início: "pedido" é código, "valor_pedido" não
  const isKeyName = tk => { const t = /^(numero|nro|nr)$/.test(tk[0]) ? tk.slice(1) : tk; return tk.some(x => T_KEY.has(x)) || (T_KEY1.has(t[0]) && (t.length === 1 || t.length < tk.length)); };
  const T_NAME = new Set("nome name funcionario colaborador cliente fornecedor aluno usuario user vendedor supervisor gestor responsavel razao titulo descricao produto".split(" "));
  const T_DATE = new Set("data date dt dia mes ano nascimento admissao demissao vencimento competencia periodo".split(" "));
  const T_AVG = new Set("media avaliacao nota taxa pct perc percentual indice score preco idade temperatura margem desconto satisfacao nps prazo unitario ticket salario peso altura".split(" "));
  // Razão, porcentagem e índice não se somam: somar "atingimento" de dois meses não dá o atingimento do bimestre.
  const T_RATIO = new Set("pct perc percent percentual percentagem taxa indice index razao ratio atingimento aderencia adesao conversao eficiencia ocupacao absenteismo turnover share participacao proporcao media".split(" "));

  /* ---------- Números e datas ---------- */
  /** Decide a convenção decimal olhando a coluna inteira: "1.234" sozinho é ambíguo, a coluna quase nunca é. */
  D.numberFormat = function (values, hintBR) {
    let br = false, us = false, dots = 0, dotThousand = 0, commas = 0, commaThousand = 0;
    for (const v of values) {
      if (typeof v !== "string") continue;
      const s = v.replace(/[^\d.,]/g, ""), d = s.includes("."), c = s.includes(",");
      if (/R\$/.test(v)) br = true;
      if (d && c) { if (s.lastIndexOf(",") > s.lastIndexOf(".")) br = true; else us = true; }
      else if (d) { dots++; if (/^\d{1,3}(\.\d{3})+$/.test(s)) { dotThousand++; if (/\..*\./.test(s)) br = true; } else us = true; }
      else if (c) { commas++; if (/^\d{1,3}(,\d{3})+$/.test(s)) { commaThousand++; if (/,.*,/.test(s)) us = true; } else br = true; }
    }
    if (br && !us) return "br"; if (us && !br) return "us";
    if (dots && dotThousand === dots && hintBR) return "br";
    if (commas) return commaThousand === commas && !hintBR ? "us" : "br";
    return "us";
  };
  D.toNumber = function (v, fmt) {
    if (typeof v === "number") return isFinite(v) ? v : null;
    if (typeof v === "boolean") return v ? 1 : 0;
    if (isNull(v) || v instanceof Date) return null;
    let s = String(v).trim().replace(/\u2212/g, "-"), neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    s = s.replace(/^(R\$|US\$|\$|€|£)|(R\$|€|%)$/gi, "").replace(/^-\s*(R\$|US\$|\$|€)/, "-").replace(/[\s\u00a0]/g, "");
    if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
    if (!/^[+-]?[\d.,]+(e[+-]?\d+)?$/i.test(s)) return null;
    const f = fmt || D.numberFormat([v]);
    if (f === "br") { if (/,.*,/.test(s)) return null; s = s.replace(/\./g, "").replace(",", "."); } else s = s.replace(/,/g, "");
    if (s === "" || s === ".") return null;
    const n = Number(s); return isFinite(n) ? (neg ? -n : n) : null;
  };
  const MES = { jan: 1, fev: 2, feb: 2, mar: 3, abr: 4, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, ago: 8, aug: 8, set: 9, sep: 9, out: 10, oct: 10, nov: 11, dez: 12, dec: 12 };
  const mk = (y, m, d, H = 0, M = 0, s = 0) => { if (y < 100) y += y < 50 ? 2000 : 1900; if (y < 1800 || y > 2200) return null; const t = new Date(Date.UTC(y, m - 1, d, H, M, s)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.getTime() : null; };
  D.dateFormat = values => { let mdy = 0, dmy = 0; for (const v of values) { const m = typeof v === "string" && v.trim().match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.]\d{2,4}/); if (m) { if (+m[2] > 12) mdy++; if (+m[1] > 12) dmy++; } } return mdy > 0 && dmy === 0 ? "mdy" : "dmy"; };
  /** Data em milissegundos UTC (sem horário de verão no caminho); null quando a data não existe. */
  D.toDate = function (v, order = "dmy", numeric = false) {
    if (v instanceof Date) { const t = v.getTime(); if (isNaN(t)) return null; const d = new Date(t + 60000); return mk(d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()); }
    if (typeof v === "number") { if (!numeric) return null; if (Number.isInteger(v) && v >= 1900 && v <= 2100) return mk(v, 1, 1); if (v > 20000 && v < 80000) return Math.round((v - 25569) * 86400) * 1000; if (v >= 190001 && v <= 210012 && Number.isInteger(v)) return mk(Math.floor(v / 100), v % 100, 1); return null; }
    if (isNull(v)) return null;
    const s = String(v).trim(); let m;
    if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/))) return mk(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    if ((m = s.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?(?!\d)/))) { const a = +m[1], b = +m[2], t = [+(m[4] || 0), +(m[5] || 0), +(m[6] || 0)]; return order === "mdy" ? mk(+m[3], a, b, ...t) : mk(+m[3], b, a, ...t); }
    if ((m = s.match(/^(\d{4})[-/](\d{1,2})$/))) return mk(+m[1], +m[2], 1);
    if ((m = s.match(/^(\d{1,2})\/(\d{4})$/))) return mk(+m[2], +m[1], 1);
    if ((m = strip(s).toLowerCase().match(/^([a-z]{3})[a-z]*[\s/.\-]+(?:de )?(\d{4}|\d{2})$/)) && MES[m[1]]) return mk(+m[2], MES[m[1]], 1);
    if (numeric && /^(19|20)\d{2}$/.test(s)) return mk(+s, 1, 1);
    if (numeric && /^(19|20)\d{4}$/.test(s)) return mk(+s.slice(0, 4), +s.slice(4), 1);
    return null;
  };
  D.fmtDate = ms => (ms === null ? "" : new Date(ms).toISOString().slice(0, 10).split("-").reverse().join("/"));

  /* ---------- Colunas ---------- */
  function detectColumn(name, raw, hintBR) {
    const nn = raw.filter(v => !isNull(v)), n = nn.length, tk = tokens(name), has = set => tk.some(t => set.has(t));
    const fmt = D.numberFormat(nn, hintBR), order = D.dateFormat(nn), step = Math.max(1, Math.floor(n / 5000)); let nu = 0, da = 0, dn = 0, bo = 0, int = 0, lead = 0, m = 0, len = 0, sign = 0;
    for (let i = 0; i < n; i += step) { const v = nn[i]; m++; const x = D.toNumber(v, fmt); if (typeof v === "string" && /%\s*$/.test(v)) sign++; if (typeof v === "boolean") bo++; else if (x !== null) { nu++; if (Number.isInteger(x)) int++; if (typeof v === "string" && /^0\d+$/.test(v.trim())) lead++; } if (D.toDate(v, order) !== null) da++; if (D.toDate(v, order, true) !== null) dn++; len += String(v).length; }
    const uniq = new Set(nn.map(v => (v instanceof Date ? v.getTime() : String(v).trim()))).size, ur = n ? uniq / n : 0, r = k => (m ? k / m : 0);
    let role;
    if (!n || uniq <= 1) role = "ignore";
    else if (r(da) > 0.85) role = "date";
    else if (has(T_DATE) && r(dn) > 0.9) role = "date";
    else if (r(bo) > 0.85) role = "categorical";
    else if (r(nu) > 0.9) {
      const codeLike = r(int) > 0.99 && (lead > 0 || isKeyName(tk));
      role = codeLike ? "key" : r(int) > 0.99 && uniq === 2 ? "categorical" : "numeric";
    }
    else if (isKeyName(tk) && ur > 0.5) role = "key";
    else if (r(len) > 60) role = "text";
    else if (ur > 0.5 && n > 12) role = has(T_NAME) ? "name" : ur > 0.9 ? (r(len) > 30 ? "text" : "name") : "text";
    else role = "categorical";
    return { role, fmt, order, percent: r(sign) > 0.8 || /%/.test(String(name)) };
  }
  function parseValues(raw, role, fmt, order) {
    if (role === "numeric") return raw.map(v => D.toNumber(v, fmt));
    if (role === "date") return raw.map(v => D.toDate(v, order, true));
    return raw.map(v => (isNull(v) ? null : v instanceof Date ? D.fmtDate(D.toDate(v)) : typeof v === "boolean" ? (v ? "Sim" : "Não") : String(v).trim()));
  }
  D.setRole = function (col, role) {
    col.role = role; col.values = parseValues(col.raw, role, col.fmt, col.order); col.kind = role === "numeric" ? "num" : role === "date" ? "date" : "cat";
    col.use = role !== "ignore" && role !== "text"; const nn = col.values.filter(v => v !== null), given = col.raw.filter(v => !isNull(v)).length;
    col.filled = nn.length; col.missing = col.values.length ? 1 - nn.length / col.values.length : 1; col.unique = new Set(nn).size; col.invalid = given - nn.length; // havia valor, mas não coube no tipo
    const tk = tokens(col.name);
    col.ratio = role === "numeric" && (col.percent || tk.some(t => T_RATIO.has(t)));
    col.agg = role === "numeric" && (col.ratio || tk.some(t => T_AVG.has(t))) ? "mean" : "sum";
    return col;
  };
  let seq = 0;
  D.makeColumn = (name, raw, hintBR) => { const d = detectColumn(name, raw, hintBR); return D.setRole({ name, raw, fmt: d.fmt, order: d.order, detected: d.role, percent: d.percent }, d.role); };
  /** Tabela em colunas: { id, name, n, cols: [{name, raw, values, role, kind, ...}] } */
  D.makeTable = function (name, headers, rows, hintBR) {
    const seen = new Map(), hs = headers.map((h, i) => { let s = isNull(h) ? `coluna_${i + 1}` : String(h).trim().replace(/\s+/g, " "); const c = (seen.get(s) || 0) + 1; seen.set(s, c); if (c > 1) { s = `${s}_${c}`; seen.set(s, 1); } return s; });
    const body = rows.filter(r => r.some(v => !isNull(v)));
    return D.annotate({ id: "t" + (++seq), name, n: body.length, cols: hs.map((h, j) => D.makeColumn(h, body.map(r => (r[j] === undefined ? null : r[j])), hintBR)) });
  };
  /**
   * Marca colunas que apenas repetem um atributo de outra (o salário da pessoa em cada venda dela).
   * col.ref diz a qual unidade cada linha pertence; os testes estatísticos contam unidades, não repetições.
   */
  D.annotate = function (t) {
    t.cols.forEach(c => { if (!c.joinRef) { delete c.ref; delete c.repeated; } });
    for (const k of t.cols.filter(c => (c.role === "key" || c.role === "name") && c.unique >= 3 && c.unique <= c.filled / 2)) {
      const id = new Map(), ref = new Int32Array(t.n); for (let i = 0; i < t.n; i++) { const v = k.values[i]; if (v === null) ref[i] = -1; else { if (!id.has(v)) id.set(v, id.size); ref[i] = id.get(v); } }
      for (const c of t.cols) { if (c === k || c.ref || c.role === "ignore" || c.unique < 2 || c.unique > id.size) continue; const seen = new Array(id.size); let ok = true; for (let i = 0; i < t.n && ok; i++) if (ref[i] >= 0) { if (seen[ref[i]] === undefined) seen[ref[i]] = c.values[i]; else ok = seen[ref[i]] === c.values[i]; } if (ok) { c.ref = ref; c.repeated = true; c.unit = k.name; if (c.kind === "num") c.agg = "mean"; } }
    }
    return t;
  };
  D.col = (t, name) => t.cols.find(c => c.name === name);

  /** Relatórios trazem título antes do cabeçalho: usa a primeira linha bem preenchida e textual. */
  D.fromMatrix = function (name, aoa, hintBR) {
    const cnt = r => (r || []).filter(v => !isNull(v)).length, w = Math.max(0, ...aoa.slice(0, 30).map(cnt)); if (!w) return null;
    let h = aoa.slice(0, 15).findIndex(r => cnt(r) >= Math.max(1, w * 0.7) && r.filter(v => typeof v === "string" && !isNull(v) && D.toNumber(v) === null).length >= cnt(r) * 0.5); if (h < 0) h = 0;
    const width = Math.max(...aoa.slice(h, h + 200).map(r => r.length)), head = Array.from({ length: width }, (_, j) => aoa[h][j]), t = D.makeTable(name, head, aoa.slice(h + 1), hintBR);
    t.cols = t.cols.filter(c => !(c.filled === 0 && /^coluna_\d+$/.test(c.name))); return t.n && t.cols.length ? t : null;
  };
  D.decode = function (buf) { try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1252").decode(buf); } }; // CSV exportado do Excel brasileiro
  D.parseFile = function (filename, buf, libs) {
    const ext = filename.split(".").pop().toLowerCase(), base = filename.replace(/\.[^.]+$/, "");
    if (["csv", "txt", "tsv"].includes(ext)) { const res = libs.Papa.parse(D.decode(buf).replace(/^\ufeff/, ""), { skipEmptyLines: "greedy" }); const t = D.fromMatrix(base, res.data, res.meta.delimiter === ";"); return t ? [t] : []; }
    if (ext === "json") {
      const j = JSON.parse(D.decode(buf)), one = (nm, a) => { if (Array.isArray(a[0])) return D.fromMatrix(nm, a); const ks = [...new Set(a.flatMap(o => Object.keys(o || {})))]; return D.makeTable(nm, ks, a.map(o => ks.map(k => { const v = o ? o[k] : null; return v && typeof v === "object" ? JSON.stringify(v) : v; }))); };
      if (Array.isArray(j)) return j.length ? [one(base, j)] : [];
      return Object.entries(j).filter(([, v]) => Array.isArray(v) && v.length && typeof v[0] === "object").map(([k, v]) => one(k, v));
    }
    if (["xlsx", "xls", "xlsm"].includes(ext)) { const wb = libs.XLSX.read(new Uint8Array(buf), { type: "array", cellDates: true }); return wb.SheetNames.map(s => D.fromMatrix(wb.SheetNames.length > 1 ? s : base, libs.XLSX.utils.sheet_to_json(wb.Sheets[s], { header: 1, defval: null, raw: true }))).filter(Boolean); }
    throw new Error(`o formato .${ext} não é suportado. Use .xlsx, .xls, .csv, .tsv ou .json`);
  };

  /* ---------- Relacionamentos ---------- */
  /** Normaliza a chave para "00123", 123, 123.0 e " 123 " casarem, e para acento e caixa não atrapalharem. */
  D.keyPart = function (col, i) {
    const v = col.values[i]; if (v === null) return null;
    if (col.kind === "date") return "d" + new Date(v).toISOString().slice(0, 10);
    if (col.kind === "num") return String(v);
    const s = norm(v).replace(/\s+/g, " "); return /^\d+([.,]0+)?$/.test(s) ? s.replace(/[.,]0+$/, "").replace(/^0+(?=\d)/, "") : s;
  };
  const rowKey = (cols, i) => { let k = ""; for (const c of cols) { const p = D.keyPart(c, i); if (p === null) return null; k += p + "\u0001"; } return k; }; // chave vazia nunca casa
  D.index = function (t, names) { const cols = names.map(n => D.col(t, n)), m = new Map(); let nulls = 0; for (let i = 0; i < t.n; i++) { const k = rowKey(cols, i); if (k === null) { nulls++; continue; } const a = m.get(k); if (a) a.push(i); else m.set(k, [i]); } return { map: m, nulls, unique: m.size + nulls === t.n || [...m.values()].every(a => a.length === 1) }; };
  /** Diagnóstico completo de uma ligação: cardinalidade, linhas órfãs e o tamanho que a junção teria. */
  D.inspect = function (a, b, pairs) {
    const A = D.index(a, pairs.map(p => p.a)), B = D.index(b, pairs.map(p => p.b)); let ma = 0, mb = 0, expand = 0; const oa = [], ob = [];
    for (const [k, r] of A.map) { const q = B.map.get(k); if (q) { ma += r.length; expand += r.length * q.length; } else if (oa.length < 5) oa.push(k.split("\u0001").slice(0, -1).join(" + ")); }
    for (const [k, r] of B.map) if (A.map.has(k)) mb += r.length; else if (ob.length < 5) ob.push(k.split("\u0001").slice(0, -1).join(" + "));
    return { card: `${A.unique ? "1" : "N"}:${B.unique ? "1" : "N"}`, uniqueA: A.unique, uniqueB: B.unique, matchA: ma, matchB: mb, orphansA: a.n - ma, orphansB: b.n - mb, nullsA: A.nulls, nullsB: B.nulls, exA: oa, exB: ob, expand };
  };
  const sing = t => t.replace(/oes$/, "ao").replace(/(r|z|s)es$/, "$1").replace(/s$/, ""), GEN = new Set("id cod codigo code nr nro numero num chave key fk pk de da do".split(" "));
  function nameSim(ta, ca, tb, cb) {
    if (norm(ca.name) === norm(cb.name)) return 1;
    const f = (c, t) => { const k = tokens(c.name).map(sing).filter(x => !GEN.has(x)); return k.length ? k : tokens(t.name).map(sing); }, x = new Set(f(ca, ta)), y = new Set(f(cb, tb)); let i = 0; for (const v of x) if (y.has(v)) i++;
    return i / (x.size + y.size - i);
  }
  /** Procura ligações entre todas as tabelas por nome e por conteúdo; junta mais colunas quando uma só não identifica a linha. */
  D.suggestRelations = function (tables) {
    const out = [], sets = new Map(), set = (t, c) => { const k = t.id + c.name; if (!sets.has(k)) { const s = new Set(); for (let i = 0; i < t.n && s.size < 50000; i++) { const p = D.keyPart(c, i); if (p !== null) s.add(p); } sets.set(k, s); } return sets.get(k); };
    const okCol = c => c.filled > 0 && c.unique > 1 && c.role !== "text" && c.role !== "ignore" && !(c.kind === "num" && c.values.some(v => v !== null && !Number.isInteger(v)));
    for (let i = 0; i < tables.length; i++) for (let j = i + 1; j < tables.length; j++) {
      const a = tables[i], b = tables[j], cand = [];
      for (const ca of a.cols.filter(okCol)) for (const cb of b.cols.filter(okCol)) {
        if ((ca.kind === "date") !== (cb.kind === "date")) continue;
        const sim = nameSim(a, ca, b, cb), measure = ca.kind === "num" || cb.kind === "num"; if (sim < 0.5 && (measure || ca.kind === "date")) continue;
        const sa = set(a, ca), sb = set(b, cb), [s, l] = sa.size < sb.size ? [sa, sb] : [sb, sa]; let hit = 0; for (const v of s) if (l.has(v)) hit++; const cont = hit / s.size;
        const digits = [...s].slice(0, 50).every(v => /^\d+$/.test(v)); if (cont < 0.3 || (sim < 0.5 && (cont < 0.8 || s.size < 4 || digits))) continue;
        const ua = ca.unique / ca.filled, ub = cb.unique / cb.filled; cand.push({ a: ca.name, b: cb.name, sim, cont, measure, uniq: Math.max(ua, ub), date: ca.kind === "date", score: 0.4 * cont + 0.35 * sim + 0.25 * Math.max(ua, ub) - (measure ? 0.3 : 0) - (ca.kind === "date" ? 0.2 : 0) });
      }
      if (!cand.length) continue; cand.sort((x, y) => y.score - x.score);
      const pairs = [{ a: cand[0].a, b: cand[0].b }]; let ins = D.inspect(a, b, pairs);
      for (const c of cand.slice(1)) { // chave composta: só enquanto nenhum dos lados for único
        if (ins.uniqueA || ins.uniqueB) break; if (c.sim < 0.99 || (c.measure && c.cont < 0.9) || pairs.some(p => p.a === c.a || p.b === c.b)) continue;
        const t = [...pairs, { a: c.a, b: c.b }], n = D.inspect(a, b, t); if (c.measure && !n.uniqueA && !n.uniqueB) continue; // número solto só entra na chave se completar a identificação da linha
        if (n.matchA && n.matchB && Math.max(n.matchA / a.n, n.matchB / b.n) >= 0.3) { pairs.push({ a: c.a, b: c.b }); ins = n; }
      }
      out.push({ id: `r${a.id}_${b.id}`, a: a.id, b: b.id, pairs, type: "left", many: "aggregate", on: ins.uniqueA || ins.uniqueB, auto: true, score: cand[0].score }); // muitos para muitos fica desligada até a pessoa confirmar
    }
    return out;
  };
  /** Tabela principal sugerida: a que consulta as outras sem que suas linhas sejam multiplicadas. */
  D.suggestBase = function (tables, rels) {
    const pts = new Map(tables.map(t => [t.id, 0])), T = id => tables.find(t => t.id === id);
    for (const r of rels.filter(x => x.on)) { const s = D.inspect(T(r.a), T(r.b), r.pairs); if (s.uniqueB) pts.set(r.a, pts.get(r.a) + 1); if (s.uniqueA) pts.set(r.b, pts.get(r.b) + 1); }
    const linked = tables.filter(t => rels.some(r => r.on && (r.a === t.id || r.b === t.id))); return [...(linked.length ? linked : tables)].sort((x, y) => pts.get(y.id) - pts.get(x.id) || y.n - x.n)[0];
  };
  const pickCol = (c, idx, name) => { const raw = new Array(idx.length), values = new Array(idx.length); for (let i = 0; i < idx.length; i++) { const k = idx[i]; raw[i] = k < 0 ? null : c.raw[k]; values[i] = k < 0 ? null : c.values[k]; } const o = { ...c, name, raw, values }; if (c.ref) o.ref = Int32Array.from(idx, k => (k < 0 ? -1 : c.ref[k])); return finish(o); };
  function finish(c) { const nn = c.values.filter(v => v !== null); c.filled = nn.length; c.missing = c.values.length ? 1 - nn.length / c.values.length : 1; c.unique = new Set(nn).size; return c; }
  /**
   * Monta a tabela combinada partindo da principal. Quando o outro lado tem várias linhas por chave,
   * o padrão é resumi-las antes de juntar: assim nenhum total da tabela principal é contado duas vezes.
   */
  D.buildModel = function (tables, rels, baseId) {
    const T = id => tables.find(t => t.id === id), base = T(baseId), log = [], done = new Set([baseId]), left = rels.filter(r => r.on && r.pairs.length && T(r.a) && T(r.b)), uniqueTo = r => D.index(done.has(r.a) ? T(r.b) : T(r.a), r.pairs.map(p => (done.has(r.a) ? p.b : p.a))).unique;
    let cur = { n: base.n, cols: base.cols.map(c => ({ ...c, from: base.id, src: c.name })) }; const names = new Set(cur.cols.map(c => c.name)); const uniqName = (n, t) => { let s = names.has(n) ? `${n} (${t.name})` : n, k = 2; while (names.has(s)) s = `${n} (${t.name} ${k++})`; names.add(s); return s; };
    for (let guard = 0; guard < 50; guard++) {
      const can = left.filter(r => done.has(r.a) !== done.has(r.b)); if (!can.length) break; const at = left.indexOf(can.find(uniqueTo) || can[0]); const r = left.splice(at, 1)[0];
      const fwd = done.has(r.a), here = fwd ? r.a : r.b, t = T(fwd ? r.b : r.a), hk = r.pairs.map(p => (fwd ? p.a : p.b)), tk = r.pairs.map(p => (fwd ? p.b : p.a)); done.add(t.id);
      const hc = hk.map(n => cur.cols.find(c => c.from === here && c.src === n)); if (hc.some(c => !c)) { log.push({ rel: r.id, table: t.name, skipped: "a coluna de ligação foi resumida em uma junção anterior" }); continue; }
      const ix = D.index(t, tk), before = cur.n, hit = i => { const k = rowKey(hc, i); return k === null ? undefined : ix.map.get(k); }, keep = []; let matched = 0;
      for (let i = 0; i < cur.n; i++) { const h = hit(i); if (h) matched++; if (r.type === "left" || (r.type === "inner" && h) || (r.type === "anti" && !h)) keep.push(i); }
      const others = t.cols.filter(c => !tk.includes(c.name) && c.role !== "ignore");
      if (r.type === "anti") { cur = { n: keep.length, cols: cur.cols.map(c => pickCol(c, keep, c.name)) }; log.push({ rel: r.id, table: t.name, mode: "anti", before, after: cur.n, matched }); continue; }
      if (ix.unique || r.many === "expand") {
        const li = [], ri = []; for (const i of keep) { const h = hit(i) || [-1]; for (const q of h) { li.push(i); ri.push(q); } if (li.length > 2e6) throw new Error(`a junção com "${t.name}" passaria de 2 milhões de linhas. Use "resumir" ou acrescente uma coluna à chave`); }
        // valor repetido em várias linhas (a meta da loja em cada venda) não pode ser somado: passa a usar média
        const dupL = new Set(li).size < li.length, used = ri.filter(q => q >= 0), dupR = new Set(used).size < used.length, rep = (c, dup, ref, unit) => { if (!dup) return c; const o = { ...c, repeated: true, joinRef: true }; if (!o.ref) { o.ref = Int32Array.from(ref); o.unit = unit; } if (o.kind === "num") o.agg = "mean"; return o; };
        cur = { n: li.length, cols: [...cur.cols.map(c => rep(pickCol(c, li, c.name), dupL, li, base.name)), ...others.map(c => ({ ...rep(pickCol(c, ri, uniqName(c.name, t)), dupR, ri, t.name), from: t.id, src: c.name }))] };
        log.push({ rel: r.id, table: t.name, mode: ix.unique ? "lookup" : "expand", before, after: cur.n, matched });
      } else {
        const hits = keep.map(hit), add = [], mk2 = (name, role, vals, agg) => { const c = finish({ name: uniqName(name, t), raw: vals, values: vals, role, detected: role, kind: role === "numeric" ? "num" : role === "date" ? "date" : "cat", use: true, invalid: 0, fmt: "us", order: "dmy", from: t.id + "*", src: name }); c.agg = agg || "sum"; if (c.unique <= 1) c.use = false; add.push(c); };
        mk2(`qtd de ${t.name}`, "numeric", hits.map(h => (h ? h.length : 0)));
        for (const c of others) {
          const g = f => hits.map(h => { if (!h) return null; const v = []; for (const i of h) if (c.values[i] !== null) v.push(c.values[i]); return v.length ? f(v) : null; });
          if (c.role === "numeric") { if (c.agg === "sum") mk2(`${c.name} (total)`, "numeric", g(v => v.reduce((x, y) => x + y, 0))); mk2(`${c.name} (média)`, "numeric", g(v => v.reduce((x, y) => x + y, 0) / v.length), "mean"); }
          else if (c.role === "date") mk2(`${c.name} (última)`, "date", g(v => v.reduce((x, y) => Math.max(x, y))));
          else if (c.role === "categorical") mk2(`${c.name} (mais comum)`, "categorical", g(v => { const m = new Map(); let b = v[0]; for (const x of v) { m.set(x, (m.get(x) || 0) + 1); if (m.get(x) > m.get(b)) b = x; } return b; }));
        }
        cur = { n: keep.length, cols: [...cur.cols.map(c => pickCol(c, keep, c.name)), ...add] }; log.push({ rel: r.id, table: t.name, mode: "aggregate", before, after: cur.n, matched });
      }
    }
    for (const r of rels.filter(x => x.on)) for (const p of r.pairs) for (const c of cur.cols) if (c.kind === "num" && ((c.from === r.a && c.src === p.a) || (c.from === r.b && c.src === p.b))) c.use = false; // número usado como chave identifica, não mede
    return { id: "model", name: "Tabelas relacionadas", n: cur.n, cols: cur.cols, log, base: base.name, joined: tables.filter(t => done.has(t.id)).map(t => t.name) };
  };
  D.OPS = { gte: "Maior ou igual a", lte: "Menor ou igual a", eq: "Igual a", ne: "Diferente de", entre: "Entre" };
  const OPSIG = { gte: "\u2265", lte: "\u2264", eq: "=", ne: "\u2260" };
  /** Um teste por filtro: lista de valores (categoria) ou comparação (número e data). O filtro antigo {col, value} continua valendo. */
  function filterTest(f) {
    if (Array.isArray(f.values)) { const s = new Set(f.values.map(v => (v === null ? "" : String(v)))); return v => s.has(v === null ? "" : String(v)); }
    if (f.op) {
      const a = +f.a, b = +f.b, lo = Math.min(a, b), hi = Math.max(a, b);
      if (f.op === "gte") return v => v !== null && v >= a;
      if (f.op === "lte") return v => v !== null && v <= a;
      if (f.op === "eq") return v => v !== null && v === a;
      if (f.op === "ne") return v => v !== null && v !== a;
      if (f.op === "entre") return v => v !== null && v >= lo && v <= hi;
    }
    return v => (f.value === "" ? v === null : v === f.value);
  }
  D.filterTest = filterTest;
  D.filter = function (t, filters) {
    const act = (filters || []).filter(f => D.col(t, f.col)); if (!act.length) return t; const cs = act.map(f => ({ v: D.col(t, f.col).values, ok: filterTest(f) })), idx = [];
    for (let i = 0; i < t.n; i++) { let keep = true; for (const c of cs) if (!c.ok(c.v[i])) { keep = false; break; } if (keep) idx.push(i); }
    return { ...t, n: idx.length, cols: t.cols.map(c => pickCol(c, idx, c.name)) };
  };
  /** Texto curto do filtro, para o chip e para o relatório. */
  D.filterLabel = function (t, f) {
    const c = D.col(t, f.col), fv = v => (c && c.kind === "date" ? D.fmtDate(+v) : (+v).toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
    if (Array.isArray(f.values)) { const sh = f.values.slice(0, 2).map(v => (v === "" ? "(vazio)" : v)).join(", "); return `${f.col}: ${f.values.length > 2 ? `${sh} +${f.values.length - 2}` : sh}`; }
    if (f.op === "entre") return `${f.col}: ${fv(f.a)} a ${fv(f.b)}`;
    if (f.op) return `${f.col} ${OPSIG[f.op]} ${fv(f.a)}`;
    return `${f.col}: ${f.value || "(vazio)"}`;
  };

  /** Uma linha por entidade (cliente, funcionário, produto): quantidade, totais e médias das demais colunas. */
  D.byEntity = function (t, keyName) {
    const k = D.col(t, keyName), g = new Map(); for (let i = 0; i < t.n; i++) { const v = k.values[i]; if (v === null) continue; const a = g.get(v); if (a) a.push(i); else g.set(v, [i]); }
    const ks = [...g.keys()], cols = [], add = (name, role, values, agg) => cols.push(finish({ name, raw: values, values, role, detected: role, kind: role === "numeric" ? "num" : "cat", use: true, invalid: 0, agg: agg || "sum" }));
    add(keyName, "name", ks); add("registros", "numeric", ks.map(v => g.get(v).length));
    for (const c of t.cols) { if (c === k || !c.use) continue; const get = v => g.get(v).map(i => c.values[i]).filter(x => x !== null); if (c.kind === "num") add(c.repeated ? c.name : c.agg === "sum" ? `${c.name} (total)` : `${c.name} (média)`, "numeric", ks.map(v => D.aggregate(get(v), c.repeated || c.agg !== "sum" ? "mean" : "sum")), c.agg); else if (c.role === "categorical" && c.ref) { const vs = ks.map(v => new Set(get(v))); if (vs.every(s => s.size <= 1)) add(c.name, "categorical", vs.map(s => (s.size ? [...s][0] : null))); } }
    return { id: "entity", name: keyName, n: ks.length, cols, entity: keyName };
  };

  /* ---------- Agregação ---------- */
  D.AGGS = { sum: "Soma", mean: "Média", median: "Mediana", count: "Contagem", min: "Mínimo", max: "Máximo" };
  D.aggregate = function (v, how) { if (how === "count") return v.length; if (!v.length) return null; if (how === "sum") return v.reduce((a, b) => a + b, 0); if (how === "mean") return v.reduce((a, b) => a + b, 0) / v.length; if (how === "median") { const s = Float64Array.from(v).sort(), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; } return v.reduce((a, b) => (how === "min" ? Math.min(a, b) : Math.max(a, b))); };
  /** Linhas de cada categoria. As medidas precisam das linhas, não dos valores, para refazer a conta por grupo. */
  D.groupIdx = function (t, cat, num) { const c = D.col(t, cat), m = num ? D.col(t, num) : null, g = new Map(); for (let i = 0; i < t.n; i++) { const k = c.values[i]; if (k === null || (m && m.values[i] === null)) continue; const a = g.get(k); if (a) a.push(i); else g.set(k, [i]); } return g; };
  D.groupValues = function (t, cat, num) { const c = D.col(t, cat), m = num ? D.col(t, num) : null, g = new Map(); for (let i = 0; i < t.n; i++) { const k = c.values[i], v = m ? m.values[i] : 1; if (k === null || v === null) continue; const a = g.get(k); if (a) a.push(v); else g.set(k, [v]); } return g; };
  D.PERIODS = { day: "Dia", week: "Semana", month: "Mês", quarter: "Trimestre", year: "Ano" };
  const DAY = 864e5, MN = "jan fev mar abr mai jun jul ago set out nov dez".split(" ");
  D.periodStart = function (ms, p) { const d = new Date(ms), y = d.getUTCFullYear(), m = d.getUTCMonth(); if (p === "day") return Date.UTC(y, m, d.getUTCDate()); if (p === "week") { const t = Date.UTC(y, m, d.getUTCDate()); return t - ((d.getUTCDay() + 6) % 7) * DAY; } return p === "month" ? Date.UTC(y, m, 1) : p === "quarter" ? Date.UTC(y, m - m % 3, 1) : Date.UTC(y, 0, 1); };
  D.nextPeriod = function (ms, p, k = 1) { const d = new Date(ms), y = d.getUTCFullYear(), m = d.getUTCMonth(); return p === "day" ? ms + k * DAY : p === "week" ? ms + 7 * k * DAY : p === "month" ? Date.UTC(y, m + k, 1) : p === "quarter" ? Date.UTC(y, m + 3 * k, 1) : Date.UTC(y + k, 0, 1); };
  D.periodLabel = function (ms, p) { const d = new Date(ms), y = d.getUTCFullYear(), m = d.getUTCMonth(); return p === "year" ? String(y) : p === "quarter" ? `T${Math.floor(m / 3) + 1}/${y}` : p === "month" ? `${MN[m]}/${String(y).slice(2)}` : D.fmtDate(ms).slice(0, 5) + "/" + String(y).slice(2); };
  D.SEASON = { day: 7, week: 52, month: 12, quarter: 4, year: 0 };
  D.bestPeriod = function (col) { const v = col.values.filter(x => x !== null); if (!v.length) return "month"; const u = p => new Set(v.map(x => D.periodStart(x, p))).size, span = (v.reduce((a, b) => Math.max(a, b)) - v.reduce((a, b) => Math.min(a, b))) / DAY; if (span <= 100 && u("day") >= 8) return "day"; if (span <= 400 && u("week") >= 16) return "week"; if (u("month") >= 8 && u("month") >= span / 30.4 * 0.5) return "month"; if (u("quarter") >= 8 && u("quarter") >= span / 91 * 0.7) return "quarter"; return u("year") >= 4 ? "year" : "month"; };
  /** Série regular: períodos sem registro entram (zero em soma/contagem, interpolação em média) e o último, se incompleto, é sinalizado. */
  D.series = function (t, dateCol, numCol, how, p, fn) {
    const d = D.col(t, dateCol), m = numCol ? D.col(t, numCol) : null, g = new Map(), h = fn ? "measure" : m ? how : "count";
    for (let i = 0; i < t.n; i++) { if (d.values[i] === null) continue; if (m && m.values[i] === null) continue; const k = D.periodStart(d.values[i], p); const a = g.get(k); if (a) a.push(i); else g.set(k, [i]); }
    if (!g.size) return null; const ks = [...g.keys()].sort((a, b) => a - b), at = [], val = [], cnt = []; let gaps = 0;
    const calc = idx => (fn ? fn(idx) : D.aggregate(idx.map(i => (m ? m.values[i] : 1)), h));
    for (let k = ks[0]; k <= ks[ks.length - 1] && at.length < 5000; k = D.nextPeriod(k, p)) { at.push(k); const v = g.get(k); if (!v) gaps++; cnt.push(v ? v.length : 0); val.push(v ? calc(v) : h === "sum" || h === "count" ? 0 : null); }
    for (let i = 0; i < val.length; i++) if (val[i] === null) { let j = i; while (val[j] === null) j++; const a = val[i - 1], b = val[j]; for (let q = i; q < j; q++) val[q] = a + (b - a) * (q - i + 1) / (j - i + 1); }
    let partial = false;
    if ((h === "sum" || h === "count") && p !== "day" && at.length > 3) { const frac = new Map(); for (let i = 0; i < t.n; i++) { const v = d.values[i]; if (v === null) continue; const k = D.periodStart(v, p), f = (v - k) / (D.nextPeriod(k, p) - k); frac.set(k, Math.max(frac.get(k) || 0, f)); } const fs = ks.slice(0, -1).map(k => frac.get(k)).sort((a, b) => a - b), md = fs[fs.length >> 1]; partial = md > 0.6 && frac.get(ks[ks.length - 1]) < md - 0.3; }
    return { at, labels: at.map(k => D.periodLabel(k, p)), values: val, counts: cnt, gaps, partial, period: p, how: h, rows: ks.map(k => g.get(k)) };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = D; else root.Data = D;
})(typeof window !== "undefined" ? window : globalThis);
