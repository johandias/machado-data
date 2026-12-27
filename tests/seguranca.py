#!/usr/bin/env python3
"""Uso: python3 tests/seguranca.py. Confere o serviço local com um pyodbc de mentira: nenhum banco é aberto."""
import contextlib, http.client, importlib, io, json, os, sys, threading, types

sys.dont_write_bytecode = True
sys.path.insert(0, os.environ.get("MACHADO_PYTHON") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "python"))
import machado_servico as m

BANCO = {"exec": [], "rollback": 0, "close": 0, "erro": None, "linhas": 3, "autocommit": None}


class Cursor:
    description = [("a",)]

    def execute(self, q):
        BANCO["exec"].append(q)
        if BANCO["erro"]:
            raise RuntimeError(BANCO["erro"])

    def fetchmany(self, n):
        return [(i,) for i in range(min(n, BANCO["linhas"]))]


class Conexao:
    timeout = 0

    def cursor(self): return Cursor()
    def rollback(self): BANCO["rollback"] += 1
    def commit(self): raise AssertionError("commit nunca pode acontecer")
    def close(self): BANCO["close"] += 1


def conectar(texto, timeout=0, autocommit=None):
    BANCO["autocommit"] = autocommit
    BANCO["cn"] = Conexao()
    return BANCO["cn"]


