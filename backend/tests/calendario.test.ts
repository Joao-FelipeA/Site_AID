import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { datasRecorrentes, planejarCurso, type AulaExistente } from "../src/modules/planejamento/calendario";

// 2026-03-03 e uma terca-feira.
const terca = { id: 1, diaSemana: 2, inicio: "14:00", fim: "16:00" };
const item = (id: number, titulo = `Item ${id}`) => ({
  id, titulo, moduloId: null, tema: "", objetivos: "", roteiro: "",
});
const aula = (extra: Partial<AulaExistente>): AulaExistente => ({
  id: 100, itemId: 1, horarioId: 1, data: "2026-03-03", inicio: "14:00", fim: "16:00",
  status: "planejada", fixada: false, titulo: "Item 1", moduloId: null, tema: "", objetivos: "", roteiro: "",
  ...extra,
});

describe("planejarCurso", () => {
  it("distribui os itens nos dias da turma pulando datas sem aula", () => {
    const r = planejarCurso({
      inicio: "2026-03-01", horarios: [terca], itens: [item(1), item(2), item(3)],
      existentes: [], bloqueadas: new Set(["2026-03-10"]),
    });
    assert.deepEqual(r.criar.map((a) => a.data), ["2026-03-03", "2026-03-17", "2026-03-24"]);
    assert.deepEqual([r.atualizar.length, r.remover.length], [0, 0]);
  });

  it("nao move aula realizada e reorganiza as seguintes depois dela", () => {
    const r = planejarCurso({
      inicio: "2026-03-01", horarios: [terca], itens: [item(1), item(2)],
      existentes: [aula({ status: "realizada", data: "2026-03-17" })], bloqueadas: new Set(),
    });
    assert.equal(r.atualizar.length, 0);
    assert.deepEqual(r.criar.map((a) => a.data), ["2026-03-24"]);
  });

  it("remarca aula planejada quando a data passa a ser bloqueada", () => {
    const r = planejarCurso({
      inicio: "2026-03-01", horarios: [terca], itens: [item(1)],
      existentes: [aula({})], bloqueadas: new Set(["2026-03-03"]),
    });
    assert.equal(r.atualizar[0].dados.data, "2026-03-10");
    assert.equal(r.movidas, 1);
  });

  it("remove so as aulas planejadas que sairam do plano", () => {
    const r = planejarCurso({
      inicio: "2026-03-01", horarios: [terca], itens: [],
      existentes: [aula({ id: 7 }), aula({ id: 8, itemId: 2, status: "realizada" })], bloqueadas: new Set(),
    });
    assert.deepEqual(r.remover, [7]);
  });
});

describe("datasRecorrentes", () => {
  it("semanal respeita dias, intervalo e quantidade", () => {
    assert.deepEqual(
      datasRecorrentes("2026-03-03", { frequencia: "semanal", intervalo: 2, diasSemana: [2, 4], quantidade: 3 }),
      ["2026-03-03", "2026-03-05", "2026-03-17"],
    );
  });

  it("mensal pula meses sem o dia", () => {
    assert.deepEqual(
      datasRecorrentes("2026-01-31", { frequencia: "mensal", quantidade: 3 }),
      ["2026-01-31", "2026-03-31", "2026-05-31"],
    );
  });
});
