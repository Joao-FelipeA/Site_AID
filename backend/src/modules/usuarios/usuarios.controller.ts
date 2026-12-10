import { Request, Response } from "express";
import { AppError } from "../../lib/appError";
import {
  alterarSenhaSchema,
  atualizarPerfilSchema,
  atualizarUsuarioSchema,
  criarUsuarioSchema,
  esqueciSenhaSchema,
  fotoPublicaSchema,
  aplicarImportacaoSchema,
  previaImportacaoSchema,
  loginSchema,
  substituirDiaAulaSchema,
  substituirRoboticaSchema,
} from "./usuarios.schema";
import * as usuariosService from "./usuarios.service";
import { criarLimitador } from "../../lib/limitador";
import { calcularFaltas } from "./faltas";
import { sincronizarPlanilhaFrequencia } from "../../services/frequenciaSheetService";

// Por IP + RGM (adivinhacao de uma conta) e por IP (varias contas). O limite
// por IP e folgado porque um laboratorio inteiro pode sair pelo mesmo IP.
const loginPorConta = criarLimitador(5);
const loginPorIp = criarLimitador(100);
const resetPorConta = criarLimitador(5);
const resetPorIp = criarLimitador(40);

export const limitadores = { loginPorConta, loginPorIp, resetPorConta, resetPorIp };

/**
 * Sem await no meio, entao pedidos em paralelo nao furam o limite. Conta
 * bloqueada barra antes (sem gastar vaga do IP); IP bloqueado barra antes de
 * criar ou gastar entrada da conta (nao enche o mapa nem queima as tentativas
 * de quem divide o IP).
 */
function consumirNaOrdem(
  porConta: typeof loginPorConta,
  conta: string,
  porIp: typeof loginPorIp,
  ip: string,
): void {
  porConta.verificar(conta);
  porIp.consumir(ip);
  porConta.consumir(conta);
}

function sanitizar<T extends { senha: string }>(usuario: T) {
  // faltasDesde e interno (so alimenta o calculo de faltas) e fotoChave e o nome
  // do arquivo no armazenamento: nenhum dos dois vai ao cliente.
  const { senha: _senha, faltasDesde: _faltasDesde, fotoChave, ...resto } = usuario as T & {
    faltasDesde?: Date | null;
    fotoChave?: string | null;
  };
  return { ...resto, temFoto: Boolean(fotoChave) };
}

export async function listar(_req: Request, res: Response): Promise<void> {
  const usuarios = await usuariosService.listarUsuarios();
  const faltas = await calcularFaltas(usuarios);
  res.json(usuarios.map((u) => ({ ...sanitizar(u), faltas: faltas.get(u.uuid) })));
}

export async function obterPorId(req: Request, res: Response): Promise<void> {
  const usuario = await usuariosService.obterUsuarioPorId(req.params.uuid);
  const faltas = await calcularFaltas([usuario]);
  res.json({ ...sanitizar(usuario), faltas: faltas.get(usuario.uuid) });
}

export async function obterPerfil(req: Request, res: Response): Promise<void> {
  if (!req.usuario) throw new AppError(401, "Nao autenticado.");
  const usuario = await usuariosService.obterUsuarioPorId(req.usuario.sub);
  const faltas = await calcularFaltas([usuario]);
  res.json({ ...sanitizar(usuario), faltas: faltas.get(usuario.uuid) });
}

export async function atualizarPerfil(req: Request, res: Response): Promise<void> {
  if (!req.usuario) throw new AppError(401, "Nao autenticado.");
  const dados = atualizarPerfilSchema.parse(req.body);
  await usuariosService.atualizarPerfilProprio(req.usuario.sub, dados);
  // Mesmo formato do GET /usuarios/me, para o front trocar o estado pela resposta.
  await obterPerfil(req, res);
}

export async function enviarFoto(req: Request, res: Response): Promise<void> {
  if (!req.usuario) throw new AppError(401, "Nao autenticado.");
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw new AppError(400, "Envie uma imagem PNG, JPG ou WebP.");
  await usuariosService.trocarFoto(req.usuario.sub, req.body);
  res.json({ temFoto: true });
}

/** Cabecalhos so depois de a leitura dar certo: erro nunca fica em cache. */
async function responderFoto(req: Request, res: Response, uuid: string): Promise<void> {
  const tamanho = req.query.tamanho === "mini" ? "mini" : "perfil";
  const conteudo = await usuariosService.lerFoto(uuid, tamanho);
  res.set({ "Content-Type": "image/webp", "Cache-Control": "private, max-age=300" });
  res.vary("Authorization");
  res.end(conteudo);
}

export async function obterFoto(req: Request, res: Response): Promise<void> {
  if (!req.usuario) throw new AppError(401, "Nao autenticado.");
  await responderFoto(req, res, req.usuario.sub);
}

/** uuid da URL nas rotas de foto do admin. O PostgreSQL recusa o caractere nulo (viraria 500). */
function uuidDaFoto(req: Request): string {
  const uuid = String(req.params.uuid);
  if (uuid.length > 60 || uuid.includes("\u0000")) throw new AppError(404, "Foto nao encontrada.");
  return uuid;
}

/** Foto de qualquer conta, para o admin (rota protegida por exigirAdmin). */
export async function obterFotoDeUsuario(req: Request, res: Response): Promise<void> {
  await responderFoto(req, res, uuidDaFoto(req));
}

export async function removerFotoDeUsuario(req: Request, res: Response): Promise<void> {
  await usuariosService.apagarFoto(uuidDaFoto(req));
  res.status(204).send();
}

