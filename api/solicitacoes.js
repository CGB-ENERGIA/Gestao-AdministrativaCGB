// Solicitações criadas no sistema: o fluxo supervisor → coordenador → DP → aplicação → arquivamento.
//   GET   /api/solicitacoes        → lista leve das que o usuário pode ver (sem fotos/imagens), para a tela se atualizar sozinha
//   GET   /api/solicitacoes?id=N → uma solicitação completa (com fotos e imagens do documento)
//   POST  /api/solicitacoes { dados } → cria (supervisor vai para o coordenador; coordenador e DP vão direto ao DP)
//   PATCH /api/solicitacoes { id, acao, de, dados, descricao?, arquivo? } → avança uma etapa ou salva a edição do DP
// O servidor confere: login, se o colaborador está na equipe de quem pede, se o perfil pode fazer a ação
// e se a solicitação ainda está na etapa que a tela viu (de); se outra pessoa já mexeu, devolve 409.
import { consulta, rota } from "./_lib/db.js";
import { comLogin, escopoEquipe, lerJSON, ok, erro } from "./_lib/auth.js";
import { dataReal, hojeBR } from "./_lib/datas.js";
import { decide, negado, MSG_NEGADO } from "./_lib/permissoes.js";

const MAX_DADOS = 4_000_000;   // a Vercel aceita até 4,5 MB por requisição
const MAX_ARQUIVO = 4_000_000; // documento assinado em base64 (cerca de 3 MB de arquivo)

// Quem pode fazer cada ação, a partir de qual etapa, e para qual etapa vai
const ACOES = {
  aprovar:  { de: ["coord"], para: "dp", pode: u => u.perfil === "coordenador" },
  recusar:  { de: ["coord"], para: "recusada", pode: u => u.perfil === "coordenador" },
  gerar:    { de: ["dp"], para: "aplicacao", pode: u => u.perfil === "dp" },
  aplicar:  { de: ["aplicacao"], para: "conferencia", pode: (u, m) => u.perfil === "dp" || u.perfil === m.solicitante_perfil },
  concluir: { de: ["conferencia"], para: "concluida", pode: u => u.perfil === "dp" },
  devolver: { de: ["conferencia"], para: "aplicacao", pode: u => u.perfil === "dp" },
  cancelar: { de: ["coord", "dp", "aplicacao", "conferencia"], para: "cancelada",
              pode: (u, m) => u.perfil === "dp" || (u.perfil === "coordenador" && m.status !== "coord")
                           || (u.perfil === m.solicitante_perfil && ["coord", "dp"].includes(m.status)) },
  editar:   { de: ["dp", "aplicacao"], para: null, pode: u => u.perfil === "dp" }
};

// Permissão (modulo.acao) de cada ação do fluxo. A etapa e as regras de quem pode continuam valendo por cima.
const PERMISSAO = { aprovar: "medidas.aprovar", recusar: "medidas.aprovar", concluir: "medidas.aprovar", devolver: "medidas.aprovar",
  cancelar: "medidas.excluir", gerar: "medidas.editar", aplicar: "medidas.editar", editar: "medidas.editar" };

const dataISO = dataReal;
const texto = s => (s === undefined || s === null || s === "" ? null : String(s));

// Colunas consultáveis, tiradas do registro completo
function colunas(d) {
  const desvios = (Array.isArray(d.desvios) ? d.desvios : []).map(Number).filter(n => Number.isInteger(n) && n > 0);
  const dias = Number.isInteger(+d.dias) && +d.dias >= 1 && +d.dias <= 30 ? +d.dias : null;
  return [
    String(d.chapa || ""), dataISO(d.data), desvios, Number.isInteger(+d.principal) && +d.principal > 0 ? +d.principal : null,
    texto(d.cidade), texto(d.local), texto(d.placa), texto(d.relato), texto(d.texto), texto(d.sugerida), String(d.medida || ""),
    texto(d.medidaAprovada), d.al ? String(d.al).slice(0, 1) : null, dias, dataISO(d.inicio), d.modeloDoc === "pm" ? "pm" : "padrao",
    /^[MF]$/.test(d.sx || "") ? d.sx : null, texto(d.motivoRecusa), texto(d.motivoCancel), !!d.recusa
  ];
}
// $2…$21 na mesma ordem de colunas()
const SET_COLUNAS = `colaborador_chapa = $2, data_ocorrido = $3, desvios = $4, desvio_principal = (select item from desvios where item = $5),
  cidade = $6, ponto_referencia = $7, placa = $8, relato = $9, texto_fato = $10, medida_sugerida = $11, medida = $12,
  medida_aprovada = $13, alinea = $14, dias = $15, inicio_suspensao = $16, modelo_doc = $17, tratamento_sexo = $18,
  motivo_recusa = $19, motivo_cancelamento = $20, recusa_assinatura = $21`;

