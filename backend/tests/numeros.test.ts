import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";

usarServidor();

let admin = "";
let aluno = "";
before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
  aluno = (await criarConta()).token;
});

const vazio = { computadores: null, pessoas: null, alunos: null };

describe("numeros do projeto", () => {
  it("publico le; so admin grava", async () => {
    assert.deepEqual((await chamar("GET", "/numeros")).corpo, vazio);
    const novo = { computadores: 12, pessoas: null, alunos: 30 };
    assert.equal((await chamar("PUT", "/numeros", { corpo: novo })).status, 401);
    assert.equal((await chamar("PUT", "/numeros", { token: aluno, corpo: novo })).status, 403);
    assert.deepEqual((await chamar("PUT", "/numeros", { token: admin, corpo: novo })).corpo, novo);
    assert.deepEqual((await chamar("GET", "/numeros")).corpo, novo);
    await chamar("PUT", "/numeros", { token: admin, corpo: vazio });
    assert.deepEqual((await chamar("GET", "/numeros")).corpo, vazio);
  });

  it("recusa negativo, fracao, texto e valor enorme", async () => {
    for (const ruim of [-1, 1.5, "10", 2_000_000]) {
      const r = await chamar("PUT", "/numeros", { token: admin, corpo: { ...vazio, alunos: ruim } });
      assert.equal(r.status, 400, String(ruim));
    }
  });
});
