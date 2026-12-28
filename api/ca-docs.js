// Documentos da Central Administrativa (lançamentos, cadastros, sugestões...). Cada documento é um JSON, como no Artifact.
//   GET  /api/ca-docs?col=hlan              → todos os documentos da coleção que a pessoa pode ler
//   GET  /api/ca-docs?col=cfg&id=metas      → um documento
//   GET  /api/ca-docs?nomes=uuid,uuid       → { uuid: { name } } (quem mandou cada sugestão)
//   POST /api/ca-docs { col, id, dados }    → grava (cria ou substitui)
//   POST /api/ca-docs { col, id, remover: true } → apaga
//   POST /api/ca-docs { col: "ti_notas", id, receber: true } → o financeiro confirma que a nota do TI chegou (vale também para quem é só consulta no TI)
// Regras (api/_lib/ca.js): cada coleção pertence a uma área; consulta lê, gestor grava; o administrador faz tudo.
// Sugestões (sug): cada pessoa lê e grava só a sua; o administrador lê e responde todas. Produtividade (eqp): o administrador e quem tem a chave "Ver Produtividade da equipe" em Usuários.
import { consulta, rota } from "./_lib/db.js";
import { comLogin, lerJSON, ok, erro } from "./_lib/auth.js";
import { colecaoValida, podeLer, erroGravar, temCentral, areaDaColecao } from "./_lib/ca.js";
import { auditar } from "./_lib/auditoria.js";
import { mesmoConteudo } from "./_lib/ct.js";
import { msgsDe } from "./fc-publico.js";
import { encerrarParados } from "./_lib/fc.js";
import { decide, negado, MSG_NEGADO } from "./_lib/permissoes.js";

const MAX_DOC = 3_500_000;
// Registro de alterações e exclusões: guarda como estava antes (documentos grandes, como as partes das bases, entram só com o tamanho)
const COM_REGISTRO = new Set(["hlan", "loc_imv", "loc_aloj", "loc_link", "fc_at", "fc_sol", "fc_faq", "ti_notas", "ti_cfg", "ti_aquis", "cfg"]);
// A tela grava { j: "<registro em texto>", em }; excluir grava o registro { id, del: true }.
const marcadoExcluido = d => { if (d.del === true) return true; if (typeof d.j !== "string") return false; try { return JSON.parse(d.j)?.del === true; } catch { return false; } };
const resumo = d => { const t = JSON.stringify(d ?? null); return t.length > 20000 ? { tamanho: t.length } : d; };
// Conversa do Fale Conosco: mensagem do colaborador que chegou enquanto a tela do atendimento estava aberta não se perde ao salvar
function juntarMensagens(salvo, novo) {
  if (!salvo || !Array.isArray(salvo.msgs)) return novo;
  const tem = new Set(msgsDe(novo).map(m => m.de + "|" + m.em + "|" + m.t));
  const faltam = salvo.msgs.filter(m => m.de === "c" && !tem.has(m.de + "|" + m.em + "|" + m.t));
  if (!faltam.length) return novo;
  const msgs = msgsDe(novo).concat(faltam).sort((a, b) => String(a.em || "").localeCompare(String(b.em || "")));
  const ultimaDoColab = msgs[msgs.length - 1].de === "c";
  return { ...novo, msgs, ...(salvo.ult_col ? { ult_col: salvo.ult_col } : {}), ...(ultimaDoColab && novo.st === "RESOLVIDO" ? { st: "NOVA" } : {}) };
}
const idValido = id => typeof id === "string" && id.length > 0 && id.length <= 200;

