// Escala das equipes de campo, dia a dia, para a Central de Indicadores (meta da produção: equipe que não trabalha não tem meta).
// Função pura, sem banco: recebe os documentos da Jornada (emps, cic, fer, aj) e devolve, por prefixo e dia, quantas pessoas
// estão em cada código. Repete a regra da tela site/jornada.html (base, slot e timeline, com PONTO desligado):
// ajuste do dia > ciclo da pessoa (repouso, feriado da base) > desligado depois da saída.
// Os ciclos e feriados padrão (DEFC, DEFF) são cópia dos da tela; o teste testes/escala-equipes.test.mjs confere que continuam iguais.
// Só números saem daqui: nenhum nome ou chapa.

export const VIG = "2026-12-16", FIM = "2028-01-15", ANC = "2026-12-14";
export const WORK = new Set(["T", "AR", "TF"]), REST = new Set(["F", "SA", "FC", "FO", "FE"]), AUS = new Set(["FER", "AF", "FJ", "FI", "SB"]);
// Situação da equipe no dia, pela contagem das pessoas (a regra de equipe parcial ainda depende da decisão do usuário)
export const SIT = { TRAB: "trabalha", PARC: "parcial", FOLGA: "folga", AUS: "ausente", SEM: "sem escala" };

export const DEFC = [{ id: "12x36", p: "TF", reg12: true }, { id: "5x2-SD", p: "TTTTTFF".repeat(4) }, { id: "DS-SEG", p: "FTTTTTF".repeat(4) },
  { id: "SS-ROD", p: "TTTTFFT".repeat(3) + "TTTTTFF" }, { id: "SS-QZ", p: "TTTTFFTTTTTTFF".repeat(2) }, { id: "PL16-4x2", p: "AABBFF", ferT: true },
  { id: "PL16-6S", p: "BBBFAAFFFFBBBBBFAAAFFFBBBFAAAAAAFFAAAFFBBB", ferT: true }, { id: "PL8-2x1", p: "TTF", ferT: true }];
export const DEFF = ["2026-12-25", "2027-01-01", "2027-03-26", "2027-04-21", "2027-05-01", "2027-07-28", "2027-09-07", "2027-10-12", "2027-11-02",
  "2027-11-15", "2027-11-20", "2027-12-25", "2028-01-01"].map(d => ({ data: d, base: "Todas" }));

const p2 = n => String(n).padStart(2, "0");
export const dn = s => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
export const ds = n => { const t = new Date(n * 864e5); return t.getUTCFullYear() + "-" + p2(t.getUTCMonth() + 1) + "-" + p2(t.getUTCDate()); };
const eom = n => { const t = new Date(n * 864e5); return Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0) / 864e5; };
const nrm = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
export const PREFIXO = /^[A-Z]{2}-[A-Z]{3}-[A-Z]\d{3}[A-Z]$/;

// Ciclos e feriados como a tela monta: os do banco por cima dos padrão; "excl" tira um padrão
export function montaCiclos(docs) {
  const v = (docs || []).filter(c => c && c.id && c.p && c.p.length >= 1 && c.p.length <= 56), dos = new Set(v.map(c => c.id));
  const ex = new Set((docs || []).filter(c => c && c.excl).map(c => c.id));
  return DEFC.filter(c => !dos.has(c.id) && !ex.has(c.id)).concat(v.filter(c => !c.excl));
}
export function montaFeriados(docs) {
  const v = (docs || []).filter(f => f && f.data), k = f => f.data + "|" + nrm(f.base), dos = new Set(v.map(k));
  return DEFF.filter(f => !dos.has(k(f))).concat(v.filter(f => !f.excl));
}

