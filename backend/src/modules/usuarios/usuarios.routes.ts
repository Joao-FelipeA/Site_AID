import express, { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import * as usuariosController from "./usuarios.controller";
import { LIMITE_FOTO } from "./foto";
import { contaGoogleRouter, redefinirComGoogle } from "./contaGoogle";

export const authRouter = Router();
authRouter.post("/login", asyncHandler(usuariosController.login));
authRouter.post("/esqueci-senha", asyncHandler(usuariosController.esqueciSenha));
authRouter.post("/redefinir-com-google", redefinirComGoogle);

export const usuariosRouter = Router();
usuariosRouter.use(autenticar);
usuariosRouter.use(contaGoogleRouter);

usuariosRouter.get("/me", asyncHandler(usuariosController.obterPerfil));
usuariosRouter.put("/me", asyncHandler(usuariosController.atualizarPerfil));
usuariosRouter.put(
  "/me/foto",
  express.raw({ type: "application/octet-stream", limit: LIMITE_FOTO }),
  asyncHandler(usuariosController.enviarFoto),
);
usuariosRouter.get("/me/foto", asyncHandler(usuariosController.obterFoto));
usuariosRouter.delete("/me/foto", asyncHandler(usuariosController.removerFoto));
usuariosRouter.put("/me/foto-publica", asyncHandler(usuariosController.definirFotoPublica));
usuariosRouter.put("/me/senha", asyncHandler(usuariosController.alterarSenha));

usuariosRouter.get("/", exigirAdmin, asyncHandler(usuariosController.listar));
// Antes de "/:uuid", senao "encerrar-turma" seria lido como um uuid.
usuariosRouter.get("/encerrar-turma", exigirAdmin, asyncHandler(usuariosController.previaEncerrarTurma));
usuariosRouter.post("/encerrar-turma", exigirAdmin, asyncHandler(usuariosController.encerrarTurma));
usuariosRouter.get("/:uuid", exigirAdmin, asyncHandler(usuariosController.obterPorId));
// Depois de "/me/foto": "me" nunca e lido como uuid.
usuariosRouter.get("/:uuid/foto", exigirAdmin, asyncHandler(usuariosController.obterFotoDeUsuario));
usuariosRouter.delete("/:uuid/foto", exigirAdmin, asyncHandler(usuariosController.removerFotoDeUsuario));
usuariosRouter.post("/", exigirAdmin, asyncHandler(usuariosController.criar));
usuariosRouter.put("/:uuid", exigirAdmin, asyncHandler(usuariosController.atualizar));
usuariosRouter.delete("/:uuid", exigirAdmin, asyncHandler(usuariosController.remover));
usuariosRouter.put("/:uuid/dias-aula", exigirAdmin, asyncHandler(usuariosController.substituirDia));
usuariosRouter.put("/:uuid/robotica", exigirAdmin, asyncHandler(usuariosController.substituirRobotica));
usuariosRouter.post("/:uuid/resetar-senha", exigirAdmin, asyncHandler(usuariosController.resetarSenha));
usuariosRouter.post("/:uuid/arquivar", exigirAdmin, asyncHandler(usuariosController.arquivar));
usuariosRouter.post("/:uuid/reativar", exigirAdmin, asyncHandler(usuariosController.reativar));
usuariosRouter.post("/importar/previa", exigirAdmin, asyncHandler(usuariosController.previaImportacao));
usuariosRouter.post("/importar", exigirAdmin, asyncHandler(usuariosController.importar));
