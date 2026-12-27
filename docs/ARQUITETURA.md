# Arquitetura

HTML, CSS e JavaScript sem etapa de build e sem framework. Os scripts são clássicos (`defer`), então não dependem de servidor.

## Módulos

| Arquivo | Responsabilidade |
|---|---|
| `js/stats.js` | Estatística e modelos. Só recebe e devolve números. |
| `js/data.js` | Leitura de arquivos, tipos das colunas, relações, junções, séries e filtros. |
| `js/charts.js` | Gráficos em SVG a partir de uma descrição, tabela equivalente e exportação. |
| `js/insights.js` | Correlações, comparações, associações, anomalias, qualidade e a lista de achados. |
| `js/measures.js` | Medidas: razões recalculadas em cada agrupamento, e sugestões a partir das colunas. |
| `js/dicionario.js` | Dicionário das colunas em texto e em tabela, para o relatório, o Excel e o pacote da IA. |
| `js/codec.js` | Codificação dos valores escolhidos em rótulos opacos e volta ao original na resposta. |
| `js/ia.js` | Provedores de IA, texto do pedido e chamada da API. Não calcula nada. |
| `js/python.js` | Ponte opcional com o serviço local em Python. |
| `js/app.js` | Estado, telas e navegação. |
| `js/example.js` | Dados fictícios com semente fixa. |
| `python/machado_servico.py` | Serviço local opcional: scipy, statsmodels e SQL Server. |
| `lib/` | SheetJS e PapaParse, cópias locais. |

`stats`, `data` e `insights` rodam também no Node, e é assim que os testes os usam.

```
arquivo → data (tabelas, tipos, relações) → conjunto combinado → insights + stats → app + charts
```

## Regras de cálculo

**Unidade certa.** Coluna repetida por entidade recebe `ref` (a qual unidade a linha pertence) e `repeated`. `Insights.pair` emparelha duas colunas na unidade correta. Sem isso, 20 funcionários virariam 3.667 observações e quase tudo pareceria significativo.

**Junção.** `Data.buildModel` parte da tabela principal. Lado com chave única é consultado; lado com chave repetida é resumido antes. "Repetir as linhas" existe, mas avisa quantas geraria. Limite de 2 milhões de linhas. Chave vazia nunca casa; `001`, `1` e `1.0` casam.

**Testes.** Kruskal-Wallis e ômega² entre grupos, Pearson e Spearman para números, V de Cramér corrigido para categorias, Mann-Kendall com inclinação de Sen para tendência. Vários testes de uma vez passam por Benjamini-Hochberg.

**Colunas que são conta de outra** (comissão = 5% das vendas) são detectadas e saem das correlações e das previsões.

**Previsão de séries.** Oito modelos, do mais simples ao Holt-Winters, preveem os mesmos trechos do passado por origem móvel. Vence o de menor erro médio. A faixa de 80% vem dos erros que ele cometeu.

**Estimar uma coluna.** Regressão linear regularizada contra floresta aleatória, em validação cruzada de 5 partes, sobre até 4.000 linhas sorteadas com semente fixa. A importância vem de embaralhar cada coluna. No simulador, o que é definido por outra coluna a acompanha (produto leva categoria e preço).

O mesmo arquivo sempre dá o mesmo resultado: todo sorteio tem semente fixa.

## Serviço local em Python (opcional)

`python/machado_servico.py` usa só a biblioteca padrão para subir um servidor em `127.0.0.1:8799`. O site procura o serviço uma vez por sessão (`js/python.js`); se não houver resposta, nada muda e todas as telas seguem calculando no navegador.

| Rota | O que faz | Precisa de |
|---|---|---|
| `GET /saude` | Diz quais recursos existem nesta máquina | nada |
| `POST /prever` | SARIMAX com intervalo de 80%, escolhido por AIC | `statsmodels` |
| `POST /testes` | ANOVA, Levene e Shapiro-Wilk, ao lado do Kruskal-Wallis do site | `scipy` |
| `POST /sql` | Consulta de leitura no SQL Server, devolve `colunas` e `linhas` | `pyodbc`, driver ODBC e `--permitir-sql` |

Regras: ouve só em `127.0.0.1`; `/sql` só existe com a opção explícita na linha de comando e aceita apenas consultas que começam com SELECT ou WITH; a proteção de verdade contra escrita é um usuário de banco somente leitura; `NaN` e infinito viram nulo antes de virar JSON; a resposta entra em `Data.makeTable` como qualquer arquivo.

## Levar dados a uma IA (opcional)

`js/codec.js` troca os valores das colunas escolhidas por rótulos `ID_coluna_valor` e desfaz a troca na resposta. A tabela de equivalência vive só na página e pode ser baixada à parte; ela nunca entra no pacote enviado, e o texto do pedido não descreve como os rótulos são formados. O dicionário que acompanha o pacote omite exemplos e faixas das colunas codificadas.

É pseudonimização, não criptografia: o que fica em claro continua legível e combinações raras podem identificar alguém. A tela diz isso antes do envio.
