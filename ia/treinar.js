"use strict";
/* =========================================================================
   Machado: treino do Analista.   node ia/treinar.js
   Gera js/ia-modelo.js. Sementes fixas e nenhuma data no arquivo: rodar de
   novo produz o mesmo arquivo, byte a byte.

   Opções: --escala 0.1 (treino reduzido, para teste)  --saida caminho.js

   Duas etapas, para a métrica ser honesta e o modelo entregue ser o melhor:
   1. Um modelo irmão treina só com o lado "treino" do vocabulário. O lado
      "separado" (nomes, palavras e modelos de frase que ele nunca viu) serve
      para escolher o número de épocas (4 e 5: depois disso o acerto no
      vocabulário novo só cai), calibrar e medir.
   2. O modelo entregue repete o mesmo número de épocas com o vocabulário
      inteiro e herda a calibração do irmão.
   ========================================================================= */
const fs = require("fs"), path = require("path"), R = require("../js/rede.js"), A = require("../js/analista.js"), G = require("./gerar-dados.js");
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };

function treinar({ escala = 1, aviso = () => {} } = {}) {
  const q = n => Math.max(12, Math.round(n * escala)), pc = v => +v.toFixed(4);
  const porClasse = (m, ex, nomes) => Object.fromEntries(nomes.map((n, k) => { const e = ex.filter(x => x.y === k); return [n, pc(e.filter(x => R.maior(R.logitos(m, x.x)) === k).length / Math.max(1, e.length))]; }));
  const classe = ({ nome, entrada, oculta, saida, treino, separado, tudo, prova, nomes, o }) => {
    const irmao = R.criar(entrada, oculta, saida, 7), t = R.treinar(irmao, treino, o); R.calibrar(irmao, separado);
    const met = { epocas: t.epocas, exemplosTreino: treino.length, exemplosSeparado: separado.length, treino: pc(R.acerto(irmao, treino)), separado: pc(R.acerto(irmao, separado)), calibracao: pc(R.erroCalibracao(irmao, separado)), temperatura: pc(irmao.T), prova: pc(R.acerto(irmao, prova)), exemplosProva: prova.length, porClasse: porClasse(irmao, separado, nomes) };
    const m = R.criar(entrada, oculta, saida, 7); R.treinar(m, tudo, { ...o, epocas: t.epocas }); m.T = irmao.T; met.provaEntregue = pc(R.acerto(m, prova)); aviso(nome, met); return { m, met };
  };

  const s = classe({ nome: "sentido", entrada: A.DIM.nome + A.DIM.valor + A.DIM.denso, oculta: 40, saida: A.SENTIDOS.length, nomes: A.SENTIDOS, treino: G.colunas(q(700), 101, "treino"), separado: G.colunas(q(120), 202, "separado"), tudo: G.colunas(q(800), 303, "tudo"), prova: G.provaColunas(), o: { epocas: 4, taxa: .003, some: .4, suave: .05, decai: 1e-4 } });
  const i = classe({ nome: "intencao", entrada: A.DIM.frase, oculta: 40, saida: A.INTENCOES.length, nomes: A.INTENCOES, treino: G.frases(q(900), 404, "treino"), separado: G.frases(q(160), 505, "separado"), tudo: G.frases(q(1000), 606, "tudo"), prova: G.provaFrases(), o: { epocas: 5, taxa: .003, some: .5, suave: .08, decai: 1e-4 } });

  // gráfico: uma nota só. Mede erro médio e se a ordem entre dois candidatos do mesmo caso está certa
  const ordem = m => { const c = G.contexto(909); let ok = 0, n = 0; for (const e of G.graficos(q(1500), 808, "separado")) { const g2 = { ...e.g, type: c.um(A.GRAFICOS) }, d = G.utilidade(e.g) - G.utilidade(g2); if (Math.abs(d) < .1) continue; n++; ok += (R.prever(m, e.x) - R.prever(m, A.vetorGrafico(A.atributosGrafico(g2)))) * d > 0; } return pc(ok / n); }, erro = (m, ex) => pc(ex.reduce((a, e) => a + Math.abs(R.prever(m, e.x) - e.y), 0) / ex.length);
  const oG = { epocas: 24, taxa: .01, some: 0, lote: 64 }, gt = G.graficos(q(16000), 111, "treino"), gs = G.graficos(q(3000), 222, "separado"), gi = R.criar(512, 16, 1, 7), tg = R.treinar(gi, gt, { ...oG, separado: gs }), mg = { epocas: tg.epocas, exemplosTreino: gt.length, exemplosSeparado: gs.length, erroMedioTreino: erro(gi, gt), erroMedioSeparado: erro(gi, gs), ordemCertaSeparado: ordem(gi), professor: "regras de visualização escritas em ia/gerar-dados.js, não escolhas de pessoas" };
  const gm = R.criar(512, 16, 1, 7); R.treinar(gm, G.graficos(q(20000), 333, "tudo"), { ...oG, epocas: tg.epocas }); aviso("grafico", mg);

  // âncoras: o que a camada pessoal não pode estragar ao aprender uma correção
  const c = G.contexto(717), ancoras = { sentido: [], intencao: [], grafico: [] };
  A.SENTIDOS.forEach((n, k) => c.alguns(G.NOMES[n], 16).forEach(x => ancoras.sentido.push([x, k])));
  G.INTENCOES.forEach((n, k) => c.alguns(G.FRASES[n], 12).forEach(x => ancoras.intencao.push([R.norm(x.replace(/\{(m|cs?|v|t|n)\}/g, (_, z) => ({ m: "xmedida", c: "xcategoria", cs: "xcategoria", v: "xvalor", t: "xtempo", n: "5" }[z]))), k])));
  G.graficos(160, 818, "tudo").forEach(e => ancoras.grafico.push([e.g, pc(e.y)]));
  return { versao: 1, sentidos: A.SENTIDOS, intencoes: A.INTENCOES, sentido: R.serializar(s.m), intencao: R.serializar(i.m), grafico: R.serializar(gm), vocabulario: G.vocabulario().join(" "), ancoras, metricas: { separacao: "por nome de coluna, palavra e modelo de frase; o conjunto separado e a prova são medidos no modelo irmão, que não viu esse vocabulário", sentido: s.met, intencao: i.met, grafico: mg } };
}
const texto = m => `"use strict";\n/* Gerado por ia/treinar.js. Não edite: rode "node ia/treinar.js". */\n(function (root) {\n  const M = ${JSON.stringify(m)};\n  if (typeof module !== "undefined" && module.exports) module.exports = M; else root.IAModelo = M;\n})(typeof window !== "undefined" ? window : globalThis);\n`;
module.exports = { treinar, texto };

if (require.main === module) {
  const t0 = Date.now(), saida = path.resolve(arg("saida", path.join(__dirname, "../js/ia-modelo.js")));
  const m = treinar({ escala: +arg("escala", 1), aviso: (n, met) => console.log(`${n} (${((Date.now() - t0) / 1000).toFixed(0)} s)`, JSON.stringify(met, null, 1)) }), s = texto(m);
  fs.writeFileSync(saida, s); console.log(`${saida}: ${(s.length / 1024).toFixed(0)} KB em ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
