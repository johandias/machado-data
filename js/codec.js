/**
 * Codificação para levar dados a uma IA sem levar os nomes.
 * Cada pacote tem um identificador sorteado e cada valor escondido recebe um código sorteado (K7QXM_3P9TF). O código não diz
 * de que coluna veio nem em que ordem apareceu, e só é reconhecido junto da chave do pacote que o criou.
 * Não é criptografia: é troca de nomes. Quem recebe ainda vê a estrutura, as repetições e o que saiu legível.
 * A criptografia de arquivos fica em cofre.js.
 */
(function (root, factory) {
  const req = typeof require === "function", D = root.Data || (req ? require("./data.js") : null), Dic = root.Dic || (req ? require("./dicionario.js") : null), Me = root.Measures || (req ? require("./measures.js") : null);
  const Cod = factory(root, D, Dic, Me);
  if (typeof module === "object" && module.exports) module.exports = Cod; else root.Cod = Cod;
})(typeof self !== "undefined" ? self : globalThis, function (root, D, Dic, Me) {
  const Cod = {};
  /* Sem vogais (não forma palavra) e sem 0, 1, I, L, O (não se confunde ao copiar). */
  const LETRAS = "BCDFGHJKMNPQRSTVWXYZ", ABC = LETRAS + "23456789", X = `[${ABC}]`;
  Cod.TOKEN = new RegExp(`(?:(?=[A-Z2-9]{0,4}[2-9])[${LETRAS}]${X}{4}_${X}{5,6}|ID_\\d+_\\d+)`, "g");
  const LEGADO = /^ID_\d+_\d+$/, NOVO = new RegExp(`^[${LETRAS}]${X}{4}_${X}{5,6}$`), BORDA = /[\p{L}\p{N}_]/u;
  Cod.MODOS = { original: "Valor original", reduzido: "Reduzido", codigo: "Código", fora: "Não enviar" };

  /* ---------- Sorteio ---------- */
  /** Inteiros sem viés vindos do gerador criptográfico. Os outros sorteios do Machado têm semente fixa; estes não podem ter. */
  function sorteador() {
    const C = root.crypto; if (!C || !C.getRandomValues) throw new Error("Este navegador não tem gerador de números aleatórios seguro, e sem ele os códigos seriam previsíveis.");
    const buf = new Uint32Array(2048); let p = buf.length;
    return max => { const teto = Math.floor(4294967296 / max) * max; for (;;) { if (p === buf.length) { C.getRandomValues(buf); p = 0; } const x = buf[p++]; if (x < teto) return x % max; } };
  }
  const palavra = (r, n) => { let s = ""; for (let i = 0; i < n; i++) s += ABC[r(ABC.length)]; return s; };
  const usados = new Set();
  /** Identificador que não existe em nenhum outro pacote da sessão nem em nenhum texto que vai sair legível. */
  function novoId(r, legivel) {
    for (let k = 0; k < 1000; k++) { const id = LETRAS[r(LETRAS.length)] + palavra(r, 4); if (!/\d/.test(id) || usados.has(id) || legivel.some(s => s.toUpperCase().includes(id))) continue; usados.add(id); return id; }
    throw new Error("Não foi possível criar um identificador livre para este pacote.");
  }

  /* ---------- Escolha de saída por coluna ---------- */
  const set = s => new Set(s.split(" "));
  const CONTATO = set("cpf cnpj rg cnh pis pasep nis ctps passaporte email mail telefone telefones tel fone celular whatsapp endereco logradouro rua ip senha password token cartao pix iban latitude longitude lat lng nascimento nasc birthdate birthday foto assinatura");
  const PESSOA = set("nome name cliente clientes funcionario funcionaria colaborador colaboradora empregado vendedor vendedora paciente aluno aluna pessoa responsavel gerente socio contato titular mae pai conjuge dependente usuario user login matricula candidato medico professor motorista supervisor");
  const SENSIVEL = set("diagnostico cid doenca religiao raca etnia partido sindicato deficiencia genero sexo orientacao");
  const RENDA = set("salario salary remuneracao renda ordenado holerite prolabore pensao patrimonio divida");
  const cpfOk = s => { const d = s.replace(/\D/g, ""); if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false; const dv = n => { let a = 0; for (let i = 0; i < n; i++) a += +d[i] * (n + 1 - i); return (a * 10) % 11 % 10; }; return dv(9) === +d[9] && dv(10) === +d[10]; };
  const pareceContato = s => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(s) || /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(s) || /^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(s) || /^(\+?55 ?)?\(?\d{2}\)? ?9?\d{4}-\d{4}$/.test(s) || (/^\d{11}$/.test(s) && cpfOk(s));
  /** Sugestão para uma coluna: { modo, tipo, porque }. Olha o nome e a cara dos valores; pode errar, por isso a tela mostra o motivo. */
  Cod.sugerir = function (c) {
    const tk = D.tokens(c.name), tem = s => tk.some(x => s.has(x)), r = (modo, tipo, porque) => ({ modo, tipo, porque });
    let v = 0, ok = 0; const cru = c.raw || c.values; for (let i = 0; i < cru.length && v < 200; i++) if (cru[i] !== null && cru[i] !== undefined && String(cru[i]).trim() !== "") { v++; if (pareceContato(String(cru[i]).trim())) ok++; }
    if (tem(CONTATO) || (v && ok / v >= 0.3)) return r("fora", "contato", "Parece documento, contato ou data de nascimento: aponta direto para a pessoa e não ajuda a análise.");
    if (tem(SENSIVEL)) return r(c.kind === "num" ? "fora" : "codigo", "sensivel", "Parece informação sensível sobre a pessoa.");
    if (c.kind === "num" && tem(RENDA)) return r("reduzido", "renda", "Parece salário ou renda: o valor exato identifica; o arredondado ainda serve para comparar.");
    if (c.role === "text") return r("fora", "texto", "Texto livre pode citar nomes e qualquer outra coisa.");
    if (c.kind === "cat" && (c.role === "name" || tem(PESSOA))) return r(c.use ? "codigo" : "fora", "pessoa", "Parece nome ou identificação de alguém.");
    if (!c.use) return r("fora", "", "Está fora das análises.");
    if (c.kind === "num") return r("original", "", "Número que a análise precisa medir.");
    if (c.kind === "date") return r("original", "", "Data que põe os fatos em ordem.");
    return r("codigo", "", "A IA agrupa e compara sem ler o conteúdo.");
  };
  Cod.modosDe = c => (c.kind === "cat" ? ["original", "codigo", "fora"] : ["original", "reduzido", "codigo", "fora"]);
  Cod.sugestao = t => Object.fromEntries(t.cols.map(c => [c.name, Cod.sugerir(c).modo]));
  /** O máximo de proteção que ainda deixa algo para analisar. */
  Cod.protegido = t => Object.fromEntries(t.cols.map(c => { const s = Cod.sugerir(c).modo; return [c.name, s === "fora" ? "fora" : c.kind === "cat" ? "codigo" : "reduzido"]; }));
  const modoDe = (c, modos) => { const m = modos[c.name]; return m && Cod.modosDe(c).includes(m) ? m : m === "reduzido" ? "codigo" : "fora"; };

  const mes = v => D.fmtDate(v).slice(3);
  const reduz = (c, v) => (c.kind === "date" ? mes(v) : v === 0 ? 0 : Number(v.toPrecision(2)));
  const legivel = (c, modo, v) => (modo === "reduzido" ? reduz(c, v) : c.kind === "date" ? D.fmtDate(v) : v);
  /** O valor escondido, escrito como a pessoa o reconhece. */
  const escrito = (v, tipo) => (v === null || v === undefined ? "" : tipo === "date" ? D.fmtDate(v) : typeof v === "number" ? v.toLocaleString("pt-BR", { maximumFractionDigits: 10, useGrouping: false }) : String(v));
  Cod.exemplo = function (c, modo) { const v = c.values.find(x => x !== null); return v === undefined || modo === "fora" ? "" : modo === "codigo" ? "código sorteado" : modo === "reduzido" ? escrito(reduz(c, v)) : escrito(v, c.kind); };

  /* ---------- Risco ---------- */
  /**
   * Quantas das linhas enviadas são únicas em toda a tabela só pela combinação do que sai legível.
   * Linha única é a que alguém reconhece se souber aqueles detalhes por outro caminho.
   */
  Cod.risco = function (t, modos, linhas) {
    const cs = t.cols.map(c => [c, modoDe(c, modos)]).filter(([, m]) => m === "original" || m === "reduzido"), n = t.n, idx = linhas || Array.from({ length: n }, (_, i) => i);
    const cod = cs.map(([c, m]) => { const M = new Map(), a = new Uint32Array(n); for (let i = 0; i < n; i++) { const v = c.values[i], k = v === null ? null : legivel(c, m, v); let x = M.get(k); if (x === undefined) M.set(k, (x = M.size)); a[i] = x; } return { a, k: M.size }; });
    const unicas = pula => {
      let g = new Float64Array(n), algum = false;
      for (let j = 0; j < cod.length; j++) { if (j === pula) continue; algum = true; const M = new Map(), { a, k } = cod[j], h = new Float64Array(n); for (let i = 0; i < n; i++) { const q = g[i] * k + a[i]; let x = M.get(q); if (x === undefined) M.set(q, (x = M.size)); h[i] = x; } g = h; }
      if (!algum) return n === 1 ? idx.length : 0;
      const q = new Uint32Array(n + 1); for (let i = 0; i < n; i++) q[g[i]]++; let u = 0; for (const i of idx) if (q[g[i]] === 1) u++; return u;
    };
    const out = { legiveis: cs.length, linhas: idx.length, unicas: unicas(-1), pesa: null };
    /* Qual coluna, se saísse do pacote, mais baixaria o número. Só vale a espera em tabelas que não travam a página. */
    if (out.unicas && cs.length > 1 && cs.length * cs.length * n < 2e7) { let m = out.unicas; cod.forEach((_, j) => { const u = unicas(j); if (u < m) { m = u; out.pesa = { coluna: cs[j][0].name, ficaria: u, modo: cs[j][1], kind: cs[j][0].kind }; } }); }
    return out;
  };

  /* ---------- Texto que acompanha os dados ---------- */
  const plano = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  /** Diz se um nome escrito pela pessoa (medida, tabela, coluna) cita algum valor que ela mandou esconder. */
  function vigia(t, modos) {
    const todos = new Set(), pessoas = new Set(), nada = set("de da do das dos e a o");
    for (const c of t.cols) {
      const m = modoDe(c, modos); if (m === "original" || (m === "reduzido" && c.kind === "date")) continue;
      const tipo = Cod.sugerir(c).tipo, gente = c.kind === "cat" && ["pessoa", "contato", "sensivel"].includes(tipo), vezes = new Map();
      for (const v of new Set(c.values)) { if (v === null) continue; const p = plano(c.kind === "date" ? D.fmtDate(v) : v); if (!p) continue; todos.add(p); if (gente) { pessoas.add(p); if (tipo === "pessoa") for (const w of new Set(p.split(" "))) if (w.length > 2 && !nada.has(w) && !PESSOA.has(w)) vezes.set(w, (vezes.get(w) || 0) + 1); } }
      /* "Loja 1", "Loja 2": palavra que está em quase todo valor é rótulo, não nome de alguém */
      for (const [w, q] of vezes) if (q <= Math.max(2, c.unique * 0.3)) { todos.add(w); pessoas.add(w); }
    }
    return (texto, soPessoas) => { const S = soPessoas ? pessoas : todos, w = plano(texto).split(" "); for (let i = 0; i < w.length; i++) { let s = ""; for (let j = i; j < w.length && j < i + 12; j++) { s += (s ? " " : "") + w[j]; if (S.has(s)) return true; } } return false; };
  }
  const SINAL = { gte: "maior ou igual a", lte: "menor ou igual a", eq: "igual a", ne: "diferente de" };

  /**
   * Monta o pacote inteiro. modos: { coluna: original | reduzido | codigo | fora }; coluna sem modo não sai.
   * op: { modos, limite, filtros, medidas, origem, base, tabelas, derivadas }. A entrada igual devolve o mesmo pacote, para que
   * copiar, baixar e enviar levem os mesmos códigos.
   */
  const feitos = new WeakMap();
  Cod.montar = function (t, op = {}) {
    const sig = JSON.stringify([t.cols.map(c => [c.name, modoDe(c, op.modos || {}), c.role, c.agg, c.use]), t.n, op.limite, op.filtros, op.medidas, op.origem, op.base, (op.tabelas || []).map(x => [x.id, x.name]), op.derivadas]);
    const ja = feitos.get(t); if (ja && ja.sig === sig && t.cols.every((c, i) => ja.v[i] === c.values)) return ja.p;
    const p = montar(t, op); feitos.set(t, { sig, v: t.cols.map(c => c.values), p }); return p;
  };
  function montar(t, op) {
    const modos = op.modos || {}, r = sorteador(), cita = vigia(t, modos), cs = t.cols.map(c => ({ c, modo: modoDe(c, modos), out: c.name })), vao = cs.filter(x => x.modo !== "fora");
    /* linhas: sorteadas quando não cabem todas, e sempre fora da ordem original, que também conta coisas (quem entrou primeiro, quem é o maior) */
    const k = Math.min(t.n, Math.max(1, op.limite || t.n)), idx = Uint32Array.from({ length: t.n }, (_, i) => i);
    for (let i = 0; i < k; i++) { const j = i + r(t.n - i), x = idx[i]; idx[i] = idx[j]; idx[j] = x; }
    const linhas = idx.subarray(0, k);

    const claros = [t.name || "", op.origem || "", op.base || "", ...t.cols.map(c => c.name), ...(op.medidas || []).map(m => m.name || ""), ...(op.tabelas || []).map(x => x.name)];
    for (const { c, modo } of vao) if (modo === "original" && c.kind === "cat") for (const v of new Set(c.values)) if (v !== null && /[_\-\u2010\u2011]/.test(v)) claros.push(v);
    const id = novoId(r, claros), rev = new Map(), porCol = new Map(), tam = cs.reduce((a, x) => a + (x.modo === "codigo" ? x.c.unique || 0 : 0), 0) > 100000 ? 6 : 5;
    rev.pacote = id;
    const novo = (col, value, kind) => { let tk; do tk = `${id}_${palavra(r, tam)}`; while (rev.has(tk)); rev.set(tk, { col, value, kind }); return tk; };
    const codigo = (c, v) => { let m = porCol.get(c.name); if (!m) porCol.set(c.name, (m = new Map())); let tk = m.get(v); if (tk === undefined) m.set(v, (tk = novo(c.name, v, c.kind))); return tk; };
    const solto = new Map(), porNome = (texto, tipo) => { const ch = tipo + "\u0000" + texto; if (!solto.has(ch)) solto.set(ch, novo(tipo, texto, "cat")); return solto.get(ch); };
    const nome = (texto, tipo) => (texto && cita(texto) ? porNome(texto, tipo) : texto);
    for (const x of cs) if (cita(x.c.name, true)) x.out = porNome(x.c.name, "(nome de coluna)");
    const achar = n => cs.find(x => x.c.name === n);

    const rows = Array.from(linhas, i => { const o = {}; for (const { c, modo, out } of vao) { const v = c.values[i]; o[out] = v === null ? null : modo === "codigo" ? codigo(c, v) : legivel(c, modo, v); } return o; });

    /* filtros e medidas: montados a partir da estrutura, nunca do texto da tela, que traria os valores escondidos */
    const dado = (x, v) => { const c = x.c, y = c.kind === "cat" ? (v === "" || v === null ? null : v) : +v; return y === null ? "(vazio)" : x.modo === "codigo" ? codigo(c, y) : escrito(legivel(c, x.modo, y)); };
    let fForaN = 0, mFora = 0;
    const filtros = (op.filtros || []).map(f => {
      const x = achar(f.col); if (!x || x.modo === "fora") { fForaN++; return null; }
      if (Array.isArray(f.values)) { const v = f.values.slice(0, 30).map(z => dado(x, z)); return `${x.out}: ${[...new Set(v)].join(", ")}${f.values.length > 30 ? ` e mais ${f.values.length - 30}` : ""}`; }
      if (f.op === "entre") return `${x.out} entre ${dado(x, Math.min(+f.a, +f.b))} e ${dado(x, Math.max(+f.a, +f.b))}`;
      if (f.op) return `${x.out} ${SINAL[f.op] || f.op} ${dado(x, f.a)}`;
      return `${x.out}: ${dado(x, f.value)}`;
    }).filter(Boolean);
    const falso = { ...t, cols: t.cols.map(c => { const u = c.unit && achar(c.unit); return u && u.modo === "fora" ? { ...c, unit: "outra coluna" } : u ? { ...c, unit: u.out } : c; }) };
    const medidas = (op.medidas || []).map(m => {
      const usa = [m.a, m.b, m.cat, m.mulA, m.mulB].filter(n => n && n !== Me.ROWS).map(achar); if (usa.some(x => !x || x.modo === "fora")) { mFora++; return null; }
      const x = m.cat && achar(m.cat), mm = { ...m }; if (x && m.value !== undefined && m.value !== null) mm.value = dado(x, m.value);
      const conta = usa.reduce((s, u) => (u.out === u.c.name ? s : s.split(u.c.name).join(u.out)), Me.formula(falso, mm));
      return `${nome(m.name || "medida", "(nome de medida)")} = ${conta}`;
    }).filter(Boolean);
    const origem = nome(op.origem || t.name || "tabela", "(origem)"), base = op.base ? nome(op.base, "(tabela)") : "";

    /* dicionário feito sobre o que sai, e não sobre a tabela: mínimo, máximo e exemplos já vêm reduzidos */
    const tt = { ...falso, name: origem, cols: vao.map(({ c, modo, out }) => { const d = { ...falso.cols[t.cols.indexOf(c)], name: out, use: true }; if (modo === "reduzido") { d.values = c.values.map(v => (v === null ? null : reduz(c, v))); d.unique = new Set(d.values.filter(v => v !== null)).size; if (c.kind === "date") d.kind = "cat"; } return d; }) };
    const saida = vao.map(x => x.out), coded = vao.filter(x => x.modo === "codigo").map(x => x.out), reduzidas = vao.filter(x => x.modo === "reduzido").map(x => x.out), fora = cs.filter(x => x.modo === "fora").map(x => x.c.name);
    const der = (op.derivadas || []).map(n => (achar(n) || { out: n }).out);
    const dic = [Dic.text(tt, { origin: origem, derived: der, tables: (op.tabelas || []).map(x => ({ id: x.id, name: nome(x.name, "(tabela)") })), hide: new Set(coded), filters: filtros, grain: base ? `uma linha de ${base} com as colunas trazidas das outras tabelas` : "um registro da tabela" }),
      coded.length ? `Colunas que vêm como rótulo em vez do valor: ${coded.join(", ")}.` : "",
      reduzidas.length ? `Colunas com o valor reduzido de propósito: ${reduzidas.join(", ")}. Datas vêm só com mês e ano, e números vêm arredondados a dois algarismos significativos. Some e compare sabendo dessa margem.` : "",
      fora.length ? `${fora.length === 1 ? "Uma coluna não foi enviada" : `${fora.length} colunas não foram enviadas`}.` : ""].filter(Boolean).join("\n\n");
    const contexto = [`Fonte: ${origem}.`, t.n > k ? `${t.n} linhas no total. Seguem ${k} sorteadas ao acaso, sem reposição: servem para proporções e médias, não para totais.` : `${t.n} linhas, todas presentes.`,
      "As linhas estão fora da ordem original de propósito; a posição de uma linha não significa nada.",
      filtros.length ? `Filtros aplicados: ${filtros.join("; ")}.` : "", fForaN ? `Há ${fForaN === 1 ? "um filtro" : `${fForaN} filtros`} em coluna que não foi enviada.` : "",
      medidas.length ? `Medidas definidas: ${medidas.join("; ")}.` : "", mFora ? `${mFora === 1 ? "Uma medida usa" : `${mFora} medidas usam`} coluna que não foi enviada e ${mFora === 1 ? "ficou" : "ficaram"} de fora.` : ""].filter(Boolean).join(" ");
    /* exemplo de formato para o texto do pedido: tem a cara dos códigos deste pacote, mas não corresponde a nada */
    let rotulo; do rotulo = `${id}_${palavra(r, tam)}`; while (rev.has(rotulo));
    return { id, rotulo, rows, linhas, cols: saida, coded, reduzidas, fora, total: t.n, cut: t.n - k, rev, map: porCol, filtros, medidas, contexto, dicionario: dic };
  }

  /* ---------- Volta ---------- */
  const mapas = r => (!r ? [] : r instanceof Map ? [r] : [...r]);
  /** Só reconhece código inteiro, entre bordas de palavra, e de um pacote cuja chave está aqui. Aceita a barra que o Markdown põe antes do sublinhado e o hífen que algumas IAs trocam. */
  function trocar(texto, revs, f) {
    const R = mapas(revs), ids = [...new Set(R.map(r => r.pacote).filter(p => p))], partes = [];
    if (ids.length) partes.push(`(${ids.join("|")})(?:\\\\?_|[\\-\\u2010\\u2011])(${X}{5,6})`); else partes.push("(\\b\\B)(\\b\\B)");
    if (R.some(r => r.legado)) partes.push("ID_\\d+_\\d+");
    return String(texto).replace(new RegExp(partes.join("|"), "gi"), (m, p, c, off) => {
      const antes = off ? texto[off - 1] : "", depois = texto[off + m.length] || "";
      if ((antes && BORDA.test(antes)) || (depois && BORDA.test(depois))) return m;
      const tk = p ? `${p}_${c}`.toUpperCase() : m.toUpperCase(), r = R.find(x => x.has(tk));
      return f(m, tk, r ? r.get(tk) : null);
    });
  }
  Cod.decode = (text, revs) => (text ? trocar(String(text), revs, (m, tk, e) => (e ? escrito(e.value, e.kind) : m)) : "");
  /** Quantos códigos a resposta trouxe, quantos têm chave aqui e de que pacotes são. Código de outro pacote conta como desconhecido. */
  Cod.check = function (text, revs) {
    const s = String(text || ""), sim = new Set(), nao = new Set(), pacotes = new Set();
    trocar(s, revs, (m, tk, e) => { if (e) { sim.add(tk); pacotes.add(tk.split("_")[0]); } else nao.add(tk); return m; });
    const vistos = s.replace(/\\_/g, "_"); let m; const re = new RegExp(Cod.TOKEN.source, "g");
    while ((m = re.exec(vistos))) { const a = vistos[m.index - 1], b = vistos[m.index + m[0].length]; if ((a && BORDA.test(a)) || (b && BORDA.test(b)) || sim.has(m[0])) continue; nao.add(m[0]); }
    return { total: sim.size + nao.size, known: sim.size, unknown: [...nao].slice(0, 5), pacotes: [...pacotes] };
  };
  /** Primeiro bloco JSON válido no meio do texto; prefere o que tem a forma pedida. */
  function acharJSON(s) {
    let reserva = null, tentativas = 0;
    for (let i = s.indexOf("{"); i >= 0 && tentativas < 200; i = s.indexOf("{", i + 1)) {
      tentativas++; let nivel = 0, dentro = false, fim = -1;
      for (let j = i; j < s.length; j++) { const ch = s[j]; if (dentro) { if (ch === "\\") j++; else if (ch === '"') dentro = false; } else if (ch === '"') dentro = true; else if (ch === "{") nivel++; else if (ch === "}" && --nivel === 0) { fim = j; break; } }
      if (fim < 0) continue;
      const bloco = s.slice(i, fim + 1); let j = null; try { j = JSON.parse(bloco); } catch { try { j = JSON.parse(bloco.replace(/\\_/g, "_")); } catch {} }
      if (j) { if ("resumo" in j || "achados" in j) return j; if (!reserva) reserva = j; i = fim; }
    }
    return reserva;
  }
  /**
   * Lê a resposta: interpreta o JSON com os códigos ainda no lugar e só depois troca campo a campo.
   * Na ordem inversa, um nome com aspas ou barra quebraria a leitura.
   */
  Cod.ler = function (text, revs) {
    const s = String(text || ""), j = acharJSON(s), anda = v => (typeof v === "string" ? Cod.decode(v, revs) : Array.isArray(v) ? v.map(anda) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [Cod.decode(k, revs), anda(x)])) : v);
    return { json: j ? anda(j) : null, texto: Cod.decode(s, revs), ...Cod.check(s, revs) };
  };

  /* ---------- Decodificação de arquivos estruturados e texto ---------- */
  const FORMATOS = {
    csv: { label: "CSV", mime: "text/csv;charset=utf-8" },
    tsv: { label: "TSV", mime: "text/tab-separated-values;charset=utf-8" },
    xlsx: { label: "Excel", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
    xls: { label: "Excel", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
    ods: { label: "Planilha ODS", mime: "application/vnd.oasis.opendocument.spreadsheet" },
    xlsm: { label: "Excel", mime: "application/vnd.ms-excel.sheet.macroEnabled.12" },
    json: { label: "JSON", mime: "application/json;charset=utf-8" },
    ipynb: { label: "Notebook Jupyter", mime: "application/json;charset=utf-8" },
    html: { label: "HTML", mime: "text/html;charset=utf-8" },
    htm: { label: "HTML", mime: "text/html;charset=utf-8" },
    xml: { label: "XML", mime: "application/xml;charset=utf-8" },
    svg: { label: "SVG", mime: "image/svg+xml;charset=utf-8" },
    py: { label: "Python", mime: "text/x-python;charset=utf-8" },
    md: { label: "Markdown", mime: "text/markdown;charset=utf-8" },
    markdown: { label: "Markdown", mime: "text/markdown;charset=utf-8" },
    txt: { label: "Texto", mime: "text/plain;charset=utf-8" },
    js: { label: "JavaScript", mime: "text/javascript;charset=utf-8" },
    ts: { label: "TypeScript", mime: "text/typescript;charset=utf-8" },
    sql: { label: "SQL", mime: "application/sql;charset=utf-8" },
    yaml: { label: "YAML", mime: "text/yaml;charset=utf-8" },
    yml: { label: "YAML", mime: "text/yaml;charset=utf-8" },
    r: { label: "R", mime: "text/plain;charset=utf-8" },
    log: { label: "Log", mime: "text/plain;charset=utf-8" },
  };
  const escHTML = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const juntarChecks = lista => {
    const sim = new Set(), nao = new Set(), pacotes = new Set();
    for (const c of lista) {
      if (!c) continue;
      for (const p of c.pacotes || []) pacotes.add(p);
      for (const u of c.unknown || []) nao.add(u);
    }
    const total = lista.reduce((a, c) => a + (c ? c.total : 0), 0);
    const known = lista.reduce((a, c) => a + (c ? c.known : 0), 0);
    return { total, known, unknown: [...nao].slice(0, 5), pacotes: [...pacotes] };
  };
  const contar = (texto, revs, st) => {
    if (!texto) return;
    const s = String(texto);
    trocar(s, revs, (m, tk, e) => { if (e) { st.sim.add(tk); st.pacotes.add(tk.split("_")[0]); } else st.nao.add(tk); return m; });
    const vistos = s.replace(/\\_/g, "_"); let m; const re = new RegExp(Cod.TOKEN.source, "g");
    while ((m = re.exec(vistos))) { const a = vistos[m.index - 1], b = vistos[m.index + m[0].length]; if ((a && BORDA.test(a)) || (b && BORDA.test(b)) || st.sim.has(m[0])) continue; st.nao.add(m[0]); }
  };
  const novoEstadoCheck = () => ({ sim: new Set(), nao: new Set(), pacotes: new Set() });
  const fecharCheck = st => ({ total: st.sim.size + st.nao.size, known: st.sim.size, unknown: [...st.nao].slice(0, 5), pacotes: [...st.pacotes] });

  Cod.extOf = name => { const m = String(name || "").toLowerCase().match(/\.([a-z0-9]+)$/); return m ? m[1] : "txt"; };
  Cod.decodedName = (name, extOut) => {
    const raw = String(name || "resposta.txt"), e = extOut || Cod.extOf(raw);
    const base = raw.replace(/\.[a-z0-9]+$/i, "") || "resposta";
    return `${base}-decodificado.${e}`;
  };
  Cod.mimeFor = ext => (FORMATOS[ext] ? FORMATOS[ext].mime : "text/plain;charset=utf-8");
  Cod.labelFor = ext => (FORMATOS[ext] ? FORMATOS[ext].label : String(ext || "Texto").toUpperCase());

  /** Decodifica JSON com chaves e valores preservando a sintaxe mesmo se o valor real tiver aspas, barras ou quebras de linha. */
  Cod.decodeJSON = function (text, revs) {
    const s = String(text || ""), st = novoEstadoCheck();
    let parsed = null, valido = true;
    try { parsed = JSON.parse(s); } catch { try { parsed = JSON.parse(s.replace(/\\_/g, "_")); } catch { valido = false; } }
    if (!valido) {
      contar(s, revs, st);
      return { texto: Cod.decode(s, revs), valido: false, ...fecharCheck(st) };
    }
    const anda = v => {
      if (typeof v === "string") { contar(v, revs, st); return Cod.decode(v, revs); }
      if (Array.isArray(v)) return v.map(anda);
      if (v && typeof v === "object") {
        const out = {};
        for (const [k, x] of Object.entries(v)) { contar(k, revs, st); out[Cod.decode(k, revs)] = anda(x); }
        return out;
      }
      return v;
    };
    const dec = anda(parsed);
    return { texto: JSON.stringify(dec, null, 2), json: dec, valido: true, ...fecharCheck(st) };
  };

  /** Decodifica CSV ou TSV célula a célula usando PapaParse (quando disponível), mantendo delimitador e aspas válidas. */
  Cod.decodeCSV = function (text, revs, opts = {}) {
    const s = String(text || ""), Papa = opts.Papa || root.Papa, st = novoEstadoCheck();
    const bom = s.startsWith("\uFEFF") ? "\uFEFF" : "", body = bom ? s.slice(1) : s;
    const sep = opts.delimiter || (opts.ext === "tsv" ? "\t" : undefined);
    if (!Papa || !Papa.parse || !Papa.unparse) {
      contar(body, revs, st);
      return { texto: bom + Cod.decode(body, revs), tabela: null, ...fecharCheck(st) };
    }
    const parsed = Papa.parse(body, { delimiter: sep || "", skipEmptyLines: false });
    const delim = parsed.meta && parsed.meta.delimiter ? parsed.meta.delimiter : sep || ",";
    const rows = (parsed.data || []).map(row => (Array.isArray(row) ? row.map(cell => {
      if (typeof cell !== "string") return cell;
      contar(cell, revs, st);
      return Cod.decode(cell, revs);
    }) : row));
    const naoVazias = rows.filter(r => Array.isArray(r) && r.some(v => v !== null && v !== undefined && String(v).trim() !== ""));
    const head = naoVazias.length ? naoVazias[0].map(v => String(v === null || v === undefined ? "" : v)) : [];
    const previewRows = naoVazias.slice(1, 16).map(r => head.map((_, i) => String(r[i] === null || r[i] === undefined ? "" : r[i])));
    const texto = bom + Papa.unparse(rows, { delimiter: delim, newline: "\n" });
    return {
      texto,
      tabela: head.length ? { head, rows: previewRows, totalRows: Math.max(0, naoVazias.length - 1), totalCols: head.length } : null,
      ...fecharCheck(st),
    };
  };

  /** Decodifica HTML/XML/SVG trocando códigos em textos e atributos com escape seguro (evita quebrar markup ou injetar tags). */
  Cod.decodeHTML = function (text, revs) {
    const s = String(text || ""), st = novoEstadoCheck();
    const decEsc = str => { contar(str, revs, st); return Cod.decode(str, revs); };
    if (typeof DOMParser !== "undefined") {
      try {
        const isFull = /<!doctype|<html[\s>]/i.test(s);
        const doc = new DOMParser().parseFromString(s, "text/html");
        const walker = doc.createTreeWalker(doc.documentElement, 4); // NodeFilter.SHOW_TEXT
        let n;
        while ((n = walker.nextNode())) {
          if (n.nodeValue && n.nodeValue.trim()) {
            const novo = decEsc(n.nodeValue);
            if (novo !== n.nodeValue) n.nodeValue = novo;
          }
        }
        const els = doc.querySelectorAll("*");
        for (const el of els) {
          for (const attr of [...el.attributes]) {
            if (!attr.value) continue;
            const novo = decEsc(attr.value);
            if (novo !== attr.value) el.setAttribute(attr.name, novo);
          }
        }
        const doctype = isFull && doc.doctype ? `<!DOCTYPE ${doc.doctype.name}>\n` : "";
        const out = isFull ? doctype + doc.documentElement.outerHTML : doc.body.innerHTML;
        return { texto: out, ...fecharCheck(st) };
      } catch {}
    }
    /* Fallback sem DOMParser (Node ou XML/SVG genérico): troca só fora de marcações <> e escapa caracteres especiais. */
    const out = s.replace(/(<[^>]*>)|([^<]+)/g, (m, tag, txt) => {
      if (tag) {
        return tag.replace(/([a-zA-Z_:\-][a-zA-Z0-9_.:\-]*\s*=\s*)(["'])([\s\S]*?)\2/g, (am, k, q, v) => {
          contar(v, revs, st);
          const d = Cod.decode(v, revs);
          return d === v ? am : `${k}${q}${escHTML(d)}${q}`;
        });
      }
      contar(txt, revs, st);
      const d = Cod.decode(txt, revs);
      return d === txt ? txt : escHTML(d);
    });
    return { texto: out, ...fecharCheck(st) };
  };

  /** Decodifica arquivos Excel (.xlsx, .xls, .ods) preservando abas, números, datas e fórmulas. */
  Cod.decodeExcel = function (bytes, revs, opts = {}) {
    const XLSX = opts.XLSX || root.XLSX;
    if (!XLSX) throw new Error("Biblioteca de Excel não carregada.");
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const wb = XLSX.read(u8, { type: "array", cellStyles: true, cellFormula: true, cellDates: false });
    const st = novoEstadoCheck();
    const novasAbas = [];
    let tabela = null;

    for (const origName of wb.SheetNames) {
      const ws = wb.Sheets[origName];
      contar(origName, revs, st);
      const newName = Cod.decode(origName, revs);
      novasAbas.push([origName, newName]);
      if (!ws) continue;
      for (const addr of Object.keys(ws)) {
        if (addr[0] === "!") continue;
        const cell = ws[addr];
        if (!cell || typeof cell !== "object") continue;
        if (typeof cell.v === "string") {
          contar(cell.v, revs, st);
          const dv = Cod.decode(cell.v, revs);
          if (dv !== cell.v) {
            cell.v = dv;
            delete cell.h;
            delete cell.r;
            if (typeof cell.w === "string") cell.w = Cod.decode(cell.w, revs);
          }
        }
        if (typeof cell.f === "string") {
          contar(cell.f, revs, st);
          const df = Cod.decode(cell.f, revs);
          if (df !== cell.f) cell.f = df;
        }
        if (typeof cell.w === "string" && cell.t !== "s") {
          contar(cell.w, revs, st);
          const dw = Cod.decode(cell.w, revs);
          if (dw !== cell.w) cell.w = dw;
        }
      }
      if (!tabela) {
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" });
        const naoVazias = aoa.filter(r => Array.isArray(r) && r.some(v => String(v).trim() !== ""));
        if (naoVazias.length) {
          const head = naoVazias[0].map(v => String(v));
          tabela = {
            head,
            rows: naoVazias.slice(1, 16).map(r => head.map((_, i) => String(r[i] === undefined ? "" : r[i]))),
            totalRows: Math.max(0, naoVazias.length - 1),
            totalCols: head.length,
            aba: newName,
            abas: wb.SheetNames.length,
          };
        }
      }
    }
    /* Atualiza nomes de abas que continham códigos, evitando colisões */
    const usados = new Set();
    const renamed = [];
    for (const [origName, rawNew] of novasAbas) {
      let nome = String(rawNew).slice(0, 31) || origName;
      if (usados.has(nome)) { let k = 2; while (usados.has(`${nome.slice(0, 27)}_${k}`)) k++; nome = `${nome.slice(0, 27)}_${k}`; }
      usados.add(nome);
      renamed.push([origName, nome]);
    }
    const newSheets = {};
    wb.SheetNames = renamed.map(([origName, newName]) => { newSheets[newName] = wb.Sheets[origName]; return newName; });
    wb.Sheets = newSheets;

    const extIn = opts.ext || "xlsx";
    const bookType = extIn === "ods" ? "ods" : extIn === "xlsm" ? "xlsm" : "xlsx";
    const out = XLSX.write(wb, { type: "array", bookType });
    return {
      dados: new Uint8Array(out),
      ext: bookType,
      mime: Cod.mimeFor(bookType),
      tabela,
      abas: wb.SheetNames,
      ...fecharCheck(st),
    };
  };

  /** Decodifica qualquer texto conforme a extensão (.json, .csv, .tsv, .html, .py, .md, .txt etc.). */
  Cod.decodeText = function (text, revs, ext = "txt", opts = {}) {
    const e = String(ext || "txt").toLowerCase().replace(/^\./, "");
    if (e === "json" || e === "ipynb") return Cod.decodeJSON(text, revs);
    if (e === "csv" || e === "tsv") return Cod.decodeCSV(text, revs, { ...opts, ext: e });
    if (e === "html" || e === "htm" || e === "xml" || e === "svg") return Cod.decodeHTML(text, revs);
    const st = novoEstadoCheck();
    contar(text, revs, st);
    return { texto: Cod.decode(text, revs), ...fecharCheck(st) };
  };

  /** Lê bytes em UTF-8 ou Windows-1252 (fallback para CSVs antigos salvos no Excel). */
  function bytesParaTexto(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(u8); }
    catch { try { return new TextDecoder("windows-1252").decode(u8); } catch { return new TextDecoder("utf-8").decode(u8); } }
  }

  /** Decodifica um arquivo completo (CSV, Excel, HTML, JSON, Python, Markdown, TXT etc.) e prepara para visualização e download. */
  Cod.decodeFile = function (name, bytesOrText, revs, opts = {}) {
    const ext = Cod.extOf(name);
    const isExcel = ["xlsx", "xls", "ods", "xlsm"].includes(ext);
    if (isExcel) {
      const r = Cod.decodeExcel(bytesOrText, revs, { ...opts, ext });
      return {
        nomeOriginal: name,
        nomeSaida: Cod.decodedName(name, r.ext),
        ext: r.ext,
        formato: Cod.labelFor(r.ext),
        mime: r.mime,
        dados: r.dados,
        preview: "",
        tabela: r.tabela,
        abas: r.abas,
        total: r.total, known: r.known, unknown: r.unknown, pacotes: r.pacotes,
      };
    }
    const text = typeof bytesOrText === "string" ? bytesOrText : bytesParaTexto(bytesOrText);
    const r = Cod.decodeText(text, revs, ext, opts);
    return {
      nomeOriginal: name,
      nomeSaida: Cod.decodedName(name, ext),
      ext,
      formato: Cod.labelFor(ext),
      mime: Cod.mimeFor(ext),
      dados: r.texto,
      preview: r.texto,
      tabela: r.tabela || null,
      valido: r.valido,
      total: r.total, known: r.known, unknown: r.unknown, pacotes: r.pacotes,
    };
  };

  /* ---------- Chave ---------- */
  /** A chave em texto. Quem grava em disco passa isto pelo Cofre antes. */
  Cod.keyFile = rev => JSON.stringify({ aviso: "Tabela que liga código e valor original. Não envie este arquivo para ninguém nem para uma IA.", versao: 2, pacote: rev.pacote || null, pares: [...rev].map(([k, v]) => ({ codigo: k, coluna: v.col, valor: v.value, tipo: v.kind })) }, null, 2);
  /** Abre chave nova ou antiga. A antiga não dizia o que era data: reconhece pela coluna inteira ser de instantes em minutos redondos. */
  Cod.loadKey = function (json) {
    let o; try { o = typeof json === "string" ? JSON.parse(json) : json; } catch { throw new Error("Este arquivo não é uma chave do Machado."); }
    if (!o || !Array.isArray(o.pares) || !o.pares.length) throw new Error("Este arquivo não traz nenhum código.");
    const rev = new Map(), ids = new Set(), datas = new Map();
    for (const p of o.pares) { if (!p || typeof p.codigo !== "string" || !["string", "number"].includes(typeof p.valor)) throw new Error("A chave tem uma linha que não dá para entender. Nada foi aberto."); const antiga = LEGADO.test(p.codigo); if (!antiga && !NOVO.test(p.codigo)) throw new Error("A chave tem um código em formato desconhecido. Nada foi aberto."); if (antiga) rev.legado = true; else ids.add(p.codigo.split("_")[0]); if (antiga && p.tipo === undefined) datas.set(p.coluna, (datas.get(p.coluna) ?? true) && typeof p.valor === "number" && p.valor % 60000 === 0 && Math.abs(p.valor) >= 1e10 && Math.abs(p.valor) < 4.2e12); }
    if (ids.size > 1 || (ids.size && rev.legado)) throw new Error("A chave mistura códigos de pacotes diferentes. Nada foi aberto.");
    for (const p of o.pares) rev.set(p.codigo, { col: String(p.coluna), value: p.valor, kind: p.tipo || (datas.get(p.coluna) ? "date" : typeof p.valor === "number" ? "num" : "cat") });
    if (ids.size) { rev.pacote = [...ids][0]; usados.add(rev.pacote); }
    return rev;
  };
  /**
   * As chaves dos pacotes desta sessão. A resposta traz o identificador do pacote em cada código, então a chave certa se escolhe sozinha.
   * Pacote que saiu da página (copiado, baixado, enviado) fica até fechar a aba; os que só foram montados guardam os últimos.
   */
  Cod.chaveiro = function (soltos = 8) {
    const M = new Map(), poda = () => { const s = [...M].filter(([, x]) => !x.saiu); for (const [k] of s.slice(0, Math.max(0, s.length - soltos))) M.delete(k); };
    return {
      guardar(rev, saiu) { const k = rev.pacote || "antiga"; const ja = M.get(k); M.delete(k); M.set(k, { rev, saiu: !!saiu || !!(ja && ja.saiu) }); poda(); },
      get chaves() { return [...M.values()].map(x => x.rev); }, tem: k => M.has(k),
    };
  };

  /* ---------- Assinaturas antigas ---------- */
  Cod.suggestClear = t => t.cols.filter(c => (c.kind === "num" || c.kind === "date") && Cod.sugerir(c).modo === "original").map(c => c.name);
  /** keep sai legível e o resto vira código. Mantida para quem só precisa das linhas; a tela usa Cod.montar. */
  Cod.encode = function (t, keep, limit = 5000) {
    const K = new Set(keep); return Cod.montar(t, { modos: Object.fromEntries(t.cols.map(c => [c.name, K.has(c.name) ? "original" : c.use ? "codigo" : "fora"])), limite: limit });
  };
  return Cod;
});
