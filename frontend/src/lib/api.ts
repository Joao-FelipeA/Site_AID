import type { CodigoChamada, Usuario, Visitante } from "./types";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000";

const TOKEN_KEY = "aid_token";
const USUARIO_KEY = "aid_usuario";
const TOKEN_VISITANTE_KEY = "aid_visitante_token";
const VISITANTE_KEY = "aid_visitante";

/** Avisa a tela quando a API derruba a sessao do visitante (sem recarregar a pagina). */
export const EVENTO_VISITANTE_SAIU = "aid:visitante-saiu";
export const CHAVES_DE_SESSAO = [TOKEN_KEY, USUARIO_KEY, TOKEN_VISITANTE_KEY, VISITANTE_KEY];

/**
 * Visitante conectado NESTA aba (uuid). O armazenamento e comum a todas as abas;
 * isto impede que uma aba desatualizada envie o token de outra identidade.
 */
let visitanteDaAba: string | null = null;

export function assumirVisitante(uuid: string | null): void {
  visitanteDaAba = uuid;
}

export class ApiError extends Error {
  status: number;
  detalhes?: unknown;
  /** Corpo inteiro da resposta, para rotas que mandam campos alem de `erro`. */
  corpo?: unknown;

  constructor(status: number, message: string, detalhes?: unknown, corpo?: unknown) {
    super(message);
    this.status = status;
    this.detalhes = detalhes;
    this.corpo = corpo;
  }
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getUsuarioArmazenado(): Usuario | null {
  const bruto = localStorage.getItem(USUARIO_KEY);
  return bruto ? (JSON.parse(bruto) as Usuario) : null;
}

export function setSessao(token: string, usuario: Usuario): void {
  // Aluno e visitante nunca ficam ativos ao mesmo tempo.
  limparSessaoVisitante();
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USUARIO_KEY, JSON.stringify(usuario));
}

export function limparSessao(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USUARIO_KEY);
}

export function getTokenVisitante(): string | null {
  try {
    return localStorage.getItem(TOKEN_VISITANTE_KEY);
  } catch {
    return null;
  }
}

export function getVisitanteArmazenado(): Visitante | null {
  try {
    const v = JSON.parse(localStorage.getItem(VISITANTE_KEY) ?? "null") as Partial<Visitante> | null;
    return typeof v?.uuid === "string" && typeof v.nome === "string" ? { uuid: v.uuid, nome: v.nome } : null;
  } catch {
    return null;
  }
}

/** Lanca erro se o navegador nao deixar guardar: sem token guardado nao ha sessao. */
export function setSessaoVisitante(token: string, visitante: Visitante): void {
  try {
    localStorage.setItem(TOKEN_VISITANTE_KEY, token);
    localStorage.setItem(VISITANTE_KEY, JSON.stringify({ uuid: visitante.uuid, nome: visitante.nome }));
  } catch (erro) {
    limparSessaoVisitante(); // Nada de sessao pela metade.
    throw erro;
  }
  limparSessao();
  assumirVisitante(visitante.uuid);
}

export function limparSessaoVisitante(): void {
  assumirVisitante(null);
  try {
    localStorage.removeItem(TOKEN_VISITANTE_KEY);
    localStorage.removeItem(VISITANTE_KEY);
  } catch {
    // Sem armazenamento nao ha sessao guardada para apagar.
  }
}

/** A sessao do visitante acabou sem a pessoa pedir (venceu ou foi recusada). */
export function encerrarSessaoVisitante(): void {
  limparSessaoVisitante();
  window.dispatchEvent(new Event(EVENTO_VISITANTE_SAIU));
}

/**
 * Qual token vai em cada rota. Aba de visitante: so o token do mesmo visitante,
 * em /visitante/* e /forum/*, e nunca o de aluno. As demais: so o de aluno.
 */
function tokenPara(caminho: string): { token: string | null; deVisitante: boolean } {
  const rotaDoVisitante = caminho.startsWith("/visitante/");
  if (!visitanteDaAba) return { token: rotaDoVisitante ? null : getToken(), deVisitante: false };
  const mesmo = getVisitanteArmazenado()?.uuid === visitanteDaAba;
  const usa = mesmo && (rotaDoVisitante || caminho.startsWith("/forum/"));
  return { token: usa ? getTokenVisitante() : null, deVisitante: true };
}

/** Mesmo texto de backend/src/middlewares/auth.ts. */
const ERRO_TROCA_DE_SENHA = "Troque a senha padrao antes de continuar.";

/** Recarrega em `pagina`, guardando a tela atual pra voltar depois. Nao faz nada se ja estiver la. */
function redirecionarPara(pagina: "/login" | "/trocar-senha"): void {
  const { pathname, search } = window.location;
  // Nunca usa a tela de login como destino de volta (/trocar-senha?redirect=/login).
  if (pathname === pagina || pathname === "/login") return;
  window.location.assign(`${pagina}?redirect=${encodeURIComponent(pathname + search)}`);
}