// Medidas previstas na política (as mesmas opções da tela)
const MEDIDA_OK = /^(Advertência por escrito|Suspensão de (até )?\d{1,2} dias?( ou desligamento)?)$/;

// Campos que cada passo pode mudar. O resto do registro continua como está no banco, mesmo que a tela mande outra coisa.
// "gerar" e "editar" são a elaboração do DP e gravam o registro inteiro (o DP também pode ter edições pendentes ao aplicar).
const CAMPOS = { aprovar: ["medida", "hist"], recusar: ["motivoRecusa", "hist"], cancelar: ["statusAntes", "motivoCancel", "canceladoPor", "dataCancel", "hist"],
  aplicar: ["imagens", "anexo", "recusa", "hist"], concluir: ["hist"], devolver: ["anexo", "recusa", "hist"] };
const NOME_PERFIL = { supervisor: "Supervisor", coordenador: "Coordenador", dp: "DP" };

// O histórico só cresce: o que já está gravado não sai nem muda; o que a tela acrescenta entra assinado com o perfil de quem está logado.
const igualHist = (a, b) => a && b && a.q === b.q && a.a === b.a && a.quem === b.quem;
function juntarHist(salvo, novo, u) {
  const s = Array.isArray(salvo) ? salvo : [], n = Array.isArray(novo) ? novo.filter(x => x && typeof x === "object") : [];
  const acrescimo = s.every((x, i) => igualHist(x, n[i])) ? n.slice(s.length) : n.filter(x => !s.some(y => igualHist(x, y)));
  return s.concat(acrescimo.slice(-50).map(x => ({ q: dataISO(x.q) || hojeBR(), a: String(x.a || "").slice(0, 1000), quem: NOME_PERFIL[u.perfil] || String(x.quem || "") })));
}

// O que o DP mudou na elaboração, para o histórico do banco
const ROTULOS = { chapa: "colaborador (chapa)", data: "data do ocorrido", desvios: "desvio", medida: "medida", cidade: "cidade", local: "ponto de referência",
  placa: "placa", al: "alínea", dias: "dias", inicio: "início da suspensão", sx: "tratamento", modeloDoc: "modelo do documento", texto: "texto do documento", relato: "relato" };
function diferencas(antes, depois) {
  const t = v => (v === undefined || v === null || v === "" ? "(vazio)" : Array.isArray(v) ? v.join(", ") : String(v));
  return Object.keys(ROTULOS).filter(k => t(antes[k]) !== t(depois[k]))
    .map(k => (k === "texto" || k === "relato" ? `Editou ${ROTULOS[k]}` : `Editou ${ROTULOS[k]}: de ${t(antes[k]).slice(0, 80)} para ${t(depois[k]).slice(0, 80)}`));
}

function validar(d) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return "Dados da solicitação inválidos.";
  if (!d.chapa) return "Escolha o colaborador.";
  if (!dataISO(d.data)) return "Informe a data do ocorrido.";
  if (!MEDIDA_OK.test(String(d.medida || ""))) return "A medida informada não existe na política.";
  if (dataISO(d.data) > hojeBR()) return "A data do ocorrido não pode ser futura.";
  if (!Array.isArray(d.desvios) || !d.desvios.length || d.desvios.some(n => !Number.isInteger(n) || n < 1)) return "Escolha pelo menos um desvio do Anexo I.";
  if (JSON.stringify(d).length > MAX_DADOS) return "A solicitação ficou grande demais (fotos). Use menos fotos ou fotos menores.";
  return null;
}

// Os desvios existem no Anexo I e o principal é um deles?
async function erroDesvios(d) {
  const ids = [...new Set(d.desvios)];
  const [{ n }] = await consulta("select count(*)::int as n from desvios where item = any($1::int[])", [ids]);
  if (n !== ids.length) return "Desvio inexistente no Anexo I.";
  return d.principal && !ids.includes(+d.principal) ? "O desvio principal não está entre os desvios escolhidos." : null;
}

// O colaborador existe, está ativo e é da equipe de quem pede?
async function colaboradorNoEscopo(u, chapa) {
  const p = [chapa], onde = escopoEquipe(u, p);
  const [c] = await consulta(`select 1 from colaboradores c left join equipes e using (chapa) where c.chapa = $1 and c.ativo and ${onde}`, p);
  return !!c;
}

