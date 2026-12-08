import "dotenv/config";
import { createHmac } from "node:crypto";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Variavel de ambiente obrigatoria ausente: ${name}`);
  }
  return value;
}

/** Exige http(s)://: sem esquema o `new URL` aceita "localhost:5500" e a origem vira "null". */
function origemValida(entrada: string): string {
  let url: URL;
  try {
    url = new URL(entrada);
  } catch {
    throw new Error(`FRONTEND_URL/CORS_ORIGINS invalido: "${entrada}". Use o endereco completo, ex.: https://meusite.com`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`FRONTEND_URL/CORS_ORIGINS invalido: "${entrada}". Comece com http:// ou https://`);
  }
  return url.origin;
}

function lerTrustProxy(valor: string | undefined): number {
  const texto = (valor ?? "0").trim() || "0";
  if (!/^\d+$/.test(texto)) {
    throw new Error(`TRUST_PROXY invalido: "${valor}". Use um numero inteiro, 0 ou maior (ex.: 1).`);
  }
  return Number(texto);
}

function lerLimiteDeFaltas(valor: string | undefined): number {
  if (valor === undefined || valor.trim() === "") return 3;
  if (!/^\d+$/.test(valor.trim()) || Number(valor) < 1) {
    throw new Error(`FALTAS_LIMITE invalido: "${valor}". Use um numero inteiro maior que zero.`);
  }
  return Number(valor);
}

/** Segredo dos codigos rotativos de presenca: PRESENCA_SECRET, ou derivado do JWT_SECRET (nunca igual a ele). */
export function derivarSegredoPresenca(jwtSecret: string, explicito?: string): string {
  const valor = explicito?.trim();
  if (valor) {
    if (valor.length < 32) {
      throw new Error("PRESENCA_SECRET invalido: use pelo menos 32 caracteres (o codigo aparece no projetor e um segredo curto pode ser descoberto por tentativa).");
    }
    if (valor === jwtSecret.trim() || valor === jwtSecret) {
      throw new Error("PRESENCA_SECRET invalido: nao pode ser igual ao JWT_SECRET. Use um valor diferente ou deixe vazio para derivar.");
    }
    return valor;
  }
  return createHmac("sha256", jwtSecret).update("presenca-qr").digest("hex");
}

const frontendUrl = (process.env.FRONTEND_URL ?? "http://localhost:5500").replace(/\/$/, "");

export const env = {
  /** Origens que podem chamar a API pelo navegador: o frontend e as extras de CORS_ORIGINS (separadas por virgula). */
  origensPermitidas: [frontendUrl, ...(process.env.CORS_ORIGINS ?? "").split(",")]
    .map((o) => o.trim())
    .filter(Boolean)
    .map(origemValida),
  /** Quantos proxies existem na frente da API (hospedagens costumam ter 1). Afeta o limite por IP. */
  trustProxy: lerTrustProxy(process.env.TRUST_PROXY),
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),
  /** Nao enviar nem registrar em log. */
  presencaSegredo: derivarSegredoPresenca(required("JWT_SECRET"), process.env.PRESENCA_SECRET),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "8h",
  /** ID do cliente OAuth do Google (login de visitantes). Vazio/ausente = login com Google desligado (503). */
  googleClientId: (process.env.GOOGLE_CLIENT_ID ?? "").trim(),
  /** URL onde o frontend estatico e servido; usada para montar o link do QR code de presenca. */
  frontendUrl,
  capacidadeMaximaPorDia: Number(process.env.CAPACIDADE_MAXIMA_POR_DIA ?? 15),
  /** Faltas permitidas por aluno; o aviso aparece ao chegar perto e ao chegar nele. */
  limiteFaltas: lerLimiteDeFaltas(process.env.FALTAS_LIMITE),
  /** Vagas da turma de robotica (sexta, 15h). */
  capacidadeMaximaRobotica: Number(process.env.CAPACIDADE_MAXIMA_ROBOTICA || 8),
  /** Pasta dos materiais quando o Supabase Storage nao esta configurado. */
  pastaUploads: process.env.UPLOAD_DIR || "uploads",
  limiteUploadMb: Number(process.env.MAX_UPLOAD_MB ?? 50),
  supabase: {
    url: (process.env.SUPABASE_URL ?? "").replace(/\/$/, ""),
    chaveServico: process.env.SUPABASE_SERVICE_KEY ?? "",
    bucket: process.env.SUPABASE_BUCKET || "materiais",
  },
  google: {
    clientEmail: process.env.GOOGLE_CLIENT_EMAIL ?? "",
    privateKey: (process.env.GOOGLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n"),
    planilhaDoacoesId: process.env.GOOGLE_SHEET_DOACOES_ID ?? "",
    planilhaFrequenciaId: process.env.GOOGLE_SHEET_FREQUENCIA_ID ?? "",
  },
};
