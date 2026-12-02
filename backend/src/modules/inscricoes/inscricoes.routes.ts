import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticar, exigirAdmin } from "../../middlewares/auth";
import * as c from "./inscricoes.controller";

// Publico: quem quer participar nao tem conta. Nenhuma rota daqui devolve contato.
export const inscricoesRouter = Router();
inscricoesRouter.get("/status", asyncHandler(c.status));
inscricoesRouter.post("/", asyncHandler(c.criar));

// Admin: a lista tem telefone e e-mail de quem pediu.
export const adminInscricoesRouter = Router();
adminInscricoesRouter.use(autenticar, exigirAdmin);
adminInscricoesRouter.get("/", asyncHandler(c.listar));
adminInscricoesRouter.get("/config", asyncHandler(c.obterConfig));
adminInscricoesRouter.put("/config", asyncHandler(c.atualizarConfig));
adminInscricoesRouter.post("/recusar", asyncHandler(c.recusar));
adminInscricoesRouter.post("/aprovar", asyncHandler(c.aprovar));
adminInscricoesRouter.delete("/:uuid", asyncHandler(c.excluir));
