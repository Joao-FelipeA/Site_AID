import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import * as aulasRoboticaController from "./aulasRobotica.controller";

export const aulasRoboticaRouter = Router();
aulasRoboticaRouter.use(autenticar);

// Leitura tambem e so de admin: devolve o token do QR code e os dados dos alunos.
aulasRoboticaRouter.get("/", exigirAdmin, asyncHandler(aulasRoboticaController.listar));
aulasRoboticaRouter.get("/:uuid", exigirAdmin, asyncHandler(aulasRoboticaController.obterPorId));
aulasRoboticaRouter.post("/", exigirAdmin, asyncHandler(aulasRoboticaController.criar));
aulasRoboticaRouter.put("/:uuid", exigirAdmin, asyncHandler(aulasRoboticaController.atualizar));
aulasRoboticaRouter.delete("/:uuid", exigirAdmin, asyncHandler(aulasRoboticaController.remover));
aulasRoboticaRouter.get("/:uuid/qrcode", exigirAdmin, asyncHandler(aulasRoboticaController.qrcode));
aulasRoboticaRouter.post("/:uuid/presenca", asyncHandler(aulasRoboticaController.marcarPresenca));
aulasRoboticaRouter.put(
  "/:uuid/presenca-admin",
  exigirAdmin,
  asyncHandler(aulasRoboticaController.definirPresencaAdmin),
);
aulasRoboticaRouter.post("/:uuid/finalizar", exigirAdmin, asyncHandler(aulasRoboticaController.finalizar));
