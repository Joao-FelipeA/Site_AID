// Recuperacao de senha pelo Google. O aluno vincula a conta Google estando
// logado (e confirmando a senha); depois, so aquela conta Google redefine a
// senha. A tabela e separada de Usuario para o identificador do Google nunca
// sair junto em respostas que devolvem o cadastro.
import { Prisma } from "@prisma/client";
import { Request, Response, Router } from "express";
import { z } from "zod";
import { env } from "../../config/env";
import { AppError } from "../../lib/appError";
import { asyncHandler } from "../../lib/asyncHandler";
import { verificarIdTokenGoogle } from "../../lib/google";
import { criarLimitador } from "../../lib/limitador";
import { prisma } from "../../lib/prisma";
import { compararSenha, gerarSenhaPadrao, hashSenha } from "../../lib/senha";

const HORA = 60 * 60 * 1000;
const novosLimitadores = () => ({ vinculo: criarLimitador(10, HORA), redefinicao: criarLimitador(10, HORA) });
let limites = novosLimitadores();

/** Zera os contadores (uso em testes). */
export function reiniciarLimitadorContaGoogle(): void {
  limites = novosLimitadores();
}

const credential = z.string().min(1, "Credencial do Google ausente.").max(4096);
const vinculoSchema = z.object({ credential, senhaAtual: z.string().min(1, "Senha atual e obrigatoria.") });
const redefinicaoSchema = z.object({
  credential,
  novaSenha: z.string().min(8, "Nova senha deve ter pelo menos 8 caracteres.").max(128),
});

/** Erros 400, e nao 401: no site, 401 numa rota logada encerra a sessao. */
async function identidadeDe(token: string) {
  if (!env.googleClientId) throw new AppError(503, "Login com Google indisponivel.");
  try {
    return await verificarIdTokenGoogle(token);
  } catch (erro) {
    if (erro instanceof AppError) throw erro;
    throw new AppError(400, "Nao foi possivel confirmar sua conta Google. Tente de novo.");
  }
}

function alunoLogado(req: Request): string {
  if (!req.usuario) throw new AppError(401, "Nao autenticado.");
  if (req.usuario.eAdmin) throw new AppError(403, "Administradores nao usam recuperacao pelo Google.");
  return req.usuario.sub;
}

async function obter(req: Request, res: Response) {
  const conta = await prisma.contaGoogle.findUnique({ where: { usuarioUuid: alunoLogado(req) } });
  res.set("Cache-Control", "no-store");
  res.json({ email: conta?.email ?? null });
}

async function vincular(req: Request, res: Response) {
  const usuarioUuid = alunoLogado(req);
  const dados = vinculoSchema.parse(req.body);
  limites.vinculo.verificar(usuarioUuid);
  limites.vinculo.consumir(usuarioUuid);
  const usuario = await prisma.usuario.findUniqueOrThrow({ where: { uuid: usuarioUuid }, select: { senha: true } });
  if (!(await compararSenha(dados.senhaAtual, usuario.senha))) throw new AppError(400, "Senha atual incorreta.");

  const { sub, email } = await identidadeDe(dados.credential);
  try {
    await prisma.contaGoogle.upsert({
      where: { usuarioUuid },
      create: { usuarioUuid, googleSub: sub, email },
      update: { googleSub: sub, email, dtaCriacao: new Date() },
    });
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
      throw new AppError(409, "Essa conta Google ja esta vinculada a outro aluno.");
    }
    throw erro;
  }
  res.json({ email });
}

async function desvincular(req: Request, res: Response) {
  await prisma.contaGoogle.deleteMany({ where: { usuarioUuid: alunoLogado(req) } });
  res.status(204).end();
}

async function redefinirSenha(req: Request, res: Response) {
  const ip = req.ip ?? "desconhecido";
  limites.redefinicao.verificar(ip);
  const dados = redefinicaoSchema.parse(req.body);
  limites.redefinicao.consumir(ip);
  const { sub } = await identidadeDe(dados.credential);

  const conta = await prisma.contaGoogle.findUnique({
    where: { googleSub: sub },
    include: { usuario: { select: { uuid: true, nome: true, rgm: true, eAdmin: true, arquivado: true } } },
  });
  const usuario = conta?.usuario;
  if (!usuario || usuario.eAdmin || usuario.arquivado) {
    throw new AppError(404, "Essa conta Google nao esta vinculada a um aluno ativo. Peca a redefinicao a um administrador.");
  }
  if (dados.novaSenha.toLowerCase() === gerarSenhaPadrao(usuario.nome, usuario.rgm).toLowerCase()) {
    throw new AppError(400, "A nova senha nao pode ser a senha padrao.");
  }
  await prisma.usuario.update({
    where: { uuid: usuario.uuid },
    data: {
      senha: await hashSenha(dados.novaSenha),
      senhaAlterada: true,
      resetSenhaSolicitado: false,
      resetSenhaSolicitadoEm: null,
    },
  });
  res.set("Cache-Control", "no-store");
  res.json({ rgm: usuario.rgm });
}

/** Montado em /usuarios, depois de autenticar. */
export const contaGoogleRouter = Router();
contaGoogleRouter.get("/me/google", asyncHandler(obter));
contaGoogleRouter.put("/me/google", asyncHandler(vincular));
contaGoogleRouter.delete("/me/google", asyncHandler(desvincular));

export const redefinirComGoogle = asyncHandler(redefinirSenha);
