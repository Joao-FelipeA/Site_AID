import { NextFunction, Request, Response, Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar, autenticarForum, autenticarOpcional, exigirAdmin } from "../../middlewares/auth";
import * as v from "../visitantes/visitantes.controller";
import * as c from "./forum.controller";
import { consumirFoto, consumirLeitura } from "./forum.service";

export const forumRouter = Router();

/**
 * Leitura anonima: 300 por minuto por IP. Quem tem sessao valida (aluno, admin ou visitante) nao conta:
 * uma turma inteira costuma sair pelo mesmo IP. Montar depois de `autenticarOpcional`.
 */
function limitarLeitura(req: Request, _res: Response, next: NextFunction): void {
  if (!req.usuario && !req.visitante) consumirLeitura(req.ip ?? "desconhecido");
  next();
}

/** Miniaturas: 600 por minuto por IP, contador separado do de leitura. */
function limitarFoto(req: Request, _res: Response, next: NextFunction): void {
  consumirFoto(req.ip ?? "desconhecido");
  next();
}

// Moderacao: so admin (token de aluno/admin; visitante recebe 401). Montado antes das demais rotas.
const admin = Router();
admin.use(autenticar, exigirAdmin);
admin.get("/denuncias", asyncHandler(c.listarDenuncias));
admin.post("/mensagens/:uuid/ocultar", asyncHandler(c.ocultarMensagem));
admin.post("/mensagens/:uuid/restaurar", asyncHandler(c.restaurarMensagem));
admin.post("/mensagens/:uuid/remover", asyncHandler(c.removerMensagem));
admin.post("/mensagens/:uuid/bloquear-autor", asyncHandler(c.bloquearAutor));
admin.post("/topicos/:uuid/fechar", asyncHandler(c.fecharTopico));
admin.post("/topicos/:uuid/abrir", asyncHandler(c.abrirTopico));
admin.post("/topicos/:uuid/fixar", asyncHandler(c.fixarTopico));
admin.post("/topicos/:uuid/desafixar", asyncHandler(c.desafixarTopico));
admin.put("/topicos/:uuid/categoria", asyncHandler(c.moverTopico));
admin.delete("/topicos/:uuid", asyncHandler(c.excluirTopico));
admin.get("/bloqueios", asyncHandler(c.listarBloqueios));
admin.post("/bloqueios", asyncHandler(c.bloquear));
admin.delete("/bloqueios/:rgm", asyncHandler(c.desbloquear));
admin.get("/visitantes", asyncHandler(v.listarAdmin));
admin.post("/visitantes/:uuid/bloquear", asyncHandler(v.bloquearAdmin));
admin.post("/visitantes/:uuid/desbloquear", asyncHandler(v.desbloquearAdmin));
admin.delete("/visitantes/:uuid", asyncHandler(v.apagarAdmin));
forumRouter.use("/admin", admin);

// Leitura publica (sem sessao; sessao invalida vale como anonimo).
forumRouter.get("/sitemap.xml", limitarLeitura, asyncHandler(c.sitemap));
forumRouter.get("/topicos", autenticarOpcional, limitarLeitura, asyncHandler(c.listar));
forumRouter.get("/topicos/:uuid", autenticarOpcional, limitarLeitura, asyncHandler(c.obter));
// Miniatura do autor: sem sessao so se a foto for publica (regra no servico).
forumRouter.get("/autores/:uuid/foto", limitarFoto, autenticarOpcional, asyncHandler(c.fotoDoAutor));

// Escrita: aluno/admin ou visitante.
forumRouter.post("/topicos", autenticarForum, asyncHandler(c.criarTopico));
forumRouter.post("/topicos/:uuid/mensagens", autenticarForum, asyncHandler(c.responder));
forumRouter.put("/mensagens/:uuid", autenticarForum, asyncHandler(c.editarMensagem));
forumRouter.delete("/mensagens/:uuid", autenticarForum, asyncHandler(c.apagarMensagem));
forumRouter.post("/mensagens/:uuid/denunciar", autenticarForum, asyncHandler(c.denunciarMensagem));