// A solicitação, se o usuário pode vê-la
async function buscar(u, id, completa) {
  const p = [id], onde = escopoEquipe(u, p);
  const [m] = await consulta(`
    select m.id::int as id, m.status, m.solicitante_perfil, m.colaborador_chapa as chapa, m.desvio_principal as principal, ${completa ? "m.dados" : "m.dados - 'fotos' - 'imagens' as dados"}
      from medidas m left join equipes e on e.chapa = m.colaborador_chapa
     where m.id = $1 and m.origem = 'sistema' and m.dados is not null and not m.exemplo and ${onde}`, p);
  return m || null;
}

// Lista leve (mesmo formato do /api/carga): sem fotos e imagens, com a contagem delas
export async function listar(u) {
  const p = [], onde = escopoEquipe(u, p);
  return consulta(`select m.id::int as id, m.colaborador_chapa as chapa, m.dados - 'fotos' - 'imagens' as dados,
                          coalesce(jsonb_array_length(case when jsonb_typeof(m.dados -> 'fotos') = 'array' then m.dados -> 'fotos' end), 0) as nf,
                          coalesce(jsonb_array_length(case when jsonb_typeof(m.dados -> 'imagens') = 'array' then m.dados -> 'imagens' end), 0) as ni,
                          to_char(m.atualizado_em, 'YYYY-MM-DD"T"HH24:MI:SS.US') as versao
                     from medidas m left join equipes e on e.chapa = m.colaborador_chapa
                    where m.origem = 'sistema' and m.dados is not null and not m.exemplo and ${onde}
                    order by m.id`, p);
}

const registrar = (id, u, acao) => consulta(
  "insert into medidas_historico (medida_id, usuario_id, usuario_nome, perfil, acao) values ($1, $2, $3, $4, $5)",
  [id, u.id, u.nome, u.perfil, String(acao || "").slice(0, 500)]);

export const GET = rota(comLogin(async (_req, q, u) => {
  if (!q.get("id")) return ok({ solicitacoes: await listar(u) });
  const id = parseInt(q.get("id"), 10); if (!id) return erro("id inválido.", 400);
  const m = await buscar(u, id, true); if (!m) return erro("Solicitação não encontrada.", 404);
  return ok({ id: m.id, chapa: m.chapa, dados: m.dados });
}, { perm: "medidas.ver" }));

export const POST = rota(comLogin(async (request, _q, u) => {
  const c = await lerJSON(request); const d = c && c.dados;
  const problema = validar(d) || (String(d.relato || "").trim() ? null : "Escreva o relato do ocorrido.") || await erroDesvios(d);
  if (problema) return erro(problema, 400);
  if (!(await colaboradorNoEscopo(u, String(d.chapa)))) return erro("Este colaborador não é da sua equipe.", 403);
  const status = u.perfil === "supervisor" ? "coord" : "dp";
  const dados = { ...d, status, solicitante: u.perfil, hist: juntarHist([], d.hist, u) };
  delete dados.chapa; delete dados.principal;
  const [m] = await consulta(`
    insert into medidas (colaborador_chapa, data_ocorrido, desvios, desvio_principal, cidade, ponto_referencia, placa, relato, texto_fato,
                         medida_sugerida, medida, medida_aprovada, alinea, dias, inicio_suspensao, modelo_doc, tratamento_sexo,
                         motivo_recusa, motivo_cancelamento, recusa_assinatura, status, solicitante_perfil, solicitante_id, origem, dados)
    values ($1, $2, $3, (select item from desvios where item = $4), $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20,
            $21, $22, $23, 'sistema', $24)
    returning id::int as id`,
    [...colunas(d), status, u.perfil, u.id, JSON.stringify(dados)]);
  await registrar(m.id, u, c.descricao || "Solicitou");
  return ok({ id: m.id, status }, 201);
}, { perm: "medidas.incluir" }));

