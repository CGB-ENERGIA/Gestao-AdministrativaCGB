// Cadastro de usuários e de acessos por módulo (só o administrador)
//   GET    /api/usuarios → lista (sem os excluídos)
//   POST   /api/usuarios { usuario, nome, admin?, medidas?, contratacoes? } → cria e devolve a senha temporária (mostrada uma única vez)
//   PATCH  /api/usuarios { id, usuario?, nome?, admin?, medidas?, contratacoes?, horas?, ativo?, redefinir_senha?, aprovar? }
//          aprovar: true libera um pedido de acesso (pendente) com os níveis informados. Recusar um pedido = DELETE.
//   DELETE /api/usuarios { id } → exclui. Sem nenhum registro em medidas: apaga de vez.
//          Se já participou de alguma medida: some da lista, perde o acesso e o login fica livre (a auditoria continua).
// Acessos:
//   admin        → controle total dos dois módulos (age como DP em Medidas e como gestor em Contratações)
//   medidas      → "supervisor" | "coordenador" (usuários) | "dp" (gestor) | "" (sem acesso)
//   contratacoes → "usuario" (solicitante) | "gestor" (Recrutamento) | "" (sem acesso)
//   financeiro, patrimonio, atendimento, ti (Central Administrativa) → "usuario" (consulta) | "gestor" (lança e atualiza) | "" (sem acesso).
//                  O administrador é gestor nas quatro.
//   horas        → "usuario" (analisa) | "gestor" (analisa, carrega a base, edita o cadastro) | "" (sem acesso). O administrador NÃO ganha este módulo sozinho.
// Todos os perfis veem todas as equipes; não há vínculo com a estrutura de equipes.
// Gestão de usuários (acrescentada em 02/12/2026):
//   GET    /api/usuarios?id=…  → ficha: dados, permissões efetivas (de onde vem cada uma), exceções, histórico de auditoria e de acessos
//   PATCH  { …, perfil_acesso?, permissoes?, suspender?, motivo?, ate? }
//          perfil_acesso: chave de um perfil personalizado, ou "" para tirar
//          permissoes: { "modulo.acao": "permitir" | "negar" | null }  (null volta a herdar do nível/perfil)
//          suspender: true | false (suspensão não apaga nada: a pessoa só não entra; "ate" = data de fim, opcional)
//   Toda mudança grava um registro em auditoria (quem, quando, antes e depois).
//   Administrador principal (usuarios.principal): quando existe, só ele cria, altera, suspende, desativa ou exclui outros
//   administradores, e ninguém altera a conta dele. Marque com: npm run usuario:principal -- --usuario seu.login
import { consulta, rota, faltaNoBanco } from "./_lib/db.js";
import { comLogin, lerJSON, ok, erro } from "./_lib/auth.js";
import { hashSenha, senhaTemporaria, normalizarUsuario, usuarioValido } from "./_lib/senha.js";
import { auditar } from "./_lib/auditoria.js";
import { efetivas, excecoesEmVigor, idEditavel, idValido } from "./_lib/permissoes.js";
import { modulosDe } from "./_lib/auth.js";

const MEDIDAS = ["supervisor", "coordenador", "dp"];
const CONTRATACOES = ["usuario", "gestor"];
const HORAS = ["usuario", "gestor"];
const FOLGAS = ["usuario", "gestor"];
const SO_ADMIN = { admin: true, modulo: null };
// Central Administrativa: campo da API → coluna do banco
const CA = { financeiro: "ca_financeiro", patrimonio: "ca_patrimonio", atendimento: "ca_atendimento", ti: "ca_ti", custos: "ca_custos" };
const CA_NIVEIS = ["usuario", "gestor"];
// Lê os níveis da Central enviados (undefined = não mexer) e confere
function lerCa(c, atual = {}) {
  const v = {};
  for (const [k, col] of Object.entries(CA)) v[k] = c[k] === undefined ? (atual[col] ?? null) : vazioParaNulo(c[k]);
  for (const k of Object.keys(CA)) if (v[k] !== null && !CA_NIVEIS.includes(v[k])) return { erro: "Nível inválido na Central Administrativa." };
  return { v, algum: Object.values(v).some(Boolean) };
}

