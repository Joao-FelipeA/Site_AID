import { Router, Request } from "express";
import { asyncHandler } from "../../lib/asyncHandler";
import { criarLimitador } from "../../lib/limitador";
import * as svc from "./checkin.service";
import { buscarCheckinSchema, confirmarCheckinSchema, entrarCheckinSchema, reciboCheckinSchema } from "./turma.schema";

// Publico, sem login. Folgado de proposito: o auditorio inteiro sai pelo mesmo IP do campus.
const porIp = criarLimitador(1500, 5 * 60_000);

export const imersaoRouter = Router();
imersaoRouter.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  porIp.consumir(req.ip ?? "?");
  next();
});

const rota = (caminho: string, fn: (req: Request) => Promise<unknown>) =>
  imersaoRouter.post(
    caminho,
    asyncHandler(async (req, res) => {
      res.json(await fn(req));
    }),
  );

rota("/entrar", (req) => svc.entrar(entrarCheckinSchema.parse(req.body).codigo));
rota("/buscar", (req) => {
  const { passe, rgm } = buscarCheckinSchema.parse(req.body);
  return svc.buscar(passe, rgm);
});
rota("/confirmar", (req) => svc.confirmar(confirmarCheckinSchema.parse(req.body)));
rota("/recibo", (req) => svc.consultarRecibo(reciboCheckinSchema.parse(req.body).recibo));