export const PATCH = rota(comLogin(async (request, _q, u) => {
  const c = await lerJSON(request); if (!c || !c.id) return erro("Dados inválidos.", 400);
  const regra = Object.hasOwn(ACOES, c.acao) ? ACOES[c.acao] : null; if (!regra) return erro("Ação inválida.", 400);
  let d = c.dados;
  if (!d || typeof d !== "object" || Array.isArray(d)) return erro("Dados da solicitação inválidos.", 400);
  if (JSON.stringify(d).length > MAX_DADOS) return erro("A solicitação ficou grande demais (fotos). Use menos fotos ou fotos menores.", 400);
  if (!Number.isSafeInteger(+c.id)) return erro("Dados inválidos.", 400);
  const m = await buscar(u, +c.id, false); if (!m) return erro("Solicitação não encontrada.", 404);
  if (m.status !== c.de) return erro("Esta solicitação foi alterada por outra pessoa. Recarregue a página para ver como ela está agora.", 409);
  if (!regra.de.includes(m.status)) return erro("Esta ação não vale para a etapa atual da solicitação.", 409);
  if (negado(u, PERMISSAO[c.acao])) return erro(MSG_NEGADO, 403);
  if (!decide(u, PERMISSAO[c.acao], regra.pode(u, m))) return erro("Seu perfil não pode fazer isto nesta solicitação.", 403);
  // Só os campos do passo entram; o resto vem do banco. Na elaboração (DP), o registro inteiro é conferido de novo.
  const elaborando = c.acao === "gerar" || c.acao === "editar" || (c.acao === "aplicar" && u.perfil === "dp");
  const salvo = { ...m.dados, chapa: m.chapa, principal: m.principal };
  if (elaborando) { const p = validar(d) || await erroDesvios(d); if (p) return erro(p, 400); }
  else d = { ...salvo, ...Object.fromEntries(CAMPOS[c.acao].filter(k => k in d).map(k => [k, d[k]])) };
  if (c.acao === "aprovar" && !MEDIDA_OK.test(String(d.medida || ""))) return erro("A medida informada não existe na política.", 400);
  if (c.acao === "recusar" && !String(d.motivoRecusa || "").trim()) return erro("Escreva o motivo da recusa.", 400);
  if (c.acao === "cancelar") {
    if (String(d.motivoCancel || "").trim().length < 5) return erro("Escreva o motivo do cancelamento.", 400);
    Object.assign(d, { statusAntes: m.status, canceladoPor: u.perfil, dataCancel: hojeBR() });
  }
  d.hist = juntarHist(m.dados.hist, d.hist, u);
  if (c.acao === "devolver" && d.hist.length <= (Array.isArray(m.dados.hist) ? m.dados.hist.length : 0)) return erro("Explique o que precisa ser corrigido no documento.", 400);
  if (String(d.chapa) !== m.chapa && !(await colaboradorNoEscopo(u, String(d.chapa)))) return erro("Este colaborador não é da sua equipe.", 403);

  const status = regra.para || m.status;
  const extra = { status, solicitante: m.solicitante_perfil };
  if (c.arquivo) {
    if (c.acao !== "aplicar") return erro("Arquivo só vai junto com a aplicação.", 400);
    const url = String(c.arquivo.dataUrl || "");
    if (!/^data:(image\/(jpeg|png|webp)|application\/pdf);base64,/.test(url)) return erro("Use JPG, PNG ou PDF.", 400);
    if (url.length > MAX_ARQUIVO) return erro("O arquivo passa de 3 MB. Tire uma foto com menos resolução ou reduza o PDF.", 413);
    const [a] = await consulta(`insert into medidas_arquivos (medida_id, tipo, url, nome_arquivo, enviado_por)
                                values ($1, 'assinado', $2, $3, $4) returning id::int as id`,
      [m.id, url, String(c.arquivo.nome || "documento").slice(0, 200), u.id]);
    extra.anexoId = a.id;
  } else if (c.acao === "aplicar") return erro("Anexe a foto ou o PDF do documento assinado.", 400);

  const novos = { ...d, ...extra }; delete novos.chapa; delete novos.principal;
  // Fotos de quem solicitou não mudam depois do envio; imagens do documento só mudam quando a tela as manda
  const [r] = await consulta(`
    update medidas set ${SET_COLUNAS}, status = $22,
           status_antes = case when $22 = 'cancelada' then status else status_antes end,
           cancelado_em = case when $22 = 'cancelada' then now() else cancelado_em end,
           cancelado_por = case when $22 = 'cancelada' then $23 else cancelado_por end,
           dados = (coalesce(dados, '{}'::jsonb) || $24::jsonb) || jsonb_build_object('fotos', coalesce(dados -> 'fotos', '[]'::jsonb))
     where id = $1 and status = $25
     returning id`,
    [m.id, ...colunas(d), status, u.perfil, JSON.stringify(novos), m.status]);
  if (!r && extra.anexoId) await consulta("delete from medidas_arquivos where id = $1 and medida_id = $2", [extra.anexoId, m.id]);   // anexo deste envio que não valeu
  if (!r) return erro("Esta solicitação foi alterada por outra pessoa. Recarregue a página para ver como ela está agora.", 409);
  if (elaborando) for (const x of diferencas(salvo, { ...salvo, ...d })) {
    // o salvamento automático grava a cada pausa na digitação: o texto livre entra uma vez só enquanto for a última anotação
    const [ult] = x.includes(": de ") ? [] : await consulta("select acao, usuario_id from medidas_historico where medida_id = $1 order by id desc limit 1", [m.id]);
    if (!ult || ult.acao !== x || ult.usuario_id !== u.id) await registrar(m.id, u, x);
  }
  if (c.acao !== "editar") await registrar(m.id, u, c.descricao || c.acao);
  return ok({ salvo: true, status, ...(extra.anexoId ? { anexoId: extra.anexoId } : {}) });
}));
