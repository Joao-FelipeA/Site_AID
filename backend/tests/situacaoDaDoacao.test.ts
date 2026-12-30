import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, usarServidor } from "./helpers";

usarServidor();

describe("situacao da doacao", () => {
  it("comeca aguardando; admin muda; valor desconhecido e recusado", async () => {
    const admin = (await criarConta({ eAdmin: true })).token;
    const criada = await chamar("POST", "/doacoes", { corpo: { nome: "Doador", telefone: "83 98888-7777" } });
    const uuid = criada.corpo.doacao.uuid;
    assert.equal((await chamar("GET", `/doacoes/${uuid}`, { token: admin })).corpo.situacao, "AGUARDANDO");
    const r = await chamar("PUT", `/doacoes/${uuid}`, { token: admin, corpo: { situacao: "ENTREGUE" } });
    assert.equal(r.corpo.doacao.situacao, "ENTREGUE");
    assert.equal((await chamar("PUT", `/doacoes/${uuid}`, { token: admin, corpo: { situacao: "SUMIU" } })).status, 400);
  });
});
