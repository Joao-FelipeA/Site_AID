import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import * as aulasController from "./aulas.controller";

export const aulasRouter = Router();
aulasRouter.use(autenticar);

// Leitura tambem e so de admin: devolve dados do QR code e os dados dos alunos.
aulasRouter.get("/", exigirAdmin, asyncHandler(aulasController.listar));
aulasRouter.get("/:uuid", exigirAdmin, asyncHandler(aulasController.obterPorId));
aulasRouter.post("/", exigirAdmin, asyncHandler(aulasController.criar));
aulasRouter.put("/:uuid", exigirAdmin, asyncHandler(aulasController.atualizar));
aulasRouter.delete("/:uuid", exigirAdmin, asyncHandler(aulasController.remover));
aulasRouter.post("/:uuid/chamada/abrir", exigirAdmin, asyncHandler(aulasController.abrirChamada));
aulasRouter.post("/:uuid/chamada/fechar", exigirAdmin, asyncHandler(aulasController.fecharChamada));
aulasRouter.get("/:uuid/chamada/codigo", exigirAdmin, asyncHandler(aulasController.codigoChamada));
aulasRouter.post("/:uuid/presenca", asyncHandler(aulasController.marcarPresenca));
aulasRouter.put("/:uuid/presenca-admin", exigirAdmin, asyncHandler(aulasController.definirPresencaAdmin));
aulasRouter.post("/:uuid/finalizar", exigirAdmin, asyncHandler(aulasController.finalizar));
aulasRouter.post("/sincronizar-frequencia", exigirAdmin, asyncHandler(aulasController.sincronizarFrequencia));