const NOVAS_LISTA = `, principal, (suspenso and (suspenso_ate is null or suspenso_ate > now())) as suspenso, suspenso_ate, suspenso_motivo, perfil_acesso,
        (select count(*)::int from usuario_permissoes p where p.usuario_id = usuarios.id) as excecoes`;
const SELECT_LISTA = extra => `select id, usuario, nome, matricula, setor, pendente, solicitado_em, admin, perfil as medidas, contratacoes, horas_extras as horas, folgas, ca_custos as custos, ca_financeiro as financeiro, ca_patrimonio as patrimonio, ca_atendimento as atendimento, ca_ti as ti, ca_eqp as eqp, ca_upd as upd, ativo, trocar_senha,
                                          bloqueado_ate > now() as bloqueado, ultimo_acesso, criado_em${extra}
                                     from usuarios where excluido_em is null order by pendente desc, ativo desc, nome`;
// Ainda não rodou o npm run db:schema? Funciona como antes, sem os recursos novos.
const SEM_NOVAS = `, false as principal, false as suspenso, null::timestamptz as suspenso_ate, null::text as suspenso_motivo, null::text as perfil_acesso, 0 as excecoes`;
const comNovas = async (consultaNova, consultaAntiga) => { try { return await consultaNova(); } catch (e) { if (!faltaNoBanco(e)) throw e; return consultaAntiga(); } };

const vazioParaNulo = v => (v === undefined || v === null || v === "" ? null : v);
const erroAcesso = (medidas, contratacoes, horas = null) => {
  if (horas !== null && !HORAS.includes(horas)) return "Nível de Horas Extras inválido.";
  if (medidas !== null && !MEDIDAS.includes(medidas)) return "Perfil de Medidas Disciplinares inválido.";
  if (contratacoes !== null && !CONTRATACOES.includes(contratacoes)) return "Nível de Contratações inválido.";
  return null;
};
// Quantos administradores ativos existem, sem contar o usuário informado
const ID_OK = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const outrosAdmins = async id => (await consulta("select count(*)::int as n from usuarios where admin and ativo and excluido_em is null and id <> $1", [id]))[0].n;

export const GET = rota(comLogin(async (_req, q, eu) => {
  const id = q.get("id");
  if (id) return ficha(id);
  const usuarios = await comNovas(() => consulta(SELECT_LISTA(NOVAS_LISTA)), () => consulta(SELECT_LISTA(SEM_NOVAS)));
  return ok({ usuarios, eu: { id: eu.id, principal: !!eu.principal } });
}, SO_ADMIN));

// Ficha de uma pessoa: dados, permissões efetivas e o que aconteceu com ela
async function ficha(id) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return erro("Usuário não encontrado.", 404);
  const [u] = await consulta(`select id, usuario, nome, matricula, setor, pendente, admin, perfil, contratacoes, horas_extras, folgas, ca_financeiro, ca_patrimonio, ca_atendimento, ca_ti, ca_custos, ca_eqp, ca_upd, ativo, ultimo_acesso, criado_em
                                from usuarios where id = $1 and excluido_em is null`, [id]);
  if (!u) return erro("Usuário não encontrado.", 404);
  let extras = {}, excecoes = {}, perfilPerms = [], historico = [], acessos = [];
  try {
    [extras] = await consulta(`select principal, perfil_acesso, (suspenso and (suspenso_ate is null or suspenso_ate > now())) as suspenso, suspenso_em, suspenso_ate, suspenso_motivo, ger_papel from usuarios where id = $1`, [id]);
    for (const r of await consulta("select permissao, efeito from usuario_permissoes where usuario_id = $1", [id])) excecoes[r.permissao] = r.efeito;
    if (extras.perfil_acesso) { const [p] = await consulta("select permissoes from perfis_acesso where chave = $1", [extras.perfil_acesso]); perfilPerms = (p && p.permissoes) || []; }
    historico = await consulta(`select id::text as id, em, ator_nome, ator_usuario, acao, alvo_nome, alvo_id, antes, depois, detalhe from auditoria where alvo_id = $1 or ator_id = $2::uuid order by id desc limit 30`, [id, id]);
    acessos = await consulta("select id::text as id, em, evento, ip, agente from acessos_log where usuario_id = $1 order by id desc limit 20", [id]);
  } catch (e) { /* tabelas novas ainda não criadas: a ficha mostra o que existe */ }
  const modulos = modulosDe({ ...u, ...extras });
  return ok({ usuario: { ...u, ...extras }, excecoes,
    efetivas: efetivas({ admin: u.admin, usuario: u.usuario, modulos, perfilPerms, excecoes }), historico, acessos });
}

