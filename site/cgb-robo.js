/* =========================================================
   Gestão Administrativa · CGB (o robô)
   Responde perguntas sobre os ambientes que a pessoa tem. Gratuito: não usa IA nem serviço de fora.
   Reconhece a pergunta por palavras (entender) e lê as próprias telas do site, abertas por trás num quadro escondido:
   os números saem das mesmas contas, e o servidor só entrega o que a pessoa pode ver.
   Só lê: os quadros do robô não gravam (trava em ca-adaptador.js e ct-adaptador.js) e a tela da pessoa não muda.
   Mudou uma tela? Atualize TELAS. Testes: testes/cgb-robo.test.mjs
   ========================================================= */
(function () {
  "use strict";
  const nk = s => String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
  const uni = L => [...new Set(L)];

  /* ---------- entender a pergunta (sem tela) ---------- */
  const MES = ["JANEIRO", "FEVEREIRO", "MARCO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"], z2 = n => String(n).padStart(2, "0");
  const mais = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10), fimMes = m => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).toISOString().slice(0, 10);
  const mesMenos = (m, n) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 - n, 1)).toISOString().slice(0, 7);
  /* período escrito na pergunta; null = não falou de data; { erro } = data que não existe */
  function lerPeriodo(t, hoje) {
    const p = (de, ate) => ({ de, ate: ate || de }), par = (a, b) => a && b ? (a <= b ? p(a, b) : p(b, a)) : { erro: 1 }, DM = "(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{4}|\\d{2}))?"; let m;
    const data = (d, mm, a) => { const ano = a ? (String(a).length === 2 ? "20" + a : a) : hoje.slice(0, 4); let x = ano + "-" + z2(mm) + "-" + z2(d); if (!a && x > hoje) x = (+ano - 1) + x.slice(4); const k = new Date(x + "T12:00:00Z"); return !isNaN(k) && k.toISOString().slice(0, 10) === x ? x : null; };
    if (m = t.match(new RegExp(DM + " (?:A|ATE|E) (?:O DIA )?" + DM))) return par(data(m[1], m[2], m[3] || m[6]), data(m[4], m[5], m[6]));
    if (m = t.match(new RegExp(DM))) { const d = data(m[1], m[2], m[3]); return d ? p(d) : { erro: 1 }; }
    if (m = t.match(/\b(0?[1-9]|1[0-2])\/(20\d\d)\b/)) return p(m[2] + "-" + z2(m[1]) + "-01", fimMes(m[2] + "-" + z2(m[1])));
    if (/\bANTEONTEM\b/.test(t)) return p(mais(hoje, -2)); if (/\bONTEM\b/.test(t)) return p(mais(hoje, -1)); if (/\bHOJE\b/.test(t)) return p(hoje);
    if (m = t.match(/\bULTIM[OA]S (\d{1,3}) DIAS\b/)) return p(mais(hoje, 1 - Math.max(1, +m[1])), hoje);
    if (/\bULTIMOS (12|DOZE) MESES\b/.test(t)) return p(mais(hoje, -365), hoje);
    const seg = d => mais(d, -((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7));
    if (/\bSEMANA (PASSADA|ANTERIOR)\b/.test(t)) { const s = seg(hoje); return p(mais(s, -7), mais(s, -1)); }
    if (/\b(ESTA|ESSA|NESTA|NESSA|DA) SEMANA\b/.test(t)) return p(seg(hoje), hoje);
    if (/\bMES (PASSADO|ANTERIOR)\b/.test(t)) { const x = mesMenos(hoje.slice(0, 7), 1); return p(x + "-01", fimMes(x)); }
    const ms = MES.map((x, i) => [t.search(new RegExp("\\b" + x + "\\b")), i]).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    if (ms.length) {
      const a = t.match(new RegExp(MES[ms[ms.length - 1]] + "(?: DE)?(?: |\\/)(20\\d\\d)")), mk = i => { let x = (a ? a[1] : hoje.slice(0, 4)) + "-" + z2(i + 1); if (!a && x > hoje.slice(0, 7)) x = (+x.slice(0, 4) - 1) + x.slice(4); return x; };
      const d = t.match(new RegExp("(\\d{1,2})(?: A (\\d{1,2}))? DE " + MES[ms[0]])); if (d) { const y = mk(ms[0]).slice(0, 4); return par(data(d[1], ms[0] + 1, y), data(d[2] || d[1], ms[0] + 1, y)); }
      const x = mk(ms[0]), y = mk(ms[ms.length - 1]); return x <= y ? p(x + "-01", fimMes(y)) : p(y + "-01", fimMes(x));
    }
    if (/\b(ESTE|ESSE|NESTE|NESSE|DO|NO) MES\b|\bMES ATUAL\b/.test(t)) return p(hoje.slice(0, 7) + "-01", fimMes(hoje.slice(0, 7)));
    if (/\bANO (PASSADO|ANTERIOR)\b/.test(t)) { const a = +hoje.slice(0, 4) - 1; return p(a + "-01-01", a + "-12-31"); }
    if (/\b(ESTE|ESSE|NESTE|NESSE|DO|NO) ANO\b|\bANO (ATUAL|TODO|INTEIRO)\b/.test(t)) return p(hoje.slice(0, 4) + "-01-01", hoje.slice(0, 4) + "-12-31");
    if (m = t.match(/(?:^|[^\d\/.-])(20[12]\d)(?![\d\/-])/)) return p(m[1] + "-01-01", m[1] + "-12-31");
    if (m = t.match(/\bDIA (\d{1,2})\b/)) { let x = hoje.slice(0, 7); if (z2(m[1]) > hoje.slice(8)) x = mesMenos(x, 1); const d = data(m[1], x.slice(5), x.slice(0, 4)); return d ? p(d) : { erro: 1 }; }
    return null;
  }
  const BASES = { BCB: ["Bacabal", /\bBACABAL\b|\bBCB\b/], STI: ["Santa Inês", /\bSANTA INES\b|\bSTI\b/], PDS: ["Pedreiras", /\bPEDREIRAS\b|\bPDS\b/], PDT: ["Presidente Dutra", /\b(PRESIDENTE|PRES\.?|P\.?) DUTRA\b|\bPDT\b/], BDC: ["Barra do Corda", /\bBARRA DO CORDA\b|\bBDC\b/], ITM: ["Itapecuru", /\bITAPECURU( MIRIM)?\b|\bITM\b/], SLZ: ["São Luís", /\bSAO LUIS\b|\bSLZ\b/] };
  const GRUPO = [["sol", /\b(POR|CADA|QUAL|QUAIS|QUE) SOLICITANTES?\b|\bQUEM (MAIS )?(PEDIU|SOLICITOU)\b/], ["aut", /\b(POR|CADA|QUAL) AUTORIZADOR\w*|\bQUEM (MAIS )?AUTORIZOU\b/], ["coord", /\b(POR|CADA|QUAL|QUAIS) COORDENADOR\w*/], ["sup", /\b(POR|CADA|QUAL|QUAIS) SUPERVISOR\w*/], ["mes", /\b(POR|CADA) MES\b|\bMES A MES\b|\bMENSAL\b|\bEVOLUCAO\b|\bQUAL MES\b|\b(PIOR|MELHOR|MAIOR|MENOR) MES\b/], ["cc", /\bCENTROS? DE CUSTOS?\b|\b(POR|CADA|QUAL|QUAIS) (AREA|SETOR)(ES|S)?\b/], ["ger", /\bGERENCIAS?\b/], ["ana", /\bANALITIC\w*/], ["dg", /\b(POR|CADA|QUAL|QUAIS) GERENCIA(L|IS)\b|\bONDE (MAIS )?(SE )?GAST\w*|\bCOM (O )?QUE (MAIS )?(SE )?GAST\w*/], ["ct", /\b(POR|CADA|QUAL|QUAIS) CONTRATOS?\b/], ["hotel", /\b(HOTEL|HOTEIS|RESTAURANTES?|POUSADAS?) (EM |ONDE |COM |QUE )?(A GENTE )?(MAIS|MENOS|MAIOR|MENOR)\b|\b(MAIORES|PRINCIPAIS) (HOTEIS|RESTAURANTES|POUSADAS)\b|\b(POR|CADA|QUAL|QUAIS|QUE|OS) (\d+ )?(HOTEL|HOTEIS|RESTAURANTES?|POUSADAS?|ESTABELECIMENTOS?)\b/], ["pessoa", /\b(POR|CADA|QUAL|QUAIS|QUE) (COLABORADOR|PESSOA|FUNCIONARIO|EMPREGADO)\w*|\bQUEM\b/], ["cid", /\b(POR|CADA|QUAL|QUAIS) CIDADES?\b/], ["tipo", /\b(POR|CADA|QUAL|QUAIS) TIPOS?\b/], ["funcao", /\b(POR|CADA|QUAL|QUAIS) (FUNCAO|FUNCOES|CARGOS?)\b/], ["assunto", /\bASSUNTOS?\b/], ["etapa", /\b(POR|CADA|QUAL|QUAIS|QUE) ETAPAS?\b/], ["status", /\b(POR|CADA) (STATUS|SITUACAO)\b/], ["desvio", /\b(POR|CADA|QUAL|QUAIS|QUE) (DESVIOS?|INFRAC\w+|MOTIVOS?)\b/], ["imovel", /\b(POR|CADA|QUAL|QUAIS|QUE) (IMOVEL|IMOVEIS|ALOJAMENTOS?)\b/], ["base", /\b(POR|CADA|QUAL|QUAIS|QUE|AS) BASES?\b/]];
  /* assunto → [ambientes que respondem (na ordem), palavras] ; o primeiro que casar vence */
  const ASSUNTO = [
    ["horas", ["horas"], /\bJORNADAS?\b|\bHORAS? EXTRAS?\b|\bESCALAS?\b|\bFOLGAS?\b|\bREPOUSO\w*/],
    ["eqp", ["financeiro"], /\bPRODUTIVIDADE\b|\bLANCAMENTOS (DA|DE CADA|POR) (EQUIPE|PESSOA)\b/],
    ["usuarios", ["usuarios"], /\bUSUARIOS?\b|\bPEDIDOS? DE ACESSO\b|\bQUEM TEM ACESSO\b|\bAUDITORIA\b/],
    ["atendimento", ["atendimento"], /\bATENDIMENTOS?\b|\bFALE CONOSCO\b|\bPROTOCOLOS?\b|\bASSUNTOS?\b|\bPERGUNTAS DO SITE\b/],
    ["ti", ["ti"], /\b(DO|DE|DA|NO|SETOR DE) TI\b|\bTI\b|\bTECNOLOGIA\b|\bINFORMATICA\b|\bAQUISIC\w*/],
    ["medidas", ["medidas"], /\bMEDIDAS?\b|\bADVERTENC\w*|\bADVERTID\w*|\bSUSPENSAO\b|\bSUSPENSOES\b|\bDISCIPLINAR\w*|\bDESVIOS?\b|\bREINCID\w*|\bPOLITICA DE CONSEQ\w*|\bANEXO I\b|\bPUNI\w*|\bPENALIDADES?\b|\bINFRAC\w*/],
    ["aloj", ["financeiro", "gerencial"], /\bALOJAMENTOS?\b|\bALOJAD[OA]S?\b|\bMORADOR(ES)?\b|\bLOTACAO\b|\bOCUPACAO\b/],
    ["loc", ["financeiro"], /\bALUGUE(L|IS)\b|\bIMOVE(L|IS)\b|\bLOCAC\w+|\bLOCADOR\w*|\bAGUA\b|\bENERGIA\b|\bLUZ\b|\bCAUCAO\b|\bIPTU\b|\bUC\b|\bCONTRATOS? (A VENCER|VENCID\w+|VENCENDO|QUE VENC\w+)|\bVENCIMENTOS?\b|\bVENC(E|EM|ER|ENDO|ERAM|EU|ID[AO]S?)\b|\bCONTAS? (A VENCER|VENCID\w+|DO MES)\b/],
    ["alim", ["financeiro"], /\bALIMENTAC\w*|\bREFEIC\w*|\bRESTAURANTES?\b|\bALMOCOS?\b|\bJANTA\w*|\bCAFE\b|\bLANCHES?\b/],
    ["hosp", ["financeiro", "gerencial"], /\bHOSPED\w*|\bHOTEL\b|\bHOTEIS\b|\bDIARIAS?\b|\bPOUSADAS?\b/],
    ["contratacoes", ["contratacoes"], /\bVAGAS?\b|\bCANDIDAT\w*|\bCANCELAD\w*|\bDESIST\w*|\bREPROVAD\w*|\bCONTRATAD\w+|\bCONTRATAC\w+|\bADMISS\w*|\bADMITID\w*|\bRECRUTA\w*|\bCURRICUL\w*|\bINTEGRAC\w*|\bASO\b|\bPSICOTECNICO\b|\bENTREVISTAS?\b|\bTALENTOS?\b|\bETAPAS?\b|\bPROCESSOS?\b|\bBERNHOEFT\b|\bRP\b|\bAGENDA\w*|\bDEMANDAS?\b|\bRM\b/],
    ["patrimonio", ["patrimonio"], /\bPATRIMONI\w*|\bINVENTARI\w*|\bPLAQUETAS?\b|\bBENS\b|\bBEM\b|\bCONFORM\w*|\bNAO CONFORM\w*|\bNAO ENCONTRAD\w*|\bCRONOGRAMA\b|\bNOTEBOOKS?\b|\bBEBEDOUROS?\b/],
    ["custos", ["custos"], /\bCUSTOS?\b|\bGERENCIA(L|IS)\b|\bCOMBUSTIVE\w*|\bPROVIS\w*|\bOFICINA\b|\bFORNECEDOR\w*|\bCONTAS? A PAGAR\b|\bORCAMENTO\b/]
  ];
  const VAZIAS = new Set(("QUAL QUAIS QUANTO QUANTOS QUANTA QUANTAS COMO ESTA ESTAO FOI FORAM ESSE ESSA ESTE NESTE NESSE NESTA PARA PRA POR COM SEM QUE DOS DAS DE DO DA NO NA NOS NAS EM UM UMA OS AS ATE AO AOS SER SAO TEM TEVE TER HOUVE FICOU MAIS MENOS MUITO MES MESES DIA DIAS ANO ANOS HOJE ONTEM ONDE QUEM ME MIM MOSTRE MOSTRA MOSTRAR LISTE LISTA LISTAR DIGA FALE QUERO SABER VER EU VOCE VC CADA TOTAL TOTAIS AGORA ATUAL ULTIMO ULTIMA ULTIMOS ULTIMAS RESUMO SOBRE BASE BASES CGB SITE TELA PAINEL NUMERO NUMEROS QUANTIDADE VALOR VALORES PASSADO PASSADA SEMANA VAI PELA PELO ENTRE CADE SEU SUA MEU MINHA NOSSO ESSES ESSAS JA AINDA NAO SIM TODO TODOS TODA TODAS GASTO GASTOS GASTOU GASTAMOS GASTAR GASTA GASTAM GASTARAM DESPESA DESPESAS PAGO PAGOU PAGAMOS META METAS REALIZADO SALDO COMPARAR EVOLUCAO MAIOR MAIORES MENOR MENORES RANKING TOP PIOR PIORES MELHOR MELHORES EXISTE EXISTEM HA ENTAO ISSO ISTO DELE DELA ELE ELA CONTRA GERAL PERCENTUAL MEDIA PRECO GENTE EMPRESA ACUMULADO SITUACAO STATUS ANDAMENTO MENSAL COLABORADOR COLABORADORES PESSOA PESSOAS FUNCIONARIO FUNCIONARIOS CIDADE CIDADES TIPO TIPOS AREA AREAS SETOR SETORES GERENCIA GERENCIAS CONTRATO CONTRATOS SOLICITANTE SOLICITANTES COORDENADOR COORDENADORES SUPERVISOR SUPERVISORES FUNCAO FUNCOES MOTIVO MOTIVOS AMBIENTE DEVE DEVEM ESTAMOS TEMOS ESTAVA PORQUE POIS DURANTE NOME VEZES VEZ ALGUM ALGUMA RECEBEU RECEBERAM TIVEMOS FAZ FAZER USA USAR FEZ FIZEMOS").split(" ").concat(MES));
  const palavras = t => uni(nk(t).replace(/[^A-Z0-9.]+/g, " ").replace(/\.(?= |$)/g, "").split(" ").filter(w => w.length >= 3 && !/^20\d\d$/.test(w) && !VAZIAS.has(w)));
  const IND = { pend: /\bPENDEN\w*|\bA REVISAR\b|\bERROS?\b/, falta: /\bFALTA\w*/, aberta: /\bABERT[AO]S?\b/, venc: /\bVENC\w*/, nota: /\bNOTAS?\b|\bNFS?\b/ };
  /* palavras de ordem ou situação: cada resposta olha para elas na pergunta inteira, não são nome de pessoa nem de lugar */
  const RUIDO = /^(CONTAS?|VENC\w*|ABERT[AO]S?|ACESSOS?|PENDEN\w*|FALTA\w*|PRAZOS?|PROXIM[AO]S?|ATRASAD\w*|NOTAS?|LIVRES?|OCUPAD\w*|VAZI[AO]S?|DENTRO|FORA|ACIMA|ABAIXO|ESTOUR\w*|PASSOU|PASSARAM|UTILIZA\w*|EQUIPES?|DADOS|ATE|DESDE|DISTRATAD\w*|ATIV[AO]S?|VERIFICAR|CONFERIR|DUPLIC\w*|ENCONTRAD\w*|RESPONSAVEL|RESPONSAVEIS|REAIS|DINHEIRO|INFORM\w*|HISTORICO|RESPOSTA|RESOLVID\w*|QUANT\w*|LANCAMENTOS?|LANCAD\w*|INDICADOR\w*|MORA|MORAM|VAO|VEIO|FAVOR|PODE|PODERIA|GOSTARIA|PRECISO|QUERIA|MANDA|TRAZ|TRAGA|CONSULTAR?)$/;
  /* estas dizem o assunto e também o que procurar dentro dele */
  const COISA = /^(COMBUSTIVE\w*|OFICINA|NOTEBOOKS?|BEBEDOUROS?|ALMOCOS?|JANTAS?|JANTAR|CAFE|LANCHES?|ASO|PSICOTECNICO|ENTREVISTAS?|BERNHOEFT|RP)$/;
  function entender(texto, cx) {
    const t = nk(texto).replace(/[?!;]+/g, " ").replace(/,(?!\d)/g, " ").replace(/\s+/g, " ").trim(), q = { t, texto };
    if (!t) return { acao: "nada", t };
    if (/^(OI|OLA|BOM DIA|BOA TARDE|BOA NOITE|OPA|E AI)( CGB| ROBO)?$/.test(t)) return { acao: "oi", t };
    if (/^(MUITO )?(OBRIGAD[OA]|VALEU|BLZ|BELEZA|OK|CERTO)( CGB| ROBO)?$/.test(t)) return { acao: "valeu", t };
    if (/^(AJUDA|SOCORRO|MENU)$|\bO QUE (VOCE|VC) (SABE|FAZ|RESPONDE)\b|\bCOMO (VOCE|VC) FUNCIONA\b|\bPOSSO (TE )?PERGUNTAR\b/.test(t)) return { acao: "ajuda", t };
    if (/\b(QUAIS?|QUE|MEUS?|MINHAS?) (SAO )?(OS |AS )?(MEUS? |MINHAS? )?(AMBIENTES?|ACESSOS?|TELAS?|PERMISS\w+|NIVEL|PERFIL)\b.*|\bO QUE (EU )?(POSSO|TENHO)\b|\bEU TENHO ACESSO\b/.test(t) && !/\bUSUARIOS?\b/.test(t)) return { acao: "acessos", t };
    if (/\bPREVISAO\b|\bPREVER\b|\bPROJETAR\b/.test(t)) return { acao: "naofaco", t };
    q.per = lerPeriodo(t, cx.hoje); if (q.per && q.per.erro) return { acao: "data", t };
    const b = Object.entries(BASES).filter(([, v]) => v[1].test(t)).map(x => x[0]); q.bases = b;
    q.ct = (t.match(/\b(?:CT|CONTRATO)?[ .]?(127|169|170)\b/) || [])[1] || ""; q.ger = (t.match(/\b(GSTC|GERE|GOMAN|ADMINISTRATIVO)\b/) || [])[1] || "";
    const g = GRUPO.find(x => x[1].test(t)); q.grupo = g ? g[0] : ""; q.menor = /\b(MENOS|MENOR|MENORES|MELHOR|MELHORES)\b/.test(t);
    const A = ASSUNTO.find(x => x[2].test(t)); q.assunto = A ? A[0] : "";
    let s = t; for (const x of b) s = s.replace(BASES[x][1], " "); s = s.replace(/\b(CT|CONTRATO)?[ .]?(127|169|170)\b/g, " "); if (q.ger) s = s.replace(new RegExp("\\b" + q.ger + "\\b", "g"), " ");
    q.pq = (t.match(/\b(\d{2}\.\d{2}\.\d{2}\.\d{4}|[A-Z]{3}\d[A-Z0-9]\d{2}|\d{6}(?:-\d)?|0\d{3,4})\b/) || [])[1] || ""; s = s.replace(q.pq, " ");
    s = s.replace(/\d{1,2}\/\d{1,2}(\/\d{2,4})?|\b\d{1,2}\/20\d\d\b/g, " ");
    q.W = palavras(s).filter(w => (COISA.test(w) || !ASSUNTO.some(a => a[2].test(w))) && !RUIDO.test(w));
    if (/\b(O QUE (E|SAO|SIGNIFICA|QUER DIZER)|SIGNIFICA\w*|PARA QUE SERVE|PRA QUE SERVE|COMO (E|SE) (CALCULA\w*|FEIT\w*)|COMO CALCULA\w*|COMO LER|EXPLI\w+|DIFERENCA ENTRE)\b/.test(t)) q.acao = "explicar";
    else if (/\bCOMO (EU |QUE |FACO |POSSO |SE |A GENTE |DEVO )*(\w+R|\w{3,}O|FACO|LANCO|ENVIO|ABRO|CADASTRO|ATUALIZO|USO|EXCLUO|EDITO|ATENDO|RESPONDO|APLICO|REGISTRO|ANEXO)\b|\bPASSO A PASSO\b/.test(t)) q.acao = "como";
    else if (/\bONDE (FICA|FICAM|ESTA|ESTAO|VEJO|ENCONTRO|ACHO|ENVIO|LANCO|CADASTRO|EU|POSSO|TEM)\b|^(ABRIR|ABRE|ABRA|IR PARA|ME LEV[AE]|VAI PARA)\b|\b(QUAL|EM QUE) (A )?TELA\b/.test(t)) q.acao = "tela";
    else q.acao = q.assunto ? "dados" : "solto";
    return q;
  }
  /* "e em outubro?": continua a pergunta anterior trocando só o que foi dito */
  function continuar(q, antes) {
    if (!antes || !["dados", "solto"].includes(q.acao)) return q; const segue = /^(E|MAS|AGORA|ENTAO)\b/.test(q.t), novo = q.per || q.bases && q.bases.length || q.grupo || q.ct || q.ger;
    if (q.assunto && q.assunto !== antes.assunto) return segue ? Object.assign({}, q, { per: q.per || antes.per, bases: q.bases.length ? q.bases : antes.bases }) : q;
    if (!segue && !(q.acao === "solto" && novo && !q.W.length) || q.assunto && !segue || !segue && /\bGAST|\bDESPESA|\bMETA\b/.test(q.t)) return q;
    if (!novo && !q.W.length) return q;
    return Object.assign({}, antes, { texto: q.texto, t: antes.t.replace(/\bPOR \w+/g, " ") + " " + q.t, acao: "dados", per: q.per || antes.per, bases: q.bases.length ? q.bases : antes.bases, ct: q.ct || antes.ct, ger: q.ger || antes.ger, grupo: q.grupo || (q.W.length ? "" : antes.grupo), menor: q.menor || antes.menor, W: q.W.length ? q.W : antes.W });
  }
  if (typeof module !== "undefined" && module.exports) { module.exports = { nk, lerPeriodo, entender, continuar, palavras }; return; }
  /* ---------- formatos ---------- */
  const N = (v, d) => (v || 0).toLocaleString("pt-BR", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }), R$ = v => (v < 0 ? "-" : "") + "R$\u00a0" + N(Math.abs(v || 0), 2), pc = (a, b) => b ? N(100 * a / b, 1) + "%" : "–";
  const br = d => d ? String(d).slice(0, 10).split("-").reverse().join("/") : "–", mm = m => MES[+m.slice(5, 7) - 1].toLowerCase().replace("marco", "março") + " de " + m.slice(0, 4), pl = (n, a, b) => N(n) + " " + (n === 1 ? a : b);
  const hoje = () => { const d = new Date(); return d.getFullYear() + "-" + z2(d.getMonth() + 1) + "-" + z2(d.getDate()); };
  const mesDe = p => p && p.de.endsWith("-01") && p.ate === fimMes(p.ate.slice(0, 7)) ? { a: p.de.slice(0, 7), b: p.ate.slice(0, 7) } : null;
  const noPer = p => { if (!p) return ""; const m = mesDe(p); if (m) return m.a === m.b ? "em " + mm(m.a) : m.a.endsWith("-01") && m.b.endsWith("-12") && m.a.slice(0, 4) === m.b.slice(0, 4) ? "em " + m.a.slice(0, 4) : "de " + mm(m.a) + " a " + mm(m.b); return p.de === p.ate ? "em " + br(p.de) : "de " + br(p.de) + " a " + br(p.ate); };
  const cel = v => String(v == null || v === "" ? "–" : v).replace(/\|/g, "/").replace(/\s+/g, " ").trim(), tab = (cab, L) => L.length ? "\n\n| " + cab.join(" | ") + " |\n|" + cab.map(() => "---").join("|") + "|\n" + L.map(l => "| " + l.map(cel).join(" | ") + " |").join("\n") : "";
  const sobra = (n, k) => n > k ? "\n\nMostrei " + k + " de " + N(n) + ". O restante está na tela." : "";
  const nb = b => (BASES[b] || [b || "sem base"])[0], erro = m => { const e = new Error(m); e.consulta = 1; throw e; }, espera = ms => new Promise(r => setTimeout(r, ms));
  const esc2 = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const semTag = h => { const d = new DOMParser().parseFromString(String(h || "").replace(/<\/(p|li|div|h\d)>|<br>/g, " $&"), "text/html"); return d.body.textContent.replace(/\s+/g, " ").trim(); };

  /* ---------- telas do site: [ambiente, tela, nome, palavras que também servem] ---------- */
  const T1 = (mod, L) => L.map(x => [mod].concat(x));
  const TELAS = [].concat(
    T1("medidas", [["inicio", "Início", "RESUMO MEDIDAS DISCIPLINARES"], ["fila", "Solicitações", "FILA AUTORIZAR APROVAR RECUSAR APLICAR ELABORAR ARQUIVAR MEDIDA PENDENTE"], ["nova", "Nova solicitação", "ABRIR NOVA MEDIDA ADVERTENCIA SUSPENSAO"], ["entrada", "Caixa de entrada", "MENSAGENS AVISOS"], ["enviados", "Enviados", "MENSAGENS"], ["painel", "Painel", "INDICADORES MEDIDAS PRAZO APRESENTACAO"], ["historico", "Histórico do colaborador", "HISTORICO MEDIDAS COLABORADOR ANTERIORES"], ["importacao", "Banco de dados", "BASES MEDIDAS EXPORTAR IMPORTAR FROTA"], ["regras", "Regras da política", "POLITICA CONSEQUENCIAS ANEXO DESVIOS NIVEL"], ["ajuda", "Como usar e dúvidas", "AJUDA PASSO GUIA"]]),
    T1("contratacoes", [["ct:inicio", "Início", "RESUMO CONTRATACOES PRIORIDADE"], ["ct:painel", "Painel", "INDICADORES GRAFICOS COBERTURA VAGAS CONTRATACOES"], ["ct:vagas", "Vagas", "ABRIR FECHAR VAGA RP"], ["ct:candidatos", "Candidatos", "CANDIDATO ETAPAS PROCESSO"], ["ct:agenda", "Agenda", "AGENDADO MARCADO ENTREVISTA EXAME DATA ATRASADAS"], ["ct:demandas", "Demandas", "RESPONSAVEL ETAPA DEMANDA"], ["ct:novo", "Cadastrar candidato", "NOVO CANDIDATO CURRICULO CADASTRAR"], ["ct:historico", "Histórico", "CONTRATADOS CANCELADOS"], ["ct:banco", "Banco de talentos", "TALENTOS GUARDADOS"], ["ct:extrair", "Banco de dados", "EXTRAIR EXCEL PLANILHA CONTRATACOES"], ["ct:rm", "Integração RM", "RM CONFERENCIA PADROES"], ["ct:links", "Links de inscrição", "LINK INSCRICAO CADASTRO"], ["ct:lixeira", "Lixeira", "EXCLUIDOS RESTAURAR"]]),
    T1("financeiro", [["ca:inicio", "Hospedagem e alimentação > Visão geral", "HOSPEDAGEM ALIMENTACAO REFEICAO META GASTO"], ["ca:onde", "Hospedagem e alimentação > Onde se gasta", "HOTEL HOTEIS RESTAURANTE CIDADE BASE COLABORADOR HOSPEDAGEM"], ["ca:verif", "Hospedagem e alimentação > Notas a conferir", "NOTA FISCAL VERIFICAR HOTEL CONFERIR NOTAS HOSPEDAGEM"], ["ca:lancar", "Hospedagem e alimentação > Lançar", "LANCAR HOSPEDAGEM REFEICAO CADASTRAR"], ["ca:controle", "Hospedagem e alimentação > Pendências", "PENDENCIA ERRO DUPLICIDADE DUPLICADO HOSPEDAGEM"], ["ca:loc-ger", "Alojamentos e locações > Visão geral", "LOCACAO ALUGUEL AGUA LUZ ENERGIA GASTO"], ["ca:fin-aluguel", "Alojamentos e locações > Contas > Aluguel", "ALUGUEL PAGO PREVISTO"], ["ca:fin-agua", "Alojamentos e locações > Contas > Água", "AGUA CONTA"], ["ca:fin-luz", "Alojamentos e locações > Contas > Luz", "LUZ ENERGIA CONTA"], ["ca:loc-alojp", "Alojamentos e locações > Alojamentos", "ALOJAMENTO VAGA MORADOR OCUPACAO LOTACAO"], ["ca:fin-venc", "Alojamentos e locações > Vencimentos", "VENCIMENTO VENCER VENCIDO CONTRATO CONTA PRAZO"], ["ca:loc-aluguel", "Lançar e conferir > Contas do mês > Aluguel", "CORRIGIR ALUGUEL CONFERIR"], ["ca:loc-cad", "Lançar e conferir > Imóveis e alojamentos", "IMOVEL CADASTRO MORADOR ALOJAMENTO CADASTRAR HISTORICO LOCADOR UC"], ["ca:eqp", "Produtividade da equipe", "PRODUTIVIDADE LANCAMENTO EQUIPE"], ["ca:dados", "Banco de dados > Situação das bases", "BASE ATUALIZACAO ATUALIZADO SITUACAO"], ["ca:atualiz", "Banco de dados > Enviar arquivos", "ENVIAR PLANILHA ARQUIVO ATUALIZAR"], ["ca:ajuda", "Como usar", "AJUDA GUIA"], ["ca:sugestoes", "Sugestões e dúvidas", "SUGESTAO DUVIDA IDEIA PROBLEMA"]]),
    T1("custos", [["ca:cus", "Custos", "CUSTO META REALIZADO GERENCIAL CONTRATO GERENCIA FORNECEDOR LANCAMENTO COMBUSTIVEL"], ["ca:atualiz", "Banco de atualizações", "ENVIAR PLANILHA CUSTO ATUALIZAR"]]),
    T1("gerencial", [["ca:onde", "Onde se gasta", "HOSPEDAGEM HOTEL HOTEIS CIDADE EQUIPE"], ["ca:ger-aloj", "Alojamentos da equipe", "ALOJAMENTO LOTACAO ALUGUEL LUZ AGUA MORADOR"]]),
    T1("patrimonio", [["ca:pat-painel", "Painel do inventário", "INVENTARIO CONFORMIDADE PATRIMONIO"], ["ca:pat-crono", "Cronograma 2026", "CRONOGRAMA INVENTARIO ETAPA"], ["ca:pat-nc", "Não conformidades", "NAO CONFORME ENCONTRADO CONFORMIDADES"], ["ca:pat-bens", "Bens e responsáveis", "BEM BENS RESPONSAVEL LOCAL MOVIMENTACAO"], ["ca:pat-banco", "Banco do patrimônio", "CADASTRO INVENTARIO PLAQUETA PATRIMONIO"]]),
    T1("atendimento", [["ca:fc-painel", "Painel do Fale Conosco", "ATENDIMENTO FALE CONOSCO"], ["ca:fc-lista", "Atendimentos", "ATENDIMENTO LISTA STATUS"], ["ca:fc-novo", "Registrar atendimento", "REGISTRAR LANCAR ATENDIMENTO NOVO"], ["ca:fc-site", "Perguntas do site", "PERGUNTA SITE PROTOCOLO RESPONDER"], ["ca:fc-faq", "Dúvidas e link do site", "LINK QR CODE DUVIDA FREQUENTE"]]),
    T1("ti", [["ca:ti-custos", "Painel de custos", "TI CUSTO META"], ["ca:ti-fin", "Painel do financeiro", "TI PARCELA RATEIO"], ["ca:ti-notas", "Notas e prestação de contas", "TI NOTA COMPRA PRESTACAO"], ["ca:ti-aquis", "Novas aquisições", "TI AQUISICAO PEDIDO ORCAMENTO COMPRAR"], ["ca:ti-seg", "Painel de segurança", "TI SEGURANCA"]]),
    T1("usuarios", [["usuarios", "Usuários", "USUARIO ACESSO SENHA PERFIL PERMISSAO AUDITORIA LIBERAR"]])
  );
  const tem = m => modulosDoUsuario().includes(m), nmMod = m => (MODULOS[m] || { nome: m }).nome;
  const link = (mod, id) => { const t = TELAS.find(x => x[0] === mod && x[1] === id); return "[" + nmMod(mod) + " > " + (t ? t[2] : id) + "](#" + mod + "/" + id + ")"; };
  const confira = (mod, ...ids) => "\n\nConfira em " + ids.map(i => link(mod, i)).join(" ou ") + ".";
  const negado = ms => erro("Esse assunto fica no ambiente " + ms.map(nmMod).join(" ou ") + ", que não está liberado para o seu usuário. Se precisar, peça o acesso ao administrador.");
  /* leva a pessoa até a tela; as telas internas da Central abrem depois que o quadro carrega */
  async function irPara(mod, id) {
    if (!tem(mod)) return; if (GER_MODS[mod]) { irGerenciador(mod); return; }
    state.hub = false; state.modulo = mod; try { localStorage.setItem("cgb-modulo-" + state.user.k, mod); } catch {} state.sel = null; state.tab = id; render(); window.scrollTo(0, 0);
    if (!id.startsWith("ca:")) return; const v = id.slice(3);
    for (let i = 0; i < 80; i++) { await espera(150); if (moduloAtual() !== mod || state.hub) return; const w = caFrame() && caFrame().contentWindow; let ok = false; try { ok = w && w.location.search.includes("area=" + mod) && w.document.readyState === "complete" && w.eval("PAGS().some(p=>p.id===" + JSON.stringify(v) + ")"); } catch {} if (ok) { if (w.location.hash !== "#" + v) w.location.hash = v; return; } }
  }

  /* ---------- quadros escondidos: as próprias telas do site, abertas por trás só para leitura ---------- */
  const QUADROS = {}, VALE = 5 * 60e3; let caixa = null;
  async function quadro(mod) {
    if (!tem(mod)) negado([mod]); let q = QUADROS[mod];
    if (q && Date.now() - q.em > VALE) { q.f.remove(); delete QUADROS[mod]; q = null; }
    if (!q) {
      const velhos = Object.keys(QUADROS).sort((a, b) => QUADROS[a].uso - QUADROS[b].uso); while (velhos.length > 3) { const k = velhos.shift(); QUADROS[k].f.remove(); delete QUADROS[k]; }
      if (!caixa) { caixa = document.createElement("div"); caixa.setAttribute("aria-hidden", "true"); caixa.inert = true; caixa.style.cssText = "position:fixed;left:-3000px;top:0;width:1360px;height:900px;overflow:hidden;opacity:0;pointer-events:none"; document.body.appendChild(caixa); }
      const f = document.createElement("iframe"); f.title = "Leitura do robô"; f.tabIndex = -1; f.dataset.leitura = "1"; f.style.cssText = "width:1360px;height:900px;border:0"; f.src = mod === "contratacoes" ? "contratacoes.html" : "central.html?area=" + mod; caixa.appendChild(f);
      q = QUADROS[mod] = { f, em: Date.now() }; q.ok = pronto(mod, f); q.ok.catch(() => { f.remove(); if (QUADROS[mod] === q) delete QUADROS[mod]; });
    }
    q.uso = Date.now(); await q.ok; return q.f.contentWindow;
  }
  async function pronto(mod, f) {
    for (let i = 0; i < 300; i++) {
      await espera(200); const w = f.contentWindow; let x = null;
      try { if (w.document.readyState !== "complete" || !w.__CGB_LEITURA) continue; if (w.__CA_FALHA) erro("Não consegui carregar os dados mais novos de " + nmMod(mod) + ". Tente de novo em instantes."); if (w.__CGB_LEITURA.negado) erro("O ambiente " + nmMod(mod) + " não está liberado para o seu usuário."); x = w.__CGB_LEITURA; if (x.n || Date.now() - x.t < 900) continue; if (mod === "contratacoes" ? w.eval("state.pronto.a&&state.pronto.f&&state.pronto.v") : w.__CA_PRONTA === true && w.eval("typeof PAGS==='function'&&!" + (mod === "custos" ? "CUS.carregando" : mod === "financeiro" ? "EQP.carregando" : "false"))) { if (mod === "custos" && w.eval("CUS.erro")) erro("Não consegui carregar os dados mais novos de Custos. Tente de novo em instantes."); return w; } } catch (e) { if (e.consulta) throw e; }
    }
    erro("Os dados de " + nmMod(mod) + " demoraram para carregar. Tente de novo em instantes.");
  }
  /* roda a conta dentro da página, com as funções e os dados dela */
  const AJUDANTES = "const nk=s=>String(s==null?'':s).normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toUpperCase().replace(/\\s+/g,' ').trim(),tem1=(v,W)=>{const s=' '+nk(v).replace(/[^A-Z0-9.]+/g,' ');return W.every(w=>s.includes(' '+w)||w.length>4&&s.includes(' '+w.replace(/(OES|AO|S)$/,'')))},junta=(L,k,v)=>{const m=new Map();for(const r of L){const c=k(r);const o=m.get(c)||{k:c,v:0,n:0,d:0};o.v+=v(r)||0;o.n++;o.d+=r.dia||0;m.set(c,o)}return [...m.values()]},acha=(L,cs,W)=>{if(!W.length)return null;for(const c of cs){const vs=[...new Set(L.map(r=>r[c]).filter(Boolean))].filter(v=>tem1(v,W));if(vs.length)return {c,vs}}return {c:'',vs:[]}};";
  const E = (w, fn, a) => { const r = w.eval("(()=>{" + AJUDANTES + "return (" + fn + ")(" + JSON.stringify(a === undefined ? null : a) + ")})()"); return r === undefined ? r : JSON.parse(JSON.stringify(r)); };
  const dia = d => Math.floor(Date.parse(d + "T12:00:00Z") / 864e5), mesesDe = p => { const L = []; for (let m = p.de.slice(0, 7); m <= p.ate.slice(0, 7) && L.length < 60; m = mesMenos(m, -1)) L.push(m); return L; };
  const outras = q => q.bases.length ? " na base " + q.bases.map(nb).join(" e ") : "";
  const naoAchei = (W, onde) => 'Não achei "' + W.join(" ").toLowerCase() + '" ' + onde + ".";

  /* ---------- Financeiro: hospedagem e alimentação ---------- */
  async function rGasto(q, modo) {
    const mod = tem("financeiro") ? "financeiro" : "gerencial", al = modo === "alim"; if (al && mod === "gerencial") negado(["financeiro"]); const w = await quadro(mod);
    if (/\bPENDEN\w*|\bDUPLIC\w*|\bERROS?\b|\bSEM CENTRO\b/.test(q.t) && mod === "financeiro") { E(w, "m=>{if(MODO!==m)usar(m)}", modo); return rLer(q, mod, "ca:controle"); }
    const M = q.per && mesDe(q.per), a = { modo, W: q.W, bases: q.bases, ger: q.ger, ct: q.ct, g: q.grupo, ms: q.per && M ? mesesDe(q.per) : null, de: q.per && !M ? dia(q.per.de) : null, ate: q.per && !M ? dia(q.per.ate) : null };
    const r = E(w, `a=>{if(MODO!==a.modo)usar(a.modo);for(const k in F)F[k]='';let L=ROWS;const ult=dt(Math.floor(CUT/864e5));
      const e=acha(L,['est','cid','area','tipo','col','sol','aut','mot'],a.W);if(e&&e.vs.length){const s=new Set(e.vs);L=L.filter(r=>s.has(r[e.c]))}
      if(a.bases.length)L=L.filter(r=>a.bases.includes(r.b));if(a.ger)L=L.filter(r=>r.ger===a.ger);if(a.ct)L=L.filter(r=>String(r.cod).split('.')[1]===a.ct);const semPer=L.length;
      const Y=String(cutD().getUTCFullYear()),anoTodo=a.ms&&a.ms.length===12&&a.ms.every(m=>m.startsWith(Y)); /* ano inteiro: soma igual ao Acumulado da tela */
      if(a.ms&&!anoTodo)L=L.filter(r=>a.ms.includes(r.mes));if(a.de!=null)L=L.filter(r=>r.ent>=a.de&&r.ent<=a.ate);
      const area=e&&e.c==='area'?e.vs:null,podeMeta=!a.bases.length&&!a.ct&&(!e||!e.vs.length||area)&&a.de==null;F.ger=a.ger;const ar=area||areasFiltro(),ms=a.ms||mesesPeriodo();
      const meta=podeMeta?metaPer(ar,ms):0,cheia=podeMeta?ms.reduce((s,m)=>s+metaMes(ar,m),0):0,parc=ms.some(m=>fracMes(m)>0&&fracMes(m)<1);
      const K={base:r=>r.b,ger:r=>r.ger,cc:r=>r.area,hotel:r=>r.est,pessoa:r=>r.col,cid:r=>r.cid,sol:r=>r.sol,aut:r=>r.aut,mes:r=>r.mes,tipo:r=>r.tipo||'',ct:r=>String(r.cod).split('.')[1]||'',desvio:r=>r.mot,dg:r=>r.area}[a.g]||(r=>e&&e.vs.length>1&&['est','col'].includes(e.c)?r[e.c]:r.b);
      let G=junta(L,K,r=>r.tot);if(podeMeta&&a.g==='mes')G.forEach(g=>g.m=metaPer(ar,[g.k]));if(podeMeta&&(a.g==='cc'||a.g==='dg'))G.forEach(g=>g.m=metaPer([g.k],ms));if(podeMeta&&a.g==='ger'&&!area)G.forEach(g=>g.m=metaPer(Object.keys(METAS).filter(x=>AREA_GER[x]===g.k),ms));F.ger='';
      const fora=(a.ms?anoTodo:a.de==null)?L.filter(r=>!String(r.mes).startsWith(Y)).map(r=>[r.ent?dt(r.ent):'sem data',r.est,r.tot]):[];return {ano:Y,fora:fora.slice(0,5),nf:fora.length,vf:fora.reduce((s,x)=>s+x[2],0),ult,semPer,tot:sum(L,r=>r.tot),dia:sum(L,r=>r.dia),n:L.length,p:new Set(L.map(r=>r.col)).size,ent:e&&{c:e.c,vs:e.vs.slice(0,8),n:e.vs.length},meta,cheia,parc,G,nota:L.filter(r=>r.fl&2).length,ver:L.filter(r=>r.fl&1).length,conf:L.filter(r=>r.fl&3).length,ultimos:e&&e.c==='col'&&e.vs.length===1?L.slice().sort((x,y)=>y.ent-x.ent).slice(0,8).map(r=>[dt(r.ent),r.est,r.cid,r.dia,r.tot]):null}}`, a);
    const que = al ? "alimentação" : "hospedagem", tela = mod === "gerencial" ? ["ca:onde"] : ["ca:inicio", "ca:onde"], ent = r.ent && r.ent.n ? " · " + (r.ent.n <= 3 ? r.ent.vs.join(", ") : r.ent.n + ' resultados para "' + q.W.join(" ").toLowerCase() + '"') : "", rot = ent + (q.ger ? " · " + q.ger : "") + (q.ct ? " · contrato " + q.ct : "") + outras(q);
    if (r.ent && !r.ent.n) return naoAchei(q.W, "nos lançamentos de " + que) + " Confira como o nome está escrito na tela." + confira(mod, "ca:onde");
    if (!r.n) return "Não há " + que + " lançada " + (noPer(q.per) || "no período") + rot + ". Os dados vão até " + r.ult + "." + confira(mod, ...tela);
    let t = "Gasto com " + que + " " + (noPer(q.per) || "no acumulado do ano") + rot + ": **" + R$(r.tot) + "**.";
    if (mod === "gerencial") t += " Conta só o que é da sua equipe.";
    t += "\n\n- **" + (al ? "Refeições" : "Diárias") + ":** " + N(al ? r.n : r.dia) + (al ? "" : ", em " + pl(r.n, "lançamento", "lançamentos")) + "\n- **Média por " + (al ? "refeição" : "diária") + ":** " + R$(r.tot / ((al ? r.n : r.dia) || 1)) + "\n- **" + (al ? "Pessoas atendidas" : "Pessoas hospedadas") + ":** " + N(r.p);
    if (r.meta && mod === "financeiro") t += "\n- **Meta" + (r.parc ? " até " + r.ult : "") + ":** " + R$(r.meta) + ". Uso de " + pc(r.tot, r.meta) + ", " + (r.tot > r.meta ? "**acima** em " + R$(r.tot - r.meta) : "sobram " + R$(r.meta - r.tot)) + (r.parc ? "\n- **Meta cheia do período:** " + R$(r.cheia) : "");
    else if (mod === "financeiro" && /\bMETA\b/.test(q.t)) t += "\n- **Meta:** existe só por centro de custo e por mês inteiro; não há meta para este recorte.";
    if (/\bNOTAS?\b|\bVERIFICAR\b/.test(q.t) && !al) t += "\n- **Notas a conferir:** " + pl(r.conf, "lançamento", "lançamentos") + "\n- **Sem nota fiscal:** " + pl(r.nota, "lançamento", "lançamentos") + "\n- **Ainda para verificar:** " + pl(r.ver, "lançamento", "lançamentos");
    if (r.ultimos && !q.grupo) return t + tab(["Entrada", al ? "Restaurante" : "Hotel", "Cidade", al ? "Qtd" : "Diárias", "Valor"], r.ultimos.map(x => [x[0], x[1], x[2], N(x[3]), R$(x[4])])) + "\n\nDados até " + r.ult + "." + confira(mod, "ca:onde");
    if (r.nf) t += "\n\n**Atenção:** o total inclui " + pl(r.nf, "lançamento", "lançamentos") + " com data fora de " + r.ano + ", somando " + R$(r.vf) + ": " + r.fora.map(x => x[0] + ", " + (x[1] || "sem nome") + ", " + R$(x[2])).join("; ") + (r.nf > 5 ? "; e outros" : "") + ". A tela soma do mesmo jeito. Confira se a data está certa.";
    const nm = { ger: "Gerência", cc: "Centro de custo", dg: "Centro de custo", hotel: al ? "Restaurante" : "Hotel", pessoa: "Colaborador", cid: "Cidade", sol: "Solicitante", aut: "Autorizador", mes: "Mês", tipo: "Tipo", ct: "Contrato", desvio: "Motivo" }[q.grupo] || (r.ent && r.ent.n > 1 && ["est", "col"].includes(r.ent.c) ? { est: al ? "Restaurante" : "Hotel", col: "Colaborador" }[r.ent.c] : "Base");
    let G = r.G.sort((x, y) => q.grupo === "mes" ? (x.k < y.k ? -1 : 1) : q.menor ? x.v - y.v : y.v - x.v); const cm = G.some(g => g.m), nk1 = k => nm === "Base" ? nb(k) : nm === "Mês" ? (/^\d{4}-\d\d$/.test(k) ? mm(k) : "sem mês") : k || "não informado";
    if (G.length > 1 || q.grupo) t += tab([nm, "Gasto"].concat(cm ? ["Meta", "Uso"] : [al ? "Refeições" : "Diárias", "Parte"]), G.slice(0, 12).map(g => [nk1(g.k), R$(g.v)].concat(cm ? [g.m ? R$(g.m) : "–", pc(g.v, g.m)] : [N(al ? g.n : g.d), pc(g.v, r.tot)]))) + sobra(G.length, 12);
    return t + "\n\nDados até " + r.ult + "." + confira(mod, ...(q.grupo && q.grupo !== "mes" ? ["ca:onde"] : tela));
  }

  /* ---------- Financeiro: aluguel, água, luz, vencimentos ---------- */
  async function rLoc(q) {
    const w = await quadro("financeiro"), tipo = /\bAGUA\b/.test(q.t) ? "ag" : /\bENERGIA\b|\bLUZ\b/.test(q.t) ? "en" : /\bALUGUE/.test(q.t) ? "al" : "";
    if (/\bVENC\w*/.test(q.t)) {
      const d0 = q.per && q.per.ate >= hoje() ? dia(q.per.ate) - dia(hoje()) : null, r = E(w, `a=>{let {L,falta}=vTudo();const T={ag:'agu',en:'ene',al:'alu'}[a.tipo];if(a.ct)L=L.filter(r=>r.t==='ct');else if(T)L=L.filter(r=>r.t===T);L=L.filter(r=>(!a.b.length||a.b.includes(r.i.b))&&(!a.c||String(r.i.ct)===a.c));L=L.filter(r=>r.t!=='ct'||r.dias<=(a.d==null?90:a.d));if(a.d!=null)L=L.filter(r=>r.dias<=a.d);return {falta:falta.length,L:L.sort((x,y)=>x.dias-y.dias).map(r=>({t:r.t,d:r.dias,im:r.i.im,b:r.i.b,p:r.prazo instanceof Date?r.prazo.toLocaleDateString('pt-BR'):String(r.prazo)}))}}`, { tipo, b: q.bases, c: q.ct, d: d0, ct: /\bCONTRATOS?\b/.test(q.t) && !tipo });
      const NT = { alu: "Aluguel", agu: "Água", ene: "Luz", ct: "Fim do contrato" }, L = r.L, vz = L.filter(x => x.d < 0), s7 = L.filter(x => x.d >= 0 && x.d <= 7), so = /\bVENCID\w+/.test(q.t) ? vz : L.filter(x => x.d >= 0).concat(vz);
      if (!L.length) return "Não há conta nem contrato vencendo nesse recorte" + outras(q) + "." + confira("financeiro", "ca:fin-venc");
      return (/\bVENCID/.test(q.t) ? "Vencidos" + outras(q) + ": **" + N(vz.length) + "**. No total, com o que ainda vai vencer (" : "Vencimentos" + outras(q) + " (") + "contas e contratos dos próximos " + (d0 != null ? d0 : 90) + " dias): **" + N(L.length) + "**.\n\n- **Vencidos:** " + N(vz.length) + "\n- **Vencem em até 7 dias:** " + N(s7.length) + "\n- **Contratos terminando:** " + N(L.filter(x => x.t === "ct" && x.d >= 0).length) + tab(["Prazo", "O quê", "Imóvel", "Base", "Pagar até"], so.slice(0, 12).map(x => [x.d < 0 ? "venceu há " + -x.d + " d" : x.d ? "faltam " + x.d + " d" : "hoje", NT[x.t], x.im, nb(x.b), x.p])) + sobra(so.length, 12) + (r.falta ? "\n\n" + pl(r.falta, "conta está", "contas estão") + " sem dia de vencimento cadastrado e não entra" + (r.falta === 1 ? "" : "m") + " na lista." : "") + confira("financeiro", "ca:fin-venc");
    }
    const M = q.per ? mesesDe(q.per) : null, r = E(w, `a=>{const C=lCalc();let e=null,I=C.I;if(a.W.length){I=C.I.filter(i=>tem1([i.im,i.lo,i.end,i.uca,i.ucn,i.ucag,i.loc].join(' '),a.W));e={n:I.length}}I=I.filter(i=>(!a.b.length||a.b.includes(i.b))&&(!a.ct||String(i.ct)===a.ct));
      const ref=lMesRef0(),ms=(a.M||L_MESES.filter(m=>m<=ref)).filter(m=>L_MESES.includes(m)),tudo=!a.W.length&&!a.b.length&&!a.ct,at=I.filter(i=>i.st==='ATIVO');
      const al=(L,m,s)=>L.reduce((t,i)=>t+((i.pm[m]||[0])[0]),0)+(s?C.soltos.reduce((t,g)=>t+(g.m[m]||[]).filter(p=>p[1]).reduce((x,p)=>x+p[0],0),0):0),c=(L,m,k)=>L.reduce((t,i)=>t+(+((i.cons||{})[m]||[0,0])[k]||0),0);
      const lin=(L,s,M2)=>M2.reduce((o,m)=>{o.al+=al(L,m,s);o.ag+=c(L,m,0);o.en+=c(L,m,1);o.pv+=L.filter(i=>i.sm[m]!=='fora').reduce((t,i)=>t+i.v,0);return o},{al:0,ag:0,en:0,pv:0});
      const um=ms[ms.length-1],por=a.g==='mes'?ms.map(m=>[m,lin(I,tudo,[m])]):a.g==='imovel'||e&&I.length>1?I.map(i=>[i.im+' ('+i.b+')',lin([i],false,ms)]):[...new Set(I.map(i=>i.b))].map(b=>[b,lin(I.filter(i=>i.b===b),false,ms)]),st={};if(um)I.forEach(i=>{const s=i.sm[um];if(s&&s!=='fora')(st[s]=st[s]||[]).push([i.im,i.b,i.v])});
      const f=i=>({im:i.im,b:i.b,ct:i.ct,lo:i.lo,end:i.end,loc:i.loc,v:i.v,st:i.st,ini:i.ini,fim:i.fim,uca:i.uca,ucn:i.ucn,sm:um?(L_ST[i.sm[um]]||[''])[0]:'',m:ms.slice(-6).map(m=>[m,al([i],m),c([i],m,0),c([i],m,1)])});
      return {e,ref,ms,um,tot:lin(I,tudo,ms),at:at.length,ina:I.length-at.length,mensal:at.reduce((s,i)=>s+i.v,0),por,st,cau:LOC.cau||0,fora:a.M?a.M.filter(m=>!L_MESES.includes(m)):[],um1:e&&I.length===1?f(I[0]):null}}`, { W: q.W, b: q.bases, ct: q.ct, M, g: q.grupo });
    if (r.e && !r.e.n) return naoAchei(q.W, "nos imóveis (nome, locador, endereço ou UC)") + confira("financeiro", "ca:loc-cad");
    if (r.um1) { const i = r.um1; return "Imóvel **" + i.im + "**, " + nb(i.b) + ", contrato " + i.ct + ":\n\n- **Situação:** " + (i.st || "–").toLowerCase() + "\n- **Aluguel do contrato:** " + R$(i.v) + " por mês\n- **Locador:** " + (i.lo || "não informado") + "\n- **Endereço:** " + (i.end || i.loc || "não informado") + "\n- **Período do contrato:** " + br(i.ini) + " a " + br(i.fim) + (r.um ? "\n- **Aluguel em " + mm(r.um) + ":** " + i.sm.toLowerCase() : "") + tab(["Mês", "Aluguel pago", "Água", "Luz"], i.m.map(x => [mm(x[0]), R$(x[1]), R$(x[2]), R$(x[3])])) + confira("financeiro", "ca:loc-cad"); }
    if (!r.ms.length) return "Não há contas de imóveis nesse período. O último mês fechado é " + mm(r.ref) + "." + confira("financeiro", "ca:loc-ger");
    const per = r.ms.length === 1 ? "em " + mm(r.ms[0]) : "de " + mm(r.ms[0]) + " a " + mm(r.ms[r.ms.length - 1]), T = r.tot, rot = outras(q) + (q.ct ? " · contrato " + q.ct : "") + (q.W.length ? ' · "' + q.W.join(" ").toLowerCase() + '"' : ""), quer = tipo ? { al: [["Aluguel", "al"]], ag: [["Água", "ag"]], en: [["Luz", "en"]] }[tipo] : [["Aluguel", "al"], ["Água", "ag"], ["Luz", "en"]], soma = o => quer.reduce((s, x) => s + o[x[1]], 0);
    if (/\b(NAO (FOI|FORAM) PAG\w+|SEM PAGAMENTO|EM ABERTO|PENDEN\w*|FALTA\w* PAGAR|ATRASAD\w*)\b/.test(q.t)) { const S = { sem: "Sem pagamento", aber: "Lançado, sem baixa", parc: "Pago em parte", nid: "A identificar" }, L = Object.keys(S).flatMap(k => (r.st[k] || []).map(x => [S[k], x[0], nb(x[1]), R$(x[2])])); return "Aluguéis pendentes em " + mm(r.um) + rot + ": **" + N(L.length) + "**." + tab(["Situação", "Imóvel", "Base", "Aluguel"], L.slice(0, 15)) + sobra(L.length, 15) + confira("financeiro", "ca:loc-aluguel"); }
    let t = /\bQUANT\w+ IMOVE|\bIMOVEIS (ATIVOS|TEMOS)/.test(q.t) ? "São **" + pl(r.at, "imóvel ativo", "imóveis ativos") + "**" + rot + ", com aluguel de " + R$(r.mensal) + " por mês, e " + pl(r.ina, "distratado", "distratados") + ".\n\nGasto " : "Gasto com " + (tipo ? quer[0][0].toLowerCase() : "aluguel, água e luz") + " ";
    t += per + rot + ": **" + R$(soma(T)) + "**." + (tipo ? "" : "\n\n" + quer.map(x => "- **" + x[0] + ":** " + R$(T[x[1]])).join("\n") + "\n- **Imóveis ativos:** " + N(r.at)) + (tipo === "al" ? "\n\n- **Previsto nos contratos:** " + R$(T.pv) + " (pago " + pc(T.al, T.pv) + ")\n- **Aluguel mensal dos imóveis ativos:** " + R$(r.mensal) + "\n- **Caução paga no ano:** " + R$(r.cau) + ", que não entra como aluguel" : "");
    if (r.fora.length && r.fora.length < 12) t += "\n\nSem dados de " + r.fora.map(mm).join(", ") + "."; if (!q.per) t += "\n\nUsei até o último mês fechado."; else if (r.um > r.ref) t += "\n\n**Atenção:** o último mês fechado nos dados é " + mm(r.ref) + ". Depois dele os valores ainda estão incompletos.";
    const L = r.por.sort((a, b) => q.grupo === "mes" ? 0 : (q.menor ? -1 : 1) * (soma(b[1]) - soma(a[1]))).filter(x => soma(x[1]) || q.grupo === "mes"); if (L.length > 1) t += tab([q.grupo === "mes" ? "Mês" : q.grupo === "imovel" || r.e ? "Imóvel" : "Base"].concat(quer.map(x => x[0]), quer.length > 1 ? ["Total"] : []), L.slice(0, 12).map(x => [q.grupo === "mes" ? mm(x[0]) : BASES[x[0]] ? nb(x[0]) : x[0]].concat(quer.map(y => x[1][y[1]] ? R$(x[1][y[1]]) : "sem valor"), quer.length > 1 ? [R$(soma(x[1]))] : []))) + sobra(L.length, 12);
    if (!q.W.length && !q.bases.length && !q.ct && q.grupo !== "mes" && q.grupo !== "imovel" && tipo !== "ag" && tipo !== "en") { const s = L.reduce((a, x) => a + x[1].al, 0); if (T.al - s > 1) t += "\n\nO total inclui " + R$(T.al - s) + " de aluguel pago sem imóvel identificado."; }
    return t + confira("financeiro", { ag: "ca:fin-agua", en: "ca:fin-luz", al: "ca:fin-aluguel" }[tipo] || "ca:loc-ger");
  }
  async function rAloj(q) {
    if (!tem("financeiro")) return rLer(q, "gerencial", "ca:ger-aloj"); if (/\bAGUA\b|\bENERGIA\b|\bLUZ\b/.test(q.t)) return rLoc(q);
    const w = await quadro("financeiro"), r = E(w, `a=>{let X=aljLinhas();const T=X.length;if(a.b.length)X=X.filter(x=>a.b.includes(x.e.b));if(a.ct)X=X.filter(x=>String(x.e.ct)===a.ct);let mor=[],e=0;const nm=x=>x.a.nm||x.a.nome||x.e.i.im||x.e.end||'';if(a.num){const Y=X.filter(x=>new RegExp('(^|\\\\D)0*'+a.num+'$').test(String(nm(x)).trim()));if(Y.length)X=Y;else return {T,sn:1}}if(a.W.length){X.forEach(x=>x.a.mor.forEach(m=>{if(tem1(m.nm,a.W))mor.push([m.nm,nm(x),x.e.b,m.en||''])}));const Y=X.filter(x=>tem1([nm(x),x.e.end,x.e.i.im].join(' '),a.W));if(Y.length)X=Y;else e=1}
      return {T,e,mor,n:aljNum(X),q:X.length,L:X.map(x=>[nm(x),x.e.b,x.n,x.cap,x.liv,x.e.v,x.a.mor.map(m=>m.nm)])}}`, { b: q.bases, ct: q.ct, W: q.W, num: (q.t.match(/\bALOJAMENTO (?:N |NUMERO )?0*(\d{1,2})\b/) || [])[1] || "" });
    if (r.sn) return "Não achei alojamento com esse número." + confira("financeiro", "ca:loc-alojp");
    if (!r.T) return "Ainda não há alojamento cadastrado." + confira("financeiro", "ca:loc-cad");
    if (r.mor.length) return r.mor.length === 1 ? "**" + r.mor[0][0] + "** está no alojamento **" + r.mor[0][1] + "**, " + nb(r.mor[0][2]) + (r.mor[0][3] ? ", desde " + br(r.mor[0][3]) : "") + "." + confira("financeiro", "ca:loc-cad") : "Achei " + r.mor.length + " moradores com esse nome:" + tab(["Morador", "Alojamento", "Base"], r.mor.slice(0, 15).map(x => [x[0], x[1], nb(x[2])])) + confira("financeiro", "ca:loc-cad");
    if (r.e) return naoAchei(q.W, "nos alojamentos nem entre os moradores") + confira("financeiro", "ca:loc-cad");
    const n = r.n, L = r.L.sort((a, b) => /\bLIVRES?\b|\bVAGAS?\b|\bVAZI/.test(q.t) ? b[4] - a[4] : b[2] - a[2]);
    return "Alojamentos" + outras(q) + ": **" + pl(n.oc, "morador", "moradores") + "** em " + pl(n.vag, "vaga", "vagas") + " (" + pc(n.oc, n.vag) + " de ocupação).\n\n- **Vagas livres:** " + N(n.liv) + "\n- **Alojamentos:** " + N(r.q) + ", " + N(n.vz) + " sem ninguém\n- **Acima da capacidade:** " + N(n.ac) + "\n- **Aluguel por mês:** " + R$(n.alu) + (n.oc ? " (" + R$(n.alu / n.oc) + " por morador)" : "") + tab(["Alojamento", "Base", "Moradores", "Vagas", "Livres", "Aluguel"], L.slice(0, 12).map(x => [x[0], nb(x[1]), N(x[2]), N(x[3]), N(x[4]), R$(x[5])])) + sobra(L.length, 12) + (r.q === 1 && L[0][6].length ? "\n\n**Moradores:** " + L[0][6].join(", ") + "." : "") + confira("financeiro", "ca:loc-alojp");
  }
  async function rEqp(q) {
    const w = await quadro("financeiro"), r = E(w, `a=>{if(!caEqp())return {neg:1};if(!EQP.d)return {vz:1};const D=EQP.d,ms=EQP.meses(),M=a.M?a.M.filter(m=>ms.includes(m)):ms;return {at:D.at,ms:M,P:D.eq.filter(u=>D.M[u]&&(!a.W.length||tem1(u.replace(/\\./g,' '),a.W))).map(u=>[u,...M.reduce((s,m)=>EQP.soma(u,m).map((x,i)=>x+s[i]),[0,0,0,0])]),mes:M.map(m=>[m,D.eq.reduce((s,u)=>s+EQP.soma(u,m)[0],0)])}}`, { M: q.per ? mesesDe(q.per) : null, W: q.W });
    if (r.neg) erro("A Produtividade da equipe é liberada só para quem o administrador autorizar."); if (r.vz) return "Ainda não há dados de produtividade." + confira("financeiro", "ca:eqp"); if (!r.P.length) return naoAchei(q.W, "na equipe") + confira("financeiro", "ca:eqp"); if (!r.ms.length) return "Não há lançamentos nesse período." + confira("financeiro", "ca:eqp");
    const n = r.P.reduce((s, x) => s + x[1], 0), v = r.P.reduce((s, x) => s + x[2], 0); return "Lançamentos no Contas a Pagar " + (noPer(q.per) || "no ano") + ": **" + N(n) + "** documentos, " + R$(v) + "." + (q.grupo === "mes" ? tab(["Mês", "Documentos"], r.mes.map(x => [mm(x[0]), N(x[1])])) : tab(["Pessoa", "Documentos", "Valor", "Já pagos"], r.P.sort((a, b) => (q.menor ? 1 : -1) * (a[1] - b[1])).map(x => [x[0], N(x[1]), R$(x[2]), N(x[3])]))) + "\n\nDados até " + br(r.at) + "." + confira("financeiro", "ca:eqp");
  }

  /* ---------- Custos ---------- */
  async function rCustos(q) {
    const w = await quadro("custos"), a = { W: q.W, ger: q.ger, ct: q.ct, g: q.grupo, ano: q.per ? q.per.ate.slice(0, 4) : "", de: q.per ? q.per.de : "", ate: q.per ? q.per.ate : "", forn: /\bFORNECEDOR/.test(q.t), venc: /\bVENCID/.test(q.t) };
    if (a.venc) { E(w, "()=>{CUS.v='forn'}"); return rLer(Object.assign({}, q, { W: ["VENCID"] }), "custos", "ca:cus"); }
    if (a.forn || a.W.length) { E(w, "()=>{if(!CUS.temLanc()&&!CUS._fim)CUS.lancCarregar()}"); for (let i = 0; i < 60 && E(w, "()=>!!CUS._carga&&!CUS._fim"); i++) await espera(250); }
    const r = E(w, `a=>{if(!CUS.F||!CUS.F.length)return {vz:1};const f=Object.assign({},CUS.f,{ano:a.ano||CUS.f.ano,mes:'',gn:'',cc:'',ct:a.ct?'CT.'+a.ct:'',dg:'',dga:'',de:'',ate:'',forn:'',sit:''});if(!CUS.anos.includes(f.ano))return {ano:f.ano,anos:CUS.anos};if(a.de){f.de=a.de.slice(0,4)===f.ano?a.de.slice(5,7):'01';f.ate=a.ate.slice(5,7)}
      if(a.ger){const g=[...new Set(CUS.F.map(r=>r[4]))].find(x=>nk(x)===a.ger||nk(x).includes(a.ger));if(g)f.gn=g}
      let {F,M}=CUS.fil(f),e=null;if(a.W.length){const L=F.map(r=>({dga:r[7],dg:r[6],ccn:r[5],gn:r[4]}));e=acha(L.concat(M.map(m=>({dga:m[3],dg:m[2]}))),['dg','dga','ccn','gn'],a.W);const ix={dga:7,dg:6,ccn:5,gn:4}[e.c];if(e.vs.length){const s=new Set(e.vs);F=F.filter(r=>s.has(r[ix]));M=e.c==='dga'?M.filter(m=>s.has(m[3])):e.c==='dg'?M.filter(m=>s.has(m[2])):e.c==='gn'?M.filter(m=>s.has(m[4])):[]}}
      let forn=null;if((a.forn||e&&!e.vs.length)&&CUS.temLanc()){let L=CUS.lin().filter(l=>CUS.casa(l,f));if(e&&!e.vs.length){L=L.filter(l=>tem1(l.forn,a.W))}forn=junta(L,l=>l.forn,l=>l.v).sort((x,y)=>y.v-x.v);if(e&&!e.vs.length&&!forn.length)forn=null}
      if(e&&!e.vs.length&&!forn)return {nao:1};
      const K={ct:[r=>r[3],m=>m[1]],mes:[r=>r[1],m=>m[0]],dg:[r=>r[6],m=>m[2]],ana:[r=>r[7],m=>m[3]],cc:[r=>r[5],m=>'']}[a.g]||(a.g==='ger'?[r=>r[4],m=>m[4]||'(meta por contrato)']:f.ct||f.gn||e?[r=>r[7],m=>m[3]]:[r=>r[6],m=>m[2]]);
      const ms=[...new Set(F.filter(r=>r[0]==='c').map(r=>r[1]))].sort();return {e:e&&{c:e.c,vs:e.vs.slice(0,4),n:e.vs.length},f,ms,comp:CUS.completos(),t:CUS.tot(F,M),G:CUS.grupo(F,M,K[0],K[1]).map(([k,t])=>[k,t.real,t.meta]),forn:forn&&forn.slice(0,15).map(x=>[x.k,x.v,x.n]),fv:forn&&forn.reduce((s,x)=>s+x.v,0),fn:forn&&forn.length,semLanc:a.forn&&!CUS.temLanc()}}`, a);
    if (r.vz) return "Ainda não há lançamentos de custos no site." + confira("custos", "ca:cus"); if (r.anos) return "Não há custos de " + r.ano + " no site. Tenho: " + r.anos.join(", ") + "." + confira("custos", "ca:cus"); if (r.nao) return naoAchei(q.W, "nos gerenciais, centros de custo ou fornecedores") + confira("custos", "ca:cus");
    const sg = r.f.gn ? " · gerência " + r.f.gn : "", rot = (r.f.ct ? " · " + r.f.ct : "") + sg + (r.e && r.e.n ? " · " + (r.e.n <= 3 ? r.e.vs.join(", ") : r.e.n + ' itens com "' + q.W.join(" ").toLowerCase() + '"') : ""), per = q.per ? noPer(q.per) : "em " + r.f.ano, aviso = q.bases.length ? "\n\n**Atenção:** os custos não são separados por base, só por contrato, gerência e centro de custo. O número é de todas as bases." : "";
    if (r.semLanc) return "O site ainda não tem os lançamentos detalhados, por isso não consigo separar por fornecedor. Eles entram com a planilha de Contas a Pagar e Baixados." + confira("custos", "ca:cus");
    if (r.forn) return "Contas a pagar e pagas por fornecedor " + per + (r.f.ct ? " · " + r.f.ct : "") + sg + ": **" + R$(r.fv) + "** em " + pl(r.fn, "fornecedor", "fornecedores") + "." + tab(["Fornecedor", "Valor", "Lançamentos"], r.forn.map(x => [x[0], R$(x[1]), N(x[2])])) + aviso + confira("custos", "ca:cus");
    const T = r.t; if (!r.ms.length && !T.meta) return "Não há custo lançado " + per + rot + "." + confira("custos", "ca:cus");
    const semM = r.f.gn || r.e && ["ccn", "gn"].includes(r.e.c); let t = "Custo realizado " + per + rot + ": **" + R$(T.real) + "**." + (T.meta ? "\n\n- **Meta:** " + R$(T.meta) + " (uso de " + pc(T.real, T.meta) + ")\n- **" + (T.saldo >= 0 ? "Sobra:** " : "Passou da meta:** ") + R$(Math.abs(T.saldo)) : "\n\n- **Meta:** não há meta para este recorte") + "\n- **Contas a pagar:** " + R$(T.apagar) + "\n- **Já pago (baixado):** " + R$(T.baix) + "\n- **Provisões:** " + R$(T.prov) + "\n- **Oficina interna:** " + R$(T.ofi);
    if (semM && T.meta) t += "\n\nA meta por contrato não é dividida por gerência; compare com cuidado.";
    if (r.ms.length && !q.per) t += "\n\nLançamentos de " + mm(r.ms[0]) + " a " + mm(r.ms[r.ms.length - 1]) + "."; const pm = r.ms.filter(m => !r.comp.includes(m)); if (pm.length) t += "\n\n**Atenção:** " + pm.map(mm).join(", ") + " ainda sem as provisões; o custo pode mudar.";
    const nm = { ct: "Contrato", mes: "Mês", dg: "Gerencial", ana: "Gerencial analítico", cc: "Centro de custo", ger: "Gerência" }[q.grupo] || (r.f.ct || r.f.gn || r.e ? "Gerencial analítico" : "Gerencial"), abx = /\bACIMA\b|\bESTOUR\w*|\bPASSOU\b|\bPASSARAM\b/.test(q.t);
    let G = r.G.filter(g => Math.abs(g[1]) > .5 || g[2]); if (abx) G = G.filter(g => g[2] && g[1] > g[2]).sort((x, y) => (y[1] - y[2]) - (x[1] - x[2])); else G.sort((x, y) => q.grupo === "mes" ? (x[0] < y[0] ? -1 : 1) : (q.menor ? 1 : -1) * (x[1] - y[1]));
    return t + (abx ? "\n\n**Acima da meta:**" + (G.length ? "" : " nenhum.") : "") + (G.length > 1 || abx ? tab([nm, "Realizado", "Meta", "Uso"], G.slice(0, 12).map(g => [q.grupo === "mes" ? mm(g[0]) : g[0] || "não informado", R$(g[1]), g[2] ? R$(g[2]) : "–", pc(g[1], g[2])])) + sobra(G.length, 12) : "") + aviso + confira("custos", "ca:cus");
  }

  /* ---------- Patrimônio ---------- */
  async function rPat(q) {
    if (/\bCRONOGRAMA\b/.test(q.t)) return rLer(q, "patrimonio", "ca:pat-crono");
    const w = await quadro("patrimonio"), M = q.per ? mesesDe(q.per).filter(m => m.startsWith("2026")).map(m => +m.slice(5)) : null, st = /\bNAO ENCONTRAD/.test(q.t) ? "NE" : /\bNAO CONFORM/.test(q.t) ? "NC" : "", pq = q.pq || (/\bPLAQUETA/.test(q.t) && (q.t.match(/\b\d{3,6}\b/) || [])[0]) || "", W = q.W.filter(x => x !== pq);
    const r = E(w, `a=>{if(a.pq){const z=s=>nk(s).replace(/^0+/,''),c=PAT.cad.find(x=>z(x.pl)===z(a.pq)),pl=c?c.pl:(PAT.inv.find(x=>z(x.pl)===z(a.pq))||{}).pl;if(!pl)return {nada:1};return {pl,c:c||null,v:VAL(pl)[0],h:PAT.inv.filter(x=>x.pl===pl).sort((x,y)=>y.m-x.m).map(x=>[x.m,STN[x.st],x.loc,x.nm,x.obs,x.ds])}}
      const okb=x=>!a.b.length||a.b.includes(x.b),tx=x=>[x.nm,x.nm2,x.ds,x.gr,x.loc].join(' ');let cad=PAT.cad.filter(okb),inv=PAT.inv.filter(okb);if(a.W.length){const nc=cad.filter(x=>tem1(tx(x),a.W)),ni=inv.filter(x=>tem1(tx(x),a.W));if(!nc.length&&!ni.length)return {nao:1};cad=nc;inv=ni}
      const ms=a.M||(a.g==='mes'?PMESES:[PAT_ULT]),I=inv.filter(x=>ms.includes(x.m)),c=contSt(I),S=a.st?[...atual(I.filter(x=>x.st===a.st)).values()]:[];
      const at=contSt([...atual(inv).values()]);return {at,ult:PAT_ULT,ms,c,nc:cad.length,val:sum(cad,x=>VAL(x.pl)[0]),G:(a.g==='mes'?ms.map(m=>[MESES[m-1],contSt(I.filter(x=>x.m===m))]):grp(I,x=>x.b).map(g=>[pbn(g.k),contSt(g.rows)])),S:S.map(x=>[x.pl,x.ds,pbn(x.b),x.nm]),gr:grp(cad.map(x=>({k:x.gr,tot:0,dia:0})),x=>x.k).map(g=>[g.k,g.n]).sort((x,y)=>y[1]-x[1]).slice(0,10),L:a.W.length?cad.slice(0,15).map(x=>[x.pl,x.ds,pbn(x.b),x.nm2||x.nm]):[]}}`, { pq, W, b: q.bases, M, g: q.grupo, st });
    if (r.nada) return "Não achei a plaqueta " + pq + "." + confira("patrimonio", "ca:pat-banco"); if (r.nao) return naoAchei(W, "no patrimônio (bem, grupo, responsável ou local)") + confira("patrimonio", "ca:pat-banco");
    if (r.pl) { const c = r.c || {}, h = r.h[0] || []; return "Plaqueta **" + r.pl + "**: " + (c.ds || h[5] || "sem descrição") + "\n\n- **Responsável:** " + (c.nm2 || c.nm || h[3] || "não informado") + "\n- **Local:** " + (c.loc2 || c.loc || h[2] || "não informado") + "\n- **Valor:** " + (r.v ? R$(r.v) : "não informado") + "\n- **Última situação:** " + (h.length ? h[1] + ", em " + MES[h[0] - 1].toLowerCase() : "sem inventário em 2026") + (r.h.length ? tab(["Mês", "Situação", "Local", "Observação"], r.h.map(x => [MES[x[0] - 1].toLowerCase(), x[1], x[2], x[4]])) : "") + confira("patrimonio", "ca:pat-banco"); }
    const alvo = W.length ? ' · "' + W.join(" ").toLowerCase() + '"' : "", mt = r.ms.map(m => MES[m - 1].toLowerCase().replace("marco", "março")), per = r.ms.length > 2 ? mt[0] + " a " + mt[mt.length - 1] : mt.join(" e ");
    if (r.L.length) return "No cadastro do patrimônio" + alvo + outras(q) + ": **" + pl(r.nc, "bem", "bens") + "**" + (r.val ? ", valor de " + R$(r.val) : "") + "." + tab(["Plaqueta", "Bem", "Base", "Responsável"], r.L) + sobra(r.nc, 15) + (r.c.t ? "\n\nInventário de " + per + ": " + N(r.c.C) + " em conformidade, " + N(r.c.NC) + " não conformes e " + N(r.c.NE) + " não encontrados." : "") + confira("patrimonio", "ca:pat-bens");
    if (/\bQUANT\w+ BENS\b|\bCADASTRAD\w*|\bVALE(M)?\b/.test(q.t)) return "O cadastro tem **" + pl(r.nc, "bem", "bens") + "**" + outras(q) + ", com valor conhecido de " + R$(r.val) + "." + tab(["Grupo", "Bens"], r.gr.map(x => [x[0], N(x[1])])) + confira("patrimonio", "ca:pat-bens");
    if (!r.c.t) return "Não há inventário registrado nesse período. O último é o de " + MES[r.ult - 1].toLowerCase() + "." + confira("patrimonio", "ca:pat-painel", "ca:pat-crono");
    let t = "Inventário de " + per + outras(q) + ": **" + N(100 * (r.c.pc || 0), 1) + "%** em conformidade, de " + N(r.c.t) + " verificações.\n\n- **Em conformidade:** " + N(r.c.C) + "\n- **Não conformes:** " + N(r.c.NC) + "\n- **Não encontrados:** " + N(r.c.NE) + (r.c.SS ? "\n- **Sem situação:** " + N(r.c.SS) : "") + (M ? "" : "\n\nEste é o último inventário registrado. Pela última situação de cada bem em 2026, são " + N(r.at.NC) + " não conformes e " + N(r.at.NE) + " não encontrados.");
    if (st && r.S.length) return t + tab(["Plaqueta", "Bem", "Base", "Responsável"], r.S.slice(0, 15)) + sobra(r.S.length, 15) + confira("patrimonio", "ca:pat-nc");
    if (r.G.length > 1) t += tab([q.grupo === "mes" ? "Mês" : "Base", "Conformidade", "Conformes", "Não conformes", "Não encontrados"], (q.grupo === "mes" ? r.G : r.G.sort((a, b) => b[1].t - a[1].t)).slice(0, 12).map(g => [g[0], g[1].pc == null ? "–" : N(100 * g[1].pc, 1) + "%", N(g[1].C), N(g[1].NC), N(g[1].NE)])); return t + confira("patrimonio", "ca:pat-painel");
  }

  /* ---------- Atendimento (Fale Conosco) ---------- */
  async function rFc(q) {
    if (/\bPROTOCOLO|\bPERGUNTAS DO SITE\b/.test(q.t)) return rLer(q, "atendimento", "ca:fc-site"); const w = await quadro("atendimento");
    const r = E(w, `a=>{fcIni();let L=FC.at.filter(x=>(!a.b.length||a.b.includes(x.b))&&(a.de==null||x.d>=a.de&&x.d<=a.ate)),e=null;if(a.W.length){e=acha(L,['nm','as','ar','co','sup','fn'],a.W);if(!e.vs.length)return {nao:1};const s=new Set(e.vs);L=L.filter(x=>s.has(x[e.c]))}const n=L.length,ab=L.filter(x=>fcAberto(x.st));if(a.ab)L=ab;
      const s=x=>(FC_SITK[fcNormSt(x.st)]||{t:x.st}).t,ym=d=>new Date(d*864e5).toISOString().slice(0,7),K={base:x=>x.b,mes:x=>ym(x.d),coord:x=>x.co||'',sup:x=>x.sup||'',status:s,pessoa:x=>x.nm,cc:x=>x.ar||'',funcao:x=>x.fn||''}[a.g]||(x=>x.as||'');
      return {n,ab:ab.length,res:L.filter(x=>x.st==='RESOLVIDO').length,ult:dt(FC_ULT),e:e&&e.vs.slice(0,3),G:junta(L,K,()=>1).map(g=>[g.k,g.n]),L:(a.ab||e&&e.c==='nm')?L.slice().sort((x,y)=>y.d-x.d).slice(0,10).map(x=>[dt(x.d),x.nm,x.as,s(x),x.q,x.res]):[]}}`, { b: q.bases, W: q.W, g: q.grupo, de: q.per ? dia(q.per.de) : null, ate: q.per ? dia(q.per.ate) : null, ab: /\bPENDEN\w*|\bABERT\w*|\bFALTA\w*|\bSEM RESPOSTA\b/.test(q.t) });
    if (r.nao) return naoAchei(q.W, "nos atendimentos (pessoa, assunto, área ou coordenador)") + confira("atendimento", "ca:fc-lista"); if (!r.n) return "Não há atendimento registrado " + noPer(q.per) + outras(q) + ". O último é de " + r.ult + "." + confira("atendimento", "ca:fc-painel");
    let t = "Atendimentos do Fale Conosco " + (noPer(q.per) || "registrados até " + r.ult) + outras(q) + (r.e ? " · " + r.e.join(", ") : "") + ": **" + N(r.n) + "**, sendo " + N(r.ab) + " em aberto.";
    if (r.L.length) return t + tab(["Data", "Colaborador", "Assunto", "Situação"], r.L.map(x => x.slice(0, 4))) + (r.L.length === 1 ? "\n\n**Pergunta:** " + (r.L[0][4] || "–") + "\n\n**Resposta:** " + (r.L[0][5] || "ainda sem resposta") : "") + confira("atendimento", "ca:fc-lista");
    const G = r.G.sort((a, b) => q.grupo === "mes" ? (a[0] < b[0] ? -1 : 1) : (q.menor ? 1 : -1) * (a[1] - b[1])), nm = { base: "Base", mes: "Mês", coord: "Coordenador", sup: "Supervisor", status: "Situação", pessoa: "Colaborador", cc: "Área", funcao: "Função" }[q.grupo] || "Assunto";
    return t + tab([nm, "Atendimentos"], G.slice(0, 12).map(g => [nm === "Base" ? nb(g[0]) : nm === "Mês" ? mm(g[0]) : g[0] || "não informado", N(g[1])])) + sobra(G.length, 12) + confira("atendimento", "ca:fc-painel");
  }

  /* ---------- TI ---------- */
  async function rTi(q) {
    const w = await quadro("ti"), aq = /\bAQUISIC|\bPEDIDOS?\b|\bCOMPRAR\b/.test(q.t), r = E(w, `a=>{if(a.aq){let L=aqLista();if(a.W.length)L=L.filter(x=>tem1([x.desc,x.setor,x.base,x.sol,x.area].join(' '),a.W));return {A:L.map(x=>[x.desc,+x.qtd||0,x.tot,x.setor,x.base,x.sol,(AQ_ST[x.st]||{}).t,x.prev])}}
      let T=tiNotas();if(a.W.length)T=T.filter(n=>tem1([n.num,n.fornN||n.forn,...(n.itens||[]).map(i=>i.desc+' '+(i.obs||'')+' '+(i.dest||[]).map(d=>d.setor+' '+d.base).join(' '))].join(' '),a.W));const g=tiGastoMes(T),ms=Object.keys(g).sort(),M=a.M||null,ma=tiMesAtual();return {ms,g,ma,meta:tiMetaMes(),n:T.length,ct:tiCtMes(T,M&&M.length===1?M[0]:ma),gr:(TI_CFG.grupos||[]),L:T.slice().sort((x,y)=>String(y.emissao||'').localeCompare(String(x.emissao||''))).slice(0,10).map(n=>[n.num,n.fornN||n.forn,n.emissao,+n.total||0,(TI_ST[n.st]||{}).t,(n.itens||[]).map(i=>i.desc).join(', ')])}}`, { aq, W: q.W, M: q.per ? mesesDe(q.per) : null });
    if (r.A) return r.A.length ? "Novas aquisições do TI: **" + N(r.A.length) + "**, estimadas em " + R$(r.A.reduce((s, x) => s + x[2], 0)) + "." + tab(["Item", "Qtd", "Total", "Setor", "Solicitante", "Situação"], r.A.slice(0, 15).map(x => [x[0], N(x[1]), R$(x[2]), x[3], x[5], x[6]])) + confira("ti", "ca:ti-aquis") : "Não achei pedido de aquisição" + (q.W.length ? ' com "' + q.W.join(" ").toLowerCase() + '"' : "") + "." + confira("ti", "ca:ti-aquis");
    if (!r.n) return (q.W.length ? naoAchei(q.W, "nas notas do TI") : "Ainda não há nota do TI cadastrada.") + confira("ti", "ca:ti-notas");
    const M = q.per ? mesesDe(q.per) : q.W.length || q.grupo === "mes" ? r.ms : [r.ma], v = M.reduce((s, m) => s + (r.g[m] || 0), 0), meta = r.meta && !q.W.length ? r.meta * M.length : 0, Lg = /\bNOTAS?\b|\bULTIM/.test(q.t) || q.W.length;
    let t = "Gasto do TI " + (noPer(q.per) || (M.length === 1 ? "em " + mm(M[0]) : "em todos os meses")) + (q.W.length ? ' · "' + q.W.join(" ").toLowerCase() + '"' : "") + ": **" + R$(v) + "**" + (meta ? ", de " + R$(meta) + " de meta (" + pc(v, meta) + ")" : "") + "." + (M.length === 1 && !v && r.ms.length ? " O último mês com gasto é " + mm(r.ms[r.ms.length - 1]) + ": " + R$(r.g[r.ms[r.ms.length - 1]]) + "." : "");
    if (Lg) t += tab(["Nota", "Fornecedor", "Emissão", "Total", "Situação", "Itens"], r.L.map(x => [x[0], x[1], br(x[2]), R$(x[3]), x[4], x[5]])) + sobra(r.n, 10); else if (r.ms.length > 1 || q.grupo === "mes") t += tab(["Mês", "Gasto"], r.ms.map(m => [mm(m), R$(r.g[m])])); return t + confira("ti", Lg ? "ca:ti-notas" : "ca:ti-custos");
  }

  /* ---------- o boneco CGB: feito com o símbolo da marca, sem mudar as cores nem o desenho dele ---------- */
  /* #fefefe e não #fff: no modo escuro o site troca o #fff dos desenhos, e o branco da marca não pode mudar */
  const olhos = (x1, x2, y, r, c) => '<g class="ia-olho" fill="' + c + '"><circle cx="' + x1 + '" cy="' + y + '" r="' + r + '"/><circle cx="' + x2 + '" cy="' + y + '" r="' + r + '"/></g>';
  /* símbolo da CGB: x, y = canto de cima à esquerda; u = 1/4 da largura (largura 4u, altura 6u) */
  function simbolo(x, y, u, borda) {
    const P = (...a) => a.map(([p, q]) => (x + p * u).toFixed(2) + ' ' + (y + q * u).toFixed(2)).join('L'), T = (c, ...a) => '<path d="M' + P(...a) + 'z" fill="' + c + '" stroke="' + c + '" stroke-width=".3"/>';
    return (borda ? '<path d="M' + P([2, 0], [4, 2], [4, 4], [2, 6], [0, 4], [0, 2]) + 'z" fill="#fefefe" stroke="#fefefe" stroke-width="' + borda + '" stroke-linejoin="round"/>' : '')
      + '<g class="ia-simb">' + T('#711424', [2, 0], [3, 1], [2, 2], [1, 1]) + T('#7d162a', [3, 1], [4, 2], [3, 3], [2, 2]) + T('#a4183e', [4, 2], [4, 4], [3, 3]) + T('#7d162a', [3, 3], [4, 4], [3, 5], [2, 4]) + T('#711424', [2, 4], [3, 5], [2, 6], [1, 5]) + T('#9f183c', [1, 3], [2, 4], [1, 5], [0, 4]) + T('#b92454', [0, 2], [1, 3], [0, 4]) + T('#9f183c', [1, 1], [2, 2], [1, 3], [0, 2]) + '</g><path d="M' + P([2, 2], [3, 3], [2, 4], [1, 3]) + 'z" fill="#fefefe"/>';
  }
  const B = { nome: 'CGB', svg: '<path d="M60 14V5" stroke="#d9cfc9" stroke-width="4"/><circle class="ia-luz" cx="60" cy="5" r="5" fill="#ffd94a"/><path d="M34 72Q16 76 16 96M86 72q18 4 18 24" fill="none" stroke="#d9cfc9" stroke-width="8" stroke-linecap="round"/><path d="M34 66q0-6 6-6h40q6 0 6 6v36q0 16-16 16H50q-16 0-16-16z" fill="#fefefe"/><rect x="22" y="13" width="76" height="47" rx="19" fill="#fefefe"/><rect x="29" y="22" width="62" height="30" rx="13" fill="#4a0b16"/>' + olhos(47, 73, 35, 4.6, '#ffd94a') + '<path class="ia-boca" d="M53 42q7 5.500 14 0" fill="none" stroke="#ffd94a" stroke-width="3" stroke-linecap="round"/>' + simbolo(44, 65, 8, 0) };
  const boneco = c => '<svg class="ia-bon ' + (c || '') + '" viewBox="0 0 120 120" aria-hidden="true">' + B.svg + '</svg>';

  /* ---------- visual ---------- */
  const CSS = `
.ia-p[hidden]{display:none}
.ia-bt{position:fixed;right:calc(18px + env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:62;width:78px;height:78px;padding:0;border:0;background:none;filter:drop-shadow(0 6px 9px rgba(40,8,16,.34));transition:transform .16s ease-out}
.ia-bt:hover{transform:translateY(-4px)}.ia-bt:active{transform:scale(.96)}.ia-bt[aria-expanded="true"]{visibility:hidden}
.ia-bon{display:block;width:100%;height:100%;overflow:visible}
.ia-olho{transform-box:fill-box;transform-origin:center;animation:iaPisca 5.2s infinite}
@keyframes iaPisca{0%,95%,100%{transform:scaleY(1)}97.5%{transform:scaleY(.1)}}
/* pensando: pisca a antena e os olhos; o símbolo da marca nunca muda (manual, p. 13) */
.ia-pensa .ia-luz{animation:iaLuz .55s ease-in-out infinite alternate}@keyframes iaLuz{from{opacity:.35}to{opacity:1}}
.ia-pensa .ia-boca{animation:iaLuz .55s ease-in-out infinite alternate}
.ia-p{position:fixed;right:calc(18px + env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:68;width:min(440px,calc(100vw - 36px));height:min(680px,calc(100vh - var(--top-h,64px) - 36px));display:grid;grid-template-rows:auto minmax(0,1fr) auto auto;background:var(--surface);color:var(--fg);border:1px solid var(--line);border-radius:18px;box-shadow:0 22px 54px rgba(40,8,16,.32);overflow:hidden;transform-origin:100% 100%;animation:iaAbre .26s cubic-bezier(.16,1,.3,1)}
@keyframes iaAbre{from{opacity:0;transform:translateY(10px) scale(.97)}}
.ia-h{display:grid;grid-template-columns:82px minmax(0,1fr) auto;gap:6px 12px;align-items:end;padding:12px 12px 0 14px;color:#fff;background:repeating-linear-gradient(90deg,rgba(255,255,255,.05) 0 1px,transparent 1px 26px),linear-gradient(135deg,#711424,#3d0913)}
.ia-h .ia-bon{height:82px}.ia-h div{align-self:center;padding-bottom:8px}.ia-h b{display:block;font-size:22px;font-weight:800;line-height:1.15}.ia-h small{display:block;font-size:12.5px;color:rgba(255,255,255,.86)}
.ia-h nav{align-self:start;display:flex;gap:4px}.ia-h nav button{width:36px;height:36px;display:grid;place-items:center;border:0;border-radius:10px;background:rgba(255,255,255,.12);color:#fff}.ia-h nav button:hover{background:rgba(255,255,255,.24)}
.ia-h nav svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.ia-m{overflow:auto;overscroll-behavior:contain;padding:16px 14px;display:flex;flex-direction:column;gap:12px;font-size:13.5px;line-height:1.5}
.ia-e{align-self:flex-end;max-width:86%;background:#711424;color:#fff;padding:9px 13px;border-radius:14px 14px 4px 14px;white-space:pre-wrap;overflow-wrap:anywhere}
.ia-r{overflow-wrap:anywhere}.ia-r p{margin:0 0 8px}.ia-r p:last-child{margin:0}.ia-r ul,.ia-r ol{margin:0 0 8px;padding-left:20px}.ia-r a{color:var(--accent);font-weight:700;text-underline-offset:2px}.ia-r h4{margin:4px 0 4px;font-size:13.5px}
.ia-tw{overflow:auto;margin:0 0 8px;border:1px solid var(--line);border-radius:10px}.ia-r table{border-collapse:collapse;width:100%;font-size:12.5px;font-variant-numeric:tabular-nums}.ia-r th{text-align:left;background:var(--sunken);font-weight:700}.ia-r th,.ia-r td{padding:6px 9px;border-bottom:1px solid var(--line);white-space:nowrap}.ia-r tr:last-child td{border-bottom:0}
.ia-f{color:var(--muted);font-size:12.5px;display:flex;align-items:center;gap:8px}.ia-f::before{content:"";width:8px;height:8px;border-radius:50%;background:var(--ok);flex:none}.ia-f.anda::before{background:#f0a92b;animation:iaLuz .5s ease-in-out infinite alternate}
.ia-x{background:var(--crit-soft);color:var(--crit);border-radius:12px;padding:10px 12px;display:grid;gap:8px;justify-items:start}.ia-x button{min-height:36px;padding:6px 14px;border-radius:9px;border:1px solid currentColor;background:none;font-weight:700}
.ia-s{display:grid;gap:0;margin-top:2px;border-top:1px solid var(--line)}.ia-s button{text-align:left;min-height:44px;padding:8px 4px;border:0;border-bottom:1px solid var(--line);background:none;color:var(--fg);font-weight:600}.ia-s button:hover{background:var(--accent-soft)}
.ia-i{border-top:1px solid var(--line);padding:10px 12px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 8px;align-items:end}
.ia-i textarea{resize:none;min-height:44px;max-height:120px;padding:11px 12px;border-radius:12px;border:1px solid var(--soft);background:var(--bg);color:var(--fg);font:inherit;font-size:14px;line-height:1.4}
.ia-i button{width:48px;height:44px;display:grid;place-items:center;border:0;border-radius:12px;background:#711424;color:#fff}.ia-i button:disabled{opacity:.45;cursor:default}.ia-i button svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.ia-i small{grid-column:1/-1;color:var(--muted);font-size:11.5px}
.ia-aj{justify-self:start;margin:0 12px 10px;min-height:40px;padding:6px 14px;border:1px solid var(--accent);border-radius:12px;background:none;color:var(--accent);font-weight:700}.ia-aj:hover{background:var(--accent-soft)}.ia-aj[hidden]{display:none}
:root[data-tema="escuro"] .ia-aj{color:#f08aa2;border-color:#f08aa2}
:root[data-tema="escuro"] .ia-r a{color:#f08aa2}
@media (max-width:600px){.ia-bt{width:66px;height:66px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0px))}.ia-p{inset:env(safe-area-inset-top,0px) 0 0 0;width:auto;height:auto;border:0;border-radius:0;z-index:89}.ia-i textarea{font-size:16px}.ia-i{padding-bottom:calc(10px + env(safe-area-inset-bottom,0px))}.ia-h nav button{width:44px;height:44px}}
@media (prefers-reduced-motion:reduce){.ia-p,.ia-p *,.ia-bt,.ia-bt *{animation:none!important;transition:none!important}}
@media print{.ia-bt,.ia-p{display:none!important}}`;

  /* texto da resposta → HTML: tudo é escapado antes; link só para tela do próprio site */
  const linha = t => esc2(t).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '$1').replace(/\[([^\]]+)\]\(([^)\s]*)\)/g, (m, a, b) => /^#[a-z]+\/[a-z:-]+$/.test(b) ? '<a href="' + b + '">' + a + '</a>' : a);
  function texto(t) {
    const L = String(t).split(/\r?\n/), h = []; let i = 0; const cel = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => linha(c.trim()));
    while (i < L.length) {
      const l = L[i];
      if (!l.trim()) { i++; continue; }
      if (/^\s*\|/.test(l) && /^\s*\|[\s:|-]+$/.test(L[i + 1] || '')) { let x = '<div class="ia-tw"><table><thead><tr>' + cel(l).map(c => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>'; i += 2; while (/^\s*\|/.test(L[i] || '')) x += '<tr>' + cel(L[i++]).map(c => '<td>' + c + '</td>').join('') + '</tr>'; h.push(x + '</tbody></table></div>'); continue; }
      const li = /^\s*([-*•]|\d+[.)])\s+/, num = /^\s*\d/.test(l);
      if (li.test(l)) { let x = ''; while (li.test(L[i] || '')) x += '<li>' + linha(L[i++].replace(li, '')) + '</li>'; h.push(num ? '<ol>' + x + '</ol>' : '<ul>' + x + '</ul>'); continue; }
      if (/^#{1,6}\s/.test(l)) { h.push('<h4>' + linha(l.replace(/^#+\s*/, '')) + '</h4>'); i++; continue; }
      const p = []; while ((L[i] || '').trim() && !li.test(L[i]) && !/^\s*(\||#{1,6}\s)/.test(L[i])) p.push(linha(L[i++])); if (!p.length) p.push(linha(L[i++])); h.push('<p>' + p.join('<br>') + '</p>');
    }
    return h.join('');
  }


  /* ---------- Contratações ---------- */
  async function rCt(q) {
    const w = await quadro("contratacoes"), t = q.t, vaga = /\bVAGAS?\b/.test(t), sit = /\bPRONT|\bPARAD/.test(t) ? "andamento" : /\bCONTRATAD|\bCONTRATAC|\bCONTRATAMOS\b|\bADMITID|\bADMISS/.test(t) ? "concluido" : /\bCANCELAD|\bDESIST|\bREPROVAD/.test(t) ? "cancelado" : /\bBANCO\b|\bTALENTOS?\b/.test(t) ? "banco" : /\bSUSPENS/.test(t) ? "suspenso" : "andamento";
    if (/\bDEMANDAS?\b/.test(t)) return rLer(q, "contratacoes", "ct:demandas");
    const LIXO = /^(ABERT\w*|FECHAD\w*|SUSPENS\w*|PREENCHID\w*|CANCELAD\w*|DESIST\w*|REPROVAD\w*|BANCO|PARAD\w*|ATRASAD\w*|AGENDAD\w*|MARCAD\w*|PRONT\w*|CONTRATAMOS|ENCERRAD\w*|PENDEN\w*|PRECISA\w*|FALTA\w*|TEMPO|CURSO|ATENCAO|ESPERANDO|AGUARD\w*)$/;
    const a = { W: q.W.filter(x => !LIXO.test(x)), b: q.bases.map(b => nk(nb(b))), ct: q.ct, g: q.grupo, de: q.per ? q.per.de : "", ate: q.per ? q.per.ate : "", vaga, sit, vst: /\bFECHAD|\bPREENCHID/.test(t) ? "fechada" : /\bSUSPENS/.test(t) ? "suspensa" : "aberta", ag: /\bAGENDA\w*|\bMARCAD|\bENTREVISTAS?\b.*\b(HOJE|SEMANA|AMANHA)\b/.test(t), par: /\bPARAD|\bATRASAD/.test(t), pro: /\bPRONT/.test(t), t };
    const r = E(w, `a=>{const bn=x=>nk(baseNome(x.base)),okb=x=>(!a.b.length||a.b.some(b=>bn(x).startsWith(b)))&&(!a.ct||String(x.ct).trim()===a.ct),dt=(d)=>(!a.de||d>=a.de&&d<=a.ate);
      const all=TODOS().filter(visivel);if(a.W.length){let p=all.filter(c=>tem1(c.nome,a.W));const px=p.filter(c=>(' '+a.t+' ').includes(' '+nk(c.nome)+' '));if(px.length)p=px;if(p.length&&!a.vaga)return {pes:p.length,P:p.slice(0,12).map(c=>({nome:c.nome,fn:c.funcao,b:baseNome(c.base),ct:c.ct,sol:c.solicitante,data:c.data,sit:SITX[c.situacao],and:c.situacao==='andamento',rot:rotuloAtual(c)[0],par:paradoHa(c),fim:c.dataFim||'',mot:c.situacao==='cancelado'?motivoTxt(c):'',al:c.situacao==='andamento'?alertas(c).map(x=>x.t):[],et:ETAPAS.filter(e=>c.etapas&&c.etapas[e.k]).map(e=>[e.n,VAL(c.etapas[e.k],e.k)])}))}}
      const tx=x=>[x.funcao,x.solicitante,x.setor,a.vaga?'':etNome(x)].join(' ');function etNome(x){return x.situacao==='andamento'?rotuloAtual(x)[0]:''}
      const filtra=L=>a.W.length?L.filter(x=>tem1(tx(x),a.W)):L,K={base:x=>baseNome(x.base),ct:x=>x.ct,sol:x=>x.solicitante||'',funcao:x=>x.funcao,etapa:x=>x.situacao==='andamento'?ENOME[etapaAtual(x).k]||'Pronto para admissão':'',mes:x=>(a.vaga?(x.data||''):(x.dataFim||x.data||'')).slice(0,7),desvio:x=>motivoTxt(x),cc:x=>x.setor||''};
      if(a.vaga){const V0=VAGAS().filter(visivel).filter(okb),V=filtra(V0.filter(v=>v.status===a.vst)).filter(v=>dt((a.vst==='fechada'?v.fechadaEm||v.dataFim:v.data)||''));if(a.W.length&&!filtra(V0).length)return {nao:1};
        return {n:V.length,sol:state.role==='sol',vel:V.length?Math.max(...V.map(v=>dias(v.data)??0)):0,sem:a.vst==='aberta'?V.filter(v=>!ANDAMENTO().some(c=>norm(c.funcao)===norm(v.funcao)&&c.base===v.base)).length:null,G:junta(V,K[a.g]||K.funcao,()=>1).map(g=>[g.k,g.n]),L:V.sort((x,y)=>(x.data||'').localeCompare(y.data||'')).slice(0,12).map(v=>[v.funcao,baseNome(v.base),v.ct,v.solicitante,v.data,dias(v.data)])}}
      let L=all.filter(okb);if(a.W.length&&!filtra(L).length)return {nao:1};L=filtra(L);
      if(a.ag){const A=[];L.filter(c=>c.situacao==='andamento').forEach(c=>ETAPAS.forEach(e=>{const v=c.etapas&&c.etapas[e.k];if(v&&v.s==='ag'&&v.d&&dt(v.d))A.push([v.d,c.nome,e.n,baseNome(c.base)])}));A.sort((x,y)=>x[0].localeCompare(y[0]));return {A,hoje:HOJE}}
      L=L.filter(c=>c.situacao===a.sit);if(a.de)L=L.filter(c=>dt(((a.sit==='concluido'||a.sit==='cancelado')?c.dataFim:c.data)||''));if(a.par)L=L.filter(esquecido);if(a.pro)L=L.filter(c=>etapaAtual(c).tipo==='pronto');
      const an=a.sit==='andamento';return {n:L.length,sol:state.role==='sol',lim:PARADO,pro:an?L.filter(c=>etapaAtual(c).tipo==='pronto').length:0,nok:an?L.filter(c=>etapaAtual(c).tipo==='nok').length:0,par:an?L.filter(esquecido).length:0,G:junta(L,K[a.g]||(an?K.etapa:a.sit==='cancelado'?K.desvio:K.funcao),()=>1).map(g=>[g.k,g.n]),L:L.sort((x,y)=>an?(paradoHa(y)??0)-(paradoHa(x)??0):(y.dataFim||y.data||'').localeCompare(x.dataFim||x.data||'')).slice(0,12).map(c=>[c.nome,c.funcao,baseNome(c.base),an?rotuloAtual(c)[0]:c.dataFim||c.data||'',an?paradoHa(c):''])}}`, a);
    const rot = outras(q) + (q.ct ? " · contrato " + q.ct : "") + (a.W.length ? ' · "' + a.W.join(" ").toLowerCase() + '"' : ""), so = r.sol ? "\n\nConta só o que é das suas solicitações." : "";
    if (r.pes) { if (r.pes > 1) return "Achei " + r.pes + " processos com esse nome:" + tab(["Nome", "Função", "Base", "Situação", "Etapa"], r.P.map(p => [p.nome, p.fn, p.b, p.sit, p.and ? p.rot : br(p.fim || p.data)])) + sobra(r.pes, 12) + confira("contratacoes", "ct:candidatos", "ct:historico");
      const p = r.P[0]; return "**" + p.nome + "**, " + p.fn + ", " + p.b + ", contrato " + p.ct + ":\n\n- **Situação:** " + p.sit.toLowerCase() + (p.fim ? " em " + br(p.fim) : "") + (p.mot ? "\n- **Motivo:** " + p.mot : "") + (p.and ? "\n- **Etapa atual:** " + p.rot + "\n- **Tempo na etapa:** " + pl(p.par || 0, "dia útil", "dias úteis") : "") + "\n- **Solicitante:** " + (p.sol || "não informado") + "\n- **Aberto em:** " + br(p.data) + (p.al.length ? "\n- **Atenção:** " + p.al.join("; ") : "") + tab(["Etapa", "Resultado"], p.et) + confira("contratacoes", p.and ? "ct:candidatos" : "ct:historico"); }
    if (r.nao) return naoAchei(a.W, "nas contratações (nome, função, solicitante ou etapa)") + so + confira("contratacoes", vaga ? "ct:vagas" : "ct:candidatos");
    if (r.A) return (r.A.length ? "Agendamentos " + noPer(q.per) + rot + ": **" + N(r.A.length) + "**" + (q.per ? "" : ", sendo " + N(r.A.filter(x => x[0] < r.hoje).length) + " com a data já passada e sem resultado") + "." + tab(["Data", "Candidato", "Etapa", "Base"], (q.per ? r.A : r.A.filter(x => x[0] >= r.hoje).concat(r.A.filter(x => x[0] < r.hoje).reverse())).slice(0, 15).map(x => [br(x[0])].concat(x.slice(1)))) + sobra(r.A.length, 15) : "Não há nada agendado " + noPer(q.per) + rot + ".") + confira("contratacoes", "ct:agenda");
    const G = r.G.sort((x, y) => q.grupo === "mes" ? (x[0] < y[0] ? -1 : 1) : (q.menor ? 1 : -1) * (x[1] - y[1])), nm = { base: "Base", ct: "Contrato", sol: "Solicitante", funcao: "Função", etapa: "Etapa", mes: "Mês", cc: "Setor" }[q.grupo] || (vaga ? "Função" : sit === "andamento" ? "Etapa" : sit === "cancelado" ? "Motivo" : "Função"), tg = r.n ? tab([nm, vaga ? "Vagas" : "Pessoas"], G.slice(0, 12).map(g => [nm === "Mês" && g[0] ? mm(g[0]) : g[0] || "não informado", N(g[1])])) + sobra(G.length, 12) : "";
    if (vaga) return "Vagas " + { aberta: "abertas", fechada: "fechadas", suspensa: "suspensas" }[a.vst] + " " + noPer(q.per) + rot + ": **" + N(r.n) + "**." + (r.n && a.vst === "aberta" ? "\n\n- **Sem candidato em andamento:** " + N(r.sem) + "\n- **A mais antiga está aberta há:** " + pl(r.vel, "dia", "dias") : "") + (q.grupo || r.n > 12 ? tg : r.n ? tab(["Função", "Base", "CT", "Solicitante", "Aberta em"], r.L.map(x => [x[0], x[1], x[2], x[3], br(x[4])])) : "") + so + confira("contratacoes", "ct:vagas");
    const nome = { andamento: a.par ? "Candidatos parados (mais de " + r.lim + " dias úteis na etapa e sem movimento)" : a.pro ? "Candidatos prontos para admissão" : "Candidatos em andamento", concluido: "Contratados", cancelado: "Processos cancelados", banco: "Pessoas no banco de talentos", suspenso: "Processos suspensos" }[sit];
    return nome + " " + (noPer(q.per) || (/concluido|cancelado/.test(sit) ? "em todo o histórico" : "agora")) + rot + ": **" + N(r.n) + "**." + (sit === "andamento" && !a.par && !a.pro ? "\n\n- **Prontos para admissão:** " + N(r.pro) + "\n- **Reprovados em alguma etapa:** " + N(r.nok) + "\n- **Parados:** " + N(r.par) : "") + (a.par || a.pro || r.n && r.n <= 6 && !q.grupo ? tab(["Nome", "Função", "Base", sit === "andamento" ? "Etapa" : "Data"], r.L.map(x => [x[0], x[1], x[2], sit === "andamento" ? x[3] + (x[4] ? " (" + x[4] + " d)" : "") : br(x[3])])) + sobra(r.n, 12) : tg) + so + confira("contratacoes", { andamento: "ct:candidatos", suspenso: "ct:candidatos", banco: "ct:banco" }[sit] || "ct:historico");
  }

  /* ---------- Medidas Disciplinares: os dados já estão nesta página ---------- */
  const casa = (v, W) => { const s = " " + nk(v).replace(/[^A-Z0-9.]+/g, " "); return W.every(w => s.includes(" " + w) || w.length > 4 && s.includes(" " + w.replace(/(OES|AO|S)$/, ""))); };
  const stR = r => r.imp ? "Histórico importado" : (STATUS[r.status] || { label: r.status }).label;
  async function rMedidas(q) {
    const t = q.t, W = q.W.filter(x => !/^(ABERT\w*|PENDEN\w*|AGUARD\w*|SOLICITAC\w*|APROVA\w*|AUTORIZA\w*|APLICA\w*|CANCELAD\w*|RECUSAD\w*|CONCLUID\w*|ARQUIV\w*|LEVE|MEDIA|GRAVE|GRAVISSIMA|PRAZO|OCORRENCIAS?|REGISTRAD\w*|QUADRO|NIVEL|NIVEIS|DOCUMENTOS?|MINHAS?)$/.test(x));
    const cod = (t.match(/\bMD[- ]?(\d+)\b/) || [])[1]; if (cod) { const r = REG.find(x => !x.imp && +x.id === +cod && veReg(x)); if (!r) return "Não achei a medida MD-" + cod.padStart(4, "0") + " entre as que você pode ver." + confira("medidas", "fila"); const c = colab(r.colab) || {}; return "Medida **" + codigo(r.id) + "**:\n\n- **Colaborador:** " + (c.nome || "–") + "\n- **Data do ocorrido:** " + br(r.data) + "\n- **Medida:** " + r.medida + "\n- **Desvio:** " + r.desvios.map(n => n + ". " + desvio(n).t).join("; ") + "\n- **Situação:** " + stR(r) + confira("medidas", "fila"); }
    if (/\bITEM \d+|\bANEXO I\b|\bPOLITICA\b|\bPENALIDADE|\bPUNI|\bINFRAC/.test(t)) return rRegras(q);
    const ehF = r => q.per ? r.data >= q.per.de && r.data <= q.per.ate : true, okb = r => !q.bases.length || q.bases.includes((colab(r.colab) || {}).base), fil = r => (!/\bSUSPENS/.test(t) || ehSusp(r.medida)) && (!/\bADVERT/.test(t) || !ehSusp(r.medida));
    if (/\bPENDEN\w*|\bABERT\w*|\bAGUARD\w*|\bANDAMENTO\b|\bFALTA\w*|\bPRAZO\b|\bATRASAD\w*/.test(t) && !W.length) {
      const L = REG.filter(r => !r.imp && !encerrada(r) && veReg(r) && okb(r) && ehF(r) && fil(r)), eu = L.filter(r => ehPendente(r, state.role)), h = hoje(), dd = r => dia(h) - dia(r.data), at = L.filter(r => dd(r) > 15), G = {}; L.forEach(r => { G[r.status] = (G[r.status] || 0) + 1; });
      return "Medidas em aberto" + outras(q) + ": **" + N(L.length) + "**.\n\n- **Esperando por você:** " + N(eu.length) + "\n- **Passaram de 15 dias do ocorrido:** " + N(at.length) + tab(["Etapa", "Medidas"], Object.keys(G).map(k => [STATUS[k].label, N(G[k])])) + tab(["Código", "Colaborador", "Ocorrido", "Dias", "Situação"], L.sort((a, b) => a.data < b.data ? -1 : 1).slice(0, 12).map(r => [codigo(r.id), (colab(r.colab) || {}).nome, br(r.data), N(dd(r)), stR(r)])) + sobra(L.length, 12) + confira("medidas", "fila");
    }
    const base = REG.filter(r => veReg(r) && okb(r)); let alvo = "", L = base;
    if (W.length) {
      const P = colabsVisiveis().filter(c => casa(c.nome, W)).concat(uni(base.map(r => r.colab)).map(colab).filter(c => c && casa(c.nome, W))), U1 = uni(P), Ux = U1.filter(c => (" " + t + " ").includes(" " + nk(c.nome) + " ")), U = Ux.length ? Ux : U1;
      if (U.length) { const ids = new Set(U.map(c => c.id)); L = base.filter(r => ids.has(r.colab) && ehF(r) && fil(r)); if (U.length > 1 && !L.length) return "Achei " + U.length + " pessoas com esse nome e nenhuma tem medida " + noPer(q.per) + "." + confira("medidas", "historico");
        if (U.length === 1) { const c = U[0], v = L.filter(r => !anulada(r) && !r.naoConta); return "**" + c.nome + "**" + (c.funcao ? ", " + c.funcao : "") + (c.base ? ", " + nb(c.base) : "") + ": **" + pl(v.length, "medida", "medidas") + "** " + noPer(q.per) + ", sendo " + N(v.filter(r => ehSusp(r.medida)).length) + " de suspensão." + tab(["Data", "Medida", "Desvio", "Situação"], L.sort((a, b) => a.data < b.data ? 1 : -1).slice(0, 12).map(r => [br(r.data), r.medida, r.desvios.length ? desvio(r.desvios[0]).t : "a definir", stR(r)])) + sobra(L.length, 12) + confira("medidas", "historico"); }
        return "Achei " + N(U.length) + " pessoas com esse nome:" + tab(["Colaborador", "Base", "Medidas"], U.slice(0, 15).map(c => [c.nome, nb(c.base), N(L.filter(r => r.colab === c.id && !anulada(r) && !r.naoConta).length)])) + sobra(U.length, 15) + "\n\nEscreva o nome completo para ver uma pessoa só." + confira("medidas", "historico"); }
      const D = DESVIOS.filter(d => casa(d.t, W)); const F = uni(COLABS.map(c => c.funcao).filter(f => f && casa(f, W))); if (D.length) { const s = new Set(D.map(d => d.n)); L = L.filter(r => r.desvios.some(n => s.has(n))); alvo = " · desvio: " + (D.length < 3 ? D.map(d => d.t.toLowerCase()).join(" ou ") : N(D.length) + ' itens com "' + W.join(" ").toLowerCase() + '"'); } else if (F.length) { const s = new Set(F); L = L.filter(r => s.has((colab(r.colab) || {}).funcao)); alvo = " · função: " + W.join(" ").toLowerCase(); } else return naoAchei(W, "nas medidas que você pode ver (pessoa, desvio ou função)") + confira("medidas", "historico");
    }
    L = L.filter(r => !anulada(r) && !r.naoConta && ehF(r) && fil(r)); const pes = new Set(L.map(r => r.colab)), rc = {}; L.forEach(r => { if (r.desvios[0]) { const k = r.colab + "|" + r.desvios[0]; rc[k] = (rc[k] || 0) + 1; } }); const re = new Set(Object.keys(rc).filter(k => rc[k] > 1).map(k => k.split("|")[0]));
    const quer = /\bSUSPENS/.test(t) ? "Suspensões" : /\bADVERT/.test(t) ? "Advertências" : "Medidas disciplinares", su = L.filter(r => ehSusp(r.medida)).length, C = r => colab(r.colab) || {};
    const gr = q.grupo === "pessoa" || /\bREINCID/.test(t) ? ["Colaborador", r => C(r).nome] : q.grupo === "mes" ? ["Mês", r => r.data.slice(0, 7)] : q.grupo === "funcao" ? ["Função", r => C(r).funcao] : q.grupo === "cc" ? ["Centro de custo", r => C(r).cc] : q.grupo === "desvio" || /\bDESVIOS?\b|\bMOTIVOS?\b/.test(t) || q.bases.length ? ["Desvio", r => r.desvios.length ? desvio(r.desvios[0]).t : "a definir"] : ["Base", r => nb(C(r).base)];
    let Lg = L; if (/\bREINCID/.test(t)) Lg = L.filter(r => r.desvios[0] && rc[r.colab + "|" + r.desvios[0]] > 1); const G = {}; Lg.forEach(r => { const k = gr[1](r) || "não informado"; G[k] = (G[k] || 0) + 1; }); const O = Object.entries(G).sort((a, b) => q.grupo === "mes" ? (a[0] < b[0] ? -1 : 1) : (q.menor ? 1 : -1) * (a[1] - b[1]));
    return quer + " " + (noPer(q.per) || "em todo o histórico") + outras(q) + alvo + ": **" + N(L.length) + "**.\n\n- **Pessoas:** " + N(pes.size) + (quer === "Medidas disciplinares" ? "\n- **Suspensões:** " + N(su) + " · **advertências e outras:** " + N(L.length - su) : "") + "\n- **Reincidentes (mesmo desvio 2 vezes ou mais):** " + N(re.size) + (O.length ? tab([gr[0], "Medidas"], O.slice(0, 12).map(x => [gr[0] === "Mês" ? mm(x[0]) : x[0], N(x[1])])) + sobra(O.length, 12) : "") + "\n\nCanceladas e recusadas não entram na conta." + confira("medidas", "painel", "historico");
  }
  function rRegras(q) {
    const n = +(q.t.match(/\bITEM (\d+)/) || [])[1], NV = i => NIVEIS[i].toLowerCase(), pena = d => "\n\n- **Nível:** " + NV(d.nivel) + "\n- **1ª vez:** " + MEDIDA[d.nivel].base + "\n- **Reincidência:** " + (d.nivel ? MEDIDA[d.nivel].reinc : "passa a Média: suspensão de 1 dia");
    const W = q.W.filter(w => !/^(ITEM|POLITICA|ANEXO|REGRAS?|NIVEL|LEVE|MEDIA|GRAVE|GRAVISSIMA|PENALIDADE|PUNICAO|ACONTECE|CALCULAD\w*|CONSEQ\w*)$/.test(w)), D = n ? DESVIOS.filter(d => d.n === n) : W.length ? DESVIOS.filter(d => casa(d.t, W)) : []; if (!n && W.length && !D.length) { const P = DESVIOS.map(d => [d, W.filter(w => casa(d.t, [w])).length]), mx = Math.max(...P.map(x => x[1])); if (mx) D.push(...P.filter(x => x[1] === mx).map(x => x[0])); }
    if (D.length === 1) return "Item **" + D[0].n + "** do Anexo I: " + D[0].t + "." + pena(D[0]) + "\n\nA sugestão não substitui a decisão do coordenador." + confira("medidas", "regras");
    if (D.length) return "Achei " + D.length + " itens do Anexo I:" + tab(["Item", "Desvio", "Nível", "1ª vez"], D.slice(0, 15).map(d => [d.n, d.t, NIVEIS[d.nivel], MEDIDA[d.nivel].base])) + confira("medidas", "regras");
    return "A medida sugerida depende do nível do desvio no Anexo I:" + tab(["Nível", "1ª ocorrência", "Reincidência"], NIVEIS.map((x, i) => [x, MEDIDA[i].base, i ? MEDIDA[i].reinc : "Passa a Média: suspensão de 1 dia"])) + "\n\n- **Vários desvios juntos:** vale o mais grave, com uma medida só.\n- **Reincidência:** conta o mesmo desvio nos últimos 12 meses. Com 2 ou mais anteriores, sobe um nível.\n- **Planilhas antigas:** aparecem para consulta, mas não entram na conta.\n- **Prazo:** o sistema avisa quando passam 15 dias do ocorrido." + confira("medidas", "regras");
  }

  /* ---------- Usuários: só administrador (o servidor também confere) ---------- */
  async function rUsu(q) {
    if (/\bAUDITORIA\b/.test(q.t)) return "A auditoria mostra quem mudou cada acesso e quando. Ela fica dentro do Controle de Usuários." + confira("usuarios", "usuarios");
    const d = await api("/api/usuarios"), U = d.usuarios || [], ks = AMB_ACESSO.map(a => a.k), amb = u => u.admin ? "todos (administrador)" : ks.filter(k => u[k] || (u.modulos || {})[k]).map(nmMod).join(", ") || "nenhum";
    const mod = AMB_ACESSO.find(a => casa(q.t, palavras(a.nome).slice(0, 1))), W = q.W.filter(x => !/^(PENDEN\w*|ATIV\w*|INATIV\w*|ADMIN\w*|ACESSOS?|PEDIDOS?|LIBERAD\w*|BLOQUEAD\w*)$/.test(x) && !(mod && nk(mod.nome).includes(x)));
    let L = U, nm = "Usuários"; if (/\bPENDEN|\bPEDIDO/.test(q.t)) { L = L.filter(u => u.pendente); nm = "Pedidos de acesso esperando aprovação"; } else if (/\bADMIN/.test(q.t)) { L = L.filter(u => u.admin); nm = "Administradores"; } else if (/\bINATIV|\bBLOQUEAD/.test(q.t)) { L = L.filter(u => u.ativo === false); nm = "Usuários inativos"; } else if (mod) { L = L.filter(u => !u.pendente && (u.admin && mod.total || u[mod.k] || (u.modulos || {})[mod.k])); nm = "Pessoas com acesso a " + mod.nome; }
    if (W.length) { L = L.filter(u => casa(u.nome + " " + u.usuario, W)); if (!L.length) return naoAchei(W, "entre os usuários") + confira("usuarios", "usuarios"); }
    return nm + ": **" + N(L.length) + "**." + (L === U ? "\n\n- **Ativos:** " + N(U.filter(u => u.ativo !== false && !u.pendente).length) + "\n- **Pedidos esperando aprovação:** " + N(U.filter(u => u.pendente).length) + "\n- **Administradores:** " + N(U.filter(u => u.admin).length) : "") + tab(["Nome", "Usuário", "Situação", "Ambientes"], L.slice(0, 15).map(u => [u.nome, u.usuario, u.pendente ? "pendente" : u.ativo === false ? "inativo" : "ativo", amb(u)])) + sobra(L.length, 15) + confira("usuarios", "usuarios");
  }

  /* ---------- leitura de qualquer tela, no quadro escondido ---------- */
  const limpo = s => " " + nk(s).replace(/[^A-Z0-9%.,]+/g, " ") + " ";
  const visivel = e => { const r = e.getClientRects(); return r.length > 0 && r[0].width > 1; };
  function blocos(raiz) {
    const B = [], limpa = s => String(s || '').split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x && !/^[‹›→←▲▼+×✕✖↻↺⚡Σ|·%]$/.test(x)); let tit = '';
    const anda = e => {
      if (e.nodeType !== 1 || /^(SCRIPT|STYLE|SELECT|INPUT|TEXTAREA|OPTION|LABEL|NAV|svg|DIALOG|IFRAME|CANVAS)$/i.test(e.tagName) || !visivel(e) && e.ownerDocument.defaultView.getComputedStyle(e).display !== 'contents') return;
      if (/\b(msel|uprint|tabs|seg|pg-abas|rg-bar|fld|filtros?|chipf|btn|ia-p|ia-bt)\b/.test(e.getAttribute('class') || '')) return;
      if (e.tagName === 'TABLE') { const cab = [...((e.tHead && e.tHead.rows[e.tHead.rows.length - 1]) || e.rows[0] || { cells: [] }).cells].map(c => limpa(c.innerText).join(' ')); for (const r of e.rows) { if (r.parentNode.tagName === 'THEAD') continue; const semBt = c => { const b = [...c.querySelectorAll('button')].map(x => x.innerText.trim()).filter(Boolean), t = limpa(c.innerText).filter(x => !b.includes(x)); return t.length ? t : limpa(c.innerText).filter(x => !/^(Cadastrar|Editar|Excluir|Remover|Ver)\b/.test(x)); }; const cel = [...r.cells].map(c => (semBt(c).join(' ') || ((c.querySelector('button[aria-label]') || { getAttribute: () => '' }).getAttribute('aria-label') || '').split(' · ').slice(2).join(' ')) || ((c.querySelector('input') || {}).value || '')); if (cel.some(Boolean)) B.push({ tp: 'lin', tit, cab: cab.length === cel.length ? cab : null, cel, s: limpo(tit + ' ' + cel.join(' ')), s0: limpo(cel.join(' ')) }); } return; }
      if (/^H[1-4]$/.test(e.tagName)) { tit = limpa(e.innerText).join(' '); return; }
      const L = limpa(e.innerText); if (!L.length) return;
      const iguais = e.parentElement && e.className ? [...e.parentElement.children].filter(x => x.tagName === e.tagName && x.className === e.className).length > 2 : false;
      if ((L.length <= (iguais ? 16 : 9) && L.join(' ').length <= (iguais ? 420 : 330) && !e.querySelector('table,h1,h2,h3')) || !e.children.length || iguais && L.length <= 60 && !e.querySelector('table,h1,h2,h3,h4')) { const li = L.filter(x => !/^(Ver|Copiar|Cadastrar|Clique|Toque|Baixar|Abrir|Exportar)\b/i.test(x)), num = x => !/[A-Za-zÀ-ú]{2}/.test(x) && /\d/.test(x); if (li.length > 16) li.length = 16; if (li.length >= 4 && li.length % 2 === 0 && li.every((x, i) => num(x) === !(i % 2))) { for (let i = 0; i < li.length / 2; i++) li.splice(i, 2, li[i + 1] + ' ' + li[i]); li.unshift(tit || 'Resumo'); } const k = li.findIndex(x => /[A-Za-zÀ-ú]{3}/.test(x.replace(/\b(mil|mi|de|vs)\b/g, '')) && x.length < 70); if (k > 0 && k < 4 && !/[A-Za-zÀ-ú]{3}/.test(li[0])) li.unshift(li.splice(k, 1)[0]); if (!li.length || /^(Como ler|Número =|Cor do fundo)/i.test(li[0])) return; if (li.some(x => /\d/.test(x)) || li.join(' ').length > 25) B.push({ tp: 'card', tit, lin: li, s: limpo(tit + ' ' + L.join(' ')), s0: limpo(L.join(' ')) }); return; }
      for (const f of e.children) anda(f);
    };
    anda(raiz); return B;
  }
  const mostraBloco = b => b.tp === "lin" ? "- **" + b.cel[Math.max(0, b.cel.findIndex(Boolean))] + "**" + (b.cel.length > 1 ? ": " + b.cel.slice(1, 13).map((c, i) => c && c !== "…" && i + 1 !== b.cel.findIndex(Boolean) ? (b.cab && b.cab[i + 1] ? b.cab[i + 1].toLowerCase() + " " : "") + c : "").filter(Boolean).join(" · ") : "") : "- **" + b.lin[0] + "**" + (b.lin.length > 1 ? ": " + b.lin.slice(1).join(" · ") : "");
  async function rLer(q, mod, id) {
    if (!tem(mod)) negado([mod]); const T = TELAS.find(x => x[0] === mod && x[1] === id); let raiz;
    if (mod === "medidas" || mod === "usuarios") return "Isso fica em " + link(mod, id) + "." ;
    const w = await quadro(mod); raiz = () => w.document.querySelector("#app, #page, main") || w.document.body;
    if (mod === "contratacoes") { const v = CT_VIEW[id] || id.slice(3); if (!E(w, "k=>telaPermitida(k)", v)) erro("A tela " + T[2] + " não está liberada para o seu usuário."); E(w, "v=>{ir(v)}", v); } else { const v = id.slice(3); if (!E(w, "v=>PAGS().some(p=>p.id===v)", v)) erro("A tela " + T[2] + " não está liberada para o seu usuário."); if (w.location.hash === "#" + v) E(w, "()=>{render()}"); else w.location.hash = v; }
    let a = null; for (let i = 0; i < 16; i++) { await espera(300); const x = raiz().innerText; if (x.length > 80 && x === a && !/Carregando/.test(x)) break; a = x; }
    const cab = nk(T[2] + " " + T[3] + " " + nmMod(mod)), W = palavras(q.t).filter(x => !ASSUNTO.some(a => a[2].test(x)) && !/^RECRUTAMENTO$/.test(x)).filter(x => !cab.includes(x.slice(0, Math.max(4, x.length - 2)))), sB = q.bases.map(b => limpo(nb(b)).trimEnd()).concat(q.bases.map(b => " " + b + " ")), B = blocos(raiz()), util = b => !(b.tp === "card" && /^(Filtros|Buscar|Pesquisar)/.test(b.lin[0])) && (b.tp === "lin" || b.lin.length > 1 && b.lin.some(x => /\d/.test(x))), pt = b => W.reduce((s, x) => s + (b.s0.includes(" " + x) ? 2 : b.s.includes(" " + x) ? 1 : 0), 0);
    let L = B.filter(b => util(b) && (!sB.length || sB.some(x => b.s0.includes(x)))).map(b => [b, pt(b)]), achei = true; const mx = L.reduce((m, x) => Math.max(m, x[1]), 0); if (mx) L = L.filter(x => x[1] === mx).map(x => x[0]); else if (sB.length && L.length || !W.length && !sB.length) { L = L.map(x => x[0]); if (!sB.length) { const c = L.filter(b => b.tp === "card"); if (c.length > 3) L = c; } } else { achei = false; L = B.filter(b => b.tp === "card" && util(b)); if (L.length < 4) L = B.filter(util); }
    const V = uni(L.map(mostraBloco).filter(x => x.length > 8)); if (!V.length) { const v = [...raiz().querySelectorAll(".empty,.sg-vz,.note,.sg-aviso")].filter(visivel).map(e => e.innerText.replace(/\s+/g, " ").trim()).find(x => x.length > 10 && x.length < 260); return "A tela " + link(mod, id) + " está sem números para mostrar agora." + (v ? "\n\nEla diz: " + v : ""); }
    return "Li na tela **" + nmMod(mod) + " > " + T[2] + "**." + (achei ? "" : '\n\nNão achei "' + W.concat(q.bases.map(nb)).join(", ").toLowerCase() + '" escrito nela. Este é o resumo da tela:') + "\n\n" + V.slice(0, 10).join("\n") + (V.length > 10 ? "\n\nMostrei 10 de " + V.length + " resultados." : "") + (q.per ? "\n\n**Atenção:** esses números são do período que a tela mostra ao abrir, não do período que você escreveu." : "") + confira(mod, id);
  }

  /* ---------- o próprio site: onde fica, como faço, o que significa ---------- */
  const minhasTelas = () => { const u = state.user || {}; return TELAS.filter(t => tem(t[0]) && !(t[1] === "importacao" && state.role !== "dp") && !(t[0] === "contratacoes" && !ctPode(t[1]))); };
  const ctPode = id => { try { const L = menuContratacoes(); return JSON.stringify(L).includes(id); } catch { return true; } };
  function notaTela(t, W) { const A = " " + nk(t[2]).replace(/[^A-Z0-9]+/g, " "), B = " " + nk(t[3] + " " + nmMod(t[0])); return W.reduce((s, w) => { const r = w.length > 7 ? w.slice(0, -2) : w.length > 4 ? w.slice(0, -1) : w; return s + (A.includes(" " + r) ? 3 : B.includes(" " + r) ? 2 : 0); }, 0); }
  const pTela = t => uni(nk(t).replace(/[^A-Z0-9 ]+/g, " ").split(" ").filter(w => w.length > 1 && !/^(ONDE|FICA|FICAM|ESTA|ESTAO|VEJO|ENCONTRO|ACHO|EU|POSSO|TEM|TENHO|COMO|FACO|FAZER|FAZ|SE|A|O|AS|OS|DE|DA|DO|DAS|DOS|NO|NA|EM|UM|UMA|PARA|PRA|QUAL|QUE|TELA|ABRIR|ABRE|ABRA|IR|ME|LEVA|LEVE|VAI|VER|SITE|QUERO|DEVO|MEU|MINHA|UMA|COM|POR|GENTE)$/.test(w)));
  function rTela(q) {
    const W = pTela(q.t); if (q.assunto === "horas") return rHoras(); const P = t => t.map(x => [x, notaTela(x, W)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]), M = P(minhasTelas()), Tt = P(TELAS);
    if (!M.length || Tt[0][1] > M[0][1] + 1 && !tem(Tt[0][0][0])) { if (Tt.length && !tem(Tt[0][0][0])) negado([Tt[0][0][0]]); if (Tt.length && Tt[0][1] > 2) erro("A tela " + Tt[0][0][2] + " não está liberada para o seu usuário."); return null; }
    const L = M.filter(x => x[1] === M[0][1]).slice(0, 4).map(x => x[0]); return L.length === 1 ? "Fica em " + link(L[0][0], L[0][1]) + "." : "Pode estar em uma destas telas:\n\n" + L.map(t => "- " + link(t[0], t[1])).join("\n");
  }
  const rHoras = () => { if (!tem("horas")) negado(["horas"]); return "Jornada, escalas, folgas e horas extras ficam no **Controle de Jornada**, que abre em outro site, o Gerenciador de Equipes. Eu não leio os números de lá.\n\nPara abrir, clique em [Controle de Jornada](#horas/abrir)."; };
  const COMO = [
    ["medidas", /\b(MEDIDAS?|ADVERT\w*|SUSPEN\w*|SOLICITACAO)\b/, () => "Para abrir uma medida:\n\n1. Entre em " + link("medidas", "nova") + ".\n2. Escolha o colaborador e a data em que o fato aconteceu.\n3. Marque o desvio do Anexo I. Pode marcar mais de um.\n4. Escreva o relato, sem o nome do colaborador, e clique em Gerar texto formal.\n5. Confira o texto e a medida sugerida, e envie.\n\nQuando o documento ficar pronto, quem solicitou aplica a medida e anexa o papel assinado em " + link("medidas", "fila") + "."],
    ["contratacoes", /\bVAGA\b/, () => "Para abrir uma vaga, entre em " + link("contratacoes", "ct:vagas") + " e use o botão de nova vaga. Informe função, base, contrato, solicitante e motivo. A vaga fecha quando o candidato faz a Integração CGB."],
    ["contratacoes", /\bCANDIDATO|\bCURRICULO/, () => "Para cadastrar um candidato, entre em " + link("contratacoes", "ct:novo") + " e preencha nome, função, base, contrato e solicitante. Depois, as etapas são lançadas na ficha dele, em " + link("contratacoes", "ct:candidatos") + "."],
    ["financeiro", /\b(HOSPEDAG\w*|REFEIC\w*|ALIMENTAC\w*|DIARIA)\b/, () => "Para lançar hospedagem ou alimentação:\n\n1. Entre em " + link("financeiro", "ca:lancar") + ".\n2. Escolha Hospedagem ou Alimentação.\n3. Preencha base, colaborador, hotel ou restaurante, datas e valor.\n4. Salve. O valor entra nos painéis na hora.\n\nSó quem é gestor do ambiente grava de verdade."],
    ["financeiro", /\b(IMOVEL|ALOJAMENTO|MORADOR|ALUGUEL|AGUA|LUZ|ENERGIA)\b/, () => "Imóveis, moradores e valores das contas ficam em " + link("financeiro", "ca:loc-cad") + ". Abra o imóvel para editar os dados ou preencher o valor do mês. Para corrigir um aluguel, use " + link("financeiro", "ca:loc-aluguel") + "."],
    ["atendimento", /\bATENDIMENTO|\bFALE CONOSCO/, () => "Para registrar um atendimento, entre em " + link("atendimento", "ca:fc-novo") + ", busque o colaborador, escolha o assunto, escreva a pergunta e defina a situação. Para corrigir, use o lápis na lista de " + link("atendimento", "ca:fc-lista") + "."],
    ["ti", /\bNOTA\b/, () => "Para lançar uma nota do TI, entre em " + link("ti", "ca:ti-notas") + ", inclua a compra, anexe o PDF ou XML e informe o destino de cada item. Depois avance a situação até entregue ao financeiro."],
    ["ti", /\bAQUISIC|\bPEDIDO/, () => "O pedido de compra do TI é feito em " + link("ti", "ca:ti-aquis") + "."],
    ["financeiro", /\b(PLANILHA|ARQUIVO|BASE|DADOS|ATUALIZ\w*)\b/, () => "Para enviar uma planilha, entre em " + link("financeiro", "ca:atualiz") + ", escolha o tipo e selecione o arquivo. Cada arquivo substitui os dados daquela base, e os lançamentos feitos à mão continuam guardados."],
    ["usuarios", /\bUSUARIO|\bACESSO|\bLIBER\w*/, () => "Para liberar um acesso, entre em " + link("usuarios", "usuarios") + ", abra a pessoa e ligue os ambientes e o nível dela. Os pedidos novos aparecem na mesma tela para aprovar ou recusar."]
  ];
  function rComo(q) {
    if (/\bSENHA\b/.test(q.t)) return "Para trocar a sua senha, abra o menu com o seu nome, no alto da tela, e escolha a opção de trocar a senha. Se esqueceu a senha, peça ao administrador uma senha temporária.";
    if (/\b(PEDIR|CONSEGUIR|TER|SOLICITAR) (O |UM )?ACESSO\b/.test(q.t) && !tem("usuarios")) return "Quem libera os ambientes é o administrador do site. Peça a ele dizendo qual ambiente você precisa.";
    const c = COMO.filter(x => x[1].test(q.t)), ok = c.find(x => tem(x[0])); if (ok) return ok[2](); if (c.length) negado(uni(c.map(x => x[0]))); return null;
  }
  const FIXO = [
    ["contratacoes", /\bRP\b/, "**RP** é a Requisição de Pessoal: o documento que autoriza a contratação. É uma das etapas do candidato."], ["contratacoes", /\bBERNHOEFT\b/, "**Análise Bernhoeft** é a etapa de análise do candidato por essa empresa. O resultado é favorável ou desfavorável."], ["contratacoes", /\bASO\b/, "**ASO admissional** é o Atestado de Saúde Ocupacional. O resultado é apto ou inapto."],
    ["contratacoes", /\bPARAD[OA]S?\b/, "Um candidato conta como **parado** quando passa do limite de dias úteis na mesma etapa e ninguém mexe na ficha dele."], ["contratacoes", /\bETAPAS?\b/, "As etapas do candidato, em ordem: currículo e certificados, cadastro pelo link, CNH, entrevista, teste de atenção, direção defensiva, análise Bernhoeft, análise interna, requisição de pessoal (RP), documentação, exames complementares, ASO, Integração CGB e Integração EQTL. CNH e direção defensiva valem só para quem dirige."],
    ["custos", /\bPROVIS\w*/, "**Provisões** são custos já conhecidos do mês que ainda não viraram conta a pagar. O custo realizado soma contas a pagar, contas já pagas (baixadas), provisões e oficina interna."], ["custos", /\bREALIZADO\b|\bCUSTO\b/, "**Custo realizado** é a soma de contas a pagar, contas já pagas (baixadas), provisões e oficina interna. A meta vem por contrato e gerencial."],
    ["patrimonio", /\bCONFORM\w*/, "**Conformidade** é a parte dos bens verificados que estava certa no inventário: em conformidade dividido por conformes, não conformes e não encontrados. **Não conforme** é o bem achado com algo errado; **não encontrado** é o bem que não apareceu na contagem."]
  ];
  async function rExplicar(q) {
    const t = q.t; if (/\bSITE\b|\bCENTRAL ADMINISTRATIVA\b|\bGESTAO ADMINISTRATIVA\b/.test(t)) return "Este site reúne os sistemas administrativos da CGB. Cada pessoa vê só os ambientes liberados para ela.\n\nOs seus são:\n\n" + modulosDoUsuario().map(m => "- **" + nmMod(m) + ":** " + MODULOS[m].desc).join("\n");
    if (q.assunto === "medidas" && tem("medidas") || tem("medidas") && /\bDESVIO|\bITEM \d/.test(t)) { if (!/\bREORIENTAC|\bIA\b/.test(t)) return rRegras(q); }
    if (tem("medidas") && /\bAGUARDANDO|\bSTATUS\b/.test(t)) return "O que cada situação da medida quer dizer:\n\n" + Object.keys(LEGENDA).map(k => "- **" + (STATUS[k] || { label: k }).label + ":** " + LEGENDA[k]).join("\n");
    const f = FIXO.filter(x => x[1].test(t)), ok = f.find(x => tem(x[0])); if (ok) return ok[2]; if (f.length) negado([f[0][0]]);
    const W = pTela(t.replace(/\b(E|SAO|SIGNIFICA\w*|QUER DIZER|SERVE|EXPLI\w+|CALCULA\w*|DIFERENCA|ENTRE|LER|MIM)\b/g, " ")), A = q.assunto ? ASSUNTO.find(x => x[0] === q.assunto)[1].filter(tem) : [], cas = modulosDoUsuario().filter(ehCentral), M = uni(A.filter(ehCentral).concat(cas)).slice(0, A.length ? 1 : 2);
    if (tem("medidas")) { const P = FAQ.flatMap(g => g[1]).map(x => [x, W.filter(w => casa(x[0], [w])).length]).sort((a, b) => b[1] - a[1])[0]; if (P && W.length && P[1] === W.length) return "**" + P[0][0] + "**\n\n" + semTag(P[0][1]) + confira("medidas", "ajuda"); }
    for (const m of M) {
      const w = await quadro(m), r = E(w, `W=>{const G=(AJ.GLOSS||[]).filter(g=>W.length&&tem1(g[0],W)),C=Object.keys(AJ.CTX).filter(k=>PAGS().some(p=>p.id===k)).map(k=>[k,AJ.CTX[k],W.filter(x=>tem1(AJ.CTX[k][0],[x])).length]).filter(x=>x[2]&&x[2]>=W.length/2).sort((a,b)=>b[2]-a[2])[0],F=((typeof SUG!=='undefined'&&SUG.faq)||[]).filter(f=>W.length&&tem1(f.q,W));return {G:G.slice(0,3),C:C&&[C[0],C[1].slice(0,4)],F:F.slice(0,1).map(f=>[f.q,f.a])}}`, W);
      if (r.G.length) return r.G.map(g => "**" + g[0] + ":** " + semTag(g[1])).join("\n\n"); if (r.C) { const c = r.C[1]; return "**" + c[0] + "**\n\n" + semTag(c[1]) + (c[2] ? "\n\n**Como ler:** " + semTag(Array.isArray(c[2]) ? c[2].join(" ") : c[2]) : "") + (TELAS.some(x => x[0] === m && x[1] === "ca:" + r.C[0]) ? confira(m, "ca:" + r.C[0]) : ""); } if (r.F.length) return "**" + r.F[0][0] + "**\n\n" + semTag(r.F[0][1]);
    }
    if (q.assunto && !ASSUNTO.find(x => x[0] === q.assunto)[1].some(tem)) negado(ASSUNTO.find(x => x[0] === q.assunto)[1].slice(0, 1)); return null;
  }
  const rAcessos = () => { const u = state.user, M = modulosDoUsuario(); return M.length ? "Você tem acesso a **" + pl(M.length, "ambiente", "ambientes") + "**" + (u.admin ? ", como administrador" : "") + ":\n\n" + M.map(m => { let n = ""; try { n = acessoTxt(m); } catch {} const T = minhasTelas().filter(t => t[0] === m); return "- **" + nmMod(m) + "**" + (n ? " (" + n + ")" : "") + (T.length ? ": " + T.map(t => t[2].split(" > ").pop()).filter((x, i, L) => L.indexOf(x) === i).slice(0, 8).join(", ") : ""); }).join("\n") + "\n\nEu só respondo sobre o que está liberado para você." : "Nenhum ambiente está liberado para o seu usuário ainda. Peça o acesso ao administrador."; };

  /* nome solto ("Fulano de Tal"): procura em todos os ambientes que a pessoa tem */
  async function rBusca(q) {
    const W = q.W; if (!W.length) return null; const P = [];
    if (tem("medidas")) { const c = colabsVisiveis().filter(x => casa(x.nome, W)); if (c.length) { const ids = new Set(c.map(x => x.id)), n = REG.filter(r => ids.has(r.colab) && !anulada(r) && !r.naoConta && veReg(r)).length; P.push("- **Medidas:** " + (c.length === 1 ? c[0].nome + ", " + (c[0].funcao || "") + ", " + nb(c[0].base) : N(c.length) + " pessoas com esse nome") + ": " + pl(n, "medida", "medidas") + ". " + link("medidas", "historico")); } }
    const casos = [["contratacoes", "W=>{const L=TODOS().filter(visivel).filter(c=>tem1(c.nome,W));return L.length?(L.length===1?L[0].nome+', '+L[0].funcao+': '+(L[0].situacao==='andamento'?rotuloAtual(L[0])[0]:SITX[L[0].situacao]):L.length+' processos'):''}", "ct:candidatos"],
      ["financeiro", "W=>{const o=[];for(const m of ['hosp','alim']){const L=DS[m].rows.filter(r=>tem1(r.col,W)||tem1(r.est,W));if(L.length)o.push((m==='hosp'?'hospedagem ':'alimentação ')+'R$ '+sum(L,r=>r.tot).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+' em '+L.length+' lançamento(s)')}const a=ALJ.lista.filter(a=>(a.mor||[]).some(m=>tem1(m.nm,W)));if(a.length)o.push('mora em '+a.length+' alojamento(s)');const I=lCalc().I.filter(i=>tem1([i.im,i.lo].join(' '),W));if(I.length)o.push(I.length+' imóvel(is) com esse nome ou locador');return o.join('; ')}", "ca:onde"],
      ["patrimonio", "W=>{const L=PAT.cad.filter(x=>tem1([x.nm,x.nm2].join(' '),W)||tem1(x.ds,W));return L.length?L.length+' bem(ns): '+L.slice(0,4).map(x=>x.pl+' '+x.ds).join('; '):''}", "ca:pat-bens"], ["atendimento", "W=>{const L=FC.at.filter(x=>tem1(x.nm,W));return L.length?L.length+' atendimento(s), o último sobre '+L[L.length-1].as:''}", "ca:fc-lista"]];
    await Promise.all(casos.map(async ([m, fn, id]) => { if (!tem(m)) return; try { const s = E(await quadro(m), fn, W); if (s) P.push("- **" + nmMod(m) + ":** " + s + ". " + link(m, id)); } catch (e) { if (!e.consulta) console.error("cgb", e); P.push("- **" + nmMod(m) + ":** não consegui consultar agora."); } }));
    return P.some(x => !/não consegui/.test(x)) ? 'O que achei de "' + W.join(" ").toLowerCase() + '" nos seus ambientes:\n\n' + P.join("\n") + "\n\nPara detalhes, pergunte com o assunto. Exemplo: \"" + ({ Medidas: "medidas", Contratações: "candidato", Financeiro: "hospedagem", Patrimônio: "bens", Atendimento: "atendimentos" }[(P.find(x => !/não consegui/.test(x)).match(/\*\*([A-Za-zÀ-ú]+)/) || [])[1]] || "medidas") + " de " + W.join(" ").toLowerCase() + '".' : null;
  }

  /* ---------- pergunta → { texto, opcoes } ---------- */
  const EXEMPLOS = [["contratacoes", "Quantas vagas abertas temos?"], ["financeiro", "Gasto com hospedagem por base este ano"], ["custos", "Custos por contrato este ano"], ["medidas", "Quais medidas estão pendentes?"], ["patrimonio", "Como está o inventário por base?"], ["financeiro", "O que vence nos próximos dias?"], ["gerencial", "Hospedagem da minha equipe"], ["atendimento", "Atendimentos por assunto"], ["ti", "Gasto do TI por mês"], ["usuarios", "Há pedidos de acesso pendentes?"]];
  const ideias = () => { const E1 = EXEMPLOS.filter(x => tem(x[0])).map(x => x[1]).slice(0, 4); return E1.concat("Quais ambientes eu tenho?"); };
  const FAZ = { hosp: q => rGasto(q, "hosp"), alim: q => rGasto(q, "alim"), loc: rLoc, aloj: rAloj, eqp: rEqp, custos: rCustos, patrimonio: rPat, atendimento: rFc, ti: rTi, contratacoes: rCt, medidas: rMedidas, usuarios: rUsu, horas: async () => rHoras() };
  /* a própria tela avisa quando os números estão em conferência; a resposta avisa junto */
  const DONO1 = { hosp: "financeiro", alim: "financeiro", loc: "financeiro", aloj: "financeiro", eqp: "financeiro" };
  const manut = a => { const f = QUADROS[a] || QUADROS[DONO1[a]]; if (!f) return ""; if (DONO1[a] || a === "financeiro") { try { const D = E(f.f.contentWindow, "()=>[DIAG.hl,DIAG.imv,DIAG.link,/incompleto/.test(DIAG.alim)].filter(Boolean)"); return D.length ? "\n\n**Atenção:** parte dos dados não carregou; o número pode estar incompleto. Tente de novo em instantes." : ""; } catch { return ""; } } if (!/^(custos|patrimonio)$/.test(a)) return ""; try { return /em manuten[çc][ãa]o/i.test(f.f.contentDocument.body.innerText) ? "\n\n**Atenção:** o ambiente " + nmMod(a) + " está em manutenção, com números em conferência." : ""; } catch { return ""; } };
  let antes = null;
  /* ---------- "Ajuda desta tela": o que era o botão "?" da Central agora é resposta do robô ---------- */
  const naCentral = () => { const w = !state.hub && ehCentral(moduloAtual()) && caFrame() && caFrame().contentWindow; try { return w && w.document.readyState === "complete" && w.eval("typeof AJ==='object'&&typeof pag==='function'") ? w : null; } catch { return null; } };
  const atalhos = w => { if (!w) return []; const m = moduloAtual(), tl = id => E(w, "v=>PAGS().some(p=>p.id===v)", id), na = f => () => { mostra(false); const x = naCentral(); if (x) x.eval(f); };
    return [["Enviar dúvida ou sugestão", na("ajxAbrir(true)")], ["Fazer o tour guiado", na("tourIniciar()")]].concat(tl("ajuda") ? [["Abrir o Como usar", () => { mostra(false); irPara(m, "ca:ajuda"); }]] : [], tl("sugestoes") ? [["Minhas mensagens", () => { mostra(false); irPara(m, "ca:sugestoes"); }]] : []); };
  /* telas que a ajuda antiga não explicava */
  const VENC = ["Vencimentos", "Quantos dias faltam para pagar aluguel, luz e água e para acabar cada contrato.", "As contas aparecem 2 dias antes do vencimento, para dar folga ao pagamento. Data estimada pelo histórico é o dia em que a conta costuma ser paga."], BANCO = ["Banco de atualizações", "Enviar as planilhas que atualizam os números dos painéis.", ""];
  const CTX2 = { "fin-venc": VENC, "loc-venc": VENC, atualiz: BANCO, banco: BANCO, cus: ["Custos", "Comparar o que foi gasto com a meta e ver onde o dinheiro foi.", "O custo realizado soma contas a pagar, contas já pagas, provisões e oficina interna. Acima de 100% da meta, o gasto passou do limite.", "Use as abas do alto (Resumo, Onde gastamos, Contratos, Metas e Pagamentos) e os Filtros."],
    "loc-alojp": ["Alojamentos", "Vagas, moradores e quanto custa cada alojamento.", "Ocupação é moradores divididos por vagas. O custo soma aluguel, luz e água."], "ger-aloj": ["Alojamentos da equipe", "Alojamentos onde moram pessoas da sua equipe, com lotação, aluguel, luz e água.", ""] }, IGUAL = { "fin-aluguel": "loc-aluguel", "fin-agua": "loc-agua", "fin-luz": "loc-energia" };
  function rAjudaTela() {
    if (state.hub) return { texto: "Abra um ambiente e pergunte de novo. Eu explico a tela que estiver aberta.", opcoes: ideias() };
    const m = moduloAtual(), w = naCentral();
    if (w) { const r = E(w, "ig=>{const p=pag();return {id:p.id,nm:p.nm,sub:p.sub||'',c:AJ.CTX[ig[p.id]||p.id]||AJ.CTX[p.pai]||null}}", IGUAL), c = CTX2[r.id] || r.c || r.id.startsWith("cus") && CTX2.cus, j = x => semTag(Array.isArray(x) ? x.join(" ") : x); return { texto: c ? "**" + semTag(c[0]) + "**\n\n**Para que serve:** " + j(c[1]) + (c[2] ? "\n\n**Como ler:** " + j(c[2]) : "") + (c[3] ? "\n\n**Dica:** " + j(c[3]) : "") : "**" + semTag(r.nm) + "**\n\n" + (r.sub ? semTag(r.sub) + ". " : "") + "Esta tela ainda não tem uma explicação escrita. Você pode perguntar ao administrador.", opcoes: atalhos(w) }; }
    const t = TELAS.find(x => x[0] === m && x[1] === state.tab), d = m === "contratacoes" && ctFrame() ? ctFrame().contentDocument : null, p = d && [...d.querySelectorAll("p,small,.sub")].find(x => visivel(x) && x.innerText.trim().length > 45);
    return { texto: "**" + (t ? t[2] : nmMod(m)) + "**\n\n" + (p ? p.innerText.replace(/\s+/g, " ").trim() : MODULOS[m] ? MODULOS[m].desc + "." : "Esta tela não tem explicação escrita.") + (m === "medidas" && tem("medidas") ? confira("medidas", "ajuda") : ""), opcoes: ideias() };
  }
  async function responder(texto) {
    let q = continuar(entender(texto, { hoje: hoje() }), antes); const so = t => ({ texto: t.replace(/ +(: \*\*)/g, "$1").replace(/ {2,}/g, " ") }), nao = { texto: "Não entendi. Escreva o assunto e, se quiser, a base, a pessoa e o período. Por exemplo:", opcoes: ideias() };
    if (/\bAJUDA\b.*\b(TELA|PAGINA)\b|\b(EST[AE]|ESSA|NESTA|NESSA|DESTA|DESSA) (TELA|PAGINA)\b/.test(q.t)) return rAjudaTela();
    if (/\b(ENVIAR|MANDAR|FAZER|DAR|TENHO|DEIXAR) (UMA |A )?(DUVIDA|SUGESTAO|RECLAMACAO|MENSAGEM)\b|\bFALAR COM (O )?ADMIN\w*|\bTOUR\b/.test(q.t)) { const w = naCentral(); return w ? { texto: "Escolha abaixo. A dúvida ou sugestão vai para o administrador, e a resposta dele aparece em Minhas mensagens.", opcoes: atalhos(w) } : { texto: "Isso funciona dentro da Central. Abra Financeiro, Custos, Patrimônio, Atendimento ou TI, conforme o seu acesso, e pergunte de novo." }; }
    switch (q.acao) {
      case "oi": return { texto: "Olá! Pergunte sobre os ambientes que você usa ou sobre o próprio site.", opcoes: ideias() };
      case "valeu": return so("De nada. Se precisar, é só perguntar.");
      case "nada": return nao;
      case "data": return so("Essa data não existe. Escreva como 09/12 ou 09/12/2026.");
      case "naofaco": return so("Eu não faço previsão. Mostro o que já está registrado no site.");
      case "acessos": return so(rAcessos());
      case "ajuda": { const A = { contratacoes: '"Vagas abertas em Bacabal", "Contratados em novembro", ou o nome do candidato', medidas: '"Medidas pendentes", "Suspensões por base este ano", ou o nome do colaborador', financeiro: '"Hospedagem por hotel em outubro", "Aluguel de Santa Inês", "Contas vencidas", "Vagas livres nos alojamentos"', custos: '"Custos do contrato 127", "Gerenciais acima da meta"', patrimonio: '"Bens não encontrados", ou o número da plaqueta', atendimento: '"Atendimentos em aberto"', ti: '"Notas do TI", "Aquisições do TI"', gerencial: '"Hospedagem da minha equipe"', usuarios: '"Quem tem acesso a Custos?"', horas: '"Onde vejo a jornada?"' }; return { texto: "Eu respondo com os dados dos seus ambientes:\n\n" + modulosDoUsuario().filter(m => A[m]).map(m => "- **" + nmMod(m) + ":** " + A[m]).join("\n") + '\n- **Site:** "Onde lanço hospedagem?", "Como abro uma vaga?"\n\nEu não uso inteligência artificial: reconheço palavras. Se eu não entender, escreva o assunto, a base e o período.', opcoes: ideias() }; }
      case "tela": { const t = rTela(q); return t ? so(t) : nao; }
      case "como": { const t = rComo(q) || rTela(q); return t ? so(t) : nao; }
      case "explicar": { const t = await rExplicar(q); return t ? so(t) : { texto: "Não achei essa explicação na ajuda do site. Escreva o termo como ele aparece na tela.", opcoes: ideias() }; }
    }
    if (q.acao === "solto") {
      if (/^MD[- ]?\d+$/.test(q.t)) { if (!tem("medidas")) negado(["medidas"]); return so(await rMedidas(q)); } if (q.pq && tem("patrimonio")) return so(await rPat(q) + manut("patrimonio"));
      /* "quanto gastamos em outubro?" sem dizer com o quê: usa o ambiente aberto ou o Custos */
      if (/\bGAST\w*|\bDESPESA|\bMETA\b/.test(q.t)) { const m = !state.hub && moduloAtual(), k = m === "ti" ? "ti" : m === "financeiro" || m === "gerencial" ? "hosp" : tem("custos") ? "custos" : tem("financeiro") || tem("gerencial") ? "hosp" : tem("ti") ? "ti" : ""; if (k) { q = Object.assign({}, q, { acao: "dados", assunto: k }); const r = await FAZ[k](q) + manut(k); antes = q; return so(r); } negado(["custos", "financeiro"]); }
      const b = await rBusca(q); if (b) { antes = null; return so(b); }
      const W = pTela(q.t), t = W.length ? minhasTelas().map(x => [x, notaTela(x, W)]).sort((a, b) => b[1] - a[1])[0] : null; if (t && t[1] >= 2 && t[1] >= W.length) return so(await rLer(q, t[0][0], t[0][1])); return q.W.length ? { texto: 'Não achei "' + q.W.join(" ").toLowerCase() + '" nos ambientes que você tem. Escreva também o assunto. Por exemplo:', opcoes: ideias() } : nao;
    }
    const donos = ASSUNTO.find(x => x[0] === q.assunto)[1]; if (!donos.some(tem)) negado(donos.slice(0, 1)); const r = await FAZ[q.assunto](q) + manut(q.assunto); antes = q.assunto === "horas" || /\bPENALIDADE|\bPUNI|\bITEM \d|\bANEXO|\bPOLITICA/.test(q.t) ? null : q; return so(r);
  }
  window.CGB_RESPONDER = responder; /* usado nos testes */

  /* ---------- conversa ---------- */
  let ocupado = false, vez = 0, bt, pn, corpo, campo, envia, dono = "";
  const el = h => { const d = document.createElement("div"); d.innerHTML = h; return d.firstElementChild; };
  const poe = e => { const fim = corpo.scrollHeight - corpo.scrollTop - corpo.clientHeight < 140; corpo.appendChild(e); if (fim) corpo.scrollTop = corpo.scrollHeight; return e; };
  const botoes = L => { const s = poe(el('<div class="ia-s">' + L.map(t => '<button type="button">' + esc2(Array.isArray(t) ? t[0] : t) + "</button>").join("") + "</div>")); s.onclick = e => { const b = e.target.closest("button"); if (!b) return; const x = L[[...s.children].indexOf(b)]; if (Array.isArray(x)) x[1](); else perguntar(x); }; };
  function comeco() { corpo.innerHTML = ""; antes = null; poe(el('<div class="ia-r"><p>Pergunte sobre os ambientes que você usa ou sobre o próprio site. Eu busco nos dados do site.</p></div>')); botoes(ideias()); }
  function trava(v) { ocupado = v; pn.classList.toggle("ia-pensa", v); envia.disabled = v; corpo.setAttribute("aria-busy", v); }
  async function perguntar(t) {
    t = String(t || "").trim(); if (!t || ocupado) return; corpo.querySelectorAll(".ia-s").forEach(x => x.remove());
    campo.value = ""; campo.style.height = ""; corpo.appendChild(el('<div class="ia-e">' + esc2(t) + "</div>")); corpo.scrollTop = corpo.scrollHeight;
    const eu = vez; trava(true); const f = poe(el('<div class="ia-f anda" role="status">Buscando nos dados do site</div>')); await espera(60); let r, x; const dem = setTimeout(() => { f.textContent = "Carregando os dados mais novos. A primeira pergunta pode levar uns 20 segundos."; }, 3000);
    try { r = await responder(t); } catch (e) { if (!e.consulta) console.error("cgb", e); x = e.consulta ? e.message : "Não consegui responder agora. Tente de novo em instantes."; }
    clearTimeout(dem); if (eu !== vez) return; f.remove(); const a = poe(el('<div class="' + (x ? "ia-x" : "ia-r") + '">' + (x ? esc2(x) : texto(r.texto)) + "</div>")); if (r && r.opcoes) botoes(r.opcoes);
    corpo.scrollTop = Math.max(0, a.offsetTop - corpo.offsetTop - 70); /* resposta comprida: mostra do começo */
    trava(false); if (!matchMedia("(max-width:600px)").matches && !pn.hidden) campo.focus({ preventScroll: true });
  }
  function mostra(v) { pn.hidden = !v; bt.setAttribute("aria-expanded", v); if (v) campo.focus(); else bt.focus(); }
  function montar() {
    document.head.appendChild(document.createElement("style")).textContent = CSS;
    bt = el('<button type="button" class="ia-bt" aria-expanded="false" aria-label="Perguntar ao CGB, assistente do site" title="Pergunte ao CGB">' + boneco() + "</button>");
    pn = el('<section class="ia-p" role="dialog" aria-label="Conversa com o CGB" hidden><header class="ia-h">' + boneco() + '<div><b>CGB</b><small>Responde sobre os seus ambientes e o site</small></div><nav><button type="button" data-n aria-label="Começar nova conversa" title="Nova conversa"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button><button type="button" data-f aria-label="Fechar a conversa" title="Fechar"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></nav></header><div class="ia-m" aria-live="polite"></div><button type="button" class="ia-aj" hidden>Ajuda desta tela</button><form class="ia-i"><textarea rows="1" maxlength="300" aria-label="Sua pergunta" placeholder="Pergunte ao CGB"></textarea><button type="submit" aria-label="Enviar pergunta"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button><small>Resposta automática, com os dados do site.</small></form></section>');
    document.body.append(bt, pn); corpo = pn.querySelector(".ia-m"); campo = pn.querySelector("textarea"); envia = pn.querySelector("[type=submit]");
    bt.onclick = () => { confere(); mostra(true); }; pn.querySelector(".ia-aj").onclick = () => perguntar("Ajuda desta tela"); pn.querySelector("[data-f]").onclick = () => mostra(false); pn.querySelector("[data-n]").onclick = () => { vez++; trava(false); comeco(); campo.focus(); };
    pn.querySelector("form").onsubmit = e => { e.preventDefault(); perguntar(campo.value); };
    campo.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); perguntar(campo.value); } }; campo.oninput = () => { campo.style.height = "auto"; campo.style.height = Math.min(120, campo.scrollHeight + 2) + "px"; };
    pn.addEventListener("click", e => { const a = e.target.closest("a[href^='#']"); if (!a) return; e.preventDefault(); const h = a.getAttribute("href").slice(1), i = h.indexOf("/"); if (matchMedia("(max-width:900px)").matches) mostra(false); irPara(h.slice(0, i), h.slice(i + 1)); });
    pn.addEventListener("keydown", e => { if (e.key === "Escape") { e.stopPropagation(); mostra(false); } });
  }
  /* só aparece depois do login; ao sair ou trocar de pessoa, a conversa e os quadros somem */
  function confere() {
    for (const k in QUADROS) if (!ocupado && Date.now() - QUADROS[k].uso > VALE) { QUADROS[k].f.remove(); delete QUADROS[k]; }
    if (bt) pn.querySelector(".ia-aj").hidden = !naCentral();
    const u = state.user && !state.user.trocarSenha ? String(state.user.uid || state.user.k) : ""; if (u === dono) return; dono = u; vez++;
    for (const k in QUADROS) { QUADROS[k].f.remove(); delete QUADROS[k]; } if (!u) { if (bt) { bt.remove(); pn.remove(); bt = null; } return; }
    if (!bt) montar(); trava(false); comeco();
  }
  setInterval(confere, 700); confere();
})();
