/**
 * Cofre: criptografia de verdade para o que fica guardado ou viaja entre pessoas.
 * AES-256-GCM, com a chave derivada da senha por PBKDF2-SHA-256. Tudo pela WebCrypto do navegador: nenhum algoritmo é escrito aqui.
 * Sem crypto.subtle o Cofre recusa e explica; não existe modo mais fraco. A senha não é gravada em lugar nenhum e não há como recuperá-la.
 *
 * Arquivo: um JSON de campos fixos. O cabeçalho inteiro entra na autenticação (AAD), então trocar tipo, iterações, sal ou IV
 * também invalida o arquivo, e não só mexer nos dados.
 */
(function (root, factory) {
  const Cofre = factory(root);
  if (typeof module === "object" && module.exports) module.exports = Cofre; else root.Cofre = Cofre;
})(typeof self !== "undefined" ? self : globalThis, function (root) {
  const Cofre = { ITERACOES: 600000, FORMATO: "machado-cofre", VERSAO: 1, SENHA_MIN: 10 };
  /* O arquivo pode ter vindo de outra pessoa: iterações demais travariam a página, de menos indicariam arquivo fabricado. */
  const IT_MIN = 600000, IT_MAX = 2000000, MAX_TEXTO = 300 * 1024 * 1024, SAL = 16, IV = 12, SELO = 16;
  const CAMPOS = ["formato", "versao", "tipo", "kdf", "iteracoes", "sal", "cifra", "iv"], KDF = "PBKDF2-SHA-256", CIFRA = "AES-256-GCM";
  const ERRO = "Senha errada ou arquivo alterado. Sem a senha certa não há como abrir.", NAO_E = "Este arquivo não é um cofre do Machado, ou está incompleto.";
  const te = new TextEncoder(), falha = m => { throw new Error(m); };

  const cripto = () => root.crypto || null;
  Cofre.disponivel = () => !!(cripto() && cripto().subtle && cripto().getRandomValues);
  Cofre.porque = "Este navegador só libera a criptografia em endereço seguro: https, http://127.0.0.1, http://localhost ou o arquivo aberto direto do disco. Abra o Machado por um deles para usar senha.";
  const exigir = () => { if (!Cofre.disponivel()) falha(Cofre.porque); return cripto(); };

  const paraB64 = u => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  /** Só aceita a escrita canônica: em base64, "QQ==" e "QR==" dão o mesmo byte, e isso deixaria passar um arquivo mexido. */
  const deB64 = (s, tam) => {
    let b; try { b = atob(s); } catch { falha(NAO_E); }
    const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    if ((tam && u.length !== tam) || paraB64(u) !== s) falha(ERRO);
    return u;
  };
  const cabecalho = o => te.encode(JSON.stringify(CAMPOS.map(k => [k, o[k]])));
  /** NFC: "ã" digitado como uma letra ou como letra mais til precisa ser a mesma senha em qualquer sistema. */
  async function derivar(senha, sal, iteracoes) {
    const S = exigir().subtle, base = await S.importKey("raw", te.encode(String(senha).normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
    return S.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: iteracoes }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  const cifrar = async (chave, iv, aad, claro) => new Uint8Array(await exigir().subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad, tagLength: 128 }, chave, claro));

  /** Fecha um valor com senha e devolve o texto do arquivo. Sal e IV são sorteados a cada chamada. */
  Cofre.fechar = async function (valor, senha, tipo) {
    const C = exigir(), f = Cofre.forca(senha);
    if (f.nivel < 1) falha(`Senha fraca demais: ${f.motivo}`);
    const sal = C.getRandomValues(new Uint8Array(SAL)), iv = C.getRandomValues(new Uint8Array(IV));
    const o = { formato: Cofre.FORMATO, versao: Cofre.VERSAO, tipo: String(tipo), kdf: KDF, iteracoes: Cofre.ITERACOES, sal: paraB64(sal), cifra: CIFRA, iv: paraB64(iv) };
    const claro = te.encode(JSON.stringify(valor));
    o.dados = paraB64(await cifrar(await derivar(senha, sal, o.iteracoes), iv, cabecalho(o), claro));
    return JSON.stringify(o);
  };
  /** Lê só o cabeçalho e confere cada parâmetro, sem gastar tempo com a senha. */
  Cofre.cabecalho = function (texto) {
    if (typeof texto !== "string" || texto.length > MAX_TEXTO) falha("Arquivo grande demais para abrir aqui.");
    let o; try { o = JSON.parse(texto); } catch { falha(NAO_E); }
    if (!o || typeof o !== "object" || Array.isArray(o) || o.formato !== Cofre.FORMATO) falha(NAO_E);
    if (o.versao !== Cofre.VERSAO) falha("Este cofre foi feito por outra versão do Machado.");
    const ks = Object.keys(o); if (ks.length !== CAMPOS.length + 1 || ![...CAMPOS, "dados"].every(k => ks.includes(k))) falha(NAO_E);
    if (o.kdf !== KDF || o.cifra !== CIFRA || ![o.tipo, o.sal, o.iv, o.dados].every(x => typeof x === "string") || o.tipo.length > 40) falha(NAO_E);
    if (!Number.isInteger(o.iteracoes) || o.iteracoes < IT_MIN || o.iteracoes > IT_MAX) falha("O arquivo pede parâmetros de senha fora do aceitável. Ele pode ter sido fabricado para travar a página, por isso não foi aberto.");
    return o;
  };
  Cofre.ehCofre = t => typeof t === "string" && /^\s*\{\s*"formato"\s*:\s*"machado-cofre"/.test(t.slice(0, 200));
  /** Abre e devolve { tipo, valor }. Senha errada e arquivo mexido dão o mesmo erro: a cifra não distingue os dois. */
  Cofre.abrir = async function (texto, senha, tipos) {
    exigir(); const o = Cofre.cabecalho(texto);
    if (tipos && ![].concat(tipos).includes(o.tipo)) falha("Este cofre guarda outra coisa e não serve aqui.");
    const sal = deB64(o.sal, SAL), iv = deB64(o.iv, IV), dados = deB64(o.dados); if (dados.length < SELO) falha(ERRO);
    let claro;
    try { claro = await cripto().subtle.decrypt({ name: "AES-GCM", iv, additionalData: cabecalho(o), tagLength: 128 }, await derivar(senha, sal, o.iteracoes), dados); }
    catch { falha(ERRO); }
    try { return { tipo: o.tipo, valor: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(claro)) }; } catch { falha(NAO_E); }
  };

  const COMUNS = /(senha|password|qwerty|asdf|admin|mudar|teste|brasil|machado|iloveyou|abc123|flamengo|corinthians|palmeiras)/g;
  /**
   * Estimativa simples do trabalho de adivinhar a senha, em bits. Erra para menos em senha previsível e não conhece a vida de quem a criou:
   * nome de filho com data de nascimento pode parecer melhor do que é.
   */
  Cofre.forca = function (senha) {
    const s = String(senha || "").normalize("NFC"), n = [...s].length;
    if (n < Cofre.SENHA_MIN) return { nivel: 0, nome: "fraca", bits: 0, motivo: `use pelo menos ${Cofre.SENHA_MIN} caracteres.` };
    const b = s.toLowerCase().replace(COMUNS, "\u0001").replace(/(19|20)\d\d/g, "\u0002"), cs = [...b]; let util = 0;
    for (let i = 0; i < cs.length; i++) {
      const d = i ? cs[i].codePointAt(0) - cs[i - 1].codePointAt(0) : 9, repete = b.indexOf(cs.slice(Math.max(0, i - 2), i + 1).join("")) < i - 2;
      util += i && Math.abs(d) <= 1 ? 0.25 : i > 2 && repete ? 0.3 : 1;
    }
    /* Texto só de letras costuma ser palavra, que tem muito menos variação do que letra sorteada. */
    const classes = [[/\p{Ll}/u, 26], [/\p{Lu}/u, 26], [/\d/, 10], [/[^\p{L}\d\s]/u, 30], [/\s/, 1]].filter(([r]) => r.test(s)), palavra = /^[\p{L}\s]+$/u.test(s);
    const bits = Math.round(util * (palavra ? 2.6 : Math.log2(Math.max(10, classes.reduce((a, [, k]) => a + k, 0)) * 0.6)));
    const nivel = bits < 36 ? 0 : bits < 65 ? 1 : 2;
    return { nivel, bits, nome: ["fraca", "razoável", "boa"][nivel], motivo: ["é curta, repetida ou previsível. Uma frase de quatro ou cinco palavras sem relação entre si resolve.", "aguenta uso comum. Para dado sensível, aumente o tamanho.", "difícil de adivinhar, se você não a usa em outro lugar."][nivel] };
  };
  Cofre._interno = { derivar, cifrar, paraB64, deB64 };
  return Cofre;
});
