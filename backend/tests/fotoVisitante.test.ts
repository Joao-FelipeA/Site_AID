import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { chamar, enderecoDoServidor, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { verificadorGoogle } from "../src/lib/google";
import { baixadorDeFoto, enderecoDeFotoGoogle } from "../src/lib/fotoGoogle";
import { env } from "../src/config/env";

usarServidor();

const FOTO = "https://lh3.googleusercontent.com/a/exemplo=s96-c";
const verificar = verificadorGoogle.verificar;
const baixar = baixadorDeFoto.baixar;
const clienteOriginal = env.googleClientId;

before(async () => {
  env.googleClientId = "cliente-de-teste.apps.googleusercontent.com";
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#123456" } }).png().toBuffer();
  baixadorDeFoto.baixar = async () => png;
});
after(() => {
  verificadorGoogle.verificar = verificar;
  baixadorDeFoto.baixar = baixar;
  env.googleClientId = clienteOriginal;
});

describe("foto do Google do visitante", () => {
  it("so aceita endereco https do Google", () => {
    assert.equal(enderecoDeFotoGoogle(FOTO), FOTO);
    for (const ruim of [undefined, "", "http://lh3.googleusercontent.com/a", "https://exemplo.test/a", "https://googleusercontent.com.exemplo.test/a", "https://u:s@lh3.googleusercontent.com/a", "https://lh3.googleusercontent.com:8080/a"]) {
      assert.equal(enderecoDeFotoGoogle(ruim), null, String(ruim));
    }
  });

  it("comeca escondida, aparece so se marcar e some ao desmarcar", async () => {
    const sub = `foto-${Date.now()}`;
    verificadorGoogle.verificar = async () => ({ sub, email: "v@exemplo.test", nome: "Vera", foto: FOTO });
    const login = await chamar("POST", "/auth/google", { corpo: { credential: "x", aceitoRegras: true } });
    assert.equal(login.status, 200, JSON.stringify(login.corpo));
    const { token, visitante } = login.corpo;
    const topico = await chamar("POST", "/forum/topicos", { token, corpo: { titulo: "Topico com foto", texto: "Ola pessoal" } });
    assert.equal(topico.status, 201, JSON.stringify(topico.corpo));

    const autor = async () => (await chamar("GET", "/forum/topicos")).corpo.itens.find((t: { titulo: string }) => t.titulo === "Topico com foto").autorUuid;
    const foto = () => fetch(`${enderecoDoServidor()}/forum/autores/${visitante.uuid}/foto`);

    const conta = (await chamar("GET", "/visitante/me", { token })).corpo;
    assert.deepEqual([conta.temFotoGoogle, conta.fotoPublica], [true, false]);
    assert.doesNotMatch(JSON.stringify(conta), /googleusercontent/);
    assert.equal(await autor(), null);
    assert.equal((await foto()).status, 404);

    const ligar = await chamar("PUT", "/visitante/me/foto-publica", { token, corpo: { mostrar: true } });
    assert.equal(ligar.corpo.fotoPublica, true);
    assert.equal(await autor(), visitante.uuid);
    const imagem = await foto();
    assert.equal(imagem.status, 200);
    assert.equal(imagem.headers.get("content-type"), "image/webp");

    await prisma.visitante.update({ where: { uuid: visitante.uuid }, data: { bloqueado: true } });
    assert.equal(await autor(), null);
    assert.equal((await foto()).status, 404);
    await prisma.visitante.update({ where: { uuid: visitante.uuid }, data: { bloqueado: false } });

    await chamar("PUT", "/visitante/me/foto-publica", { token, corpo: { mostrar: false } });
    assert.equal(await autor(), null);
    assert.equal((await foto()).status, 404);
  });
});