export async function definirFotoPublica(req: Request, res: Response): Promise<void> {
  if (!req.usuario) throw new AppError(401, "Nao autenticado.");
  const { publica } = fotoPublicaSchema.parse(req.body);
  await usuariosService.definirFotoPublica(req.usuario.sub, publica);
  await obterPerfil(req, res);
}

export async function removerFoto(req: Request, res: Response): Promise<void> {
  if (!req.usuario) throw new AppError(401, "Nao autenticado.");
  await usuariosService.apagarFoto(req.usuario.sub);
  res.status(204).send();
}

export async function criar(req: Request, res: Response): Promise<void> {
  const input = criarUsuarioSchema.parse(req.body);
  const { usuario, senhaTemporaria } = await usuariosService.criarUsuario(input);
  if (senhaTemporaria) res.set("Cache-Control", "no-store");
  res.status(201).json({ ...sanitizar(usuario), ...(senhaTemporaria ? { senhaTemporaria } : {}) });
}

export async function atualizar(req: Request, res: Response): Promise<void> {
  const input = atualizarUsuarioSchema.parse(req.body);
  const usuario = await usuariosService.atualizarUsuario(req.params.uuid, input);
  res.json(sanitizar(usuario));
}

export async function remover(req: Request, res: Response): Promise<void> {
  await usuariosService.deletarUsuario(req.params.uuid);
  res.status(204).send();
}

export async function arquivar(req: Request, res: Response): Promise<void> {
  res.json(sanitizar(await usuariosService.arquivarUsuario(req.params.uuid)));
}

export async function previaEncerrarTurma(_req: Request, res: Response): Promise<void> {
  res.json({ total: await usuariosService.contarAtivosParaEncerrar() });
}

export async function encerrarTurma(req: Request, res: Response): Promise<void> {
  if (req.body?.confirmar !== true) {
    throw new AppError(400, "Confirmacao obrigatoria: envie { confirmar: true }.");
  }
  const arquivados = await usuariosService.encerrarTurma();

  let avisoPlanilha: string | undefined;
  try {
    await sincronizarPlanilhaFrequencia();
  } catch (erro) {
    avisoPlanilha = `Turma encerrada, mas falhou ao sincronizar a planilha de frequencia: ${(erro as Error).message}`;
  }
  res.json({ arquivados, avisoPlanilha });
}

export async function reativar(req: Request, res: Response): Promise<void> {
  res.json(sanitizar(await usuariosService.reativarUsuario(req.params.uuid)));
}

export async function substituirDia(req: Request, res: Response): Promise<void> {
  const { diaPedido1, diaPedido2 } = substituirDiaAulaSchema.parse(req.body);
  const { usuario, resultado } = await usuariosService.substituirDiaAula(req.params.uuid, diaPedido1, diaPedido2);
  res.json({ usuario: sanitizar(usuario), resultado });
}

export async function substituirRobotica(req: Request, res: Response): Promise<void> {
  const { interesse, horarioPedido } = substituirRoboticaSchema.parse(req.body);
  const { usuario, resultado } = await usuariosService.substituirRobotica(
    req.params.uuid,
    interesse,
    horarioPedido ?? null,
  );
  res.json({ usuario: sanitizar(usuario), resultado });
}

export async function login(req: Request, res: Response): Promise<void> {
  const { rgm, senha, confirmacao } = loginSchema.parse(req.body);
  const ip = req.ip ?? "";
  const conta = `${ip}|${rgm}`;
  consumirNaOrdem(loginPorConta, conta, loginPorIp, ip);
  const { token, usuario } = await usuariosService.login(rgm, senha, confirmacao);
  loginPorConta.zerar(conta);
  loginPorIp.devolver(ip);
  res.json({ token, usuario: sanitizar(usuario) });
}

export async function alterarSenha(req: Request, res: Response): Promise<void> {
  if (!req.usuario) throw new AppError(401, "Nao autenticado.");
  const { senhaAtual, novaSenha } = alterarSenhaSchema.parse(req.body);
  const usuario = await usuariosService.alterarSenhaPropria(req.usuario.sub, senhaAtual, novaSenha);
  res.json(sanitizar(usuario));
}

export async function esqueciSenha(req: Request, res: Response): Promise<void> {
  const { rgm } = esqueciSenhaSchema.parse(req.body);
  consumirNaOrdem(resetPorConta, `${req.ip}|${rgm}`, resetPorIp, req.ip ?? "");
  await usuariosService.solicitarResetSenha(rgm);
  res.json({
    mensagem: "Se esse RGM estiver cadastrado, um administrador vai receber sua solicitação de redefinição de senha.",
  });
}

export async function resetarSenha(req: Request, res: Response): Promise<void> {
  const { usuario, senhaTemporaria } = await usuariosService.resetarSenhaParaPadrao(req.params.uuid);
  res.set("Cache-Control", "no-store");
  res.json({ usuario: sanitizar(usuario), senhaTemporaria });
}

export async function previaImportacao(req: Request, res: Response): Promise<void> {
  const { spreadsheetIdOuUrl } = previaImportacaoSchema.parse(req.body);
  res.json(await usuariosService.analisarImportacaoDaPlanilha(spreadsheetIdOuUrl));
}

export async function importar(req: Request, res: Response): Promise<void> {
  const { spreadsheetIdOuUrl, naoArquivar, zerarFrequencia, confirmarArquivar } = aplicarImportacaoSchema.parse(req.body);
  res.json(await usuariosService.aplicarImportacaoDaPlanilha(spreadsheetIdOuUrl, { naoArquivar, zerarFrequencia, confirmarArquivar }));
}
