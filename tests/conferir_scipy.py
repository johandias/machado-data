"""Confere js/stats.js contra o SciPy/NumPy. Uso: python3 tests/conferir_scipy.py"""
import json, pathlib, subprocess, sys
import numpy as np
from scipy import stats

raiz = pathlib.Path(__file__).resolve().parent.parent
g = np.random.default_rng(3)
x = g.normal(50, 10, 60); y = 0.6 * x + g.normal(0, 8, 60); z = g.exponential(5, 60)
grupos = [g.normal(m, 3, n).round(1) for m, n in ((10, 14), (12, 20), (15, 9))]
a = g.integers(0, 3, 90); b = (a + (g.random(90) < .4) * g.integers(0, 4, 90)) % 4
serie = np.cumsum(g.normal(.4, 1, 30)).round(2)
dados = dict(x=x, y=y, z=z, grupos=grupos, a=a, b=b, serie=serie)
js = """
const S=require(process.argv[1]);const d=JSON.parse(require('fs').readFileSync(0));
const D=S.describe(d.z),P=S.pearson(d.x,d.y),R=S.spearman(d.x,d.z),G=S.compareGroups(d.grupos),C=S.cramer(d.a,d.b),T=S.trend(d.serie);
const X=d.x.map((v,i)=>[v,d.z[i]]),O=S.ols(X,d.y,['x','z']);
console.log(JSON.stringify({media:D.mean,dp:D.sd,q1:D.q1,assim:D.skew,curt:D.kurt,ic:D.ciHi,r:P.r,rp:P.p,rho:R.r,rhop:R.p,F:G.F,Fp:G.pAnova,H:G.H,Hp:G.p,chi:C.chi2,chip:C.p,tau:T.tau,sen:T.slope,
b0:O.intercept,b1:O.coefs[0].b,b2:O.coefs[1].b,se1:O.coefs[0].se,p1:O.coefs[0].p,r2:O.r2,q2:O.q2,vif:O.coefs[0].vif,fdr:S.fdr([.01,.04,.03,.2]),eig:S.eigSym([[4,1,.5],[1,3,.2],[.5,.2,1]]).values,qchi:S.chi2Inv(.999,4),tinv:S.tInv(.95,12)}));
"""
r = json.loads(subprocess.run(["node", "-e", js, str(raiz / "js/stats.js")], input=json.dumps(dados, default=lambda v: v.tolist() if hasattr(v, "tolist") else v), capture_output=True, text=True, check=True).stdout)

X = np.column_stack([np.ones(60), x, z]); beta, *_ = np.linalg.lstsq(X, y, rcond=None); e = y - X @ beta
XtXi = np.linalg.inv(X.T @ X); s2 = e @ e / 57; se = np.sqrt(s2 * np.diag(XtXi)); h = np.einsum("ij,jk,ik->i", X, XtXi, X); sst = ((y - y.mean()) ** 2).sum()
tab = np.zeros((3, 4)); np.add.at(tab, (a, b), 1); chi = stats.chi2_contingency(tab[:, tab.sum(0) > 0], correction=False)
F = stats.f_oneway(*grupos); H = stats.kruskal(*grupos); sen = stats.theilslopes(serie)
P = stats.pearsonr(x, y); R = stats.spearmanr(x, z)
esperado = dict(media=z.mean(), dp=z.std(ddof=1), q1=np.quantile(z, .25), assim=stats.skew(z), curt=stats.kurtosis(z), ic=stats.t.interval(.95, 59, z.mean(), stats.sem(z))[1],
    r=P[0], rp=P[1], rho=R[0], rhop=R[1], F=F[0], Fp=F[1], H=H[0], Hp=H[1], chi=chi[0], chip=chi[1], tau=stats.kendalltau(range(30), serie, variant="c")[0] if len(set(serie)) < 30 else stats.kendalltau(range(30), serie)[0], sen=sen[0],
    b0=beta[0], b1=beta[1], b2=beta[2], se1=se[1], p1=2 * stats.t.sf(abs(beta[1] / se[1]), 57), r2=1 - e @ e / sst, q2=1 - ((e / (1 - h)) ** 2).sum() / sst, vif=1 / (1 - np.corrcoef(x, z)[0, 1] ** 2),
    fdr=stats.false_discovery_control([.01, .04, .03, .2]), eig=np.sort(np.linalg.eigvalsh([[4, 1, .5], [1, 3, .2], [.5, .2, 1]]))[::-1], qchi=stats.chi2.ppf(.999, 4), tinv=stats.t.ppf(.975, 12))
falhas = 0
for k, v in esperado.items():
    ok = np.allclose(r[k], v, rtol=1e-6, atol=1e-10); falhas += not ok
    print(("ok   " if ok else "FALHA"), k, r[k] if ok else f"js={r[k]} ref={v}")
print(f"{len(esperado) - falhas}/{len(esperado)} conferem"); sys.exit(falhas > 0)
