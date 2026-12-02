import { ApiError } from "./api";
import { acentuar } from "./erros";

export const LIMITE_TITULO = 150;
export const LIMITE_TEXTO = 5000;

export const AVISO_ARQUIVADA = "Sua conta está arquivada: você pode ler, mas não escrever.";

export const REGRAS_DO_FORUM: string[] = [
  "Respeite as outras pessoas: nada de ofensas, ameaças ou deboche.",
  "Fique no assunto do Projeto AID e das aulas.",
  "Não publique dados pessoais seus ou de outras pessoas (telefone, e-mail, endereço, documentos).",
  "A moderação pode ocultar mensagens e bloquear quem não seguir estas regras.",
];

export function mensagemDoErro(e: unknown, padrao: string): string {
  return e instanceof ApiError ? acentuar(e.message) : padrao;
}

/** Aceite das regras guardado por usuario; falha de armazenamento nunca quebra a tela. */
const chaveRegras = (uuid: string) => `aid_forum_regras:${uuid}`;

export function regrasAceitas(uuid: string): boolean {
  try {
    return localStorage.getItem(chaveRegras(uuid)) === "1";
  } catch {
    return false;
  }
}

export function aceitarRegras(uuid: string): void {
  try {
    localStorage.setItem(chaveRegras(uuid), "1");
  } catch {
    // Sem armazenamento: as regras voltam a aparecer na proxima visita.
  }
}

/** "agora", "ha 5 min", "ha 3 h", "ha 2 dias"; depois de uma semana, a data. */
export function atividadeRelativa(iso: string): string {
  const data = new Date(iso);
  const seg = Math.round((Date.now() - data.getTime()) / 1000);
  if (Number.isNaN(seg)) return "";
  if (seg < 60) return "agora";
  if (seg < 3600) return `há ${Math.floor(seg / 60)} min`;
  if (seg < 86400) return `há ${Math.floor(seg / 3600)} h`;
  if (seg < 7 * 86400) {
    const dias = Math.floor(seg / 86400);
    return `há ${dias} ${dias === 1 ? "dia" : "dias"}`;
  }
  return data.toLocaleDateString("pt-BR");
}

export function dataHora(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
