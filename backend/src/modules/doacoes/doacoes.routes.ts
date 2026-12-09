import express, { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import * as doacoesController from "./doacoes.controller";
import { LIMITE_FOTO_DOACAO } from "./foto";

export const doacoesRouter = Router();

// Registrar uma doacao e publico: o doador nao tem conta no sistema.
doacoesRouter.post("/", asyncHandler(doacoesController.criar));

// Anexar foto tambem e publico, mas exige o passe devolvido no registro.
doacoesRouter.post(
  "/:uuid/fotos",
  doacoesController.exigirPasseDeFotos,
  express.raw({ type: "application/octet-stream", limit: LIMITE_FOTO_DOACAO }),
  asyncHandler(doacoesController.adicionarFoto),
);

// Gerenciar doacoes ja registradas e so de admin (tem contato dos doadores).
doacoesRouter.get("/", autenticar, exigirAdmin, asyncHandler(doacoesController.listar));
doacoesRouter.get("/:uuid", autenticar, exigirAdmin, asyncHandler(doacoesController.obterPorId));
doacoesRouter.put("/:uuid", autenticar, exigirAdmin, asyncHandler(doacoesController.atualizar));
doacoesRouter.delete("/:uuid", autenticar, exigirAdmin, asyncHandler(doacoesController.remover));
doacoesRouter.get("/:uuid/fotos/:fotoUuid", autenticar, exigirAdmin, asyncHandler(doacoesController.verFoto));
doacoesRouter.delete("/:uuid/fotos/:fotoUuid", autenticar, exigirAdmin, asyncHandler(doacoesController.removerFoto));
doacoesRouter.post("/:uuid/materiais", autenticar, exigirAdmin, asyncHandler(doacoesController.adicionarMaterial));
doacoesRouter.delete("/:uuid/materiais/:materialUuid", autenticar, exigirAdmin, asyncHandler(doacoesController.removerMaterial));
