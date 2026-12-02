import { describe, it } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { chamar, criarConta, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { CHAVE_FOTO, LIMITE_FOTO, chavesDaFoto, novaChaveDeFoto, processarFoto } from "../src/modules/usuarios/foto";
import { AppError } from "../src/lib/appError";

usarServidor();

const cor = (r: number, g: number, b: number) => ({ r, g, b });
const jpg = (largura: number, altura: number) =>
  sharp({ create: { width: largura, height: altura, channels: 3, background: cor(200, 30, 30) } })
    .jpeg()
    .toBuffer();

const erro400 = (mensagem: string) => (e: unknown) =>
  e instanceof AppError && e.status === 400 && e.message === mensagem;

describe("processarFoto", () => {
  it("gera mini 96 e perfil 512 quadradas em WebP", async () => {
    const { mini, perfil } = await processarFoto(await jpg(800, 400));
    const m = await sharp(mini).metadata();
    const p = await sharp(perfil).metadata();
    assert.deepEqual([m.format, m.width, m.height], ["webp", 96, 96]);
    assert.deepEqual([p.format, p.width, p.height], ["webp", 512, 512]);
  });

  it("remove EXIF", async () => {
    const entrada = await sharp({ create: { width: 300, height: 300, channels: 3, background: cor(10, 20, 30) } })
      .jpeg()
      .withExif({ IFD0: { Copyright: "x" } })
      .toBuffer();
    assert.ok((await sharp(entrada).metadata()).exif, "a entrada deveria ter EXIF");
    const { mini, perfil } = await processarFoto(entrada);
    assert.equal((await sharp(mini).metadata()).exif, undefined);
    assert.equal((await sharp(perfil).metadata()).exif, undefined);
  });

  it("respeita a rotacao EXIF", async () => {
    // Metade esquerda vermelha; com orientacao 6 (90 graus horario) ela vira a metade de cima.
    const entrada = await sharp({ create: { width: 200, height: 100, channels: 3, background: cor(255, 255, 255) } })
      .composite([
        { input: await sharp({ create: { width: 100, height: 100, channels: 3, background: cor(255, 0, 0) } }).png().toBuffer(), left: 0, top: 0 },
      ])
      .jpeg({ quality: 95 })
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const { perfil } = await processarFoto(entrada);
    const { data, info } = await sharp(perfil).raw().toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => {
      const i = (y * info.width + x) * info.channels;
      return [data[i], data[i + 1], data[i + 2]];
    };
    const [r1, g1] = pixel(256, 60);
    const [r2, g2] = pixel(256, 450);
    assert.ok(r1 > 200 && g1 < 80, `topo deveria ser vermelho, veio ${r1},${g1}`);
    assert.ok(r2 > 200 && g2 > 200, `base deveria ser branca, veio ${r2},${g2}`);
  });

  it("rejeita nao imagem", async () => {
    await assert.rejects(processarFoto(Buffer.from("isto nao e uma imagem")), erro400("Envie uma imagem PNG, JPG ou WebP."));
  });

  it("rejeita corrompida", async () => {
    const lixo = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 0x37)]);
    await assert.rejects(processarFoto(lixo), erro400("Nao foi possivel ler a imagem. Tente outra foto."));
  });

  it("rejeita pixels demais", async () => {
    const grande = await sharp({ create: { width: 10000, height: 10000, channels: 3, background: cor(1, 2, 3) } })
      .png({ compressionLevel: 9 })
      .toBuffer();
    const inicio = Date.now();
    await assert.rejects(processarFoto(grande), erro400("Nao foi possivel ler a imagem. Tente outra foto."));
    assert.ok(Date.now() - inicio < 5000, "deveria recusar rapido");
  });

  it("chaves e limite", () => {
    const base = novaChaveDeFoto();
    assert.match(base, /^foto-[0-9a-f-]{36}$/);
    const chaves = chavesDaFoto(base);
    assert.equal(chaves.mini, `${base}-mini.webp`);
    assert.equal(chaves.perfil, `${base}-perfil.webp`);
    assert.ok(CHAVE_FOTO.test(chaves.mini) && CHAVE_FOTO.test(chaves.perfil));
    assert.ok(!CHAVE_FOTO.test("noticia-00000000-0000-0000-0000-000000000000.png"));
    assert.equal(LIMITE_FOTO, 5 * 1024 * 1024);
  });
});

describe("exposicao da foto", () => {
  it("/usuarios/me devolve temFoto e nunca fotoChave", async () => {
    const com = await criarConta();
    await prisma.usuario.update({ where: { uuid: com.usuario.uuid }, data: { fotoChave: novaChaveDeFoto() } });
    const sem = await criarConta();
    const a = await chamar("GET", "/usuarios/me", { token: com.token });
    const b = await chamar("GET", "/usuarios/me", { token: sem.token });
    assert.equal(a.status, 200);
    assert.equal(a.corpo.temFoto, true);
    assert.ok(!("fotoChave" in a.corpo));
    assert.equal(b.corpo.temFoto, false);
    assert.ok(!("fotoChave" in b.corpo));
  });

  it("detalhes de aulas e robotica nao trazem fotoChave nem faltasDesde", async () => {
    const admin = await criarConta({ eAdmin: true });
    const aluno = await criarConta();
    await prisma.usuario.update({
      where: { uuid: aluno.usuario.uuid },
      data: { fotoChave: novaChaveDeFoto(), faltasDesde: new Date() },
    });
    const aula = await prisma.aula.create({
      data: { dataAula: new Date(), diaAula: "TERCA", qrCodePresenca: `qr-foto-${Date.now()}` },
    });
    await prisma.presenca.create({ data: { aulaUuid: aula.uuid, usuarioUuid: aluno.usuario.uuid } });
    const robotica = await prisma.aulaRobotica.create({
      data: { dataAula: new Date(), horario: "H14", qrCodePresenca: `qr-foto-r-${Date.now()}` },
    });
    await prisma.presencaRobotica.create({ data: { aulaRoboticaUuid: robotica.uuid, usuarioUuid: aluno.usuario.uuid } });

    for (const caminho of [`/aulas/${aula.uuid}`, `/aulas-robotica/${robotica.uuid}`]) {
      const r = await chamar("GET", caminho, { token: admin.token });
      assert.equal(r.status, 200, caminho);
      const usuario = r.corpo.presencas[0].usuario;
      assert.ok(!("fotoChave" in usuario), caminho);
      assert.ok(!("faltasDesde" in usuario), caminho);
      assert.ok(!("senha" in usuario), caminho);
    }
  });
});
