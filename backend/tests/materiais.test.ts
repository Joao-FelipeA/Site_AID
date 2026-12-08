import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { chamar, criarConta, enviarArquivo, usarServidor } from "./helpers";
import { prisma } from "../src/lib/prisma";
import { assinarToken } from "../src/lib/jwt";

usarServidor();

let admin = "";
let aluno = "";

before(async () => {
  admin = (await criarConta({ eAdmin: true })).token;
  aluno = (await criarConta()).token;
});

async function criar(caminho: string, corpo: unknown) {
  const r = await chamar("POST", `/planejamento${caminho}`, { token: admin, corpo });
  assert.equal(r.status, 201, JSON.stringify(r.corpo));
  return r.corpo;
}

async function comArquivo(dados: Record<string, unknown>, nome = "guia.pdf") {
  const envio = await enviarArquivo(nome, "%PDF-teste", admin);
  return criar("/materiais", { arquivo: envio.corpo, ...dados });
}

const listar = (token?: string) => chamar("GET", "/materiais", { token });
const baixar = (id: number, token?: string, sufixo = "") => chamar("GET", `/materiais/${id}/arquivo${sufixo}`, { token });

describe("materiais do aluno", () => {
  let visivel: any;
  let escondido: any;

  before(async () => {
    const segundo = await criar("/modulos", { nome: "Segundo", ordem: 2 });
    const primeiro = await criar("/modulos", { nome: "Primeiro", ordem: 1, objetivos: "objetivo interno" });
    const aula = await criar("/aulas", { titulo: "Aula", data: "2026-12-07", moduloId: segundo.id, roteiro: "roteiro interno" });
    visivel = await comArquivo({ nome: "Guia", moduloId: primeiro.id, visivelAluno: true, tags: "tag interna" });
    escondido = await comArquivo({ nome: "Gabarito", moduloId: primeiro.id });
    await comArquivo({ nome: "Pela aula", aulaId: aula.id, visivelAluno: true }, "slides.pptx");
    await comArquivo({ nome: "Solto", visivelAluno: true });
    await criar("/materiais", { nome: "Sem arquivo", moduloId: primeiro.id, visivelAluno: true });
  });

  it("material novo nasce escondido", () => {
    assert.equal(escondido.visivelAluno, false);
  });

  it("lista so os liberados com arquivo, por modulo e com Gerais no fim", async () => {
    const r = await listar(aluno);
    assert.equal(r.status, 200);
    assert.deepEqual(
      r.corpo.grupos.map((g: any) => [g.nome, g.materiais.map((m: any) => m.nome)]),
      [["Primeiro", ["Guia"]], ["Segundo", ["Pela aula"]], ["Gerais", ["Solto"]]],
    );
    assert.deepEqual(Object.keys(r.corpo.grupos[0].materiais[0]).sort(),
      ["arquivoNome", "descricao", "id", "nome", "tamanho", "tipo", "visualizavel"]);
    assert.equal(r.corpo.grupos[0].materiais[0].visualizavel, true);
    assert.equal(r.corpo.grupos[1].materiais[0].visualizavel, false);
    assert.doesNotMatch(JSON.stringify(r.corpo), /interno|interna/);
  });

  it("aluno ve e baixa o liberado; escondido e inexistente dao a mesma resposta", async () => {
    const ver = await baixar(visivel.id, aluno);
    assert.equal(ver.status, 200);
    assert.match(ver.headers.get("content-disposition") ?? "", /^inline/);
    assert.match((await baixar(visivel.id, aluno, "?baixar=1")).headers.get("content-disposition") ?? "", /^attachment/);
    const negado = await baixar(escondido.id, aluno);
    const nada = await baixar(999999, aluno);
    assert.equal(negado.status, 404);
    assert.deepEqual([negado.status, negado.corpo], [nada.status, nada.corpo]);
    assert.equal((await baixar(escondido.id, admin)).status, 404);
  });

  it("sem login, visitante, senha temporaria e conta arquivada ficam de fora", async () => {
    const temporaria = (await criarConta({ senhaAlterada: false })).token;
    const arquivada = await criarConta();
    await prisma.usuario.update({ where: { uuid: arquivada.usuario.uuid }, data: { arquivado: true } });
    const visitante = await prisma.visitante.create({ data: { googleSub: "sub-materiais", email: "v@exemplo.test", nome: "Vi", aceitouRegrasEm: new Date() } });
    const deVisitante = assinarToken({ sub: visitante.uuid, eAdmin: false, tipo: "visitante" });
    for (const [token, status] of [[undefined, 401], [deVisitante, 401], [temporaria, 403], [arquivada.token, 403]] as const) {
      assert.equal((await listar(token)).status, status);
      assert.equal((await baixar(visivel.id, token)).status, status);
    }
  });

  it("administrador acessa a mesma lista", async () => {
    assert.equal((await listar(admin)).corpo.grupos.length, 3);
  });

  it("editar sem mandar o campo mantem; esconder vale na hora", async () => {
    const url = `/planejamento/materiais/${visivel.id}`;
    const envio = await enviarArquivo("novo.pdf", "%PDF-novo", admin);
    const trocado = await chamar("PUT", url, { token: admin, corpo: { arquivo: envio.corpo } });
    assert.equal(trocado.corpo.visivelAluno, true);
    await chamar("PUT", url, { token: admin, corpo: { visivelAluno: false } });
    assert.equal((await baixar(visivel.id, aluno)).status, 404);
  });
});
