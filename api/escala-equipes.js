// Escala das equipes de campo para a Central de Indicadores (Farol): por prefixo e dia, quantas pessoas trabalham, folgam ou faltam.
//   GET /api/escala-equipes?de=2026-12-01&ate=2026-12-31   com o cabeçalho  x-chave: <ESCALA_CHAVE>
// Acesso só com a chave combinada entre os dois sistemas (variável ESCALA_CHAVE na Vercel dos dois lados). Sem a variável, a rota fica fechada.
// Só leitura e só números por equipe: nenhum nome ou chapa sai daqui. A conta fica em _lib/escala-equipes.js.
import { createHash, timingSafeEqual } from "node:crypto";
import { consulta, rota, ok, erro } from "./_lib/db.js";
import { escalaEquipes, dn } from "./_lib/escala-equipes.js";

const h = t => createHash("sha256").update(String(t)).digest();
const chaveOk = rec => { const c = process.env.ESCALA_CHAVE; return !!c && c.length >= 24 && !!rec && timingSafeEqual(h(c), h(rec)); };
const DATA = /^\d{4}-\d{2}-\d{2}$/;

export const GET = rota(async (request, q) => {
  if (!chaveOk(request.headers.get("x-chave"))) return erro("Acesso negado.", 401);
  const de = String(q.get("de") || ""), ate = String(q.get("ate") || "");
  if (!DATA.test(de) || !DATA.test(ate) || de > ate) return erro("Período inválido.", 400);
  if (dn(ate) - dn(de) > 92) return erro("Período grande demais (até 93 dias).", 400);
  const rows = await consulta("select col, id, data from jornada_docs where col in ('emps', 'cic', 'fer', 'aj')");
  const S = { emps: [], cic: [], fer: [], aj: {} };
  for (const r of rows) {
    if (r.col === "aj") { const m = {}; for (const [k, v] of Object.entries((r.data && r.data.m) || {})) if (v) m[k] = v; S.aj[r.id] = m; }
    else S[r.col].push(r.data);
  }
  return ok({ ...escalaEquipes(S, de, ate), geradoEm: new Date().toISOString() });
});
