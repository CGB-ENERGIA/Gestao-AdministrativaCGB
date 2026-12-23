// Apoio do módulo Contratações: nomes sem acento e a regra de quem enxerga o quê.
export const COLECOES = ["candidatos", "vagas", "rm", "config", "talentos", "talentosEd"];

// Nome sem acento, em maiúsculas e sem espaços repetidos (mesma regra do site de Contratações)
export const norm = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/\s+/g, " ").trim();

// O usuário fim (solicitante) vê o registro se o nome do solicitante gravado nele bate com o nome dele.
// Aceita registros antigos só com parte do nome (ex.: "DEILTON") e vários solicitantes separados por "/".
export function visivelPara(solicitanteNorm, nomeDaPessoa, equipe) {
  if (daEquipe(solicitanteNorm, equipe)) return true;
  const pessoa = norm(nomeDaPessoa), a = String(solicitanteNorm || "");
  if (!pessoa || !a) return false;
  if (a.includes(pessoa)) return true;
  const palavras = pessoa.split(" ");
  return a.split("/").some(p => { const t = p.trim().split(" ").filter(Boolean); return t.length > 0 && t.every(x => palavras.includes(x)); });
}

// ---- Hierarquia: o coordenador também vê o que é dos supervisores dele (base de equipes: supervisor → coordenador).
// Supervisor vê só o que é dele. Na base o nome é curto ("DEILTON"), por isso a comparação é por palavras inteiras.
export function montarEquipe(nomeDaPessoa, gestores, linhas) {
  const dois = s => norm(s).split(" ").slice(0, 2).join(" "), eu = dois(nomeDaPessoa);
  const g = eu.includes(" ") && gestores.find(x => dois(x.nome) === eu);
  if (!g) return null;
  const minhas = [...new Set(linhas.filter(l => l.coordenador === g.chave && l.supervisor).map(l => norm(l.supervisor)))];
  return minhas.length ? { minhas, todas: [...new Set(linhas.map(l => norm(l.supervisor)).filter(Boolean))] } : null;
}

// A qual supervisor um nome se refere. "RAIMUNDO HERMESSON" casa com dois: vale a chave com mais palavras e, no empate, a última.
function supervisorDe(nome, chaves) {
  const t = norm(nome).split(" ");
  return chaves.map(k => ({ k, p: k.split(" ") })).filter(x => x.p.every(w => t.includes(w)))
    .sort((a, b) => b.p.length - a.p.length || t.indexOf(b.p[0]) - t.indexOf(a.p[0]))[0]?.k;
}

export function daEquipe(solicitanteNorm, equipe) {
  if (!equipe) return false;
  return String(solicitanteNorm || "").split("/").some(n => equipe.minhas.includes(supervisorDe(n, equipe.todas)));
}

export async function equipeDe(consulta, u) {
  if (u.modulos.contratacoes?.nivel !== "usuario") return null;
  return montarEquipe(u.nome,
    await consulta("select chave, nome from gestores"),
    await consulta("select distinct supervisor, coordenador from equipes where supervisor is not null"));
}

// Comparação de objetos que ignora a ordem das chaves
export function mesmoConteudo(a, b) {
  const ord = v => Array.isArray(v) ? v.map(ord) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ord(v[k])])) : v;
  return JSON.stringify(ord(a)) === JSON.stringify(ord(b));
}