// Código de cada pessoa em cada dia de [A, B] (números de dia). Mesma ordem da tela: ajuste > desligado > ciclo.
export function codigos(e, ctx, A, B) {
  const cic = ctx.cic.find(c => c.id === e.ciclo), aj = ctx.aj[e.mat] || {};
  const off = e.off != null && e.off !== "" ? +e.off : 7 * (+e.desloc || 0);
  const ferSet = ctx.ferPor;
  const base = n => {
    if (e.saida && n > dn(e.saida)) return "DES";
    if (!cic) return "?";
    const L = cic.p.length, k = cic.p[(((n - dn(ANC)) + off) % L + L) % L];
    if (k == null) return "?";
    if (k === "F") return "F";
    if (cic.reg12) return "T";
    const s = ds(n);
    if (ferSet.has(s + "|TODAS") || ferSet.has(s + "|" + nrm(e.base))) return cic.ferT ? "TF" : "FE";
    return "T";
  };
  const D = {};
  for (let n = A; n <= B; n++) { const b = base(n), a = aj[ds(n)]; D[n] = { a, c: b === "DES" ? "DES" : a && a.c ? a.c : b }; }
  // Trabalho no repouso (AR) agenda a folga obrigatória: primeiro uma FC lançada no mês, senão o próximo dia de trabalho até o fim do mês
  const usado = new Set();
  for (let n = A; n <= B; n++) {
    if (D[n].c !== "AR") continue;
    const prazo = e.regime === "EQ" ? n + 10 : eom(n);
    let f = null;
    for (let k = Math.max(A, e.regime === "EQ" ? n + 1 : dn(ds(n).slice(0, 8) + "01")); k <= Math.min(B, prazo); k++) { const x = D[k]; if (x && !usado.has(k) && x.a && x.a.c === "FC") { f = k; break; } }
    if (f === null) for (let k = n + 1; k <= Math.min(B, prazo); k++) { const x = D[k]; if (x && !usado.has(k) && (x.c === "T" || x.c === "SB")) { f = k; x.c = "FO"; break; } }
    if (f !== null) usado.add(f);
  }
  const out = {};
  for (let n = A; n <= B; n++) out[ds(n)] = D[n].c;
  return out;
}

// Situação da equipe pela contagem do dia: alguém trabalhando = trabalha (ou parcial, se faltou gente); ninguém = folga ou ausente
export function situacao(q) {
  const n = q.n || 0, t = q.trab || 0, r = q.rep || 0, a = q.aus || 0;
  if (!n || (!t && !r && !a)) return SIT.SEM;
  if (t && t === n) return SIT.TRAB;
  if (t) return SIT.PARC;
  return r >= a ? SIT.FOLGA : SIT.AUS;
}

// Resultado: { de, ate, equipes: { PREFIXO: { base, tipo, n, dias: { "AAAA-MM-DD": { n, trab, rep, aus, br, cod: { T: 2, F: 1 }, sit } } } } }
export function escalaEquipes({ emps = [], cic = [], fer = [], aj = {} }, de, ate) {
  const ini = de < VIG ? VIG : de, fim = ate > FIM ? FIM : ate;
  const ctx = { cic: montaCiclos(cic), aj, ferPor: new Set(montaFeriados(fer).map(f => f.data + "|" + nrm(f.base))) };
  const res = { de: ini, ate: fim, vigencia: VIG, equipes: {} };
  if (ini > fim) return res;
  const A = dn(ini), B = dn(fim), A0 = A - 35, B0 = B + 15;   // margem igual à da tela, para a folga obrigatória cair no lugar certo
  for (const e of emps) {
    if (!e || !e.mat || e.ex) continue;
    const eq = nrm(e.equipe);
    if (!PREFIXO.test(eq)) continue;   // administrativos e "sem equipe" não entram
    const C = codigos({ ...e, regime: e.regime || "CC" }, ctx, A0, B0);
    const E = res.equipes[eq] || (res.equipes[eq] = { base: e.base || "", tipo: e.tpe || "", n: 0, dias: {} });
    let ativo = false;
    for (let n = A; n <= B; n++) {
      const d = ds(n), c = C[d];
      if (c === "DES") continue;   // já saiu: não conta na equipe
      ativo = true;
      const q = E.dias[d] || (E.dias[d] = { n: 0, trab: 0, rep: 0, aus: 0, br: 0, cod: {} });
      q.n++; q.cod[c] = (q.cod[c] || 0) + 1;
      if (WORK.has(c)) q.trab++; else if (REST.has(c)) q.rep++; else if (AUS.has(c)) q.aus++; else q.br++;
    }
    if (ativo) E.n++;
  }
  for (const E of Object.values(res.equipes)) for (const q of Object.values(E.dias)) q.sit = situacao(q);
  return res;
}