// Administrador principal (se já houver um marcado): só ele mexe em administradores, e ninguém mexe na conta dele.
async function principalAtual() { try { const [p] = await consulta("select id from usuarios where principal and excluido_em is null"); return p ? p.id : null; } catch (e) { if (!faltaNoBanco(e)) throw e; return null; } }
function erroPrincipal(eu, principalId, alvo, tornaAdmin) {
  if (!principalId) return null;
  const souEu = eu.id === principalId;
  if (alvo && alvo.id === principalId && !souEu) return "Só o administrador principal altera a própria conta.";
  if (souEu) return null;
  if (tornaAdmin || (alvo && alvo.admin)) return "Só o administrador principal cria, altera, suspende, desativa ou exclui outros administradores.";
  return null;
}
// Campos que entram no "antes e depois" da auditoria
const CAMPOS_AUD = ["usuario", "nome", "admin", "medidas", "contratacoes", "horas", "folgas", "financeiro", "patrimonio", "atendimento", "ti", "custos", "eqp", "upd", "ativo", "suspenso", "perfil_acesso"];
const diff = (a, b) => { const x = {}, y = {}; for (const k of CAMPOS_AUD) if (k in b && (a[k] ?? null) !== (b[k] ?? null)) { x[k] = a[k] ?? null; y[k] = b[k] ?? null; } return Object.keys(y).length ? [x, y] : null; };
const ator = u => ({ id: u.id, nome: u.nome, usuario: u.usuario });

export const POST = rota(comLogin(async (request, _q, eu) => {
  const c = await lerJSON(request); if (!c) return erro("Dados inválidos.", 400);
  const usuario = normalizarUsuario(c.usuario), nome = String(c.nome || "").trim(), admin = c.admin === true;
  const medidas = vazioParaNulo(c.medidas), contratacoes = vazioParaNulo(c.contratacoes), horas = vazioParaNulo(c.horas), folgas = vazioParaNulo(c.folgas);
  if (folgas !== null && !FOLGAS.includes(folgas)) return erro("Nível do Controle de Folgas inválido.", 400);
  if (!usuarioValido(usuario)) return erro("Informe o usuário (até 60 caracteres).", 400);
  if (nome.length < 3) return erro("Informe o nome completo.", 400);
  const e = erroAcesso(medidas, contratacoes, horas); if (e) return erro(e, 400);
  const ca = lerCa(c); if (ca.erro) return erro(ca.erro, 400);
  if (!admin && !medidas && !contratacoes && !horas && !folgas && !ca.algum) return erro("Escolha pelo menos um acesso: administrador, Medidas Disciplinares, Contratações, Horas Extras, Controle de Folgas ou uma área da Central.", 400);
  const ep = erroPrincipal(eu, await principalAtual(), null, admin); if (ep) return erro(ep, 403);
  const [existe] = await consulta("select 1 from usuarios where usuario = $1", [usuario]);
  if (existe) return erro(`O usuário "${usuario}" já existe.`, 409);
  const temp = senhaTemporaria();
  const [novo] = await consulta(`insert into usuarios (usuario, nome, perfil, contratacoes, horas_extras, admin, chave_pessoa, senha_hash, trocar_senha,
                                                     ca_financeiro, ca_patrimonio, ca_atendimento, ca_ti, folgas, ca_custos)
                                 values ($1, $2, $3, $4, $7, $5, null, $6, true, $8, $9, $10, $11, $12, $13) returning id`,
    [usuario, nome, medidas, contratacoes, admin, await hashSenha(temp), horas, ca.v.financeiro, ca.v.patrimonio, ca.v.atendimento, ca.v.ti, folgas, ca.v.custos]);
  await auditar(request, ator(eu), "usuario.criar", { tipo: "usuario", id: novo.id, nome: `${nome} (@${usuario})` }, null,
    { usuario, nome, admin, medidas, contratacoes, horas, folgas, ...ca.v });
  return ok({ id: novo.id, usuario, senha_temporaria: temp }, 201);
}, SO_ADMIN));

