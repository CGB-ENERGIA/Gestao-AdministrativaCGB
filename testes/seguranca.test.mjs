// Banco de mentira, só em memória. Rodar: node --experimental-test-module-mocks --test testes/seguranca.test.mjs
import { test, mock } from "node:test";
import assert from "node:assert/strict";

let responder = () => [];
const ok = (d, s = 200) => Response.json(d, { status: s });
const erro = (m, s = 400) => ok({ erro: m }, s);
mock.module(new URL("../api/_lib/db.js", import.meta.url).href, { namedExports: {
  consulta: async (t, p) => responder(t, p), ok, erro, sql: () => null,
  faltaNoBanco: e => !!e && (e.code === "42703" || e.code === "42P01"),
  rota: fn => async r => { try { return await fn(r, new URL(r.url).searchParams); } catch { return erro("Erro interno no servidor.", 500); } } } });
mock.method(console, "error", () => {});

const { usuarioDaSessao } = await import("../api/_lib/auth.js");
const { POST: entrar } = await import("../api/login.js");
const { PATCH } = await import("../api/solicitacoes.js");

const req = (rota, corpo) => new Request("http://x" + rota, { method: corpo ? "POST" : "GET", headers: { cookie: "md_sessao=a", "content-type": "application/json" }, body: corpo && JSON.stringify(corpo) });
const falha = code => Object.assign(new Error("x"), { code });
const eu = { id: "1", usuario: "t", nome: "T", perfil: "dp" };

test("falha passageira do banco não cai na consulta sem exceções e suspensão", async () => {
  responder = t => { if (/usuario_permissoes/.test(t)) throw falha("57P01"); return [eu]; };
  await assert.rejects(usuarioDaSessao(req("/")));
});
test("banco sem as colunas novas continua usando a consulta antiga", async () => {
  responder = t => { if (/usuario_permissoes/.test(t)) throw falha("42703"); return [eu]; };
  assert.equal((await usuarioDaSessao(req("/"))).usuario, "t");
});
test("login: falha passageira vira erro, sem pular a conferência de suspensão", async () => {
  responder = t => { if (/suspenso_ativo/.test(t)) throw falha("08006"); return []; };
  assert.equal((await entrar(req("/api/login", { usuario: "a", senha: "bbbbbbbb1" }))).status, 500);
});
test("solicitação: nome de ação inventado é recusado", async () => {
  responder = t => /from sessoes/.test(t) ? [eu] : [];
  assert.equal((await PATCH(req("/api/solicitacoes", { id: 1, acao: "constructor", dados: {} }))).status, 400);
});
