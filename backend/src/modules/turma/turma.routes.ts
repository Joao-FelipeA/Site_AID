import express, { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import { LIMITE_ARQUIVO } from "./excel";
import * as c from "./turma.controller";

// So admins: os candidatos tem RGM e contato. Nada daqui vai para cache.
export const adminTurmaRouter = Router();
adminTurmaRouter.use(
  (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  },
  autenticar,
  exigirAdmin,
);

const arquivo = express.raw({ type: "application/octet-stream", limit: LIMITE_ARQUIVO });

adminTurmaRouter.get("/", asyncHandler(c.obter));
adminTurmaRouter.post("/candidatos", arquivo, asyncHandler(c.enviarCandidatos));
adminTurmaRouter.post("/reuniao", arquivo, asyncHandler(c.enviarReuniao));
adminTurmaRouter.put("/candidatos/:uuid", asyncHandler(c.atualizarCandidato));
adminTurmaRouter.post("/distribuir", asyncHandler(c.distribuir));
adminTurmaRouter.post("/confirmar", asyncHandler(c.confirmar));
adminTurmaRouter.delete("/", asyncHandler(c.descartar));
adminTurmaRouter.post("/checkin/abrir", asyncHandler(c.abrirCheckin));
adminTurmaRouter.post("/checkin/encerrar", asyncHandler(c.encerrarCheckin));
adminTurmaRouter.get("/checkin/codigo", asyncHandler(c.codigoCheckin));
