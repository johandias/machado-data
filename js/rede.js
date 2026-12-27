"use strict";
/* =========================================================================
   Machado: rede
   Transforma texto em atributos e treina redes pequenas. O mesmo código
   treina no Node (ia/treinar.js) e reajusta no navegador, com o uso.
   Não conhece tabela nem tela: só recebe números e devolve probabilidades.
   ========================================================================= */
(function (root) {
  const R = {};

  /* ---------- Texto ---------- */
  R.norm = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  R.palavras = s => R.norm(s).split(/[^a-z0-9%]+/).filter(Boolean);
  /** "vlTotalNF", "VL_TOTAL_NF" e "vl total nf" viram [vl, total, nf]. Número colado na palavra se separa. */
  R.partes = s => R.norm(String(s).replace(/([a-zà-ú])([A-ZÀ-Ú])/g, "$1 $2").replace(/%/g, " pct ").replace(/([A-Za-zÀ-ú])(\d)/g, "$1 $2").replace(/(\d)([A-Za-zÀ-ú])/g, "$1 $2")).split(/[^a-z0-9]+/).filter(Boolean);

  /** Abreviações de sistemas brasileiros. Desfazê-las aqui poupa a rede de decorar cada forma. */
  const AB = {
    valor: "vl vlr val vr vlor", data: "dt dta dat", codigo: "cd cod codg", quantidade: "qtd qtde qt qtdade quant qnt qnte", numero: "nr nro num no", descricao: "ds desc descr dsc",
    nome: "nm nom", total: "tot ttl", cliente: "cli clie", funcionario: "func funcion", produto: "prod prd", fornecedor: "forn fornec", vendedor: "vend vendd", emissao: "emis emiss",
    vencimento: "venc vcto vencto vct", pagamento: "pagto pgto pag pgt", percentual: "perc pct prc percent", preco: "pr prc preço prec", unitario: "unit un vunit", situacao: "sit situac",
    departamento: "depto dep dpto", matricula: "matr mat matric", admissao: "adm admis admissa", demissao: "dem demis demissa", nascimento: "nasc nascto dtnasc", endereco: "end ender", observacao: "obs observ",
    categoria: "categ cat ctg", municipio: "mun munic", liquido: "liq", desconto: "desct dsct descto", custo: "cst cust", receita: "rec receit", faturamento: "fat fatur", orcamento: "orc orcam", realizado: "realiz rlz",
    atendimento: "atend atendto", tempo: "tmp temp", media: "med", avaliacao: "aval avaliac", responsavel: "resp respons", telefone: "tel fone", movimento: "mov movto", saldo: "sld", margem: "marg mrg", comissao: "comis",
    unidade: "und unid", gerente: "ger", supervisor: "superv sup", centro: "cc", competencia: "compet", referencia: "ref refer", salario: "sal salar", documento: "doc docto", titulo: "tit", periodo: "per period", servico: "serv svc", paciente: "pac pacte", procedimento: "proc proced",
  };
  R.ABREV = new Map(Object.entries(AB).flatMap(([k, v]) => v.split(" ").map(a => [R.norm(a), k])).reverse());
  R.expandir = tk => tk.map(t => R.ABREV.get(t) || t);
  /** Raiz grosseira: junta plural e singular sem dicionário. */
  R.raiz = w => (w.length <= 3 ? w : w.replace(/oes$/, "ao").replace(/aes$/, "ao").replace(/ais$/, "al").replace(/eis$/, "el").replace(/ois$/, "ol").replace(/ns$/, "m").replace(/(r|z)es$/, "$1").replace(/([^s])s$/, "$1"));

  const hash = (s, h = 2166136261) => { for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; };
  R.hash = hash;
  /** Vetor esparso: {i: posições, v: pesos}. Atributos repetidos somam e o vetor sai com norma 1. */
  R.esparso = function (chaves, dim, base = 0, norma = 1) {
    const m = new Map(); for (const [k, p] of chaves) { const j = base + (hash(k) % dim); m.set(j, (m.get(j) || 0) + p); }
    let s = 0; for (const v of m.values()) s += v * v; s = s ? norma / Math.sqrt(s) : 0;
    const i = [...m.keys()].sort((a, b) => a - b); return { i, v: i.map(j => m.get(j) * s) };
  };
  R.juntar = (...p) => ({ i: p.flatMap(x => x.i), v: p.flatMap(x => x.v) });
  const gramas = (w, a, b, put) => { const s = `<${w}>`; for (let n = a; n <= b; n++) for (let k = 0; k + n <= s.length; k++) put(s.slice(k, k + n)); };
  /** Frase: palavras, pares de palavras e pedaços de 3 e 4 letras (que resistem a erro de digitação). */
  R.frase = function (texto, dim) {
    const w = R.palavras(texto).map(x => (/^\d+$/.test(x) ? (x.length === 4 ? "0ano" : "0num") : x)), ks = [];
    w.forEach((x, k) => { ks.push(["p:" + R.raiz(x), 1]); ks.push([`b:${k ? R.raiz(w[k - 1]) : "^"} ${R.raiz(x)}`, .8]); if (x.length > 3) gramas(x, 3, 4, g => ks.push(["g:" + g, .35])); });
    if (w.length) ks.push([`b:${R.raiz(w[w.length - 1])} $`, .5]); ks.push(["n:" + Math.min(8, w.length >> 1), .4]);
    return R.esparso(ks, dim);
  };
  /** Nome de coluna: partes, abreviações desfeitas, posição (em português o núcleo vem antes) e pedaços. */
  R.nome = function (nome, dim, base = 0) {
    const p = R.partes(nome).filter(x => !/^(de|da|do|das|dos|em|e|a|o|por|para)$/.test(x)), e = R.expandir(p).map(R.raiz), ks = [];
    e.forEach((x, k) => { if (/^\d+$/.test(x)) return ks.push(["d:" + x.length, .3]); ks.push(["p:" + x, 1.2]); if (k === 0) ks.push(["1:" + x, .9]); if (k) ks.push([`b:${e[k - 1]} ${x}`, .7]); if (p[k] !== x) ks.push(["o:" + p[k], .4]); gramas(x, 3, 4, g => ks.push(["g:" + g, .3])); });
    return ks.length ? R.esparso(ks, dim, base) : { i: [], v: [] };
  };

  /* ---------- Rede ---------- */
  const softmax = z => { let m = -Infinity; for (const x of z) if (x > m) m = x; let s = 0; const o = Array.from(z, x => { const e = Math.exp(x - m); s += e; return e; }); return o.map(x => x / s); };
  R.softmax = softmax;
  const sorteio = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  R.sorteio = sorteio;
  /** saida 1 = nota entre 0 e 1 (sigmoide); saida > 1 = probabilidades (softmax). */
  R.criar = function (entrada, oculta, saida, seed = 7) {
    const g = sorteio(seed), n = (k, e) => Float64Array.from({ length: k }, () => (g() + g() + g() - 1.5) * e);
    return { entrada, oculta, saida, W: n(entrada * oculta, .5), b: new Float64Array(oculta), V: n(oculta * saida, 1.2 / Math.sqrt(oculta)), c: new Float64Array(saida), T: 1 };
  };
  R.oculta = function (m, x) { const H = m.oculta, h = Float64Array.from(m.b); for (let k = 0; k < x.i.length; k++) { const o = x.i[k] * H, v = x.v[k]; for (let j = 0; j < H; j++) h[j] += v * m.W[o + j]; } for (let j = 0; j < H; j++) h[j] = Math.tanh(h[j]); return h; };
  R.logitos = function (m, x) { const h = R.oculta(m, x), z = Float64Array.from(m.c); for (let j = 0; j < m.oculta; j++) for (let k = 0, o = j * m.saida; k < m.saida; k++) z[k] += h[j] * m.V[o + k]; return z; };
  const sig = x => 1 / (1 + Math.exp(-x));
  /** Probabilidades já com a escala de temperatura e, se houver, com a camada pessoal. */
  R.prever = function (m, x, pessoal) { const z = R.logitos(m, x); if (pessoal) somar(z, pessoal, x); return m.saida === 1 ? sig(z[0]) : softmax(Array.from(z, v => v / m.T)); };

  /**
   * Adam em lotes. ex = [{x, y, w?}], y é a classe (ou a nota, quando saida = 1).
   * "some" apaga atributos ao acaso no treino, para a rede não se apoiar em uma palavra só.
   * Com "separado", guarda os pesos da melhor época e para quando ela não melhora mais.
   */
  R.treinar = function (m, ex, o = {}) {
    const { epocas = 30, lote = 64, taxa = .01, decai = 1e-5, some = .15, suave = .03, seed = 11, separado = null, paciencia = 5 } = o, g = sorteio(seed), H = m.oculta, K = m.saida, P = ["W", "b", "V", "c"];
    const G = {}, A = {}, B = {}; for (const p of P) { G[p] = new Float64Array(m[p].length); A[p] = new Float64Array(m[p].length); B[p] = new Float64Array(m[p].length); }
    const ord = ex.map((_, i) => i), h = new Float64Array(H), z = new Float64Array(K), dh = new Float64Array(H), hist = []; let passo = 0, melhor = null, ruim = 0;
    for (let ep = 0; ep < epocas; ep++) {
      for (let i = ord.length - 1; i > 0; i--) { const j = Math.floor(g() * (i + 1)); [ord[i], ord[j]] = [ord[j], ord[i]]; }
      let perda = 0; const lr = taxa * (ep < epocas * .5 ? 1 : .15 + .85 * (1 - (ep - epocas * .5) / (epocas * .5)));
      for (let s = 0; s < ord.length; s += lote) {
        const fim = Math.min(ord.length, s + lote), vistos = new Set();
        for (let q = s; q < fim; q++) {
          const e = ex[ord[q]], pw = (e.w === undefined ? 1 : e.w) / (fim - s), xi = [], xv = []; for (let k = 0; k < e.x.i.length; k++) if (!some || g() >= some) { xi.push(e.x.i[k]); xv.push(e.x.v[k]); }
          h.set(m.b); for (let k = 0; k < xi.length; k++) { const of = xi[k] * H, v = xv[k]; for (let j = 0; j < H; j++) h[j] += v * m.W[of + j]; } for (let j = 0; j < H; j++) h[j] = Math.tanh(h[j]);
          z.set(m.c); for (let j = 0; j < H; j++) for (let k = 0, of = j * K; k < K; k++) z[k] += h[j] * m.V[of + k];
          let d; if (K === 1) { const p = sig(z[0]); d = [p - e.y]; perda += pw * (p - e.y) * (p - e.y); } else { const p = softmax(z); perda -= pw * Math.log(p[e.y] + 1e-12); d = p.map((v, k) => v - (k === e.y ? 1 - suave : 0) - suave / K); }
          dh.fill(0); for (let k = 0; k < K; k++) { const dk = d[k] * pw; G.c[k] += dk; for (let j = 0; j < H; j++) { dh[j] += dk * m.V[j * K + k]; G.V[j * K + k] += dk * h[j]; } }
          for (let j = 0; j < H; j++) { dh[j] *= 1 - h[j] * h[j]; G.b[j] += dh[j]; }
          for (let k = 0; k < xi.length; k++) { const of = xi[k] * H, v = xv[k]; vistos.add(xi[k]); for (let j = 0; j < H; j++) G.W[of + j] += v * dh[j]; }
        }
        passo++; const c1 = 1 - Math.pow(.9, passo), c2 = 1 - Math.pow(.999, passo), up = (p, a, b) => { const w = m[p], gr = G[p], A1 = A[p], B1 = B[p]; for (let k = a; k < b; k++) { const gk = gr[k]; A1[k] = .9 * A1[k] + .1 * gk; B1[k] = .999 * B1[k] + .001 * gk * gk; w[k] -= lr * (A1[k] / c1 / (Math.sqrt(B1[k] / c2) + 1e-8) + decai * 100 * w[k]); gr[k] = 0; } };
        for (const f of vistos) up("W", f * H, f * H + H); // só o que apareceu no lote: atributo ausente não muda
        up("b", 0, H); up("V", 0, H * K); up("c", 0, K);
      }
      const r = { epoca: ep + 1, perda: perda / Math.ceil(ord.length / lote) }; hist.push(r); if (!separado) continue;
      r.separado = R.perda(m, separado); if (!melhor || r.separado < melhor.v - 1e-4) { melhor = { v: r.separado, ep: ep + 1, ...Object.fromEntries(P.map(p => [p, m[p].slice()])) }; ruim = 0; } else if (++ruim >= paciencia) break;
    }
    if (melhor) for (const p of P) m[p] = melhor[p];
    return { epocas: melhor ? melhor.ep : hist.length, hist };
  };
  R.perda = function (m, ex, T = 1) { let s = 0; for (const e of ex) { const z = R.logitos(m, e.x); if (m.saida === 1) { const p = sig(z[0]); s += (p - e.y) * (p - e.y); } else s -= Math.log(softmax(Array.from(z, v => v / T))[e.y] + 1e-12); } return s / ex.length; };
  const maior = p => { let b = 0; for (let i = 1; i < p.length; i++) if (p[i] > p[b]) b = i; return b; };
  R.maior = maior;
  R.acerto = (m, ex) => ex.reduce((s, e) => s + (maior(R.logitos(m, e.x)) === e.y ? 1 : 0), 0) / ex.length;
  /** Temperatura que faz "80% de confiança" acertar perto de 80% das vezes no conjunto separado. */
  R.calibrar = function (m, ex) { let b = 1, v = Infinity; for (let T = .4; T <= 4; T *= 1.06) { const p = R.perda(m, ex, T); if (p < v) { v = p; b = T; } } m.T = b; return b; };
  /** Erro médio de calibração em 10 faixas de confiança. */
  R.erroCalibracao = function (m, ex) { const f = Array.from({ length: 10 }, () => [0, 0, 0]); for (const e of ex) { const p = R.prever(m, e.x), k = maior(p), q = f[Math.min(9, Math.floor(p[k] * 10))]; q[0]++; q[1] += p[k]; q[2] += k === e.y; } return f.reduce((s, q) => s + (q[0] ? Math.abs(q[1] - q[2]) : 0), 0) / ex.length; };

  /* ---------- Camada pessoal ---------- */
  function somar(z, p, x) { for (let k = 0; k < p.c.length; k++) z[k] += p.c[k]; for (let k = 0; k < x.i.length; k++) { const l = p.L.get(x.i[k]); if (l) for (let q = 0; q < l.length; q++) z[q] += l[q] * x.v[k]; } }
  /**
   * Aprende uma correção em cima da rede base, que não muda. Só mexe nos atributos que aparecem
   * nas lições; as âncoras (exemplos do treino base) seguram o que já se sabia. Parte sempre do
   * zero e sem sorteio: as mesmas lições dão a mesma camada, e tirar uma lição a desfaz por inteiro.
   */
  R.ajustar = function (m, licoes, ancoras, o = {}) {
    if (!licoes.length) return null;
    const { passos = 90, taxa = .25, segura = .004, pesoAncora = 1 } = o, K = m.saida, L = new Map(), c = new Float64Array(K); for (const e of licoes) for (const f of e.x.i) if (!L.has(f)) L.set(f, new Float64Array(K));
    const p = { L, c }, wl = licoes.reduce((s, e) => s + (e.w || 1), 0), preparar = (e, w) => { const i = [], v = []; e.x.i.forEach((f, k) => { if (L.has(f)) { i.push(f); v.push(e.x.v[k]); } }); return { l: i.map(f => L.get(f)), g: null, i, v, z0: e.z || (e.z = R.logitos(m, e.x)), y: e.y, w }; };
    const ex = [...licoes.map(e => preparar(e, (e.w || 1) / Math.sqrt(wl))), ...ancoras.map(e => preparar(e, pesoAncora / Math.max(40, ancoras.length)))].filter(e => e.i.length);
    const G = new Map([...L.keys()].map(f => [f, new Float64Array(K)])), A = new Map([...L.keys()].map(f => [f, new Float64Array(K)])), B = new Map([...L.keys()].map(f => [f, new Float64Array(K)])), z = new Float64Array(K); for (const e of ex) e.g = e.i.map(f => G.get(f));
    for (let s = 1; s <= passos; s++) {
      for (const e of ex) {
        z.set(e.z0); for (let k = 0; k < e.l.length; k++) for (let q = 0; q < K; q++) z[q] += e.l[k][q] * e.v[k];
        const d = K === 1 ? [sig(z[0]) - e.y] : softmax(z); if (K > 1) d[e.y] -= 1;
        for (let k = 0; k < e.g.length; k++) for (let q = 0, w = e.w * e.v[k]; q < K; q++) e.g[k][q] += d[q] * w;
      }
      const c1 = 1 - Math.pow(.9, s), c2 = 1 - Math.pow(.99, s); for (const [f, l] of L) { const g = G.get(f), a = A.get(f), b = B.get(f); for (let q = 0; q < K; q++) { const gk = g[q] + segura * l[q]; a[q] = .9 * a[q] + .1 * gk; b[q] = .99 * b[q] + .01 * gk * gk; l[q] -= taxa * (a[q] / c1) / (Math.sqrt(b[q] / c2) + 1e-3); g[q] = 0; } }
    }
    return p;
  };

  /* ---------- Gravação: um byte por peso ---------- */
  const b64 = u => (typeof Buffer !== "undefined" ? Buffer.from(u.buffer, u.byteOffset, u.byteLength).toString("base64") : btoa(Array.from(u, x => String.fromCharCode(x)).join("")));
  const de64 = s => (typeof Buffer !== "undefined" ? new Uint8Array(Buffer.from(s, "base64")) : Uint8Array.from(atob(s), c => c.charCodeAt(0)));
  const red = v => +v.toPrecision(5);
  R.serializar = function (m) {
    const H = m.oculta, n = m.entrada, esc = new Array(H).fill(0); for (let i = 0; i < n; i++) for (let j = 0; j < H; j++) esc[j] = Math.max(esc[j], Math.abs(m.W[i * H + j]));
    const q = new Int8Array(n * H); for (let i = 0; i < n; i++) for (let j = 0; j < H; j++) q[i * H + j] = esc[j] ? Math.round(m.W[i * H + j] / esc[j] * 127) : 0;
    return { entrada: n, oculta: H, saida: m.saida, T: red(m.T), esc: esc.map(red), W: b64(q), b: Array.from(m.b, red), V: Array.from(m.V, red), c: Array.from(m.c, red) };
  };
  R.carregar = function (s) {
    const u = de64(s.W), q = new Int8Array(u.buffer, u.byteOffset, u.length), H = s.oculta, W = new Float32Array(s.entrada * H); for (let i = 0; i < W.length; i++) W[i] = q[i] / 127 * s.esc[i % H];
    return { entrada: s.entrada, oculta: H, saida: s.saida, T: s.T, W, b: Float64Array.from(s.b), V: Float64Array.from(s.V), c: Float64Array.from(s.c) };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = R; else root.Rede = R;
})(typeof window !== "undefined" ? window : globalThis);
