import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { baixarBytes, chamar, criarConta, enviarBytes, usarServidor } from "./helpers";

usarServidor();

let admin = "";
let aluno = "";
let png: Buffer;
before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
  aluno = (await criarConta()).token;
  png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#123456" } }).png().toBuffer();
});

const enviar = (token?: string, bytes = png) => enviarBytes("/antes-depois/imagens", bytes, token);

describe("antes e depois", () => {
  it("so admin envia; arquivo que nao e imagem e recusado", async () => {
    assert.equal((await enviar()).status, 401);
    assert.equal((await enviar(aluno)).status, 403);
    assert.equal((await enviar(admin, Buffer.from("nao sou imagem"))).status, 400);
  });

  it("cria, mostra ao publico e remove", async () => {
    const antes = (await enviar(admin)).corpo.chave;
    const depois = (await enviar(admin)).corpo.chave;
    const corpo = { legenda: "Gabinete", antes, depois };
    assert.equal((await chamar("POST", "/antes-depois", { token: aluno, corpo })).status, 403);
    assert.equal((await chamar("POST", "/antes-depois", { token: admin, corpo: { ...corpo, depois: antes } })).status, 400);
    assert.equal((await chamar("POST", "/antes-depois", { token: admin, corpo: { ...corpo, antes: "../x.webp" } })).status, 400);

    const { id } = (await chamar("POST", "/antes-depois", { token: admin, corpo })).corpo;
    assert.deepEqual((await chamar("GET", "/antes-depois")).corpo.itens, [{ id, legenda: "Gabinete" }]);
    const foto = await baixarBytes(`/antes-depois/${id}/antes`);
    assert.equal(foto.status, 200);
    assert.equal(foto.headers.get("content-type"), "image/webp");

    assert.equal((await chamar("DELETE", `/antes-depois/${id}`, { token: aluno })).status, 403);
    assert.equal((await chamar("DELETE", `/antes-depois/${id}`, { token: admin })).status, 204);
    assert.equal((await baixarBytes(`/antes-depois/${id}/antes`)).status, 404);
  });
});
