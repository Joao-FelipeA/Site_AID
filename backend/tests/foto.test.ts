import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { chamar, chamarBruto, criarConta, usarServidor } from "./helpers";
import * as armazenamento from "../src/modules/planejamento/armazenamento";
import { gravadorDeFoto } from "../src/modules/usuarios/usuarios.service";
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

  it("duas chamadas simultaneas terminam e dao o mesmo resultado de uma so", async () => {
    const [a, b] = await Promise.all([processarFoto(await jpg(300, 200)), processarFoto(await jpg(200, 300))]);
    for (const r of [a, b]) {
      assert.deepEqual([(await sharp(r.mini).metadata()).width, (await sharp(r.perfil).metadata()).width], [96, 512]);
    }
    // Uma falha na fila nao trava as seguintes.
    await assert.rejects(processarFoto(Buffer.from("x")), erro400("Envie uma imagem PNG, JPG ou WebP."));
    assert.equal((await sharp((await processarFoto(await jpg(50, 50))).mini).metadata()).width, 96);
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

const existe = async (chave: string) => {
  try {
    await armazenamento.lerArquivo(chave);
    return true;
  } catch {
    return false;
  }
};
const fotoDe = (uuid: string) => prisma.usuario.findUniqueOrThrow({ where: { uuid } });
const ambas = (base: string) => Object.values(chavesDaFoto(base));
const ERRO_SENHA = "Troque a senha padrao antes de continuar.";

describe("rotas da foto", () => {
  it("sem sessao: 401", async () => {
    assert.equal((await chamarBruto("PUT", "/usuarios/me/foto", { corpo: await jpg(50, 50) })).status, 401);
    assert.equal((await chamarBruto("GET", "/usuarios/me/foto")).status, 401);
  });

  it("PUT grava e GET devolve mini e perfil", async () => {
    const c = await criarConta();
    const put = await chamarBruto("PUT", "/usuarios/me/foto", { token: c.token, corpo: await jpg(300, 200) });
    assert.equal(put.status, 200);
    assert.deepEqual(put.corpo, { temFoto: true });

    const mini = await chamarBruto("GET", "/usuarios/me/foto?tamanho=mini", { token: c.token });
    assert.equal(mini.status, 200);
    assert.equal(mini.headers.get("content-type"), "image/webp");
    assert.equal(mini.headers.get("cache-control"), "private, max-age=300");
    assert.equal(mini.headers.get("x-content-type-options"), "nosniff");
    assert.match(mini.headers.get("vary") ?? "", /(^|,\s*)Authorization(,|$)/);
    const m = await sharp(mini.bytes).metadata();
    assert.deepEqual([m.width, m.height], [96, 96]);

    const padrao = await chamarBruto("GET", "/usuarios/me/foto?v=abc", { token: c.token });
    const p = await sharp(padrao.bytes).metadata();
    assert.deepEqual([p.width, p.height], [512, 512]);

    assert.equal((await chamar("GET", "/usuarios/me", { token: c.token })).corpo.temFoto, true);
  });

  it("GET sem foto: 404", async () => {
    const c = await criarConta();
    assert.equal((await chamarBruto("GET", "/usuarios/me/foto", { token: c.token })).status, 404);
  });

  it("recusa nao imagem, corrompida e maior que 5 MB, sem gravar nada", async () => {
    const c = await criarConta();
    const lixo = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 0x37)]);
    const r1 = await chamarBruto("PUT", "/usuarios/me/foto", { token: c.token, corpo: Buffer.from("nao e imagem") });
    assert.equal(r1.status, 400);
    assert.equal(r1.corpo.erro, "Envie uma imagem PNG, JPG ou WebP.");
    const r2 = await chamarBruto("PUT", "/usuarios/me/foto", { token: c.token, corpo: lixo });
    assert.equal(r2.status, 400);
    assert.equal(r2.corpo.erro, "Nao foi possivel ler a imagem. Tente outra foto.");
    const r3 = await chamarBruto("PUT", "/usuarios/me/foto", { token: c.token, corpo: Buffer.alloc(LIMITE_FOTO + 1, 1) });
    assert.equal(r3.status, 413);
    assert.equal(r3.corpo.erro, "Conteudo grande demais.");
    assert.equal((await fotoDe(c.usuario.uuid)).fotoChave, null);
  });

  it("troca apaga as copias antigas so depois de gravar as novas", async () => {
    const c = await criarConta();
    await chamarBruto("PUT", "/usuarios/me/foto", { token: c.token, corpo: await jpg(100, 100) });
    const antiga = (await fotoDe(c.usuario.uuid)).fotoChave!;
    for (const k of ambas(antiga)) assert.ok(await existe(k));
    await chamarBruto("PUT", "/usuarios/me/foto", { token: c.token, corpo: await jpg(120, 100) });
    const nova = (await fotoDe(c.usuario.uuid)).fotoChave!;
    assert.notEqual(nova, antiga);
    for (const k of ambas(antiga)) assert.ok(!(await existe(k)), k);
    for (const k of ambas(nova)) assert.ok(await existe(k), k);
  });

  it("falha ao gravar mantem a foto antiga", async () => {
    const c = await criarConta();
    await chamarBruto("PUT", "/usuarios/me/foto", { token: c.token, corpo: await jpg(100, 100) });
    const antiga = (await fotoDe(c.usuario.uuid)).fotoChave!;
    const original = gravadorDeFoto.salvar;
    let chamadas = 0;
    const recebidas: string[] = [];
    const falso = mock.method(gravadorDeFoto, "salvar", async (chave: string, conteudo: Buffer) => {
      chamadas += 1;
      recebidas.push(chave);
      if (chamadas === 2) throw new AppError(502, "Nao foi possivel guardar o arquivo.");
      return original(chave, conteudo);
    });
    try {
      const r = await chamarBruto("PUT", "/usuarios/me/foto", { token: c.token, corpo: await jpg(120, 100) });
      assert.equal(r.status, 502);
    } finally {
      falso.mock.restore();
    }
    assert.equal((await fotoDe(c.usuario.uuid)).fotoChave, antiga);
    for (const k of ambas(antiga)) assert.ok(await existe(k), k);
    assert.equal(recebidas.length, 2);
    assert.ok(!(await existe(recebidas[0])), "copia parcial deveria ter sido apagada");
  });

  it("mudanca concorrente da foto durante o envio: 409 e copias novas apagadas", async () => {
    const c = await criarConta();
    const original = gravadorDeFoto.salvar;
    const recebidas: string[] = [];
    const outra = novaChaveDeFoto();
    const falso = mock.method(gravadorDeFoto, "salvar", async (chave: string, conteudo: Buffer) => {
      recebidas.push(chave);
      await original(chave, conteudo);
      // Outro envio "ganha" no meio: o registro passa a apontar para outra chave.
      await prisma.usuario.update({ where: { uuid: c.usuario.uuid }, data: { fotoChave: outra } });
    });
    try {
      const r = await chamarBruto("PUT", "/usuarios/me/foto", { token: c.token, corpo: await jpg(100, 100) });
      assert.equal(r.status, 409);
    } finally {
      falso.mock.restore();
    }
    assert.equal((await fotoDe(c.usuario.uuid)).fotoChave, outra);
    for (const k of recebidas) assert.ok(!(await existe(k)), k);
  });

  it("DELETE zera e remove os arquivos; repetir da 204", async () => {
    const c = await criarConta();
    await chamarBruto("PUT", "/usuarios/me/foto", { token: c.token, corpo: await jpg(100, 100) });
    const base = (await fotoDe(c.usuario.uuid)).fotoChave!;
    assert.equal((await chamarBruto("DELETE", "/usuarios/me/foto", { token: c.token })).status, 204);
    assert.equal((await fotoDe(c.usuario.uuid)).fotoChave, null);
    for (const k of ambas(base)) assert.ok(!(await existe(k)), k);
    assert.equal((await chamarBruto("DELETE", "/usuarios/me/foto", { token: c.token })).status, 204);
    assert.equal((await chamar("GET", "/usuarios/me", { token: c.token })).corpo.temFoto, false);
  });

  it("isolamento: ninguem le a foto de outro", async () => {
    const a = await criarConta();
    const b = await criarConta();
    await chamarBruto("PUT", "/usuarios/me/foto", { token: a.token, corpo: await jpg(100, 100) });
    assert.equal((await chamarBruto("GET", "/usuarios/me/foto", { token: b.token })).status, 404);
    const r = await chamarBruto("GET", `/usuarios/${a.usuario.uuid}/foto`, { token: b.token });
    assert.ok([403, 404].includes(r.status), String(r.status));
  });

  it("conta arquivada: PUT 403 e GET 404", async () => {
    const c = await criarConta();
    await prisma.usuario.update({ where: { uuid: c.usuario.uuid }, data: { arquivado: true } });
    const put = await chamarBruto("PUT", "/usuarios/me/foto", { token: c.token, corpo: await jpg(100, 100) });
    assert.equal(put.status, 403);
    assert.match(put.corpo.erro, /^Conta arquivada/);
    assert.equal((await chamarBruto("GET", "/usuarios/me/foto", { token: c.token })).status, 404);
    assert.equal((await fotoDe(c.usuario.uuid)).fotoChave, null);
  });

  it("senha pendente bloqueia foto e PUT /me", async () => {
    const c = await criarConta({ senhaAlterada: false });
    const put = await chamarBruto("PUT", "/usuarios/me/foto", { token: c.token, corpo: await jpg(100, 100) });
    assert.equal(put.status, 403);
    assert.equal(put.corpo.erro, ERRO_SENHA);
    const get = await chamarBruto("GET", "/usuarios/me/foto", { token: c.token });
    assert.equal(get.status, 403);
    assert.equal(get.corpo.erro, ERRO_SENHA);
    assert.equal((await chamar("PUT", "/usuarios/me", { token: c.token, corpo: { telefone: "1" } })).status, 403);
  });

  it("excluir usuario apaga a foto", async () => {
    const admin = await criarConta({ eAdmin: true });
    const aluno = await criarConta();
    await chamarBruto("PUT", "/usuarios/me/foto", { token: aluno.token, corpo: await jpg(100, 100) });
    const base = (await fotoDe(aluno.usuario.uuid)).fotoChave!;
    assert.equal((await chamar("DELETE", `/usuarios/${aluno.usuario.uuid}`, { token: admin.token })).status, 204);
    for (const k of ambas(base)) assert.ok(!(await existe(k)), k);
  });

  it("arquivar apaga as duas copias", async () => {
    const admin = await criarConta({ eAdmin: true });
    const aluno = await criarConta();
    await chamarBruto("PUT", "/usuarios/me/foto", { token: aluno.token, corpo: await jpg(100, 100) });
    const base = (await fotoDe(aluno.usuario.uuid)).fotoChave!;
    assert.equal((await chamar("POST", `/usuarios/${aluno.usuario.uuid}/arquivar`, { token: admin.token })).status, 200);
    for (const k of ambas(base)) assert.ok(!(await existe(k)), k);
  });
});

