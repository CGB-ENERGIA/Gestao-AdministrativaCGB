import { test } from "node:test";
import assert from "node:assert/strict";
import { vencidoSemRetorno } from "../api/_lib/fc.js";
const agora = Date.parse("2026-12-30T12:00:00Z"), ha = d => new Date(agora - d * 864e5).toISOString();
test("fecha só quem aguarda o colaborador há 10 dias", () => {
  const s = { st: "RESOLVIDO", se: ha(11), msgs: [{ de: "a", t: "x", em: ha(11) }] };
  assert.equal(vencidoSemRetorno(s, agora), true);
  assert.equal(vencidoSemRetorno({ ...s, se: ha(9), msgs: [{ de: "a", t: "x", em: ha(9) }] }, agora), false);
  assert.equal(vencidoSemRetorno({ ...s, st: "NOVA" }, agora), false);
  assert.equal(vencidoSemRetorno({ ...s, st: "ANDAMENTO" }, agora), false);
});
test("não fecha se o colaborador respondeu por último nem sem data", () => {
  assert.equal(vencidoSemRetorno({ st: "RESOLVIDO", se: ha(20), msgs: [{ de: "c", t: "oi", em: ha(15) }] }, agora), false);
  assert.equal(vencidoSemRetorno({ st: "RESOLVIDO" }, agora), false);
});
