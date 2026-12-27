/**
 * Dicionário de colunas: o que cada coluna guarda, de onde veio, como usar e o que não fazer com ela.
 * Serve ao relatório, à exportação em Excel e ao pacote que vai para uma IA. Só descreve dados; não decide nada.
 */
(function (root, factory) {
  const D = root.Data || (typeof require === "function" ? require("./data.js") : null);
  const S = root.Stats || (typeof require === "function" ? require("./stats.js") : null);
  const A = root.Insights || (typeof require === "function" ? require("./insights.js") : null);
  const Dic = factory(D, S, A);
  if (typeof module === "object" && module.exports) module.exports = Dic; else root.Dic = Dic;
})(typeof self !== "undefined" ? self : globalThis, function (D, S, A) {
  const Dic = {};
  const num = (v, d = 2) => (v === null || v === undefined || !isFinite(v) ? "n/d" : v.toLocaleString("pt-BR", { maximumFractionDigits: d }));
  const pct = (v, d = 0) => (v === null || !isFinite(v) ? "n/d" : (v * 100).toLocaleString("pt-BR", { maximumFractionDigits: d }) + "%");
  const list = a => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " e " + a[a.length - 1]);

  /** Exemplos reais da coluna, para quem lê saber a cara do valor. */
  Dic.examples = function (c, k = 3) {
    const seen = new Set(), out = [];
    for (let i = 0; i < c.values.length && out.length < k; i++) { const v = c.values[i]; if (v === null) continue; const s = c.kind === "date" ? D.fmtDate(v) : c.kind === "num" ? num(v) : String(v); if (seen.has(s)) continue; seen.add(s); out.push(s); }
    return out;
  };
  /** Uma linha por coluna: tipo, preenchimento, faixa, exemplos, origem e o cuidado que ela pede. */
  Dic.columns = function (t, info = {}) {
    const der = new Set((info.derived || []).map(String)), hide = info.hide instanceof Set ? info.hide : new Set(info.hide || []);
    return t.cols.map(c => {
      const oculta = hide.has(c.name);
      const v = c.kind === "num" ? c.values.filter(x => x !== null) : [], d = c.kind === "num" && v.length ? S.describe(v) : null;
      const faixa = c.kind === "num" && d ? `de ${num(d.min)} a ${num(d.max)}, mediana ${num(d.median)}` : c.kind === "date" && c.filled ? `de ${D.fmtDate(Math.min(...c.values.filter(x => x !== null)))} a ${D.fmtDate(Math.max(...c.values.filter(x => x !== null)))}` : `${num(c.unique, 0)} ${c.unique === 1 ? "valor diferente" : "valores diferentes"}`;
      const cuidado = [];
      if (!c.use) cuidado.push("fora das análises por escolha do tipo");
      if (c.missing > 0.02) cuidado.push(`${pct(c.missing, 1)} das linhas sem valor`);
      if (c.invalid) cuidado.push(`${num(c.invalid, 0)} valores não couberam no tipo e viraram vazio`);
      if (c.repeated) cuidado.push(`se repete em cada linha da mesma unidade de ${c.unit}: some só depois de reduzir a uma linha por ${c.unit}`);
      if (c.ratio) cuidado.push("é razão ou percentual: a média de linhas não é a razão do total, use uma medida");
      if (der.has(c.name)) cuidado.push("é conta feita a partir de outra coluna do conjunto");
      if (c.from) { const id = String(c.from).replace(/\*$/, ""), tb = (info.tables || []).find(x => x.id === id); cuidado.push(`veio da tabela ${tb ? tb.name : id} pela ligação entre as tabelas`); }
      return {
        nome: c.name, tipo: D.ROLES[c.role] || c.role, kind: c.kind, usar: !!c.use,
        calculo: c.kind === "num" ? (c.agg === "sum" ? "Soma" : "Média") : "",
        preenchido: pct(1 - c.missing, 1), distintos: c.unique, oculta,
        faixa: oculta ? `${num(c.unique, 0)} ${c.unique === 1 ? "rótulo distinto" : "rótulos distintos"}, cada um sempre com o mesmo código` : faixa,
        exemplos: oculta ? [] : Dic.examples(c),
        cuidado: (oculta ? ["o conteúdo desta coluna não foi enviado: cada valor virou um rótulo"] : []).concat(cuidado).join("; "),
      };
    });
  };
  /** O dicionário em texto corrido, uma linha por coluna. Serve a quem lê e a quem só aceita texto. */
  Dic.text = function (t, info = {}) {
    const L = Dic.columns(t, info), out = [];
    out.push(`DICIONÁRIO DE COLUNAS — ${info.origin || t.name}`);
    out.push(`${num(t.n, 0)} linhas, ${L.length} colunas. Cada linha do conjunto é ${info.grain || "um registro da tabela"}.`);
    if (info.filters && info.filters.length) out.push(`Filtros aplicados: ${info.filters.join("; ")}.`);
    out.push("");
    for (const c of L) {
      out.push(`${c.nome}`);
      out.push(`  tipo: ${c.tipo}${c.calculo ? ` | agregação padrão: ${c.calculo}` : ""} | preenchido: ${c.preenchido} | distintos: ${num(c.distintos, 0)}`);
      out.push(`  valores: ${c.faixa}${c.exemplos.length ? ` | exemplos: ${c.exemplos.join(", ")}` : ""}`);
      if (c.cuidado) out.push(`  cuidado: ${c.cuidado}`);
      if (!c.usar) out.push("  não entra nas análises");
    }
    return out.join("\n");
  };
  /** Como ler as ligações entre tabelas, em texto. */
  Dic.relations = function (tables, rels) {
    const T = id => (tables.find(x => x.id === id) || { name: id }).name, out = [];
    for (const r of rels.filter(x => x.on)) {
      const a = tables.find(x => x.id === r.a), b = tables.find(x => x.id === r.b);
      const ins = a && b ? D.inspect(a, b, r.pairs) : null;
      out.push(`${T(r.a)} × ${T(r.b)} por ${r.pairs.map(p => (p.a === p.b ? p.a : `${p.a} = ${p.b}`)).join(" + ")}${ins ? ` (${ins.card}; ${num(ins.orphansA, 0)} linhas de ${T(r.a)} sem par, ${num(ins.orphansB, 0)} de ${T(r.b)} sem par)` : ""}`);
    }
    return out;
  };
  Dic.list = list;
  return Dic;
});