const SELECT_U = extra => `select id, usuario, nome, admin, perfil, contratacoes, horas_extras, folgas, ca_financeiro, ca_patrimonio, ca_atendimento, ca_ti, ca_custos, ca_eqp, ca_upd, ativo, pendente${extra} from usuarios where id = $1 and excluido_em is null`;
const X_NOVO = `, principal, perfil_acesso, (suspenso and (suspenso_ate is null or suspenso_ate > now())) as suspenso`;
const X_VELHO = `, false as principal, null::text as perfil_acesso, false as suspenso`;
// Administradores ativos e não suspensos, sem contar o informado
const outrosAdminsAtivos = async id => {
  const base = "select count(*)::int as n from usuarios where admin and ativo and excluido_em is null and id <> $1";
  try { return (await consulta(base + " and not (suspenso and (suspenso_ate is null or suspenso_ate > now()))", [id]))[0].n; }
  catch (e) { if (!faltaNoBanco(e)) throw e; return outrosAdmins(id); }
};

export const PATCH = rota(comLogin(async (request, _q, eu) => {
  const c = await lerJSON(request); if (!c || !c.id) return erro("Dados inválidos.", 400);
  if (!ID_OK.test(c.id)) return erro("Usuário não encontrado.", 404);
  const [u] = await comNovas(() => consulta(SELECT_U(X_NOVO), [c.id]), () => consulta(SELECT_U(X_VELHO), [c.id]));
  if (!u) return erro("Usuário não encontrado.", 404);
  if (u.pendente && !c.aprovar && c.ativo === true) return erro("Este pedido de acesso ainda não foi aprovado. Aprove escolhendo o nível em cada ambiente.", 400);
  if (c.aprovar && !u.pendente) return erro("Este pedido já foi tratado.", 409);

  const novoAdmin = c.admin === undefined ? u.admin : c.admin === true;
  const medidas = c.medidas === undefined ? u.perfil : vazioParaNulo(c.medidas);
  const contratacoes = c.contratacoes === undefined ? u.contratacoes : vazioParaNulo(c.contratacoes);
  const horas = c.horas === undefined ? u.horas_extras : vazioParaNulo(c.horas);
  const folgas = c.folgas === undefined ? (u.folgas ?? null) : vazioParaNulo(c.folgas);
  if (folgas !== null && !FOLGAS.includes(folgas)) return erro("Nível do Controle de Folgas inválido.", 400);
  const e = erroAcesso(medidas, contratacoes, horas); if (e) return erro(e, 400);
  const ca = lerCa(c, u); if (ca.erro) return erro(ca.erro, 400);
  const principalId = await principalAtual();
  const ep = erroPrincipal(eu, principalId, u, novoAdmin && !u.admin); if (ep) return erro(ep, 403);
  if (u.id === eu.id && (c.ativo === false || novoAdmin === false)) return erro("Você não pode desativar nem tirar o próprio acesso de administrador.", 400);
  if (u.id === eu.id && c.suspender === true) return erro("Você não pode suspender a si mesmo.", 400);
  if (u.id === principalId && (c.ativo === false || novoAdmin === false || c.suspender === true)) return erro("O administrador principal não pode ser rebaixado, desativado nem suspenso.", 400);
  if (!novoAdmin && !medidas && !contratacoes && !horas && !folgas && !ca.algum) return erro(c.aprovar ? "Escolha o acesso em pelo menos um ambiente para aprovar. Para não liberar nada, recuse o pedido." : "O usuário precisa ter pelo menos um acesso. Para tirar tudo, desative ou exclua o usuário.", 400);
  if (u.admin && (!novoAdmin || c.ativo === false || c.suspender === true) && (await outrosAdminsAtivos(u.id)) === 0) return erro("É preciso manter pelo menos um administrador ativo.", 400);

  // Suspensão
  let suspender = null;   // null = não mexe
  if (c.suspender !== undefined) {
    if (u.pendente) return erro("Este pedido de acesso ainda não foi aprovado.", 400);
    if (c.suspender === true) {
      const motivo = String(c.motivo || "").trim().slice(0, 300);
      if (motivo.length < 3) return erro("Informe o motivo da suspensão (de 3 a 300 caracteres).", 400);
      let ate = null;
      if (c.ate) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(String(c.ate))) return erro("Data de fim da suspensão inválida.", 400);
        ate = `${c.ate}T23:59:59-03:00`;
        if (!(new Date(ate) > new Date())) return erro("A data de fim da suspensão precisa ser no futuro.", 400);
      }
      suspender = { suspenso: true, motivo, ate };
    } else suspender = { suspenso: false };
  }
  // Perfil personalizado
  let perfilAcesso;   // undefined = não mexe
  if (c.perfil_acesso !== undefined) {
    perfilAcesso = vazioParaNulo(c.perfil_acesso);
    if (perfilAcesso !== null) {
      let achou = null;
      try { [achou] = await consulta("select chave from perfis_acesso where chave = $1", [String(perfilAcesso)]); } catch (err) { /* tabelas novas ainda não criadas */ }
      if (!achou) return erro("Perfil de acesso não encontrado.", 400);
    }
  }
  // Exceções por pessoa
  let mudancasPerm = null;
  if (c.permissoes !== undefined) {
    if (!c.permissoes || typeof c.permissoes !== "object" || Array.isArray(c.permissoes)) return erro("Permissões inválidas.", 400);
    mudancasPerm = {};
    for (const [id, ef] of Object.entries(c.permissoes)) {
      if (!idValido(id)) return erro(`Permissão desconhecida: ${id}.`, 400);
      if (!idEditavel(id)) return erro(`A permissão ${id} é uma regra fixa do sistema e não pode ser alterada.`, 400);
      if (ef !== null && ef !== "" && ef !== "permitir" && ef !== "negar") return erro(`Valor inválido para ${id}.`, 400);
      mudancasPerm[id] = ef === "" ? null : ef;
    }
    if (novoAdmin && Object.values(mudancasPerm).some(v => v === "permitir")) return erro("Administrador já tem acesso total: só dá para retirar ações dele, não liberar.", 400);
  }

  const sets = [], p = [u.id];
  const set = (col, val) => { p.push(val); sets.push(`${col} = $${p.length}`); };
  let novoUsuario = u.usuario, novoNome = u.nome;
  if (c.usuario !== undefined) {
    const novo = normalizarUsuario(c.usuario);
    if (!usuarioValido(novo)) return erro("Informe o usuário (até 60 caracteres).", 400);
    const [outro] = await consulta("select 1 from usuarios where usuario = $1 and id <> $2", [novo, u.id]);
    if (outro) return erro(`O usuário "${novo}" já existe.`, 409);
    set("usuario", novo); novoUsuario = novo;
  }
  if (c.nome !== undefined) { const n = String(c.nome).trim(); if (n.length < 3) return erro("Informe o nome completo.", 400); set("nome", n); novoNome = n; }
  const mudouCa = Object.entries(CA).some(([k, col]) => ca.v[k] !== (u[col] ?? null));
  const mudouAcesso = novoAdmin !== u.admin || medidas !== u.perfil || contratacoes !== u.contratacoes || horas !== u.horas_extras || folgas !== (u.folgas ?? null) || mudouCa;
  if (mudouAcesso) { for (const [k, col] of Object.entries(CA)) set(col, ca.v[k]); set("horas_extras", horas); set("folgas", folgas); set("admin", novoAdmin); set("perfil", medidas); set("contratacoes", contratacoes); set("chave_pessoa", null); }
  const novoEqp = c.eqp === undefined ? !!u.ca_eqp : !!c.eqp, novoUpd = c.upd === undefined ? !!u.ca_upd : !!c.upd;
  if (novoEqp !== !!u.ca_eqp) set("ca_eqp", novoEqp);   // chave "Ver Produtividade da equipe"
  if (novoUpd !== !!u.ca_upd) set("ca_upd", novoUpd);   // chave "Atualizar as bases"
  if (c.ativo !== undefined) set("ativo", !!c.ativo);
  if (c.aprovar) { set("pendente", false); set("ativo", true); set("trocar_senha", false); } // a pessoa já escolheu a própria senha ao pedir
  if (suspender) {
    set("suspenso", suspender.suspenso);
    set("suspenso_em", suspender.suspenso ? new Date().toISOString() : null);
    set("suspenso_ate", suspender.suspenso ? suspender.ate : null);
    set("suspenso_motivo", suspender.suspenso ? suspender.motivo : null);
  }
  if (perfilAcesso !== undefined && perfilAcesso !== (u.perfil_acesso ?? null)) set("perfil_acesso", perfilAcesso);
  let temp = null;
  if (c.redefinir_senha) {
    temp = senhaTemporaria();
    set("senha_hash", await hashSenha(temp)); set("trocar_senha", true); set("tentativas_falhas", 0); set("bloqueado_ate", null);
  }
  // Exceções que realmente mudam (compara com o que já está gravado)
  let antesPerm = {}, depoisPerm = {};
  if (mudancasPerm) {
    const atuais = {};
    try { for (const r of await consulta("select permissao, efeito from usuario_permissoes where usuario_id = $1", [u.id])) atuais[r.permissao] = r.efeito; }
    catch (err) { return erro("O banco ainda não tem as tabelas de permissões. Rode npm run db:schema.", 409); }
    for (const [id, ef] of Object.entries(mudancasPerm)) if ((atuais[id] ?? null) !== ef) { antesPerm[id] = atuais[id] ?? null; depoisPerm[id] = ef; }
  }
  const mudouPerm = Object.keys(depoisPerm).length > 0;
  if (!sets.length && !mudouPerm) return erro("Nada para alterar.", 400);
  if (sets.length) await consulta(`update usuarios set ${sets.join(", ")} where id = $1`, p);
  if (mudouPerm) for (const [id, ef] of Object.entries(depoisPerm)) {
    if (ef === null) await consulta("delete from usuario_permissoes where usuario_id = $1 and permissao = $2", [u.id, id]);
    else await consulta(`insert into usuario_permissoes (usuario_id, permissao, efeito, por) values ($1, $2, $3, $4)
                         on conflict (usuario_id, permissao) do update set efeito = excluded.efeito, por = excluded.por, em = now()`, [u.id, id, ef, eu.id]);
  }
  // desativou, redefiniu a senha, suspendeu ou mudou os acessos: derruba as sessões abertas dela
  if (c.ativo === false || c.redefinir_senha || mudouAcesso || (suspender && suspender.suspenso)) await consulta("delete from sessoes where usuario_id = $1", [u.id]);

  // ---- Auditoria: um registro por tipo de mudança
  const alvo = { tipo: "usuario", id: u.id, nome: `${novoNome} (@${novoUsuario})` }, quem = ator(eu);
  const antes = { usuario: u.usuario, nome: u.nome, admin: u.admin, medidas: u.perfil, contratacoes: u.contratacoes, horas: u.horas_extras, folgas: u.folgas ?? null,
    financeiro: u.ca_financeiro, patrimonio: u.ca_patrimonio, atendimento: u.ca_atendimento, ti: u.ca_ti, custos: u.ca_custos, eqp: !!u.ca_eqp, upd: !!u.ca_upd, ativo: u.ativo, perfil_acesso: u.perfil_acesso ?? null };
  const depois = { usuario: novoUsuario, nome: novoNome, admin: novoAdmin, medidas, contratacoes, horas, folgas, ...ca.v, eqp: novoEqp, upd: novoUpd,
    ativo: c.aprovar ? true : c.ativo === undefined ? u.ativo : !!c.ativo, perfil_acesso: perfilAcesso === undefined ? (u.perfil_acesso ?? null) : perfilAcesso };
  const parte = chaves => { const a = {}, b = {}; for (const k of chaves) if ((antes[k] ?? null) !== (depois[k] ?? null)) { a[k] = antes[k] ?? null; b[k] = depois[k] ?? null; } return Object.keys(b).length ? [a, b] : null; };
  const grava = async (acao, par, detalhe) => { if (par) await auditar(request, quem, acao, alvo, par[0], par[1], detalhe); };
  if (c.aprovar) await auditar(request, quem, "usuario.aprovar", alvo, null, parte(["admin", "medidas", "contratacoes", "horas", "folgas", "financeiro", "patrimonio", "atendimento", "ti", "custos"]) ? parte(["admin", "medidas", "contratacoes", "horas", "folgas", "financeiro", "patrimonio", "atendimento", "ti", "custos"])[1] : {}, "Pedido de acesso aprovado");
  else {
    await grava("usuario.dados", parte(["usuario", "nome"]));
    await grava("usuario.admin", parte(["admin"]));
    await grava("usuario.acessos", parte(["medidas", "contratacoes", "horas", "folgas", "financeiro", "patrimonio", "atendimento", "ti", "custos", "eqp", "upd"]));
    if (c.ativo !== undefined && c.ativo !== u.ativo) await auditar(request, quem, c.ativo ? "usuario.ativar" : "usuario.desativar", alvo, { ativo: u.ativo }, { ativo: !!c.ativo });
  }
  await grava("usuario.perfil", parte(["perfil_acesso"]));
  if (suspender) await auditar(request, quem, suspender.suspenso ? "usuario.suspender" : "usuario.reativar", alvo, { suspenso: !!u.suspenso }, suspender.suspenso ? { suspenso: true, ate: suspender.ate ? c.ate : null } : { suspenso: false }, suspender.suspenso ? suspender.motivo : null);
  if (c.redefinir_senha) await auditar(request, quem, "usuario.senha", alvo, null, null, "Senha temporária gerada (a senha não é gravada)");
  if (mudouPerm) await auditar(request, quem, "usuario.permissoes", alvo, antesPerm, depoisPerm);
  return ok({ alterado: true, ...(temp ? { senha_temporaria: temp } : {}) });
}, SO_ADMIN));

