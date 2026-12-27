/**
 * Ponte opcional com o serviço local em Python (python/machado_servico.py).
 * Se o serviço não estiver no ar, nada muda: o site inteiro continua calculando no navegador.
 * Só fala com esta máquina (127.0.0.1, localhost ou ::1): qualquer outro endereço é recusado, venha da tela ou do localStorage.
 */
(function (root, factory) {
  const Py = factory();
  if (typeof module === "object" && module.exports) module.exports = Py; else root.Py = Py;
})(typeof self !== "undefined" ? self : globalThis, function () {
  const Py = { base: "http://127.0.0.1:8799", state: null, checked: false, codigo: "", permitido: true }; // codigo: pareamento do /sql, mostrado no terminal; só em memória
  try { const p = localStorage.getItem("machado-python-ativo"); if (p === "0") Py.permitido = false; } catch {}
  /** Devolve a origem limpa quando o endereço é desta máquina; null para todo o resto. */
  Py.local = function (b) {
    let u; try { u = new URL(String(b)); } catch { return null; }
    return u.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) && !u.username && !u.password && /^\/?$/.test(u.pathname) && !u.search && !u.hash ? u.origin : null;
  };
  try { const g = localStorage.getItem("machado-python"), b = g && Py.local(g); if (b) Py.base = b; else if (g) localStorage.removeItem("machado-python"); } catch {}
  Py.setBase = function (b) {
    const u = Py.local(b); if (!u) throw new Error("O serviço local só pode estar nesta máquina: use http://127.0.0.1 e a porta.");
    Py.base = u; Py.state = null; Py.checked = false; try { localStorage.setItem("machado-python", u); } catch {}
  };
  Py.setPermitido = function (on) {
    Py.permitido = !!on;
    Py.state = null;
    Py.checked = false;
    try { localStorage.setItem("machado-python-ativo", Py.permitido ? "1" : "0"); } catch {}
  };
  const alvo = rota => { const u = Py.local(Py.base); if (!u) throw new Error("Endereço do serviço recusado: ele não é desta máquina."); return u + rota; };
  /** Procura o serviço uma vez por sessão. Devolve null quando não há nada ouvindo ou quando o usuário desligou o uso. */
  Py.check = async function (ms = 1200) {
    if (!Py.permitido) { Py.state = null; Py.checked = true; return null; }
    if (Py.checked) return Py.state;
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
    try { const r = await fetch(alvo("/saude"), { signal: ac.signal, redirect: "error", credentials: "omit" }); Py.state = r.ok ? await r.json() : null; }
    catch { Py.state = null; }
    finally { clearTimeout(t); Py.checked = true; }
    return Py.state;
  };
  Py.recheck = function (ms = 1200) { Py.checked = false; return Py.check(ms); };
  Py.has = recurso => !!(Py.permitido && Py.state && Py.state.recursos && Py.state.recursos.includes(recurso));
  Py.post = async function (rota, corpo, ms = 120000) {
    if (!Py.permitido) return { erro: "O uso do serviço Python local está desativado nas configurações desta seção." };
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
    try {
      const r = await fetch(alvo(rota), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rota === "/sql" ? { codigo: Py.codigo, ...corpo } : corpo), redirect: "error", credentials: "omit", signal: ac.signal });
      const j = await r.json().catch(() => ({ erro: "Resposta ilegível do serviço." }));
      if (!r.ok && !j.erro) throw new Error("O serviço respondeu " + r.status);
      return j;
    } catch (e) { return { erro: e.name === "AbortError" ? "O serviço demorou demais e a chamada foi cancelada." : e.message }; }
    finally { clearTimeout(t); }
  };
  Py.desligar = async function () {
    const r = await Py.post("/desligar", {}, 4000);
    if (r && r.ok) { Py.state = null; Py.checked = true; }
    return r;
  };
  return Py;
});