describe("PUT /usuarios/me", () => {
  it("atualiza contato e limpa com string vazia", async () => {
    const c = await criarConta();
    const r = await chamar("PUT", "/usuarios/me", {
      token: c.token,
      corpo: { telefone: " 11 99999-0000 ", email: "a@b.com", curso: "Engenharia", periodo: "3" },
    });
    assert.equal(r.status, 200);
    assert.equal(r.corpo.telefone, "11 99999-0000");
    assert.equal(r.corpo.email, "a@b.com");
    assert.equal(r.corpo.curso, "Engenharia");
    assert.equal(r.corpo.periodo, "3");
    assert.ok(!("senha" in r.corpo) && !("fotoChave" in r.corpo));
    const me = await chamar("GET", "/usuarios/me", { token: c.token });
    assert.deepEqual(r.corpo, me.corpo);
    assert.ok("faltas" in r.corpo);
    const l = await chamar("PUT", "/usuarios/me", { token: c.token, corpo: { telefone: "" } });
    assert.equal(l.corpo.telefone, null);
    assert.equal(l.corpo.email, "a@b.com");
  });

  it("e-mail invalido: 400", async () => {
    const c = await criarConta();
    assert.equal((await chamar("PUT", "/usuarios/me", { token: c.token, corpo: { email: "nao-e-email" } })).status, 400);
  });

  it("recusa nome, rgm e eAdmin sem alterar nada", async () => {
    const c = await criarConta();
    for (const corpo of [{ nome: "Outro" }, { rgm: "999" }, { eAdmin: true }, { telefone: "1", eAdmin: true }]) {
      assert.equal((await chamar("PUT", "/usuarios/me", { token: c.token, corpo })).status, 400, JSON.stringify(corpo));
    }
    const u = await fotoDe(c.usuario.uuid);
    assert.equal(u.nome, c.usuario.nome);
    assert.equal(u.rgm, c.usuario.rgm);
    assert.equal(u.eAdmin, false);
    assert.equal(u.telefone, null);
  });
});