export const GET = rota(comLogin(async (_req, q, u) => {
  if (!temCentral(u)) return erro("Seu acesso não inclui a Central Administrativa.", 403);
  if (q.get("nomes") !== null) {
    const ids = (q.get("nomes") || "").split(",").map(s => s.trim()).filter(s => /^[0-9a-f-]{36}$/.test(s)).slice(0, 100);
    if (!ids.length) return ok({});
    const l = await consulta("select id::text as id, nome from usuarios where id = any($1::uuid[])", [ids]);
    return ok(Object.fromEntries(l.map(x => [x.id, { name: x.nome }])));
  }
  const col = q.get("col");
  if (!colecaoValida(col)) return erro("Coleção inválida.", 400);
  if (col === "fc_sol") await encerrarParados(consulta).catch(() => {});
  if (!podeLer(u, col)) return erro("Seu acesso não inclui esta área.", 403);
  if (q.get("quem") !== null || q.get("hist") !== null) return registro(u, col, q);
  const id = q.get("id");
  if (id !== null) {
    if (!idValido(id)) return erro("Id inválido.", 400);
    if (col === "sug" && !u.admin && id !== u.id) return ok({ existe: false });
    const [r] = await consulta("select dados from ca_docs where colecao = $1 and id = $2", [col, id]);
    return ok(r ? { existe: true, id, dados: r.dados } : { existe: false });
  }
  const linhas = col === "sug" && !u.admin
    ? await consulta("select id, dados from ca_docs where colecao = $1 and id = $2", [col, u.id])
    : await consulta("select id, dados from ca_docs where colecao = $1 order by atualizado_em", [col]);
  return ok({ docs: linhas.map(r => ({ id: r.id, dados: r.dados })) });
}, { modulo: null }));

export const POST = rota(comLogin(async (request, _q, u) => {
  if (!temCentral(u)) return erro("Seu acesso não inclui a Central Administrativa.", 403);
  const c = await lerJSON(request); if (!c) return erro("Dados inválidos.", 400);
  const { col, id } = c;
  if (!colecaoValida(col) || !idValido(id)) return erro("Coleção ou id inválido.", 400);
  if (col === "ti_notas" && c.receber === true) return receberNotaTI(u, id);
  let e = erroGravar(u, col, id);
  // Permissões por área (Incluir / Editar / Excluir). Negar vale sempre; permitir só vale para quem já tem a área. Coleções que dependem
  // de chave (cfg, partes, eqp), sugestões e dúvidas frequentes seguem só as regras de sempre.
  const area = areaDaColecao(col);
  if (area && (!u.admin || negado(u, area + ".incluir") || negado(u, area + ".editar") || negado(u, area + ".excluir"))) {
    const [ja] = c.remover ? [true] : await consulta("select 1 from ca_docs where colecao = $1 and id = $2", [col, id]);
    const pid = c.remover ? area + ".excluir" : ja ? area + ".editar" : area + ".incluir";
    if (negado(u, pid)) return erro(MSG_NEGADO, 403);
    if (!u.admin && e && u.modulos[area] && decide(u, pid, false)) e = null;
  }
  if (e) return erro(e, 403);
  if (c.remover) {
    const [antes] = COM_REGISTRO.has(col) ? await consulta("select dados from ca_docs where colecao = $1 and id = $2", [col, id]) : [];
    await consulta("delete from ca_docs where colecao = $1 and id = $2", [col, id]);
    if (antes) await auditar(request, u, "central.excluir", { tipo: "central", id: col + "/" + id, nome: col }, resumo(antes.dados), null);
    return ok({ removido: true });
  }
  let d = c.dados;
  if (!d || typeof d !== "object" || Array.isArray(d)) return erro("Dados inválidos.", 400);
  const [antes] = COM_REGISTRO.has(col) ? await consulta("select dados from ca_docs where colecao = $1 and id = $2", [col, id]) : [];
  if (col === "fc_sol" && antes) d = juntarMensagens(antes.dados, d);
  const txt = JSON.stringify(d);
  if (txt.length > MAX_DOC) return erro("O registro ficou grande demais para guardar.", 413);
  await consulta(`insert into ca_docs (colecao, id, dados, atualizado_por) values ($1, $2, $3::jsonb, $4)
                  on conflict (colecao, id) do update set dados = excluded.dados, atualizado_por = excluded.atualizado_por, atualizado_em = now()`,
    [col, id, txt, u.id]);
  // Item que veio da planilha e é excluído pela primeira vez: a exclusão chega como registro novo { del: true } e também fica registrada.
  if (!antes && COM_REGISTRO.has(col) && marcadoExcluido(d)) await auditar(request, u, "central.excluir", { tipo: "central", id: col + "/" + id, nome: col }, null, resumo(d));
  // Lançamento ou cadastro novo: fica registrado quem lançou (antes só ficavam as alterações e exclusões)
  else if (!antes && COM_REGISTRO.has(col)) await auditar(request, u, "central.incluir", { tipo: "central", id: col + "/" + id, nome: col }, null, resumo(d));
  if (antes && !mesmoConteudo(antes.dados, d)) await auditar(request, u, marcadoExcluido(d) ? "central.excluir" : "central.editar", { tipo: "central", id: col + "/" + id, nome: col }, resumo(antes.dados), resumo(d));
  return ok({ salvo: true });
}, { modulo: null }));

