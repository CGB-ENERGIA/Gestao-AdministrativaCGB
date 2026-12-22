import { negado } from "./permissoes.js";
// Apoio da Central Administrativa: as 4 áreas (ambientes) e a regra de quem lê e grava cada coleção.
export const AREAS_CA = ["financeiro", "patrimonio", "atendimento", "ti"];

// Coleção do banco → área dona dela. "admin" = só o administrador; "comum" = qualquer pessoa com acesso à Central.
const DONO = {
  hlan: "financeiro", loc_imv: "financeiro", loc_aloj: "financeiro", loc_link: "financeiro", cfg: "financeiro", partes: "financeiro",
  fc_at: "atendimento", fc_sol: "atendimento", fc_faq: "atendimento",   // fc_sol: pedidos da página pública; fc_faq: dúvidas frequentes dela
  ti_notas: "ti", ti_cfg: "ti", ti_aquis: "ti",
  cus: "financeiro",   // Custos (monitoramento): quem vê o Financeiro lê; só quem tem "Atualizar as bases" grava
  eqp: "financeiro",   // Produtividade da equipe: só o administrador e quem tem a chave em Usuários (u.eqp, ver abaixo)
  sug: "comum", faq: "comum"
};
export const colecaoValida = col => Object.prototype.hasOwnProperty.call(DONO, col);

// Área dona da coleção (financeiro, patrimonio, atendimento, ti), ou null para as comuns e as que dependem de chave (cfg, partes, eqp).
const CHAVES = new Set(["cfg", "partes", "eqp"]);
export const areaDaColecao = col => (AREAS_CA.includes(DONO[col]) && !CHAVES.has(col) ? DONO[col] : null);

// Tem acesso a pelo menos uma área da Central?
export const temCentral = u => !!u.admin || AREAS_CA.some(a => u.modulos[a]) || !!u.modulos.custos;

// Pode LER a coleção? (sug: cada um lê só a sua; isso é filtrado na rota)
export function podeLer(u, col) {
  const d = DONO[col];
  if (areaDaColecao(col) && negado(u, areaDaColecao(col) + ".ver")) return false;   // o administrador retirou "Ver" desta área
  if (u.admin) return true;
  if (d === "admin") return false;
  if (col === "eqp") return !!u.eqp;
  if (d === "comum") return temCentral(u);
  if (col === "cus" && u.modulos.custos) return true;   // quem recebeu só o Custos lê os dados de custos
  return !!u.modulos[d];
}

// Pode GRAVAR o documento? Devolve o motivo da recusa, ou null se pode.
export function erroGravar(u, col, id) {
  const d = DONO[col];
  if (u.admin) return null;
  if (d === "admin") return "Só o administrador grava nesta área.";
  // Bases enviadas por planilha (hospedagem, alimentação, metas e contas a pagar): só quem tem a chave "Atualizar as bases"
  if (col === "cfg" || col === "partes" || col === "eqp" || col === "cus") return u.upd ? null : "Só o administrador e a responsável pelo financeiro atualizam as bases.";
  if (col === "sug") return id === u.id ? null : "Você só grava as suas próprias mensagens.";
  if (col === "faq") return "Só o administrador publica dúvidas frequentes.";
  const m = u.modulos[d];
  if (!m) return "Seu acesso não inclui esta área.";
  if (m.nivel !== "gestor") return "Seu acesso a esta área é só de consulta.";
  return null;
}