export async function apiFetch<T>(caminho: string, opcoes: RequestInit = {}): Promise<T> {
  const extras = (opcoes.headers as Record<string, string>) ?? {};
  // Com Authorization explicito, a sessao guardada nao entra: nem no envio, nem no tratamento de 401/403.
  const { token, deVisitante } = extras.Authorization ? { token: null, deVisitante: false } : tokenPara(caminho);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extras,
  };

  const resposta = await fetch(`${API_BASE_URL}${caminho}`, { ...opcoes, headers });

  if (resposta.status === 204) {
    return undefined as T;
  }

  const corpo = await resposta.json().catch(() => null);

  // Sessao de visitante vencida ou conta apagada: encerra so ela, sem ir pro
  // login (que e de aluno). Resposta atrasada de outra sessao nao conta.
  if (resposta.status === 401 && deVisitante && token && getTokenVisitante() === token) {
    encerrarSessaoVisitante();
  }

  // Sessao expirada ou conta removida: volta pro login. (No login e na troca
  // de senha o 401 significa senha errada e e tratado pela tela.)
  // So vale se a sessao guardada ainda e a desta requisicao: uma resposta
  // atrasada de uma sessao anterior nao pode apagar um login recente.
  if (
    resposta.status === 401 &&
    !deVisitante &&
    token &&
    getToken() === token &&
    !caminho.startsWith("/auth/") &&
    caminho !== "/usuarios/me/senha"
  ) {
    limparSessao();
    redirecionarPara("/login");
  }

  // Um admin redefiniu a senha com a sessao aberta: o usuario guardado ainda
  // diz que ela foi trocada, entao atualiza e manda trocar.
  if (resposta.status === 403 && token && getToken() === token && corpo?.erro === ERRO_TROCA_DE_SENHA) {
    // Mesma regra do 401: se houve login ou logout no meio, esta resposta ja nao vale.
    const usuario = getUsuarioArmazenado();
    if (usuario) setSessao(token, { ...usuario, senhaAlterada: false });
    redirecionarPara("/trocar-senha");
  }

  if (!resposta.ok) {
    const mensagem = corpo?.erro ?? `Erro ${resposta.status}`;
    throw new ApiError(resposta.status, mensagem, corpo?.detalhes, corpo);
  }

  return corpo as T;
}

/** Imagem pública (só de notícia publicada): serve direto num <img>, sem token. */
export function urlImagemNoticia(id: number): string {
  return `${API_BASE_URL}/noticias/${id}/imagem`;
}

export function urlFotoAntesDepois(id: number, lado: "antes" | "depois"): string {
  return `${API_BASE_URL}/antes-depois/${id}/${lado}`;
}

export function enviarFotoAntesDepois(arquivo: File): Promise<{ chave: string }> {
  return apiFetch<{ chave: string }>("/antes-depois/imagens", {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: arquivo,
  });
}

export interface ArquivoEnviado {
  chave: string;
  nome: string;
  tamanho: number;
}

/** Envia o arquivo cru (nunca como JSON, mesmo que seja um .json). */
export function enviarArquivo(arquivo: File): Promise<ArquivoEnviado> {
  return apiFetch<ArquivoEnviado>("/planejamento/arquivos", {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", "X-Filename": encodeURIComponent(arquivo.name) },
    body: arquivo,
  });
}

export function enviarImagemNoticia(arquivo: File): Promise<{ chave: string }> {
  return apiFetch<{ chave: string }>("/admin-noticias/imagens", {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: arquivo,
  });
}