// Registro de quem lançou e quem alterou (somente leitura). Só o administrador e quem grava na área (gestor); quem só consulta não vê.
//   GET /api/ca-docs?col=hlan&quem=1        → { docs: { id: { cri: {nome, em}|null, alt: {nome, em}|null, n } } }
//   GET /api/ca-docs?col=loc_imv&hist=ID    → { itens: [{ em, nome, acao, antes, depois }], atual: {nome, em}|null }
async function registro(u, col, q) {
  if (!COM_REGISTRO.has(col)) return erro("Esta área não tem registro de alterações.", 400);
  if (!u.admin && erroGravar(u, col, null)) return erro("Só quem lança ou altera nesta área vê o registro.", 403);
  if (q.get("hist") !== null) {
    const id = q.get("hist");
    if (!idValido(id)) return erro("Id inválido.", 400);
    const itens = await consulta(`select em, ator_nome as nome, acao, antes, depois from auditoria
                                   where alvo_tipo = 'central' and alvo_id = $1 order by id desc limit 60`, [col + "/" + id]);
    const [a] = await consulta(`select coalesce(us.nome, '') as nome, d.atualizado_em as em from ca_docs d left join usuarios us on us.id = d.atualizado_por
                                 where d.colecao = $1 and d.id = $2`, [col, id]);
    return ok({ itens, atual: a && a.nome ? { nome: a.nome, em: a.em } : null });
  }
  const docs = {};
  for (const r of await consulta(`select d.id, coalesce(us.nome, '') as nome, d.atualizado_em as em from ca_docs d
                                    left join usuarios us on us.id = d.atualizado_por where d.colecao = $1`, [col]))
    docs[r.id] = { cri: null, alt: r.nome ? { nome: r.nome, em: r.em } : null, n: 0 };
  for (const r of await consulta(`select substr(alvo_id, $2) as id, count(*)::int as n,
                                         (array_agg(ator_nome order by id) filter (where acao = 'central.incluir'))[1] as cn,
                                         (array_agg(em order by id) filter (where acao = 'central.incluir'))[1] as ce
                                    from auditoria where alvo_tipo = 'central' and alvo_id like $1 group by 1`, [col + "/%", col.length + 2])) {
    const x = docs[r.id] || (docs[r.id] = { cri: null, alt: null, n: 0 });
    x.n = r.n; if (r.cn) x.cri = { nome: r.cn, em: r.ce };
  }
  return ok({ docs });
}

// Financeiro (TI → Consulta) só pode fazer isto: marcar como "Entregue ao financeiro" uma nota que está "Nota comigo" (com o setor de compras).
// O servidor muda só a situação; o resto da nota fica como Compras cadastrou.
async function receberNotaTI(u, id) {
  if (!u.admin && !(u.modulos && u.modulos.ti)) return erro("Seu acesso não inclui o Setor de TI.", 403);
  if (negado(u, "ti.ver")) return erro(MSG_NEGADO, 403);
  const [r] = await consulta("select dados from ca_docs where colecao = 'ti_notas' and id = $1", [id]);
  let n = null; try { n = r && r.dados && r.dados.j ? JSON.parse(r.dados.j) : null; } catch { n = null; }
  if (!n || n.del) return erro("Esta nota ainda não está registrada no sistema pelo setor de compras.", 404);
  if (n.st === "entregue") return erro("Esta nota já foi confirmada como entregue ao financeiro.", 409);
  if (n.st !== "comigo") return erro("Só dá para confirmar notas que estão com o setor de compras.", 409);
  const em = new Date().toISOString();
  n.st = "entregue"; n.stEm = em; n.recebPor = u.nome;
  n.hist = (Array.isArray(n.hist) ? n.hist : []).concat([{ st: "entregue", em, por: u.nome, fin: true }]);
  await consulta("update ca_docs set dados = $2::jsonb, atualizado_por = $3, atualizado_em = now() where colecao = 'ti_notas' and id = $1",
    [id, JSON.stringify({ j: JSON.stringify(n), em }), u.id]);
  return ok({ salvo: true, nota: n });
}