falso = types.ModuleType("pyodbc")
falso.connect = conectar
sys.modules["pyodbc"] = falso
m.PERMITIR_SQL = True
srv = m.ThreadingHTTPServer(("127.0.0.1", 0), m.Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
PORTA, BOA = srv.server_port, "http://127.0.0.1:8787"
CN = "Driver={ODBC Driver 18 for SQL Server};Server=x;UID=leitor;PWD=Segr3do!x;Encrypt=yes"
log = io.StringIO()


def pedir(rota="/testes", corpo=None, metodo="POST", cru=None, **cab):
    h = {"Host": "127.0.0.1:%d" % PORTA, "Origin": BOA, "Content-Type": "application/json"}
    h.update({k.replace("_", "-"): v for k, v in cab.items()})
    dados = cru if cru is not None else json.dumps(corpo if corpo is not None else {}).encode()
    c = http.client.HTTPConnection("127.0.0.1", PORTA, timeout=10)
    c.putrequest(metodo, rota, skip_host=True, skip_accept_encoding=True)
    for k, v in h.items():
        if v is not None:
            c.putheader(k, v)
    if metodo == "POST":
        c.putheader("Content-Length", str(len(dados)))
    with contextlib.redirect_stderr(log), contextlib.redirect_stdout(log):
        c.endheaders(dados if metodo == "POST" else None)
        r = c.getresponse()
        txt = r.read().decode()
    return r.status, r.headers, (json.loads(txt) if txt else None)


def sql(q, **extra):
    BANCO["exec"].clear()
    corpo = {"codigo": m.PAR.mostrar(), "conexao": CN, "consulta": q, **extra}
    return pedir("/sql", corpo)[2]


ok = ruim = 0


def t(nome, f):
    global ok, ruim
    try:
        f(); ok += 1
    except Exception as e:
        ruim += 1
        print("FALHA", nome, "\n     ", type(e).__name__, str(e)[:300])


def cors():
    assert pedir("/saude", metodo="GET")[1]["Access-Control-Allow-Origin"] == BOA
    for o in ("https://mal.example", "null", "http://127.0.0.1:87870", "http://127.0.0.1:8787.mal.example", "https://127.0.0.1:8787", "http://localhost:8788"):
        s, h, _ = pedir("/saude", metodo="GET", Origin=o)
        assert s == 403 and h["Access-Control-Allow-Origin"] is None, o
        s, h, _ = pedir("/sql", metodo="OPTIONS", Origin=o)
        assert s == 403 and h["Access-Control-Allow-Origin"] is None, o
t("CORS só para origem exata da lista", cors)


def previa():
    s, h, _ = pedir("/sql", metodo="OPTIONS", Access_Control_Request_Private_Network="true")
    assert s == 204 and h["Access-Control-Allow-Origin"] == BOA and h["Access-Control-Allow-Private-Network"] == "true"
t("prévia do navegador atendida para a origem certa", previa)


def nulo():
    m.ORIGENS.add("null")
    try:
        assert pedir("/saude", metodo="GET", Origin="null")[0] == 200
    finally:
        m.ORIGENS.discard("null")
    assert pedir("/saude", metodo="GET", Origin="null")[0] == 403
t("origem null só com opção explícita", nulo)


def host():
    for h in ("mal.example", "mal.example:%d" % PORTA, "127.0.0.1", "127.0.0.1:1", "127.0.0.1.mal.example:%d" % PORTA, "", None):
        assert pedir("/saude", metodo="GET", Host=h)[0] in (400, 421), h
        assert pedir("/testes", Host=h)[0] in (400, 421), h
    assert pedir("/saude", metodo="GET", Host="localhost:%d" % PORTA)[0] == 200
t("Host de fora é recusado (DNS rebinding)", host)


def tipo():
    for c in ("text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", "text/plain; application/json", None):
        assert pedir("/testes", Content_Type=c)[0] == 415, c
    assert pedir("/testes", Content_Type="application/json; charset=utf-8")[0] == 200
    assert pedir("/testes", Origin=None)[0] == 403
t("POST exige application/json e origem", tipo)

t("corpo que não é objeto JSON é recusado sem traceback", lambda: [(_ for _ in ()).throw(AssertionError(c)) for c in (b"[1]", b"{", b"\xff") if pedir("/testes", cru=c)[0] != 400])


def par():
    for c in (None, "", "ERRADO", 5, ["x"]):
        BANCO["exec"].clear()
        r = pedir("/sql", {"codigo": c, "conexao": CN, "consulta": "SELECT 1"})[2]
        assert "erro" in r and not BANCO["exec"], c
    m.PAR.novo()
    antes = m.PAR.codigo
    for _ in range(m.PAR.ERROS):
        pedir("/sql", {"codigo": "BBBB-BBBB", "conexao": CN, "consulta": "SELECT 1"})
    assert m.PAR.codigo != antes
    assert "linhas" in sql("SELECT 1", codigo=m.PAR.mostrar().lower())
    assert m.PAR.codigo not in json.dumps(pedir("/saude", metodo="GET")[2])
    assert len({m.Pareamento().codigo for _ in range(200)}) == 200
t("/sql só com o código do terminal, que muda após erros", par)

PASSAM = ["SELECT 1", "select a, b from t where x = 'DROP TABLE; --' ;", "SELECT [update], [into] FROM [delete]", "WITH a AS (SELECT 1 x) SELECT * FROM a",
          "SELECT 1 UNION ALL SELECT 2", "SELECT 1 -- ; DROP TABLE t", "/* INSERT /* aninhado */ x */ SELECT 'it''s'", 'SELECT "drop" FROM t', "SELECT a FROM t ORDER BY a OFFSET 0 ROWS FETCH NEXT 10 ROWS ONLY",
          "SELECT CASE WHEN x=1 THEN 'a' ELSE 'b' END FROM t", "SELECT 1e5, 0xFF, 1.5 FROM t", "SELECT descrição FROM vendas WHERE dt_update > 1", "SELECT * FROM t WHERE a IN (SELECT b FROM c) AND d = N'EXEC'"]
BARRADAS = ["SELECT 1; DROP TABLE t", "SELECT 1 DROP TABLE t", "WITH a AS (SELECT 1 x) DELETE FROM t", "SELECT * INTO n FROM t", "SELECT 1/**/INTO/**/n", "SELECT * FROM OPENROWSET('a','b','c')", "SELECT * FROM OPENQUERY(x,'DELETE t')",
            "SELECT 1; EXEC xp_cmdshell 'dir'", "SELECT 1 eXeC sp_who", "SELECT 1DROP TABLE t", "SELECT 1eDROP TABLE t", "SELECT 0xAEXEC sp_who", "SELECT 1.DROP TABLE t", "SELECT 'a'DROP TABLE t", "SELECT [a]DROP TABLE t", "SELECT 1 SELECT 2", "SELECT NEXT VALUE FOR s",
            "SELECT 1 WAITFOR DELAY '1:00'", "UPDATE t SET a=1", "DROP TABLE t", "", "   ", "-- SELECT", "SELECT 'aberto", "SELECT [aberto", "SELECT 1 /* aberto", "SELECT 1 \u2003DROP TABLE t", "SELECT 1 \uff24ROP TABLE t", "SELECT {fn now()}", "{call x}", "SELECT * FROM t WITH (TABLOCKX)", "SELECT 1;;DROP TABLE t", "SELECT '\\'; DROP TABLE t --'", "SELECT 1 -- x\rDROP TABLE t", "EXEC('select 1')", "SELECT 1\x00"]


def passam():
    for q in PASSAM:
        r = sql(q)
        assert "linhas" in r and len(BANCO["exec"]) == 1, (q, r)
t("consultas de leitura legítimas passam", passam)


def barradas():
    for q in BARRADAS:
        r = sql(q)
        assert "erro" in r and not BANCO["exec"], (q, r, BANCO["exec"])
t("escrita, várias instruções e truques de texto não chegam ao banco", barradas)
t("o banco recebe a consulta sem comentários", lambda: (sql("SELECT 'a--b' /* x */ FROM t -- fim"), exec("assert BANCO['exec'] == [\"SELECT 'a--b'   FROM t\"], BANCO['exec']", globals())))


def rollback():
    a, f = BANCO["rollback"], BANCO["close"]
    sql("SELECT 1")
    BANCO["erro"] = "falhou"
    sql("SELECT 1")
    BANCO["erro"] = None
    assert BANCO["rollback"] == a + 2 and BANCO["close"] == f + 2 and BANCO["autocommit"] is False and BANCO["cn"].timeout == m.SQL_SEGUNDOS
t("sempre desfaz e fecha, com teto de tempo", rollback)


def limite():
    BANCO["linhas"] = 10
    r = sql("SELECT 1", limite=4)
    assert len(r["linhas"]) == 4 and r["cortado"]
    r = sql("SELECT 1", limite=10)
    assert len(r["linhas"]) == 10 and not r["cortado"]
    BANCO["linhas"] = m.SQL_LINHAS_MAX + 50
    assert len(sql("SELECT 1", limite=10 ** 9)["linhas"]) == m.SQL_LINHAS_MAX
    BANCO["linhas"] = 3
t("teto de linhas", limite)


def senha():
    log.truncate(0)
    for cn, seg in ((CN, "Segr3do!x"), ("Server=x;PWD={a;b}}c};Encrypt=yes", "a;b}c")):
        BANCO["erro"] = "falha em " + cn + " senha " + seg
        r = json.dumps(sql("SELECT 1", conexao=cn), ensure_ascii=False)
        assert seg not in r and "***" in r and "a;b" not in r, r
    BANCO["erro"] = None
    pedir("/sql?PWD=Segr3do!x", {"codigo": "x"})
    assert "Segr3do" not in log.getvalue() and "a;b" not in log.getvalue(), log.getvalue()
t("senha da conexão não aparece em erro nem no terminal", senha)


def transporte():
    assert not sql("SELECT 1")["avisos"]
    for x in ("Encrypt=no", "Encrypt=Optional", "TrustServerCertificate=yes", "trust server certificate=yes", "Encrypt=yes;Trust Server Certificate = TRUE", "encrypt = NO"):
        assert sql("SELECT 1", conexao="Driver={ODBC Driver 18 for SQL Server};Server=x;" + x)["avisos"], x
    assert sql("SELECT 1", conexao="Driver={ODBC Driver 17 for SQL Server};Server=x")["avisos"]
    for x in ("SAVEFILE=/tmp/a", "Driver=/tmp/mal.so", "FileDSN=x", "Driver={/tmp/mal.so}", "Trace=1;TraceFile=/tmp/x"):
        r = sql("SELECT 1", conexao="Server=x;" + x)
        assert "erro" in r and not BANCO["exec"], x
t("avisa conexão sem criptografia e recusa opção perigosa do driver", transporte)


def origem():
    assert m.origem_valida("http://127.0.0.1:9000/") == "http://127.0.0.1:9000"
    for x in ("*", "null", "http://*", "http://a/b", "file://x", "127.0.0.1:9000", "http://u@a"):
        try:
            m.origem_valida(x)
        except Exception:
            continue
        raise AssertionError(x)
t("--origem só aceita endereço exato", origem)

srv.shutdown()
print("%d testes ok, %d falhas" % (ok, ruim))
sys.exit(1 if ruim else 0)
