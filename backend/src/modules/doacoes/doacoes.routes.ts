import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import * as doacoesController from "./doacoes.controller";

export const doacoesRouter = Router();

// Registrar uma doacao e publico: o doador nao tem conta no sistema.
doacoesRouter.post("/", asyncHandler(doacoesController.criar));

// Gerenciar doacoes ja registradas e so de admin (tem contato dos doadores).
doacoesRouter.get("/", autenticar, exigirAdmin, asyncHandler(doacoesController.listar));
doacoesRouter.get("/:uuid", autenticar, exigirAdmin, asyncHandler(doacoesController.obterPorId));
doacoesRouter.put("/:uuid", autenticar, exigirAdmin, asyncHandler(doacoesController.atualizar));
doacoesRouter.delete("/:uuid", autenticar, exigirAdmin, asyncHandler(doacoesController.remover));
doacoesRouter.post("/:uuid/materiais", autenticar, exigirAdmin, asyncHandler(doacoesController.adicionarMaterial));
doacoesRouter.delete("/:uuid/materiais/:materialUuid", autenticar, exigirAdmin, asyncHandler(doacoesController.removerMaterial));
