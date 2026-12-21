// Testes da escala das equipes (api/_lib/escala-equipes.js). Rodar: node --test testes/escala-equipes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { escalaEquipes, codigos, montaCiclos, montaFeriados, DEFC, DEFF, situacao, dn, ds, VIG, ANC } from "../api/_lib/escala-equipes.js";

const html = readFileSync(new URL("../site/jornada.html", import.meta.url), "utf8");
const daTela = js => JSON.parse(JSON.stringify(vm.runInNewContext(js)));   // literal da tela, como objeto deste contexto

test("ciclos padrão iguais aos da tela da Jornada", () => {
  const tela = daTela(html.match(/^const DEFC=(\[.*\]);\s*$/m)[1]);
  assert.deepEqual(DEFC.map(c => [c.id, c.p, !!c.reg12, !!c.ferT]), tela.map(c => [c.id, c.p, !!c.reg12, !!c.ferT]));
});
test("feriados padrão iguais aos da tela da Jornada", () => {
  const m = html.match(/const DEFF=(\[\[.*?\]\])\.map/);
  assert.deepEqual(DEFF.map(f => f.data), daTela(m[1]).map(x => x[0]));
});
test("constantes de vigência iguais às da tela", () => {
  assert.ok(html.includes(`const VIG='${VIG}'`) && html.includes(`ANC='${ANC}'`));
});

const ctx = (fer = []) => ({ cic: montaCiclos([]), aj: {}, ferPor: new Set(montaFeriados(fer).map(f => f.data + "|" + String(f.base).toUpperCase())) });

test("seg a sex: sábado e domingo de repouso; Natal é feriado", () => {
  const e = { mat: "1", ciclo: "5x2-SD", off: 0, base: "Bacabal" };
  const c = codigos(e, ctx(), dn("2026-12-14"), dn("2026-12-27"));
  assert.equal(c["2026-12-14"], "T");   // segunda (âncora)
  assert.equal(c["2026-12-19"], "F");   // sábado
  assert.equal(c["2026-12-20"], "F");   // domingo
  assert.equal(c["2026-12-25"], "FE");  // Natal, sexta
});
test("plantão: feriado trabalhado vira TF", () => {
  const e = { mat: "1", ciclo: "PL8-2x1", off: 0, base: "Bacabal" };
  const c = codigos(e, ctx(), dn("2026-12-24"), dn("2026-12-26"));
  assert.ok(["TF", "F"].includes(c["2026-12-25"]));
});
test("ajuste do dia vale por cima do ciclo e desligado sai da conta", () => {
  const S = { emps: [
    { mat: "1", equipe: "ma-bcb-o001m", ciclo: "5x2-SD", off: 0, base: "Bacabal", tpe: "Construção" },
    { mat: "2", equipe: "MA-BCB-O001M", ciclo: "5x2-SD", off: 0, base: "Bacabal" },
    { mat: "3", equipe: "MA-BCB-O001M", ciclo: "5x2-SD", off: 0, base: "Bacabal", saida: "2026-12-17" },
    { mat: "4", equipe: "SEM RESPONSÁVEL", ciclo: "5x2-SD", off: 0 }],
    aj: { 1: { "2026-12-16": { c: "FER" } }, 2: { "2026-12-16": { c: "FI" }, "2026-12-17": { c: "FC" } } } };
  const r = escalaEquipes(S, "2026-12-01", "2026-12-20");
  assert.equal(r.de, VIG);   // antes da vigência não há escala
  assert.deepEqual(Object.keys(r.equipes), ["MA-BCB-O001M"]);
  const E = r.equipes["MA-BCB-O001M"];
  assert.equal(E.n, 3);
  assert.deepEqual([E.dias["2026-12-16"].trab, E.dias["2026-12-16"].aus, E.dias["2026-12-16"].sit], [1, 2, "parcial"]);
  assert.equal(E.dias["2026-12-18"].n, 2);   // a pessoa 3 saiu em 17/12
  assert.equal(E.dias["2026-12-19"].sit, "folga");
  assert.equal(E.dias["2026-12-17"].cod.FC, 1);
});
test("trabalho no repouso agenda a folga obrigatória no próximo dia de trabalho", () => {
  const e = { mat: "9", ciclo: "5x2-SD", off: 0, base: "Bacabal", regime: "CC" };
  const c2 = { ...ctx(), aj: { 9: { "2026-12-19": { c: "AR" } } } };
  const c = codigos(e, c2, dn("2026-12-14") - 35, dn("2026-12-31") + 15);
  assert.equal(c["2026-12-19"], "AR");
  assert.equal(c["2026-12-21"], "FO");
});
test("situação da equipe", () => {
  assert.equal(situacao({ n: 3, trab: 3 }), "trabalha");
  assert.equal(situacao({ n: 3, trab: 1, rep: 2 }), "parcial");
  assert.equal(situacao({ n: 3, rep: 3 }), "folga");
  assert.equal(situacao({ n: 3, aus: 2, rep: 1 }), "ausente");
  assert.equal(situacao({ n: 2, br: 2 }), "sem escala");
  assert.equal(ds(dn("2026-12-31")), "2026-12-31");
});
