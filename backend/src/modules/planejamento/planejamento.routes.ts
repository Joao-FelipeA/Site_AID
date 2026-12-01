import express, { Request, Response, Router } from "express";
import { randomUUID } from "crypto";
import path from "path";
import { z } from "zod";
import { prisma } from "../../lib/prisma";
import { env } from "../../config/env";
import { AppError } from "../../lib/appError";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import * as s from "./planejamento.schema";
import * as semestres from "./semestres.service";
import * as aulas from "./aulas.service";
import * as cadastros from "./cadastros.service";
import { lerArquivo, salvarArquivo, tipoVisualizavel } from "./armazenamento";

export const planejamentoRouter = Router();
planejamentoRouter.use(autenticar, exigirAdmin);

function idDe(req: Request): number {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0 || id > 2_147_483_647) throw new AppError(404, "Registro nao encontrado.");
  return id;
}

/** Rota que devolve o resultado como JSON. */
function rota(metodo: "get" | "post" | "put" | "delete", caminho: string, fn: (req: Request) => unknown, status = 200) {
  planejamentoRouter[metodo](
    caminho,
    asyncHandler(async (req: Request, res: Response) => {
      res.status(status).json(await fn(req));
    }),
  );
}

rota("get", "/estado", () => cadastros.obterEstado());

planejamentoRouter.get(
  "/exportar",
  asyncHandler(async (_req, res) => {
    const dados = { ...(await cadastros.obterEstado(true)), exportadoEm: new Date().toISOString() };
    res.attachment(`aid-planejamento-${dados.exportadoEm.slice(0, 10)}.json`).json(dados);
  }),
);

// ---------- cadastros simples ----------
for (const [caminho, recurso] of Object.entries(cadastros.RECURSOS)) {
  rota("post", `/${caminho}`, (req) => recurso.criar(req.body), 201);
  rota("put", `/${caminho}/:id`, (req) => recurso.atualizar(idDe(req), req.body));
  rota("delete", `/${caminho}/:id`, (req) => recurso.remover(idDe(req)));
}

rota("put", "/datas-sem-aula", (req) => cadastros.definirDatasSemAula(s.datasSemAulaSchema.parse(req.body).datas));

// ---------- aulas planejadas ----------
rota("post", "/aulas", (req) => aulas.criarAulaPlanejada(s.novaAulaSchema.parse(req.body)), 201);
rota("put", "/aulas/:id", (req) => aulas.atualizarAulaPlanejada(idDe(req), s.edicaoAulaSchema.parse(req.body)));
rota("delete", "/aulas/:id", (req) => aulas.removerAulaPlanejada(idDe(req), String(req.query.escopo ?? "uma")));
rota("post", "/aulas/:id/presenca", (req) => aulas.abrirPresenca(idDe(req)));

// ---------- semestres, cursos e plano ----------
rota("post", "/semestres", (req) => semestres.criarSemestre(s.semestreSchema.parse(req.body)), 201);
rota("put", "/semestres/:id", (req) => semestres.atualizarSemestre(idDe(req), s.semestreSchema.partial().parse(req.body)));
rota("delete", "/semestres/:id", (req) => semestres.removerSemestre(idDe(req)));

rota("post", "/cursos", (req) => semestres.criarCurso(s.cursoSchema.parse(req.body)), 201);
rota("put", "/cursos/:id", (req) => semestres.atualizarCurso(idDe(req), s.cursoSchema.partial().parse(req.body)));
rota("delete", "/cursos/:id", (req) => semestres.removerCurso(idDe(req)));
rota("post", "/cursos/:id/itens", (req) => semestres.adicionarItens(idDe(req), s.novosItensSchema.parse(req.body).itens), 201);
rota("post", "/cursos/:id/copiar", (req) => semestres.copiarPlano(idDe(req), s.copiarSchema.parse(req.body).deCursoId), 201);
rota("put", "/cursos/:id/ordem", (req) => semestres.reordenarItens(idDe(req), s.ordemSchema.parse(req.body).ids));

rota("put", "/itens/:id", (req) => semestres.atualizarItem(idDe(req), s.itemSchema.partial().parse(req.body)));
rota("delete", "/itens/:id", (req) => semestres.removerItem(idDe(req)));

// ---------- arquivos ----------
const nomeArquivo = z.string().min(1).max(300);

planejamentoRouter.post(
  "/arquivos",
  express.raw({ type: "application/octet-stream", limit: env.limiteUploadMb * 1024 * 1024 }),
  asyncHandler(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new AppError(400, "Arquivo vazio.");
    let nome: string;
    try {
      nome = nomeArquivo.parse(decodeURIComponent(String(req.headers["x-filename"] ?? "arquivo")));
    } catch {
      throw new AppError(400, "Nome de arquivo invalido.");
    }
    const extensao = path.extname(nome).toLowerCase();
    const chave = randomUUID() + (/^\.[a-z0-9]{1,8}$/.test(extensao) ? extensao : "");
    await salvarArquivo(chave, req.body);
    res.status(201).json({ chave, nome, tamanho: req.body.length });
  }),
);

planejamentoRouter.get(
  "/materiais/:id/arquivo",
  asyncHandler(async (req, res) => {
    const material = await prisma.planMaterial.findUniqueOrThrow({ where: { id: idDe(req) } });
    if (!material.arquivoChave) throw new AppError(404, "Este material nao tem arquivo.");
    const conteudo = await lerArquivo(material.arquivoChave);
    const tipo = tipoVisualizavel(material.arquivoChave);
    const exibir = Boolean(tipo) && req.query.baixar === undefined;
    const nome = material.arquivoNome ?? "arquivo";
    res.set({
      "Content-Type": tipo ?? "application/octet-stream",
      "Content-Disposition": `${exibir ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(nome)}`,
      "Cache-Control": "no-store",
    });
    res.end(conteudo);
  }),
);
