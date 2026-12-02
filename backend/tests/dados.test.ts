import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";

usarServidor();

let admin = "";
before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
});

let contador = 0;
function rgmNovo() {
  contador += 1;
  return `dados-${Date.now()}-${contador}`;
}

describe("dados de contato do aluno", () => {
  it("admin grava e le os dados novos", async () => {
    const criado = await chamar("POST", "/usuarios", {
      token: admin,
      corpo: {
        nome: "Maria Contato",
        rgm: rgmNovo(),
        telefone: " 11999998888 ",
        email: "maria@exemplo.com",
        curso: "Engenharia",
        periodo: "3",
      },
    });
    assert.equal(criado.status, 201);
    const uuid = criado.corpo.uuid;

    const lido = await chamar("GET", `/usuarios/${uuid}`, { token: admin });
    assert.equal(lido.status, 200);
    assert.equal(lido.corpo.telefone, "11999998888");
    assert.equal(lido.corpo.email, "maria@exemplo.com");
    assert.equal(lido.corpo.curso, "Engenharia");
    assert.equal(lido.corpo.periodo, "3");

    const atualizado = await chamar("PUT", `/usuarios/${uuid}`, { token: admin, corpo: { telefone: "" } });
    assert.equal(atualizado.status, 200);
    assert.equal(atualizado.corpo.telefone, null);
    assert.equal(atualizado.corpo.email, "maria@exemplo.com");
  });

  it("valida os campos", async () => {
    const invalidos: Record<string, unknown>[] = [
      { email: "a@" },
      { telefone: "1".repeat(21) },
      { curso: "c".repeat(81) },
      { curso: "ab\u0000cd" },
    ];
    for (const extra of invalidos) {
      const r = await chamar("POST", "/usuarios", {
        token: admin,
        corpo: { nome: "Invalido", rgm: rgmNovo(), ...extra },
      });
      assert.equal(r.status, 400, JSON.stringify(extra));
    }
  });

  it("aluno ve os proprios dados e nenhum outro", async () => {
    const a = await criarConta();
    const b = await criarConta();
    await prisma.usuario.update({
      where: { uuid: a.usuario.uuid },
      data: { telefone: "11911110000", email: "a@exemplo.com" },
    });
    await prisma.usuario.update({
      where: { uuid: b.usuario.uuid },
      data: { telefone: "11922220000", email: "b@exemplo.com" },
    });

    const eu = await chamar("GET", "/usuarios/me", { token: a.token });
    assert.equal(eu.status, 200);
    assert.equal(eu.corpo.telefone, "11911110000");
    assert.equal(eu.corpo.email, "a@exemplo.com");

    for (const caminho of ["/usuarios", `/usuarios/${b.usuario.uuid}`, "/aulas", "/aulas-robotica", "/doacoes"]) {
      const r = await chamar("GET", caminho, { token: a.token });
      assert.equal(r.status, 403, caminho);
      const texto = JSON.stringify(r.corpo);
      assert.ok(!texto.includes("11922220000"), caminho);
      assert.ok(!texto.includes("b@exemplo.com"), caminho);
    }
  });
});
