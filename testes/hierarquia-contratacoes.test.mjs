import { test } from "node:test";
import assert from "node:assert/strict";
import { montarEquipe, visivelPara } from "../api/_lib/ct.js";

const gestores = [{ chave: "ANA", nome: "Ana Clara Souza Lima" }, { chave: "BIA", nome: "Bia Rocha Nunes" }];
const linhas = [{ supervisor: "DAVI", coordenador: "ANA" }, { supervisor: "RAUL", coordenador: "ANA" }, { supervisor: "HUGO", coordenador: "BIA" }];
const ana = montarEquipe("ANA CLARA SOUZA LÍMA", gestores, linhas);
const ve = (sol, nome, eq) => visivelPara(sol, nome, eq);

test("coordenador vê o dele e o dos supervisores dele", () => {
  assert.equal(ve("ANA CLARA", "Ana Clara Souza Lima", ana), true);
  assert.equal(ve("DAVI PEREIRA", "Ana Clara Souza Lima", ana), true);
  assert.equal(ve("OUTRO NOME/RAUL", "Ana Clara Souza Lima", ana), true);
});
test("coordenador não vê supervisor de outro", () => assert.equal(ve("HUGO ALVES", "Ana Clara Souza Lima", ana), false));
test("nome com duas chaves vale a última", () => {
  assert.equal(ve("RAUL HUGO", "Ana Clara Souza Lima", ana), false);
});
test("palavra inteira: RAUL não casa com RAULA", () => assert.equal(ve("RAULA MELO", "Ana Clara Souza Lima", ana), false));
test("supervisor só vê o dele", () => {
  assert.equal(montarEquipe("DAVI PEREIRA LOPES", gestores, linhas), null);
  assert.equal(ve("RAUL", "DAVI PEREIRA LOPES", null), false);
  assert.equal(ve("DAVI", "DAVI PEREIRA LOPES", null), true);
});
