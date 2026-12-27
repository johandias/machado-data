"use strict";
/* Dados de exemplo, todos fictícios, gerados com semente fixa. Quatro tabelas que se relacionam:
   vendas → funcionários (matrícula), vendas → produtos (código) e vendas → metas (loja + mês, chave composta). */
(function (root) {
  const build = function (rng) {
    const r = rng(42), g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), pick = a => a[Math.floor(r() * a.length)], pad = n => String(n).padStart(2, "0"), br = n => n.toFixed(2).replace(".", ",");
    const lojas = { "São Paulo": 1.35, "Rio de Janeiro": 1.05, "Curitiba": 0.95, "Salvador": 0.72, "Belo Horizonte": 0.9 }, nomes = "Ana Souza,Bruno Lima,Carla Mendes,Diego Rocha,Elisa Martins,Felipe Alves,Gabriela Dias,Henrique Nunes,Isabela Castro,João Pereira,Karina Farias,Lucas Barros,Mariana Costa,Nicolas Ribeiro,Olívia Ramos,Paulo Teles,Rafaela Teixeira,Samuel Freitas,Tatiane Lopes,Vinícius Moraes".split(",");
    const func = nomes.map((n, i) => { const anos = 1 + Math.floor(r() * 9), nivel = anos > 6 ? "Sênior" : anos > 3 ? "Pleno" : "Júnior"; return { mat: 1001 + i, n, loja: Object.keys(lojas)[i % 5], nivel, anos, sal: Math.round((2400 + anos * 330 + g() * 180) / 10) * 10, treino: Math.max(0, Math.round(12 + anos * 2 + g() * 9)), dom: 0 }; });
    func.forEach(f => (f.dom = 0.7 + f.treino / 60 + f.anos * 0.03));
    const prod = [["P01", "Machadinha de camping", "Corte", 119.9, 61], ["P02", "Machado lenhador", "Corte", 219.9, 118], ["P03", "Serra de poda", "Corte", 89.9, 47], ["P04", "Luva de couro", "Proteção", 49.9, 19], ["P05", "Óculos de proteção", "Proteção", 34.9, 11], ["P06", "Capacete com viseira", "Proteção", 159.9, 88], ["P07", "Pedra de afiar", "Manutenção", 39.9, 12], ["P08", "Óleo para cabo", "Manutenção", 27.9, 9], ["P09", "Cabo de reposição", "Manutenção", 59.9, 24]];
    const inverno = [.82, .84, .93, 1.02, 1.18, 1.34, 1.38, 1.22, 1.0, .92, .86, .96], vendas = [], metas = []; let ped = 50001;
    for (let k = 0; k < 36; k++) {
      const y = 2024 + Math.floor(k / 12), m = k % 12, tot = {};
      for (const f of func) { const q = Math.max(0, Math.round(3.4 * lojas[f.loja] * f.dom * inverno[m] * (1 + k * 0.012) + g() * 0.9)); for (let i = 0; i < q; i++) { const p = pick(prod), qt = 1 + Math.floor(r() * r() * 6), ds = r() < .3 ? pick([5, 10, 15]) : 0, v = qt * p[3] * (1 - ds / 100); tot[f.loja] = (tot[f.loja] || 0) + v; vendas.push([ped++, `${pad(1 + Math.floor(r() * 28))}/${pad(m + 1)}/${y}`, `${y}-${pad(m + 1)}`, f.loja, f.mat, p[0], qt, ds, br(v), r() < .06 ? "" : Math.max(1, Math.min(10, Math.round(9.3 - ds / 12 - (p[2] === "Manutenção" ? 1.6 : 0) + g() * 1.1)))]); } }
      for (const l of Object.keys(lojas)) metas.push([l, `${y}-${pad(m + 1)}`, Math.round((tot[l] || 0) * (0.86 + r() * 0.3) / 100) * 100]);
    }
    vendas[211][6] = 60; vendas[211][8] = br(60 * 219.9); vendas[211][5] = "P02"; vendas[1200][4] = 1999; vendas[1201][4] = 1999; // um pedido atípico e duas vendas sem funcionário cadastrado
    const csv = (h, rows) => [h, ...rows.map(x => x.join(";"))].join("\n");
    return { "vendas.csv": csv("pedido;data_venda;mes;loja;matricula;codigo_produto;quantidade;desconto_pct;valor;nota_cliente", vendas), "funcionarios.csv": csv("matricula;nome;cidade;nivel;anos_de_casa;salario;horas_treinamento", func.map(f => [f.mat, f.n, f.loja, f.nivel, f.anos, f.sal, f.treino])), "produtos.csv": csv("codigo;produto;categoria;preco_unitario;custo_unitario", prod.map(p => [p[0], p[1], p[2], br(p[3]), br(p[4])])), "metas.csv": csv("loja;mes;meta", metas) };
  };
  if (typeof module !== "undefined" && module.exports) module.exports = build; else root.buildExample = build;
})(typeof window !== "undefined" ? window : globalThis);
