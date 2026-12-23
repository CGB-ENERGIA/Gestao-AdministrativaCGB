// Conexão com o banco para as funções da Vercel.
// A DATABASE_URL vem das variáveis de ambiente da Vercel (ou do .env, no teste local).
//   Supabase (endereço *.supabase.com/co): driver pg com poucas conexões; o usuário gestao_app já entra na área "gestao".
//   Neon (endereço *.neon.tech): driver HTTP do Neon, como antes.
import { neon } from "@neondatabase/serverless";
import pg from "pg";

let _sql;
export function sql() {
  if (!_sql) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL não configurada.");
    if (/neon\.tech/.test(url)) _sql = neon(url);
    else {
      const pool = new pg.Pool({ connectionString: url.replace(/[?&]sslmode=[^&]*/, ""), ssl: { rejectUnauthorized: false }, max: 3, idleTimeoutMillis: 10_000 });
      _sql = { query: (texto, params) => pool.query(texto, params).then(r => r.rows) };
    }
  }
  return _sql;
}

// Consulta com parâmetros ($1, $2…): devolve as linhas
export const consulta = (texto, params = []) => sql().query(texto, params);

// Erro de "coluna ou tabela que ainda não existe" no banco. Só nesse caso vale cair na consulta antiga;
// uma falha passageira (rede, banco ocupado) tem de virar erro, nunca pular uma conferência de segurança.
export const faltaNoBanco = e => !!e && (e.code === "42703" || e.code === "42P01");

// Respostas padronizadas
export const ok = (dados, status = 200) => Response.json(dados, { status, headers: { "cache-control": "no-store" } });
export const erro = (mensagem, status = 400) => ok({ erro: mensagem }, status);

// Envolve a função: qualquer falha vira um erro 500 em JSON, sem expor detalhes do banco
export const rota = fn => async request => {
  try { return await fn(request, new URL(request.url).searchParams); }
  catch (e) { console.error(e); return erro("Erro interno no servidor.", 500); }
};
