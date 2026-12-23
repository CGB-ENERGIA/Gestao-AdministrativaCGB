// Sessões de login e controle de acesso por perfil.
// O navegador guarda só um código aleatório num cookie HttpOnly (o JavaScript da página não lê);
// o banco guarda o hash desse código. Sair apaga a sessão no banco.
import { randomBytes, createHash } from "node:crypto";
import { consulta, ok, erro, faltaNoBanco } from "./db.js";
import { excecoesEmVigor, negado, concedido, MSG_NEGADO } from "./permissoes.js";

export const COOKIE = "md_sessao";
const DURACAO_H = 10; // uma jornada de trabalho; depois pede login de novo

const hashToken = t => createHash("sha256").update(t).digest("hex");

function lerCookie(request, nome) {
  const c = request.headers.get("cookie") || "";
  for (const parte of c.split(";")) {
    const i = parte.indexOf("=");
    if (i > 0 && parte.slice(0, i).trim() === nome) { try { return decodeURIComponent(parte.slice(i + 1).trim()); } catch { return null; } }
  }
  return null;
}

const cookie = (valor, maxAge) => `${COOKIE}=${valor}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

export async function criarSessao(request, usuarioId) {
  const token = randomBytes(32).toString("base64url");
  await consulta("delete from sessoes where usuario_id = $1 and expira_em < now()", [usuarioId]);
  await consulta(`insert into sessoes (token_hash, usuario_id, expira_em, ip, agente)
                  values ($1, $2, now() + make_interval(hours => $3), $4, $5)`,
    [hashToken(token), usuarioId, DURACAO_H, ipDe(request), (request.headers.get("user-agent") || "").slice(0, 300)]);
  return cookie(token, DURACAO_H * 3600);
}

// Hash do token desta sessão (ou null)
export function tokenAtual(request) { const t = lerCookie(request, COOKIE); return t ? hashToken(t) : null; }

export async function encerrarSessao(request) {
  const t = lerCookie(request, COOKIE);
  if (t) await consulta("delete from sessoes where token_hash = $1", [hashToken(t)]);
  return cookie("", 0);
}

export const ipDe = request => (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null;

// Usuário da sessão atual (ou null)
const CAMPOS_BASE = `u.id, u.usuario, u.nome, u.perfil, u.admin, u.contratacoes, u.horas_extras, u.ca_financeiro, u.ca_patrimonio, u.ca_atendimento, u.ca_ti, u.ca_custos, u.ca_eqp, u.ca_upd, u.chave_pessoa, u.trocar_senha`;
// Colunas da gestão de usuários (perfis, exceções, suspensão). Se o banco ainda não tiver as tabelas novas, cai na consulta antiga
// e o site continua funcionando como antes; tenta de novo a cada minuto.
const CAMPOS_NOVOS = `, u.principal, u.perfil_acesso, u.ger_papel, u.folgas,
       (u.suspenso and (u.suspenso_ate is null or u.suspenso_ate > now())) as suspenso_ativo,
       coalesce((select jsonb_object_agg(p.permissao, p.efeito) from usuario_permissoes p where p.usuario_id = u.id), '{}'::jsonb) as excecoes,
       coalesce((select pa.permissoes from perfis_acesso pa where pa.chave = u.perfil_acesso), '[]'::jsonb) as perfil_perms`;
let _novoQuebrouEm = 0;
const DONDE = `from sessoes s join usuarios u on u.id = s.usuario_id
     where s.token_hash = $1 and s.expira_em > now() and u.ativo and u.excluido_em is null`;
async function buscarSessao(hash) {
  if (Date.now() - _novoQuebrouEm > 60_000) {
    try { return (await consulta(`select ${CAMPOS_BASE}${CAMPOS_NOVOS} ${DONDE}`, [hash]))[0]; }
    catch (e) { if (!faltaNoBanco(e)) throw e; _novoQuebrouEm = Date.now(); console.error("sessão sem as colunas novas (rode npm run db:schema):", e && e.message); }
  }
  return (await consulta(`select ${CAMPOS_BASE} ${DONDE}`, [hash]))[0];
}

export async function usuarioDaSessao(request) {
  const t = lerCookie(request, COOKIE);
  if (!t) return null;
  const u = await buscarSessao(hashToken(t));
  if (!u) return null;
  if (u.suspenso_ativo) return null;   // suspenso: a sessão não vale até o administrador reativar (ou a data de fim passar)
  u.modulos = modulosDe(u);
  // Exceções em vigor (perfil personalizado + exceções da pessoa). O administrador não recebe exceções.
  u.perm = excecoesEmVigor({ admin: u.admin, perfilPerms: u.perfil_perms, excecoes: u.excecoes });
  // Produtividade da equipe (Financeiro): o administrador, ou quem tem Financeiro e a chave "Ver Produtividade da equipe" ligada
  u.eqp = !!(u.admin || (u.ca_eqp && u.modulos.financeiro));
  // Banco de atualizações (envio das bases de hospedagem, alimentação e contas a pagar): o administrador, ou quem tem Financeiro e a chave "Atualizar as bases"
  u.upd = !!(u.admin || (u.ca_upd && u.modulos.financeiro));
  // No módulo Gestão Administrativa o administrador age como DP; quem não tem acesso a ele fica sem perfil
  u.perfil = u.modulos.medidas ? u.modulos.medidas.perfil : null;
  return u;
}

// Acessos da pessoa, por módulo. nivel: "gestor" (gerencia o módulo) ou "usuario" (usuário fim)
//   Gestão Administrativa → supervisor e coordenador são usuários; dp é gestor (perfil guarda o papel no fluxo)
//   Contratações          → usuario = solicitante; gestor = Recrutamento
//   Central Administrativa → financeiro, patrimonio, atendimento, ti: usuario = consulta; gestor = lança e atualiza (colunas usuarios.ca_*)
//   Horas Extras          → usuario = analisa; gestor = também carrega a base. Ambiente de testes: só quem tem a coluna
//                           usuarios.horas_extras preenchida; o administrador também entra (Controle de Jornada é a tela principal).
export function modulosDe(u) {
  const m = {};
  if (u.admin) { m.medidas = { nivel: "gestor", perfil: "dp" }; m.contratacoes = { nivel: "gestor" }; m.horas = { nivel: "gestor" }; }   // administrador entra no Controle de Jornada (tela principal)
  else {
    if (u.perfil) m.medidas = { nivel: u.perfil === "dp" ? "gestor" : "usuario", perfil: u.perfil };
    if (u.contratacoes) m.contratacoes = { nivel: u.contratacoes };
  }
  if (u.horas_extras && !u.admin) m.horas = { nivel: u.horas_extras };
  // Controle de Baixada: vem junto com a Gestão Administrativa, com o mesmo papel (supervisor, coordenador ou DP; administrador = DP)
  if (m.medidas) m.baixada = { nivel: m.medidas.nivel, perfil: m.medidas.perfil };
  // Controle de Folgas liberado sozinho (usuarios.folgas): usuario lança como supervisor; gestor age como o DP. Vale o maior dos dois.
  if (u.folgas && !u.admin) {
    const f = u.folgas === "gestor" ? { nivel: "gestor", perfil: "dp", proprio: true } : { nivel: "usuario", perfil: "supervisor", proprio: true };
    if (!m.baixada || (f.perfil === "dp" && m.baixada.perfil !== "dp")) m.baixada = f;
  }
  // Painel gerencial (dentro do Financeiro): quem tem o Financeiro e o administrador veem tudo; os outros, pelo papel escolhido em Usuários
  if (u.admin || u.ca_financeiro) m.gerencial = { nivel: "gerente", papel: "gerente" };
  else if (u.ger_papel) m.gerencial = { nivel: u.ger_papel, papel: u.ger_papel };
  // Central Administrativa: 4 áreas (Financeiro, Patrimônio, Atendimento, Tecnologia). O administrador é gestor em todas.
  for (const a of ["financeiro", "patrimonio", "atendimento", "ti"]) {
    if (u.admin) m[a] = { nivel: "gestor" }; else if (u["ca_" + a]) m[a] = { nivel: u["ca_" + a] };
  }
  // Custos (monitoramento): ambiente próprio na tela de opções, com o mesmo acesso do Financeiro (usa os dados e as chaves dele)
  if (m.financeiro) m.custos = { nivel: m.financeiro.nivel };
  else if (u.ca_custos) m.custos = { nivel: "usuario" };   // só ver o Custos, sem o restante do Financeiro
  return m;
}

// Envolve uma rota que exige login.
//   opcoes.modulo   módulo que a rota usa (padrão "medidas"); a pessoa precisa ter acesso a ele. null = vale para qualquer logado.
//   opcoes.nivel    níveis aceitos naquele módulo (ex.: ["gestor"])
//   opcoes.perfis   perfis aceitos em Gestão Administrativa (ex.: ["dp"]); o administrador conta como DP
//   opcoes.admin    só o administrador
//   opcoes.adminTambem  o administrador passa mesmo sem ter o módulo/nível (os demais seguem as regras do módulo)
//   opcoes.perm     permissão "modulo.acao" desta rota: se o administrador RETIROU dela, recusa; se CONCEDEU, aceita quem tem o módulo
//                   mesmo sem o nível (a rota continua aplicando as próprias regras de negócio por dentro)
// Enquanto a pessoa estiver com senha temporária, só pode trocar a senha (opcoes.liberaTrocaSenha).
export const comLogin = (fn, opcoes = {}) => async (request, params) => {
  const u = await usuarioDaSessao(request);
  if (!u) return erro("Faça login para continuar.", 401);
  if (u.trocar_senha && !opcoes.liberaTrocaSenha) return erro("Troque a sua senha temporária para continuar.", 403);
  if (opcoes.admin && !u.admin) return erro("Só o administrador tem acesso a isto.", 403);
  if (opcoes.perm && negado(u, opcoes.perm)) return erro(MSG_NEGADO, 403);
  const extra = !!(opcoes.perm && concedido(u, opcoes.perm));
  const modulo = opcoes.modulo === undefined ? "medidas" : opcoes.modulo;
  if (modulo && !(opcoes.adminTambem && u.admin)) {   // adminTambem: o administrador passa mesmo sem o módulo (ex.: gravar o cadastro de colaboradores)
    const m = u.modulos[modulo];
    if (!m) return erro("Seu acesso não inclui este módulo.", 403);
    if (opcoes.nivel && !opcoes.nivel.includes(m.nivel) && !extra) return erro("Seu nível de acesso não permite isto.", 403);
  }
  if (opcoes.perfis && !opcoes.perfis.includes(u.perfil) && !extra) return erro("Seu perfil não tem acesso a isto.", 403);
  return fn(request, params, u);
};

// Filtro de equipe: decidido em 06/11/2026 que supervisor, coordenador e DP veem todas as bases e equipes.
// O perfil continua definindo o que cada um faz no fluxo (solicitar, autorizar, elaborar, arquivar).
// As rotas continuam chamando esta função: para voltar a separar por equipe, basta mudar só aqui.
export function escopoEquipe(_u, _params) {
  return "true";
}

// Corpo JSON das requisições que alteram dados (exigir JSON também bloqueia envio de formulário de outro site)
export async function lerJSON(request) {
  if (!(request.headers.get("content-type") || "").includes("application/json")) return null;
  try { return await request.json(); } catch { return null; }
}

// Resposta com cookie
export const comCookie = (resposta, setCookie) => { resposta.headers.append("set-cookie", setCookie); return resposta; };
export { ok, erro };
