# Design

A direção saiu do nome: uma ferramenta de oficina. Foi uma interpretação, não um pedido; pode ser trocada mudando as variáveis no topo de `style.css`.

| Escolha | Motivo |
|---|---|
| Topo cor de casca, página cor de freixo claro | O tronco por fora e por dentro. O topo escuro separa navegação de trabalho. |
| Veio de madeira só no fundo da página | Dá textura sem passar atrás de tabela ou gráfico, que ficam em painéis lisos. |
| Anéis de crescimento no topo e na área de soltar arquivos | Motivo da marca. Marca o lugar onde o trabalho começa. |
| Vermelho em poucos lugares | Ação principal, tela atual, seleção, previsão e o que foge do padrão. |
| Fonte Archivo, em arquivo local | Desenho firme, com números de largura igual para tabelas. Funciona sem internet. |
| Cantos de 4 px, quase sem sombra | Peça cortada, não bolha. |
| Tema claro como padrão, escuro no botão | Uso de escritório, com planilha ao lado. |

## Cores dos gráficos

| | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Claro | `#00759f` | `#c08316` | `#8a3b6e` | `#c95f33` | `#2e8b80` |
| Escuro | `#2f94bd` | `#cf8d1c` | `#b85aa8` | `#d9603f` | `#3f9d78` |

Os dois conjuntos passaram na verificação para daltonismo e têm contraste de pelo menos 3:1 com o fundo. A cor acompanha a categoria, não a posição no ranking. Mais de cinco categorias viram "Outros" ou exigem outro gráfico.

## Peças novas

| Peça | Onde | Regra |
|---|---|---|
| Fichas de filtro | Barra de contexto | Uma por filtro, com o resumo do recorte. Clicar abre para editar, o × remove. |
| Painel de filtro | Barra de contexto | Ocupa a linha inteira abaixo dos controles. Lista de valores com busca, marcar e desmarcar; número e data com condição e faixa. |
| Faixa de números | Abaixo de cada gráfico de achado | Os valores da medição saem do texto e ficam aqui, em linha, com rótulo pequeno e número em destaque. |
| Ajustar este gráfico | Achados | Fechado por padrão. Ao mudar uma coluna, o cartão avisa que o gráfico foi ajustado; na janela de tempo, o texto é recalculado junto. |
| Perguntas prontas | Explorar | Campo de busca e até oito sugestões montadas com as colunas do conjunto. |
| Resumo executivo | Achados e relatório | Três parágrafos curtos: o que pesa, o que preocupa, por onde começar. Vem depois dos números grandes. |

## Regras

- Um eixo de valores por gráfico, nunca dois.
- Título diz o que se vê. Todo gráfico tem versão em tabela.
- Texto com contraste de pelo menos 4,5:1 nos dois temas.
- No celular, alvos de toque com 44 px.
- Sem gradiente decorativo, emoji, brilho ou animação contínua. A única máscara em degradê dissolve os anéis no topo.
