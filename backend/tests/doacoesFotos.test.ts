import { describe, it, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { chamar, criarConta, enderecoDoServidor, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { reiniciarLimitadorDoacoes } from "../src/modules/doacoes/doacoes.service";
import { criarPasse } from "../src/modules/doacoes/foto";

usarServidor();

let admin = "";
let aluno = "";
let jpeg: Buffer;
before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
  aluno = (await criarConta()).token;
  jpeg = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#14bd95" } })
    .withExif({ IFD0: { Artist: "dado pessoal" } })
    .jpeg()
    .toBuffer();
});
beforeEach(() => reiniciarLimitadorDoacoes());

async function registrar() {
  const r = await chamar("POST", "/doacoes", { corpo: { nome: "Doadora", telefone: "11 90000-0000", materiais: ["Monitor"] } });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return { uuid: r.corpo.doacao.uuid as string, passe: r.corpo.passeDeFotos as string };
}

const enviar = (uuid: string, passe: string | undefined, corpo: Buffer) =>
  fetch(`${enderecoDoServidor()}/doacoes/${uuid}/fotos`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", ...(passe ? { "X-Passe-De-Fotos": passe } : {}) },
    body: corpo,
  });

const ver = (uuid: string, foto: string, token?: string) =>
  fetch(`${enderecoDoServidor()}/doacoes/${uuid}/fotos/${foto}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

describe("doacoes: fotos", () => {
  it("com o passe anexa; so admin ve; a imagem sai reduzida e sem metadados", async () => {
    const d = await registrar();
    const r = await enviar(d.uuid, d.passe, jpeg);
    assert.equal(r.status, 201);
    const { foto } = (await r.json()) as { foto: { uuid: string } };

    assert.equal((await ver(d.uuid, foto.uuid)).status, 401);
    assert.equal((await ver(d.uuid, foto.uuid, aluno)).status, 403);
    const imagem = await ver(d.uuid, foto.uuid, admin);
    assert.equal(imagem.status, 200);
    assert.equal(imagem.headers.get("content-type"), "image/webp");
    const meta = await sharp(Buffer.from(await imagem.arrayBuffer())).metadata();
    assert.deepEqual([meta.width, meta.height, meta.exif], [1600, 800, undefined]);

    const lista = await chamar("GET", "/doacoes", { token: admin });
    const doacao = lista.corpo.find((x: { uuid: string }) => x.uuid === d.uuid);
    assert.deepEqual(doacao.fotos, [{ uuid: foto.uuid }]);
  });

  it("sem passe, com passe de outra doacao ou vencido -> 403", async () => {
    const d = await registrar();
    const outra = await registrar();
    const vencido = criarPasse(d.uuid, Date.now() - 16 * 60 * 1000);
    for (const passe of [undefined, "1.abc", outra.passe, vencido]) {
      assert.equal((await enviar(d.uuid, passe, jpeg)).status, 403, String(passe));
    }
    assert.equal(await prisma.doacaoFoto.count({ where: { doacaoUuid: d.uuid } }), 0);
  });

  it("recusa o que nao e imagem e o arquivo grande demais", async () => {
    const d = await registrar();
    assert.equal((await enviar(d.uuid, d.passe, Buffer.from("<svg></svg>"))).status, 400);
    assert.equal((await enviar(d.uuid, d.passe, Buffer.alloc(5 * 1024 * 1024 + 1))).status, 413);
  });

  it("no maximo 3 fotos, mesmo enviadas ao mesmo tempo", async () => {
    const d = await registrar();
    const respostas = await Promise.all(Array.from({ length: 5 }, () => enviar(d.uuid, d.passe, jpeg)));
    assert.deepEqual(respostas.map((r) => r.status).sort(), [201, 201, 201, 409, 409]);
    assert.equal(await prisma.doacaoFoto.count({ where: { doacaoUuid: d.uuid } }), 3);
  });

  it("admin remove a foto; excluir a doacao leva as fotos junto", async () => {
    const d = await registrar();
    const um = (await (await enviar(d.uuid, d.passe, jpeg)).json()) as { foto: { uuid: string } };
    await enviar(d.uuid, d.passe, jpeg);
    assert.equal((await chamar("DELETE", `/doacoes/${d.uuid}/fotos/${um.foto.uuid}`, { token: aluno })).status, 403);
    assert.equal((await chamar("DELETE", `/doacoes/${d.uuid}/fotos/${um.foto.uuid}`, { token: admin })).status, 204);
    assert.equal((await ver(d.uuid, um.foto.uuid, admin)).status, 404);
    assert.equal((await chamar("DELETE", `/doacoes/${d.uuid}`, { token: admin })).status, 200);
    assert.equal(await prisma.doacaoFoto.count({ where: { doacaoUuid: d.uuid } }), 0);
  });
});
