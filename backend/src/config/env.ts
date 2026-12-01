import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Variavel de ambiente obrigatoria ausente: ${name}`);
  }
  return value;
}

const frontendUrl = (process.env.FRONTEND_URL ?? "http://localhost:5500").replace(/\/$/, "");

export const env = {
  /** Origens que podem chamar a API pelo navegador: o frontend e as extras de CORS_ORIGINS (separadas por virgula). */
  origensPermitidas: [frontendUrl, ...(process.env.CORS_ORIGINS ?? "").split(",")]
    .map((o) => o.trim())
    .filter(Boolean)
    .map((o) => new URL(o).origin),
  /** Quantos proxies existem na frente da API (hospedagens costumam ter 1). Afeta o limite por IP. */
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: required("DATABASE_URL"),
  jwtSecret: required("JWT_SECRET"),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "8h",
  /** URL onde o frontend estatico e servido; usada para montar o link do QR code de presenca. */
  frontendUrl,
  capacidadeMaximaPorDia: Number(process.env.CAPACIDADE_MAXIMA_POR_DIA ?? 15),
  capacidadeMaximaRobotica: Number(process.env.CAPACIDADE_MAXIMA_ROBOTICA ?? process.env.CAPACIDADE_MAXIMA_POR_DIA ?? 15),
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
