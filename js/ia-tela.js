/**
 * Tela IA: escolher o que sai de cada coluna, montar o pacote, enviar ou guardar com senha e ler a resposta.
 * Não calcula análise. Recebe do app.js só o que precisa: window.TelaIA(ctx) devolve a função da vista.
 * ctx: { st, node, head, field, bind, need, ds, notice, origin, stamp, addTables, derivadas }
 */
(function (root) {
  const ANTIGA = "machado-ia", GUARDADA = "machado-ia-cofre", MB = 1024 * 1024;
  root.TelaIA = function (ctx) {
    const { st, node, head, field, bind, need, ds, notice, origin, stamp, addTables, derivadas } = ctx;
    const { Data: D, Charts: C, Cod, Cofre, IA } = root, { esc, num } = C, $ = (q, r) => r.querySelector(q);
    const ler = k => { try { return localStorage.getItem(k); } catch { return null; } }, apagar = k => { try { localStorage.removeItem(k); } catch {} };
    const pl = (n, a, b) => `${num(n, 0)} ${n === 1 ? a : b}`;
    const o = (st.ia = { tarefa: "achados", limit: 2000, resposta: "", escolhas: {}, chaves: Cod.chaveiro(), api: { provider: "deepseek", model: "", key: "" }, recebido: null, aviso: "" });

    /* Versões anteriores deixavam a chave da API em texto puro no localStorage. */
    (function migrar() {
      const v = ler(ANTIGA); if (v === null) return; apagar(ANTIGA);
      let c; try { c = JSON.parse(v); } catch { return; } if (!c || typeof c !== "object") return;
      if (IA.PROVIDERS[c.provider]) o.api = { provider: c.provider, model: String(c.model || ""), key: String(c.key || "") };
      if (o.api.key) o.aviso = "Uma chave da API estava guardada sem proteção neste navegador. Ela saiu do armazenamento do navegador e vale só até você fechar esta aba. Se outras pessoas usam este computador, troque a chave no site do provedor.";
    })();

    /** Pede a senha dentro da própria página. nova: pede duas vezes e mede a força. */
    let sid = 0;
    function pedirSenha(host, { titulo, texto, nova, acao, feito }) {
      if (!Cofre.disponivel()) { host.innerHTML = `<p class="notice err" role="alert">${esc(Cofre.porque)}</p>`; return; }
      const a = "sn" + ++sid, b = "sn" + ++sid;
      host.innerHTML = `<form class="senha"><h4>${esc(titulo)}</h4>${texto ? `<p class="hint">${esc(texto)}</p>` : ""}
        <div class="row"><div class="f"><label for="${a}">Senha</label><input id="${a}" type="password" autocomplete="${nova ? "new-password" : "off"}" data-s1 aria-describedby="${a}d"></div>${nova ? `<div class="f"><label for="${b}">Repita a senha</label><input id="${b}" type="password" autocomplete="new-password" data-s2></div>` : ""}<label><input type="checkbox" data-ver> Mostrar</label></div>
        <p class="hint" id="${a}d" data-forca aria-live="polite">${nova ? `Pelo menos ${Cofre.SENHA_MIN} caracteres. Quatro ou cinco palavras sem relação entre si funcionam bem.` : ""}</p>
        ${nova ? `<p class="hint"><strong>Não existe recuperação.</strong> A senha não fica gravada em lugar nenhum; se você a perder, o conteúdo se perde junto.</p>` : ""}
        <div class="row"><button type="submit" class="main">${esc(acao)}</button><button type="button" data-fechar>Cancelar</button></div><p class="warn" role="alert" data-erro></p></form>`;
      const f = $("form", host), s1 = $("[data-s1]", f), s2 = $("[data-s2]", f), er = $("[data-erro]", f), bt = $("[type=submit]", f);
      s1.focus({ preventScroll: true });
      f.addEventListener("input", e => { er.textContent = ""; if (nova && e.target === s1) { const x = Cofre.forca(s1.value); $("[data-forca]", f).textContent = s1.value ? `Senha ${x.nome}: ${x.motivo} É uma estimativa.` : ""; } });
      f.addEventListener("change", e => { if (e.target.hasAttribute("data-ver")) for (const i of [s1, s2]) if (i) i.type = e.target.checked ? "text" : "password"; });
      $("[data-fechar]", f).addEventListener("click", () => { s1.value = ""; if (s2) s2.value = ""; host.innerHTML = ""; });
      f.addEventListener("submit", async e => {
        e.preventDefault(); if (bt.disabled) return;
        if (nova) { const x = Cofre.forca(s1.value); if (x.nivel < 1) { er.textContent = `Senha fraca: ${x.motivo}`; return s1.focus(); } if (s1.value !== s2.value) { er.textContent = "As duas senhas estão diferentes."; return s2.focus(); } }
        else if (!s1.value) { er.textContent = "Digite a senha."; return s1.focus(); }
        bt.disabled = true; er.textContent = ""; const rot = bt.textContent; bt.textContent = "Calculando";
        try { const s = s1.value; await feito(s); s1.value = ""; if (s2) s2.value = ""; if (f.isConnected) host.innerHTML = ""; }
        catch (x) { er.textContent = x.message; bt.disabled = false; bt.textContent = rot; s1.focus(); }
      });
    }
    const textoDe = p => IA.prompt({ contexto: p.contexto, dicionario: p.dicionario, tarefa: p.instrucoes, dados: JSON.stringify(p.linhas), rotulo: p.rotulo });
    const copiar = async (txt, ok) => { try { await navigator.clipboard.writeText(txt); notice(ok); return true; } catch { notice("O navegador não deixou copiar. Use o botão de baixar.", true); return false; } };

    return function () {
      if (!need()) return; const t = ds(); if (!t.n) { node(`<div class="empty"><h2>Nenhuma linha para levar</h2><p>Os filtros atuais não deixaram nenhuma linha. Remova um deles para montar o pacote.</p></div>`); return; }
      const nome = c => `${st.source}\u0000${c.name}`, sug = new Map(t.cols.map(c => [c.name, Cod.sugerir(c)]));
      const modos = () => Object.fromEntries(t.cols.map(c => { const e = o.escolhas[nome(c)]; return [c.name, e && Cod.modosDe(c).includes(e) ? e : sug.get(c.name).modo]; }));
      head("Levar para uma IA", "O Machado prepara um pacote com os seus dados, esconde o que você não quiser mostrar e explica para a IA o que é cada coluna. A resposta volta aqui e os códigos viram de novo os nomes de verdade.");
      if (o.aviso) { const a = node(`<div class="notice" role="status"><p>${esc(o.aviso)}</p><div class="row"><button type="button">Entendi</button></div></div>`); $("button", a).addEventListener("click", () => { o.aviso = ""; a.remove(); }); }

      /* 1. o que sai de cada coluna */
      const s1 = node(`<section class="sheet"><h3>1. O que sai de cada coluna</h3>
        <p>O Machado já sugeriu uma saída para cada coluna, mais fechada no que parece dado pessoal ou salário. Ele se guia pelo nome e pelos valores e pode errar: confira.</p>
        <details><summary>O que quer dizer cada opção</summary><ul>
          <li><strong>Valor original:</strong> sai como está.</li><li><strong>Reduzido:</strong> data só com mês e ano; número com dois algarismos significativos (4.372 vira 4.400). Números de até dois algarismos não mudam.</li>
          <li><strong>Código:</strong> cada valor vira um código sorteado. A IA agrupa e compara, sem ler o conteúdo.</li><li><strong>Não enviar:</strong> a coluna fica de fora, inclusive da descrição.</li></ul></details>
        <div class="scroll"><table class="saidas"><thead><tr><th scope="col">Coluna</th><th scope="col">Como sai</th><th scope="col">Exemplo aqui</th><th scope="col">Exemplo no pacote</th><th scope="col">Motivo da sugestão</th></tr></thead><tbody>${t.cols.map((c, i) => { const m = modos()[c.name]; return `<tr><th scope="row">${esc(c.name)}<small>${esc(D.ROLES[c.role])}</small></th><td data-t="Como sai"><select data-m="${i}" aria-label="Como sai ${esc(c.name)}">${Cod.modosDe(c).map(k => `<option value="${k}"${k === m ? " selected" : ""}>${Cod.MODOS[k]}</option>`).join("")}</select></td><td data-t="Exemplo aqui">${esc(C.cut(Cod.exemplo(c, "original"), 40))}</td><td data-t="No pacote" class="saida" data-ex="${i}"></td><td data-t="Motivo" class="wrap">${esc(sug.get(c.name).porque)}</td></tr>`; }).join("")}</tbody></table></div>
        <div class="row"><button type="button" data-todos="sug">Usar a sugestão</button><button type="button" data-todos="max">Proteger ao máximo</button></div>
        <div class="verdict risco" role="status" aria-live="polite" data-risco></div></section>`);

      /* 2. o pacote */
      const s2 = node(`<section class="sheet"><h3>2. O pacote</h3>
        <div class="row">${field("O que pedir", "tarefa", [["achados", "Encontrar os padrões que importam"], ["conferir", "Auditar a leitura dos dados"], ["acoes", "Virar um plano de ação"], ["perguntas", "Dizer o que estes dados respondem"]], o.tarefa)}${field("Linhas enviadas", "limit", [[500, "Até 500, sorteadas"], [2000, "Até 2.000, sorteadas"], [5000, "Até 5.000, sorteadas"], [1e9, "Todas"]], o.limit)}</div>
        <p class="hint" data-size aria-live="polite"></p>
        <h4>Para colar em uma IA</h4><p class="hint">Sai legível, porque a IA precisa ler. A proteção aqui é o que você escolheu no passo 1: criptografar não ajudaria, já que seria preciso entregar a senha junto.</p>
        <div class="row"><button type="button" class="main" data-copy>Copiar como texto</button><button type="button" data-dl>Baixar pacote (.json)</button></div>
        <h4>Para guardar ou mandar a uma pessoa</h4><p class="hint">Sai criptografado (AES-256) e só abre com a senha, nesta mesma tela. Combine a senha por outro canal, nunca junto do arquivo.</p>
        <div class="row"><button type="button" data-cofre>Baixar pacote com senha (.machado)</button><button type="button" data-key>Baixar a chave dos códigos com senha</button></div>
        <div data-painel></div>
        <details><summary>Ver o que vai ser enviado</summary><pre class="code" data-prev tabindex="0"></pre></details></section>`);
      let P, pack, prompt;
      const painel = $("[data-painel]", s2), atual = () => t.cols.map(c => c.name);
      function pintar() {
        const m = modos();
        P = Cod.montar(t, { modos: m, limite: +o.limit, filtros: st.filters, medidas: st.measures, origem: origin(t), base: st.source === "model" && st.model ? st.model.base : "", tabelas: st.tables.map(x => ({ id: x.id, name: x.name })), derivadas: derivadas(t) });
        o.chaves.guardar(P.rev);
        pack = { formato: "machado-pacote", contexto: P.contexto, dicionario: P.dicionario, instrucoes: IA.TAREFAS[o.tarefa], rotulo: P.rotulo, colunas: P.cols, codificadas: P.coded, reduzidas: P.reduzidas, linhas: P.rows };
        prompt = textoDe(pack);
        atual().forEach((n, i) => { $(`[data-ex="${i}"]`, s1).textContent = C.cut(Cod.exemplo(t.cols[i], m[n]), 40) || (m[n] === "fora" ? "não vai" : ""); });
        const R = Cod.risco(t, m, P.linhas), q = R.linhas ? R.unicas / R.linhas : 0, x = R.pesa;
        $("[data-risco]", s1).innerHTML = !P.cols.length ? "<p><strong>Nenhuma coluna vai no pacote.</strong> Escolha pelo menos uma.</p>"
          : !R.unicas ? `<p><strong>Nenhuma linha é única pelo que sai legível.</strong> Ninguém isola um caso só com esses detalhes. Códigos que se repetem ainda mostram quais linhas são da mesma pessoa.</p>`
          : `<p><span class="meter" aria-hidden="true"><i style="width:${Math.max(3, q * 100)}%"></i></span><strong>${num(R.unicas, 0)} de ${pl(R.linhas, "linha é única", "linhas são únicas")} pelo que sai legível.</strong> Quem já souber esses detalhes por outro caminho pode reconhecer o caso, mesmo com os nomes em código.</p>${x ? `<p>O que mais pesa é <strong>${esc(x.coluna)}</strong>: sem ela, ${x.ficaria === 1 ? "sobraria 1" : `sobrariam ${num(x.ficaria, 0)}`}.</p><div class="row"><button type="button" data-alivia="${esc(x.coluna)}" data-para="${x.modo === "original" && x.kind !== "cat" ? "reduzido" : "codigo"}">${x.modo === "original" && x.kind !== "cat" ? "Reduzir" : "Trocar por código"} ${esc(x.coluna)}</button></div>` : ""}`;
        $("[data-size]", s2).textContent = `${pl(P.rows.length, "linha", "linhas")}${P.cut ? ` sorteadas entre ${num(P.total, 0)}` : ""}, fora da ordem original. ${pl(P.cols.length, "coluna", "colunas")}, ${num(P.coded.length, 0)} em código e ${num(P.reduzidas.length, 0)} reduzidas; ${P.fora.length ? `${num(P.fora.length, 0)} não ${P.fora.length === 1 ? "vai" : "vão"}` : "todas vão"}. Texto com ${num(prompt.length, 0)} caracteres.`;
        $("[data-prev]", s2).textContent = prompt.length > 6000 ? prompt.slice(0, 6000) + "\n[...] (recorte da prévia; o arquivo sai completo)" : prompt;
        for (const b of s2.querySelectorAll("button")) b.disabled = !P.cols.length; if (painel.innerHTML) painel.innerHTML = "";
      }
      const mudar = novo => { for (const [n, m] of Object.entries(novo)) { const i = atual().indexOf(n); o.escolhas[nome(t.cols[i])] = m; $(`[data-m="${i}"]`, s1).value = m; } pintar(); };
      s1.addEventListener("change", e => { const i = e.target.dataset.m; if (i !== undefined) mudar({ [t.cols[i].name]: e.target.value }); });
      s1.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.todos) mudar(b.dataset.todos === "sug" ? Cod.sugestao(t) : Cod.protegido(t)); if (b.dataset.alivia !== undefined) { const i = atual().indexOf(b.dataset.alivia), para = b.dataset.para; mudar({ [b.dataset.alivia]: para }); $(`[data-m="${i}"]`, s1).focus(); } });
      pintar(); bind(s2, o, pintar);
      s2.addEventListener("click", async e => {
        const b = e.target.closest("button"); if (!b) return; const f = `machado-${stamp()}`, p = P, k = pack;
        if (b.hasAttribute("data-copy")) { o.chaves.guardar(p.rev, true); copiar(prompt, "Pacote copiado. Cole na conversa com a IA e traga a resposta de volta antes de fechar esta aba."); }
        if (b.hasAttribute("data-dl")) { o.chaves.guardar(p.rev, true); C.save(`${f}-para-ia.json`, JSON.stringify(k, null, 2), "application/json"); }
        if (b.hasAttribute("data-key")) pedirSenha(painel, { titulo: "Chave dos códigos", texto: "Com ela você decodifica a resposta outro dia, depois de fechar a aba.", nova: true, acao: "Baixar chave", feito: async s => { const c = await Cofre.fechar(JSON.parse(Cod.keyFile(p.rev)), s, "chave"); o.chaves.guardar(p.rev, true); C.save(`${f}-chave.machado`, c, "application/json"); notice("Chave baixada. Só abre com a senha."); } });
        if (b.hasAttribute("data-cofre")) {
          pedirSenha(painel, { titulo: "Pacote com senha", texto: "Quem abrir vê o que está no passo 1: os códigos continuam códigos, a menos que você marque a opção abaixo.", nova: true, acao: "Baixar pacote", feito: async s => { const junto = $("[data-junto]", painel).checked, c = await Cofre.fechar({ ...k, ...(junto ? { chave: JSON.parse(Cod.keyFile(p.rev)) } : {}) }, s, "pacote"); o.chaves.guardar(p.rev, true); C.save(`${f}-pacote.machado`, c, "application/json"); notice(junto ? "Pacote baixado com a chave dentro. Quem tiver a senha lê os valores originais das colunas em código." : "Pacote baixado. Só abre com a senha."); } });
          const r = $("form .row", painel); if (r) r.insertAdjacentHTML("afterend", '<div class="row"><label><input type="checkbox" data-junto> Incluir a chave: a pessoa lê os valores originais das colunas em código</label></div>');
        }
      });

      /* 3. envio direto */
      const s3 = node(`<section class="sheet"><h3>3. Enviar pela API (opcional)</h3>
        <p>Se você tem uma chave de API, o Machado envia o pacote e traz a resposta. <strong>Ao enviar, o pacote sai da sua máquina, legível, para o provedor escolhido.</strong></p><div data-corpo></div><div data-painel3></div></section>`);
      const corpo = $("[data-corpo]", s3), p3 = $("[data-painel3]", s3); let voo = null;
      function pintarApi() {
        const a = o.api, prov = IA.PROVIDERS[a.provider], ha = ler(GUARDADA) !== null;
        corpo.innerHTML = `${ha ? `<div class="verdict"><p>${a.key ? "A chave guardada neste navegador continua protegida por senha." : "Há uma chave guardada neste navegador, protegida por senha."}</p><div class="row">${a.key ? "" : '<button type="button" data-abrir>Abrir com a senha</button>'}<button type="button" data-esquecer>Apagar a chave guardada</button></div></div>` : ""}
          <div class="row">${field("Provedor", "provider", Object.entries(IA.PROVIDERS).map(([k, p]) => [k, p.name]), a.provider)}<div class="f"><label for="iam">Modelo</label><input id="iam" type="text" autocomplete="off" spellcheck="false" value="${esc(a.model || prov.model)}"></div><div class="f"><label for="iak">Chave da API</label><input id="iak" type="password" autocomplete="off" value="${esc(a.key)}" placeholder="cole a chave aqui"></div></div>
          <p class="hint">A chave sai de ${esc(prov.site)}. Ela fica só na memória e some ao fechar ou recarregar a aba.</p>
          <div class="row"><button type="button" class="main" data-send>Enviar para a IA</button><button type="button" data-parar hidden>Cancelar envio</button><button type="button" data-guardar>Guardar a chave com senha</button></div><p class="hint" role="status" data-st></p>`;
      }
      pintarApi();
      corpo.addEventListener("input", e => { if (e.target.id === "iam") o.api.model = e.target.value.trim(); if (e.target.id === "iak") o.api.key = e.target.value.trim(); });
      corpo.addEventListener("change", e => { if (e.target.dataset.k !== "provider") return; o.api = { provider: e.target.value, model: "", key: "" }; pintarApi(); $('[data-k="provider"]', corpo).focus(); });
      corpo.addEventListener("click", async e => {
        const b = e.target.closest("button"); if (!b) return;
        if (b.hasAttribute("data-parar") && voo) voo.abort();
        if (b.hasAttribute("data-esquecer")) { apagar(GUARDADA); p3.innerHTML = ""; pintarApi(); notice("Chave guardada apagada deste navegador."); }
        if (b.hasAttribute("data-abrir")) pedirSenha(p3, { titulo: "Abrir a chave guardada", acao: "Abrir", feito: async s => { const { valor: v } = await Cofre.abrir(ler(GUARDADA), s, "api"); if (!v || !IA.PROVIDERS[v.provider]) throw new Error("O conteúdo guardado não é uma chave de API."); o.api = { provider: v.provider, model: String(v.model || ""), key: String(v.key || "") }; pintarApi(); notice("Chave aberta. Vale até fechar esta aba."); } });
        if (b.hasAttribute("data-guardar")) { if (!o.api.key) { notice("Informe a chave da API antes de guardar.", true); return $("#iak", corpo).focus(); } const a = { ...o.api }; pedirSenha(p3, { titulo: "Guardar a chave da API", texto: "Fica criptografada neste navegador. Da próxima vez, basta a senha.", nova: true, acao: "Guardar", feito: async s => { const c = await Cofre.fechar(a, s, "api"); try { localStorage.setItem(GUARDADA, c); } catch { throw new Error("O navegador não deixou gravar. A chave continua só na memória."); } pintarApi(); notice("Chave guardada com senha neste navegador."); } }); }
        if (b.hasAttribute("data-send")) {
          if (!o.api.key) { notice("Informe a chave da API.", true); return $("#iak", corpo).focus(); } if (!P.cols.length) return notice("Escolha pelo menos uma coluna no passo 1.", true);
          const parar = $("[data-parar]", corpo), diz = x => { const h = $("[data-st]", corpo); if (h) h.textContent = x; }; voo = new AbortController(); b.disabled = true; parar.hidden = false; diz("Enviando e aguardando a resposta."); o.chaves.guardar(P.rev, true);
          try { const out = await IA.send({ ...o.api }, prompt, voo.signal); o.resposta = out; diz("Resposta recebida. Veja no passo 4."); if (s4.isConnected) { $("#iaresp", s4).value = out; mostrar(out); } else notice("A resposta da IA chegou. Ela está na tela IA."); }
          catch (x) { diz(""); notice(x.message, true); }
          voo = null; b.disabled = false; parar.hidden = true;
        }
      });

      /* 4. resposta de volta */
      const s4 = node(`<section class="sheet"><h3>4. Trazer a resposta de volta</h3>
        <p>Cole o que a IA respondeu. O Machado reconhece de qual pacote é cada código, inclusive os que você levou antes de mudar filtros ou colunas. Nada do que você colar sai desta página.</p>
        <div class="f"><label for="iaresp">Resposta da IA</label><textarea id="iaresp" rows="6">${esc(o.resposta)}</textarea></div>
        <div class="row"><button type="button" class="main" data-read>Decodificar e ler</button><button type="button" data-dlresp>Baixar resposta decodificada</button></div><p class="hint">A resposta decodificada traz os nomes de verdade e é baixada sem senha.</p><div data-out aria-live="polite"></div></section>`), out4 = $("[data-out]", s4);
      function mostrar(txt) {
        const r = Cod.ler(txt, o.chaves.chaves), falta = r.total - r.known, s = x => esc(typeof x === "string" ? x : x === null || x === undefined ? "" : JSON.stringify(x)), lista = (x, tit) => (Array.isArray(x) && x.length ? `<section class="sheet"><h3>${tit}</h3><ul>${x.map(y => `<li>${s(y)}</li>`).join("")}</ul></section>` : "");
        const aviso = !r.total ? '<p class="hint">A resposta não trouxe códigos: ou tudo saiu legível, ou a IA não citou nenhum.</p>'
          : falta ? `<p class="notice err">${pl(falta, "código não tem", "códigos não têm")} chave aqui e ${falta === 1 ? "ficou" : "ficaram"} como ${falta === 1 ? "veio" : "vieram"}: ${esc(r.unknown.join(", "))}. A IA pode ter copiado errado, ou a resposta é de um pacote feito em outra sessão; nesse caso, abra a chave dele no passo 5.</p>`
          : `<p class="hint">${r.total === 1 ? "O código foi reconhecido" : `Os ${num(r.total, 0)} códigos foram reconhecidos`}${r.pacotes.length === 1 && r.pacotes[0] !== P.id ? ", com a chave de um pacote anterior ao que está montado agora" : ""}.</p>`;
        const j = r.json, ach = j && Array.isArray(j.achados) ? j.achados.map(a => (a && typeof a === "object" ? a : { explicacao: a })) : [];
        out4.innerHTML = aviso + (j && (j.resumo || ach.length || Array.isArray(j.riscos) || Array.isArray(j.perguntas))
          ? `${j.resumo ? `<div class="verdict"><p><strong>Resumo da IA.</strong> ${s(j.resumo)}</p></div>` : ""}${ach.map(a => `<article class="find solo"><div><p class="cat">IA${a.confianca ? `, confiança ${s(a.confianca)}` : ""}</p>${a.titulo ? `<h3>${s(a.titulo)}</h3>` : ""}<p>${s(a.explicacao)}</p>${a.evidencia ? `<p class="hint">${s(a.evidencia)}</p>` : ""}${a.acao ? `<p class="act">${s(a.acao)}</p>` : ""}</div></article>`).join("")}${lista(j.riscos, "Riscos apontados")}${lista(j.perguntas, "Perguntas sugeridas")}`
          : `<pre class="code" tabindex="0">${esc(r.texto)}</pre>`) + '<p class="hint">O que a IA escreveu é leitura dela, não cálculo do Machado. Confira cada número em Achados e Análises antes de usar.</p>';
      }
      s4.addEventListener("click", e => {
        const b = e.target.closest("button"); if (!b) return; const txt = $("#iaresp", s4).value; if (!txt.trim()) { notice("Cole a resposta antes.", true); return $("#iaresp", s4).focus(); }
        if (b.hasAttribute("data-read")) { o.resposta = txt; mostrar(txt); }
        if (b.hasAttribute("data-dlresp")) C.save(`machado-${stamp()}-resposta.txt`, Cod.decode(txt, o.chaves.chaves), "text/plain;charset=utf-8");
      });
      if (o.resposta) mostrar(o.resposta);

      /* 5. abrir de volta */
      const s5 = node(`<section class="sheet"><h3>5. Abrir um arquivo do Machado</h3><p>Um pacote com senha que alguém mandou, ou a chave de um pacote que você levou outro dia. Chaves antigas, em .json, também abrem.</p>
        <div class="row"><button type="button" data-escolher>Escolher arquivo</button><input type="file" accept=".machado,.json" hidden></div><div data-p5></div><div data-rec></div></section>`), p5 = $("[data-p5]", s5), rec = $("[data-rec]", s5), arq = $("input", s5);
      const errar = m => { p5.innerHTML = `<p class="notice err" role="alert">${esc(m)}</p>`; };
      const chaveAberta = rev => { o.chaves.guardar(rev, true); p5.innerHTML = `<p class="notice" role="status">Chave aberta, com ${pl(rev.size, "código", "códigos")}. Cole a resposta no passo 4.</p>`; if (o.resposta) mostrar(o.resposta); };
      /** O conteúdo veio de outra pessoa: só passa adiante o que tem a forma esperada. */
      const pacoteDe = v => { const L = v && v.linhas, C1 = v && v.colunas; if (!Array.isArray(L) || !Array.isArray(C1) || !C1.length || !C1.every(x => typeof x === "string") || !L.every(l => l && typeof l === "object") || ![v.contexto, v.dicionario, v.instrucoes].every(x => typeof x === "string")) throw new Error("O arquivo abriu, mas o conteúdo não é um pacote do Machado."); return { pack: v, rev: v.chave ? Cod.loadKey(v.chave) : null }; };
      function pintarRec() {
        const r = o.recebido; if (!r) { rec.innerHTML = ""; return; }
        rec.innerHTML = `<div class="verdict"><p><strong>Pacote aberto:</strong> ${pl(r.pack.linhas.length, "linha", "linhas")}, ${pl(r.pack.colunas.length, "coluna", "colunas")}. ${r.rev ? "Veio com a chave, então os códigos podem ser lidos." : "Veio sem a chave: os códigos continuam códigos."}</p><p>${esc(r.rev ? Cod.decode(r.pack.contexto, r.rev) : r.pack.contexto)}</p><div class="row"><button type="button" data-tabela>Trazer como tabela</button><button type="button" data-copiar>Copiar como texto para uma IA</button><button type="button" data-tirar>Fechar pacote</button></div></div>`;
      }
      pintarRec();
      $("[data-escolher]", s5).addEventListener("click", () => arq.click());
      arq.addEventListener("change", async () => {
        const f = arq.files[0]; arq.value = ""; if (!f) return; p5.innerHTML = ""; if (f.size > 300 * MB) return errar("Arquivo grande demais para abrir aqui.");
        try {
          const txt = await f.text();
          if (!Cofre.ehCofre(txt)) { chaveAberta(Cod.loadKey(txt)); p5.insertAdjacentHTML("beforeend", '<p class="notice err">Esta chave está em texto puro: qualquer pessoa com acesso ao arquivo lê os valores originais. Se ainda precisar dela, guarde em lugar protegido; se não, apague.</p>'); return; }
          const c = Cofre.cabecalho(txt); if (!["chave", "pacote"].includes(c.tipo)) throw new Error("Este cofre guarda outra coisa e não abre aqui.");
          pedirSenha(p5, { titulo: c.tipo === "chave" ? "Chave protegida por senha" : "Pacote protegido por senha", texto: f.name, acao: "Abrir", feito: async s => {
            const { tipo, valor } = await Cofre.abrir(txt, s, ["chave", "pacote"]);
            if (tipo === "chave") { const rev = Cod.loadKey(valor); setTimeout(() => chaveAberta(rev)); return; }
            o.recebido = pacoteDe(valor); if (o.recebido.rev) o.chaves.guardar(o.recebido.rev, true); pintarRec();
          } });
        } catch (x) { errar(x.message); }
      });
      rec.addEventListener("click", e => {
        const b = e.target.closest("button"), r = o.recebido; if (!b || !r) return;
        if (b.hasAttribute("data-tirar")) { o.recebido = null; pintarRec(); }
        if (b.hasAttribute("data-copiar")) copiar(textoDe(r.pack), "Pacote copiado.");
        if (b.hasAttribute("data-tabela")) { const v = x => (typeof x === "string" && r.rev ? Cod.decode(x, r.rev) : ["string", "number"].includes(typeof x) ? x : null); addTables([D.makeTable("pacote recebido", r.pack.colunas.map(v), r.pack.linhas.map(l => r.pack.colunas.map(c => v(l[c]))))]); }
      });
    };
  };
})(typeof self !== "undefined" ? self : globalThis);
