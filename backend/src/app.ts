import express, { Request, Response } from "express";
import cors from "cors";
import { authRouter, usuariosRouter } from "./modules/usuarios/usuarios.routes";
import { aulasRouter } from "./modules/aulas/aulas.routes";
import { aulasRoboticaRouter } from "./modules/aulasRobotica/aulasRobotica.routes";
import { doacoesRouter } from "./modules/doacoes/doacoes.routes";
import { env } from "./config/env";
import { planejamentoRouter } from "./modules/planejamento/planejamento.routes";
import { exportacaoRouter } from "./modules/exportacao/exportacao.routes";
import { adminNoticiasExternasRouter, noticiasExternasRouter } from "./modules/noticiasExternas/noticiasExternas.routes";
import { adminNoticiasRouter, noticiasRouter } from "./modules/noticias/noticias.routes";
import { materiaisRouter } from "./modules/materiais/materiais.routes";
import { imersaoRouter } from "./modules/turma/imersao.routes";
import { adminInscricoesRouter, inscricoesRouter } from "./modules/inscricoes/inscricoes.routes";
import { adminTurmaRouter } from "./modules/turma/turma.routes";
import { antesDepoisRouter } from "./modules/antesDepois/antesDepois.routes";
import { numerosRouter } from "./modules/numeros/numeros.routes";
import { forumRouter } from "./modules/forum/forum.routes";
import { authGoogleRouter, visitanteRouter } from "./modules/visitantes/visitantes.routes";
import { errorHandler } from "./middlewares/errorHandler";

export const app = express();

app.disable("x-powered-by");
app.set("trust proxy", env.trustProxy);
app.use(cors({ origin: env.origensPermitidas }));
app.use((_req, res, next) => {
  res.set({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" });
  next();
});
app.use(express.json());

app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});

app.use("/auth", authRouter);
app.use("/auth", authGoogleRouter);
app.use("/usuarios", usuariosRouter);
app.use("/aulas", aulasRouter);
app.use("/aulas-robotica", aulasRoboticaRouter);
app.use("/doacoes", doacoesRouter);
app.use("/planejamento", planejamentoRouter);
app.use("/materiais", materiaisRouter);
app.use("/exportacao", exportacaoRouter);
app.use("/noticias-externas", noticiasExternasRouter);
app.use("/admin-noticias-externas", adminNoticiasExternasRouter);
app.use("/noticias", noticiasRouter);
app.use("/admin-noticias", adminNoticiasRouter);
app.use("/inscricoes", inscricoesRouter);
app.use("/admin-inscricoes", adminInscricoesRouter);
app.use("/admin-turma", adminTurmaRouter);
app.use("/imersao", imersaoRouter);
app.use("/forum", forumRouter);
app.use("/numeros", numerosRouter);
app.use("/antes-depois", antesDepoisRouter);
app.use("/visitante", visitanteRouter);

app.use(errorHandler);