/** Envia a planilha .xlsx crua da selecao de turma. */
export function enviarPlanilhaTurma<T>(etapa: "candidatos" | "reuniao", arquivo: File): Promise<T> {
  return apiFetch<T>(`/admin-turma/${etapa}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: arquivo,
  });
}

/** Baixa (ou abre numa aba) um arquivo protegido: link comum nao levaria o token. */
export async function baixarArquivo(caminho: string, nome: string, baixar: boolean): Promise<void> {
  // A aba precisa abrir ainda no clique, senao o navegador bloqueia como pop-up.
  const aba = baixar ? null : window.open("", "_blank");
  const sufixo = baixar ? (caminho.includes("?") ? "&" : "?") + "baixar=1" : "";
  const resposta = await fetch(API_BASE_URL + caminho + sufixo, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!resposta.ok) {
    aba?.close();
    const corpo = await resposta.json().catch(() => null);
    throw new ApiError(resposta.status, corpo?.erro ?? `Erro ${resposta.status}`);
  }
  const url = URL.createObjectURL(await resposta.blob());
  if (aba) {
    aba.location.href = url;
  } else {
    const link = document.createElement("a");
    link.href = url;
    link.download = nome;
    link.click();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Foto do usuario logado. `versao` entra na URL so para o cache do navegador:
 * use `${uuid}:${dtaAtualizacao}`, unico por usuario e por versao da foto.
 * Devolve null quando nao ha foto.
 */
export async function buscarFoto(tamanho: "mini" | "perfil", versao: string): Promise<Blob | null> {
  const resposta = await fetch(
    `${API_BASE_URL}/usuarios/me/foto?tamanho=${tamanho}&v=${encodeURIComponent(versao)}`,
    { headers: { Authorization: `Bearer ${getToken()}` } },
  );
  if (resposta.status === 404) return null;
  if (!resposta.ok) {
    const corpo = await resposta.json().catch(() => null);
    throw new ApiError(resposta.status, corpo?.erro ?? `Erro ${resposta.status}`);
  }
  return resposta.blob();
}

/** Miniatura de um autor do forum (null se a conta nao tem foto, foi arquivada ou excluida). */
export async function buscarFotoAutor(autorUuid: string): Promise<Blob | null> {
  const caminho = `/forum/autores/${encodeURIComponent(autorUuid)}/foto?tamanho=mini`;
  const { token } = tokenPara(caminho);
  const resposta = await fetch(API_BASE_URL + caminho, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (resposta.status === 404) return null;
  if (!resposta.ok) {
    const corpo = await resposta.json().catch(() => null);
    throw new ApiError(resposta.status, corpo?.erro ?? `Erro ${resposta.status}`);
  }
  return resposta.blob();
}

/** Miniatura de qualquer conta, so para administradores (null se nao ha foto). */
export async function buscarFotoDeUsuario(uuid: string, versao: string): Promise<Blob | null> {
  const resposta = await fetch(
    `${API_BASE_URL}/usuarios/${encodeURIComponent(uuid)}/foto?tamanho=mini&v=${encodeURIComponent(versao)}`,
    { headers: { Authorization: `Bearer ${getToken()}` } },
  );
  if (resposta.status === 404) return null;
  if (!resposta.ok) {
    const corpo = await resposta.json().catch(() => null);
    throw new ApiError(resposta.status, corpo?.erro ?? `Erro ${resposta.status}`);
  }
  return resposta.blob();
}

/** Anexa uma foto a doacao recem registrada, com o passe devolvido no registro. */
export async function enviarFotoDeDoacao(doacaoUuid: string, passe: string, arquivo: Blob): Promise<void> {
  await apiFetch<unknown>(`/doacoes/${doacaoUuid}/fotos`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream", "X-Passe-De-Fotos": passe },
    body: arquivo,
  });
}

/** Foto de uma doacao, so para administradores (null se ja foi apagada). */
export async function buscarFotoDeDoacao(doacaoUuid: string, fotoUuid: string): Promise<Blob | null> {
  const resposta = await fetch(`${API_BASE_URL}/doacoes/${doacaoUuid}/fotos/${fotoUuid}`, {
    headers: { Authorization: `Bearer ${getToken()}` },
  });
  return resposta.ok ? resposta.blob() : null;
}

/** Envia a foto crua (nunca como JSON). */
export async function enviarFoto(arquivo: File): Promise<void> {
  await apiFetch<{ temFoto: boolean }>("/usuarios/me/foto", {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: arquivo,
  });
}

export async function removerFoto(): Promise<void> {
  await apiFetch<void>("/usuarios/me/foto", { method: "DELETE" });
}

export function atualizarPerfil(dados: {
  telefone?: string;
  email?: string;
  curso?: string;
  periodo?: string;
  nomeExibicao?: string;
}): Promise<Usuario> {
  return apiFetch<Usuario>("/usuarios/me", { method: "PUT", body: JSON.stringify(dados) });
}

export const api = {
  get: <T>(caminho: string) => apiFetch<T>(caminho, { method: "GET" }),
  post: <T>(caminho: string, body?: unknown) =>
    apiFetch<T>(caminho, { method: "POST", body: JSON.stringify(body ?? {}) }),
  put: <T>(caminho: string, body?: unknown) =>
    apiFetch<T>(caminho, { method: "PUT", body: JSON.stringify(body ?? {}) }),
  delete: <T>(caminho: string) => apiFetch<T>(caminho, { method: "DELETE" }),
};

export type TipoChamada = "aula" | "robotica" | "imersao";

function caminhoChamada(tipo: TipoChamada, uuid: string): string {
  // A imersao tem uma selecao por vez, entao o caminho nao leva o id.
  if (tipo === "imersao") return "/admin-turma/checkin";
  return `${tipo === "robotica" ? "/aulas-robotica" : "/aulas"}/${uuid}/chamada`;
}

export function abrirChamada(tipo: TipoChamada, uuid: string): Promise<unknown> {
  return api.post(`${caminhoChamada(tipo, uuid)}/abrir`);
}

export function fecharChamada(tipo: TipoChamada, uuid: string): Promise<unknown> {
  return api.post(`${caminhoChamada(tipo, uuid)}/${tipo === "imersao" ? "encerrar" : "fechar"}`);
}

export function buscarCodigoChamada(tipo: TipoChamada, uuid: string): Promise<CodigoChamada> {
  return api.get<CodigoChamada>(`${caminhoChamada(tipo, uuid)}/codigo`);
}
