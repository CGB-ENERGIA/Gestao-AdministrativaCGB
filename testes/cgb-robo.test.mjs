// Robô CGB (site/cgb-robo.js): entendimento da pergunta e trava de só leitura. Rodar: node --test testes/cgb-robo.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const ler = f => readFileSync(new URL("../site/" + f, import.meta.url), "utf8");
const module = { exports: {} }; vm.runInNewContext(ler("cgb-robo.js"), { module });
const { entender, continuar } = module.exports, HOJE = "2026-12-27", e = (t, antes) => JSON.parse(JSON.stringify(continuar(entender(t, { hoje: HOJE }), antes)));

test("assunto de cada pergunta", () => {
  for (const [p, a] of [["Quantas vagas abertas temos?", "contratacoes"], ["vagas livres nos alojamentos", "aloj"], ["contas vencidas", "loc"], ["o que vence nos próximos dias", "loc"], ["luz de Bacabal", "loc"], ["gasto com hospedagem", "hosp"], ["refeições em outubro", "alim"], ["custos do contrato 127", "custos"], ["combustível", "custos"],
    ["bens não encontrados", "patrimonio"], ["atendimentos em aberto", "atendimento"], ["notas do TI", "ti"], ["suspensões por base", "medidas"], ["quem tem acesso a custos", "usuarios"], ["quem está de folga hoje", "horas"], ["produtividade da equipe", "eqp"]]) assert.equal(e(p).assunto, a, p);
});
test("período, base, contrato e agrupamento", () => {
  const q = e("custos do contrato 127 por mês em outubro"); assert.deepEqual(q.per, { de: "2026-10-01", ate: "2026-10-31" }); assert.equal(q.ct, "127"); assert.equal(q.grupo, "mes"); assert.deepEqual(q.W, []);
  assert.deepEqual(e("aluguel de Santa Inês").bases, ["STI"]); assert.equal(e("hotel que mais gastamos").grupo, "hotel"); assert.equal(e("vaga dia 45/13").acao, "data");
  assert.deepEqual(e("medidas em janeiro de 2025").per, { de: "2025-01-01", ate: "2025-01-31" });
});
test("nome de pessoa sobra como busca; palavras de situação não", () => {
  assert.deepEqual(e("hospedagem de Fulano Teste").W, ["FULANO", "TESTE"]); assert.deepEqual(e("contas vencidas").W, []); assert.equal(e("Fulano Teste").acao, "solto");
});
test("continuação troca só o que foi dito; pergunta nova não herda", () => {
  const a = e("hospedagem de Bacabal em outubro"), b = e("e em Santa Inês?", a); assert.equal(b.assunto, "hosp"); assert.deepEqual(b.bases, ["STI"]); assert.equal(b.per.de, "2026-10-01");
  assert.equal(e("quanto gastamos em outubro?", e("medidas por base")).assunto, ""); assert.equal(e("xyz abc", a).acao, "solto");
});
test("como, onde e o que é", () => {
  assert.equal(e("como abro uma vaga?").acao, "como"); assert.equal(e("como libero o acesso?").acao, "como"); assert.equal(e("onde lanço hospedagem?").acao, "tela"); assert.equal(e("o que é RP?").acao, "explicar"); assert.equal(e("quais ambientes eu tenho?").acao, "acessos");
});
test("quadro escondido só lê: recusa gravação e só vale para o quadro do robô", async () => {
  for (const f of ["ct-adaptador.js", "ca-adaptador.js"]) {
    const s = ler(f), trecho = s.slice(s.indexOf("(() => {"), s.indexOf("})();") + 5); assert.match(trecho, /__CGB_LEITURA/, f);
    const monta = leitura => { let foi = 0; class Storage { setItem() { this.g = 1; } removeItem() {} clear() {} } class XMLHttpRequest { open() { foi++; } }
      const w = { frameElement: leitura ? { dataset: { leitura: "1" } } : null, fetch: async () => { foi++; return { ok: true }; } }; vm.runInNewContext(trecho, { window: w, Storage, XMLHttpRequest, navigator: {}, Date, Promise, Error, String }); return { w, st: new Storage(), x: new XMLHttpRequest(), foi: () => foi }; };
    const r = monta(true); await assert.rejects(r.w.fetch("/api/x", { method: "POST" }), /só lê/); await r.w.fetch("/api/x"); assert.equal(r.foi(), 1); r.st.setItem("a", "b"); assert.equal(r.st.g, undefined); assert.throws(() => r.x.open("PATCH", "/api/x"));
    const n = monta(false); await n.w.fetch("/api/x", { method: "POST" }); n.st.setItem("a", "b"); assert.equal(n.foi(), 1); assert.equal(n.st.g, 1);
  }
});
test("botão de ajuda da Central some só quando o robô está na página de fora", () => {
  const s = ler("central.html"), f = s.match(/function temRobo\(\)\{.*?\n/)[0]; const roda = w => vm.runInNewContext(f + "temRobo()", { window: w });
  const so = {}; so.parent = so; assert.equal(roda(so), false); assert.equal(roda({ parent: {} }), false); assert.equal(roda({ parent: { CGB_RESPONDER() {} } }), true);
});
test("só responde depois que todos os envios guardados carregaram", async () => {
  const s = ler("cgb-robo.js"), f = s.slice(s.indexOf("async function pronto("), s.indexOf("/* roda a conta dentro")), erro = m => { throw Object.assign(new Error(m), { consulta: true }); };
  const roda = (w, passo) => { let i = 0; const cx = { Date, espera: async () => { passo(++i, w); }, erro, nmMod: m => m }; return vm.runInNewContext(f + ";pronto('financeiro',{contentWindow:w})", Object.assign(cx, { w })).then(() => i); };
  const nova = () => ({ document: { readyState: "complete" }, __CGB_LEITURA: { n: 0, t: 0 }, __CA_PRONTA: false, eval: () => true });
  assert.equal(await roda(nova(), (i, w) => { if (i === 20) w.__CA_PRONTA = true; }), 20); /* pausa sem pedidos não engana */
  await assert.rejects(roda(nova(), () => {}), /demoraram/);
  await assert.rejects(roda(nova(), (i, w) => { w.__CA_FALHA = w.__CA_PRONTA = true; }), /mais novos/);
  assert.match(ler("central.html"), /function caParcial\(on\)\{window\.__CA_PRONTA=!on;/);
});
