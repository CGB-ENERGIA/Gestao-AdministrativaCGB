// GET /api/ca-carga?area=financeiro|patrimonio|atendimento|ti → os dados da Central daquela área (JSON comprimido)
// Os dados ficam no banco (tabela ca_carga, gravada por "npm run central:banco"), nunca no arquivo do site.
// Cada pessoa recebe só a área a que tem acesso. Sem área: só o administrador (Central completa).
// O cabeçalho x-ca-acesso diz à tela quem é a pessoa e o nível dela na área.
import { consulta, rota } from "./_lib/db.js";
import { comLogin, erro } from "./_lib/auth.js";
import { gunzipSync, gzipSync } from "node:zlib";
import { cargaDaArea } from "./_lib/ca-area.js";
import { AREAS_CA, temCentral } from "./_lib/ca.js";
import { negado, MSG_NEGADO } from "./_lib/permissoes.js";
import { cargaDoPainel } from "./ca-gerencial.js";

export const GET = rota(comLogin(async (_req, q, u) => {
  let pedida = (q.get("area") || "").toLowerCase();
  // Custos abre com os dados do Financeiro. Quem tem só o Custos recebe a mesma carga sem os dados pessoais.
  const soCustos = pedida === "custos" && !u.modulos.financeiro && !!u.modulos.custos;
  if (pedida === "custos") pedida = "financeiro";
  // Painel gerencial: as telas do Financeiro com só os dados da equipe da pessoa (montado em api/ca-gerencial.js)
  if (pedida === "gerencial") return cargaDoPainel(q, u);
  let area;
  // (soCustos segue para a página, que então só pede ao banco a coleção de custos)
  if (AREAS_CA.includes(pedida)) {
    if (!u.modulos[pedida] && !soCustos) return erro("Seu acesso não inclui esta área da Central.", 403);
    if (negado(u, pedida + ".ver")) return erro(MSG_NEGADO, 403);
    area = pedida;
  } else if (!pedida && u.admin) {
    // A Central completa traz as quatro áreas: quem teve "Ver" retirado em alguma abre só as áreas que pode, uma por uma
    if (AREAS_CA.some(a => negado(u, a + ".ver"))) return erro("O administrador retirou o seu acesso a uma das áreas. Abra cada área pelo menu.", 403);
    area = "admin";
  }
  else return erro(temCentral(u) ? "Área inválida." : "Seu acesso não inclui a Central Administrativa.", 403);

  const [c] = await consulta("select conteudo from ca_carga where area = $1", [area]);
  if (!c) return erro("Os dados da Central ainda não foram carregados no banco (npm run central:banco).", 404);
  const nivel = u.admin ? "gestor" : soCustos ? "usuario" : u.modulos[area].nivel;
  const acesso = encodeURIComponent(JSON.stringify({ id: u.id, nome: u.nome, admin: !!u.admin, area, nivel, eqp: !!u.eqp, upd: !!u.upd, soCustos }));
  // A carga gravada antes de 03/12 ainda trazia alguns nomes de outras áreas: limpa de novo antes de entregar
  const corpo = area === "admin" ? c.conteudo : gzipSync(JSON.stringify(cargaDaArea(JSON.parse(gunzipSync(c.conteudo)), soCustos ? "custos" : area)));
  return new Response(corpo, { headers: {
    "content-type": "application/json; charset=utf-8", "content-encoding": "gzip",
    "cache-control": "private, no-store", "x-ca-acesso": acesso } });
}, { modulo: null }));