export const DELETE = rota(comLogin(async (request, _q, eu) => {
  const c = await lerJSON(request); if (!c || !c.id) return erro("Dados inválidos.", 400);
  if (!ID_OK.test(c.id)) return erro("Usuário não encontrado.", 404);
  if (c.id === eu.id) return erro("Você não pode excluir o próprio usuário.", 400);
  const [u] = await comNovas(() => consulta(SELECT_U(X_NOVO), [c.id]), () => consulta(SELECT_U(X_VELHO), [c.id]));
  if (!u) return erro("Usuário não encontrado.", 404);
  const principalId = await principalAtual();
  if (u.id === principalId) return erro("O administrador principal não pode ser excluído.", 400);
  const ep = erroPrincipal(eu, principalId, u, false); if (ep) return erro(ep, 403);
  if (u.admin && (await outrosAdminsAtivos(u.id)) === 0) return erro("É preciso manter pelo menos um administrador ativo.", 400);
  const [{ usado }] = await consulta(`select exists (select 1 from medidas where solicitante_id = $1)
                                          or exists (select 1 from medidas_historico where usuario_id = $1)
                                          or exists (select 1 from medidas_arquivos where enviado_por = $1)
                                          or exists (select 1 from ct_docs where criado_por = $1 or atualizado_por = $1)
                                          or exists (select 1 from ct_arquivos where enviado_por = $1)
                                          or exists (select 1 from ct_log where usuario_id = $1)
                                          or exists (select 1 from ca_docs where atualizado_por = $1)
                                          or exists (select 1 from ca_arquivos where enviado_por = $1) as usado`, [u.id]);
  // Outros lugares que apontam para a pessoa (tabelas criadas depois). Sem a tabela no banco, não há o que conferir.
  let preso = usado;
  for (const onde of ["he_cargas where usuario_id = $1", "ct_links where criado_por = $1", "usuario_permissoes where por = $1"]) {
    if (preso) break;
    try { const [x] = await consulta(`select exists (select 1 from ${onde}) as sim`, [u.id]); preso = x.sim; } catch (e) { if (!/does not exist/.test(String(e && e.message))) throw e; }
  }
  await consulta("delete from sessoes where usuario_id = $1", [u.id]);
  const alvo = { tipo: "usuario", id: u.id, nome: `${u.nome} (@${u.usuario})` };
  const resumo = { usuario: u.usuario, nome: u.nome, admin: u.admin, medidas: u.perfil, contratacoes: u.contratacoes, horas: u.horas_extras, folgas: u.folgas ?? null };
  if (!preso) { await consulta("delete from usuarios where id = $1", [u.id]); await auditar(request, ator(eu), u.pendente ? "usuario.recusar" : "usuario.excluir", alvo, resumo, null, "Apagado de vez (sem histórico de uso)"); return ok({ excluido: true, definitivo: true }); }
  // Já participou de medidas: não dá para apagar sem perder quem fez cada passo. Sai da lista, perde o acesso e libera o login.
  await consulta(`update usuarios set ativo = false, excluido_em = now(),
                         usuario = usuario || '.excluido.' || to_char(now(), 'YYYYMMDDHH24MISS') where id = $1`, [u.id]);
  await auditar(request, ator(eu), u.pendente ? "usuario.recusar" : "usuario.excluir", alvo, resumo, null, "Saiu da lista; o histórico de uso foi mantido");
  return ok({ excluido: true, definitivo: false });
}, SO_ADMIN));
