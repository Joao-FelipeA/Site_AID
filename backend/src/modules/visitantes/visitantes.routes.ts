import { Router } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { autenticarForum } from "../../middlewares/auth";
import * as c from "./visitantes.controller";

/** POST /auth/google: montado em app.ts ao lado do authRouter (publico, com limite por IP). */
export const authGoogleRouter = Router();
authGoogleRouter.post("/google", asyncHandler(c.loginGoogle));

/** Conta do proprio visitante. autenticarForum aceita aluno/admin tambem; o controller recusa quem nao e visitante. */
export const visitanteRouter = Router();
visitanteRouter.use(autenticarForum);
visitanteRouter.get("/me", asyncHandler(c.obter));
visitanteRouter.put("/me", asyncHandler(c.atualizar));
visitanteRouter.put("/me/foto-publica", asyncHandler(c.definirFoto));
visitanteRouter.delete("/me", asyncHandler(c.apagar));
