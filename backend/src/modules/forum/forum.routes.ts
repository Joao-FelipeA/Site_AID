import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import * as c from "./forum.controller";

// Tudo exige sessao: visitante nao ve nada do forum.
export const forumRouter = Router();

// Moderacao: so admin. Montado antes das demais rotas para nenhum caminho colidir.
const admin = Router();
admin.use(autenticar, exigirAdmin);
admin.get("/denuncias", asyncHandler(c.listarDenuncias));
admin.post("/mensagens/:uuid/ocultar", asyncHandler(c.ocultarMensagem));
admin.post("/mensagens/:uuid/restaurar", asyncHandler(c.restaurarMensagem));
admin.post("/mensagens/:uuid/remover", asyncHandler(c.removerMensagem));
admin.post("/mensagens/:uuid/bloquear-autor", asyncHandler(c.bloquearAutor));
admin.post("/topicos/:uuid/fechar", asyncHandler(c.fecharTopico));
admin.post("/topicos/:uuid/abrir", asyncHandler(c.abrirTopico));
admin.delete("/topicos/:uuid", asyncHandler(c.excluirTopico));
admin.get("/bloqueios", asyncHandler(c.listarBloqueios));
admin.post("/bloqueios", asyncHandler(c.bloquear));
admin.delete("/bloqueios/:rgm", asyncHandler(c.desbloquear));
forumRouter.use("/admin", admin);

forumRouter.use(autenticar);
forumRouter.get("/topicos", asyncHandler(c.listar));
forumRouter.post("/topicos", asyncHandler(c.criarTopico));
forumRouter.get("/topicos/:uuid", asyncHandler(c.obter));
forumRouter.post("/topicos/:uuid/mensagens", asyncHandler(c.responder));
forumRouter.put("/mensagens/:uuid", asyncHandler(c.editarMensagem));
forumRouter.delete("/mensagens/:uuid", asyncHandler(c.apagarMensagem));
forumRouter.post("/mensagens/:uuid/denunciar", asyncHandler(c.denunciarMensagem));
forumRouter.get("/autores/:uuid/foto", asyncHandler(c.fotoDoAutor));
