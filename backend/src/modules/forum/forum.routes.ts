import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar } from "../../middlewares/auth";
import * as c from "./forum.controller";

// Tudo exige sessao: visitante nao ve nada do forum.
export const forumRouter = Router();
forumRouter.use(autenticar);
forumRouter.get("/topicos", asyncHandler(c.listar));
forumRouter.post("/topicos", asyncHandler(c.criarTopico));
forumRouter.get("/topicos/:uuid", asyncHandler(c.obter));
forumRouter.post("/topicos/:uuid/mensagens", asyncHandler(c.responder));
forumRouter.put("/mensagens/:uuid", asyncHandler(c.editarMensagem));
forumRouter.delete("/mensagens/:uuid", asyncHandler(c.apagarMensagem));
forumRouter.post("/mensagens/:uuid/denunciar", asyncHandler(c.denunciarMensagem));
forumRouter.get("/autores/:uuid/foto", asyncHandler(c.fotoDoAutor));
