import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { AppError } from "../lib/appError";

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ erro: err.message, ...err.extra });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({ erro: "Dados invalidos.", detalhes: err.flatten() });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({ erro: "Registro duplicado.", campos: err.meta?.target });
      return;
    }
    if (err.code === "P2003") {
      res.status(400).json({ erro: "Referencia a um registro que nao existe." });
      return;
    }
    if (err.code === "P2025") {
      res.status(404).json({ erro: "Registro nao encontrado." });
      return;
    }
  }

  // Erros do leitor de corpo do Express (JSON malformado, grande demais).
  const status = (err as { status?: number }).status;
  if (status === 413) {
    res.status(413).json({ erro: "Conteudo grande demais." });
    return;
  }
  if (status === 400) {
    res.status(400).json({ erro: "Requisicao invalida." });
    return;
  }

  console.error(err);
  res.status(500).json({ erro: "Erro interno do servidor." });
}
