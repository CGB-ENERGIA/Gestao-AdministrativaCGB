// GET /api/eu → quem está logado (401 se ninguém)
//   permissoes: { "modulo.acao": true|false } — o que a pessoa pode (a tela usa para esconder botões; o servidor confere de novo em cada ação)
import { consulta, rota } from "./_lib/db.js";
import { equipeDe } from "./_lib/ct.js";
import { usuarioDaSessao, ok, erro } from "./_lib/auth.js";
import { efetivas } from "./_lib/permissoes.js";

export const GET = rota(async request => {
  const u = await usuarioDaSessao(request);
  if (!u) return erro("Faça login para continuar.", 401);
  const ef = efetivas({ admin: u.admin, usuario: u.usuario, modulos: u.modulos, perfilPerms: u.perfil_perms, excecoes: u.excecoes });
  const permissoes = Object.fromEntries(Object.entries(ef).map(([id, v]) => [id, v.ativo]));
  return ok({ id: u.id, usuario: u.usuario, nome: u.nome, admin: u.admin, principal: !!u.principal, modulos: u.modulos, perfil: u.perfil, chave: u.chave_pessoa, trocar_senha: u.trocar_senha, permissoes, equipe_sol: await equipeDe(consulta, u) });
});
