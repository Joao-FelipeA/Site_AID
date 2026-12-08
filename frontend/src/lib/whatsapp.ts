/** So os digitos do telefone, com o DDI 55 quando faltar. Null se nao der pra ligar. */
function numeroInternacional(telefone: string): string | null {
  // O zero de tronco (083 98655-9853) nao existe no numero internacional.
  const digitos = telefone.replace(/\D/g, "").replace(/^0+/, "");
  if (digitos.length < 10) return null;
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  return digitos;
}

/** Link do WhatsApp com a mensagem pronta; null quando o telefone tem menos de 10 digitos. */
export function linkWhatsApp(telefone: string, mensagem: string): string | null {
  const numero = numeroInternacional(telefone);
  if (!numero) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensagem)}`;
}

// Um endereco so: nada que acrescente destinatario, cabecalho ou parametro ao mailto.
const EMAIL_SIMPLES = /^[^\s@?,;&<>()[\]"\\:/#%=]+@[^\s@?,;&<>()[\]"\\:/#%=]+\.[^\s@?,;&<>()[\]"\\:/#%=]+$/;

/** Link mailto com assunto e texto prontos; null quando o endereco nao e um e-mail simples. */
export function linkEmail(email: string, assunto: string, corpo: string): string | null {
  if (!EMAIL_SIMPLES.test(email)) return null;
  // Quebra de linha em mailto e CRLF.
  const texto = corpo.replace(/\r?\n/g, "\r\n");
  return `mailto:${email}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto)}`;
}

export const ASSUNTO_DA_TURMA = "Projeto AID: seu acesso";

export interface DadosDaTurma {
  nome: string;
  rgm: string;
  tipo: "criada" | "reativada" | "atualizada";
  /** Rotulos prontos, como aparecem para a pessoa; null quando nao ha. */
  dia: string | null;
  robotica: string | null;
  senhaTemporaria?: string;
}

export function mensagemDaTurma(p: DadosDaTurma, urlDoSite: string): string {
  const primeiroNome = p.nome.trim().split(/\s+/)[0] || p.nome;
  const linhas = [`Olá, ${primeiroNome}! Você está na turma do Projeto AID.`];
  if (p.dia) linhas.push(`Dia de aula: ${p.dia}`);
  if (p.robotica) linhas.push(`Robótica: sexta-feira, ${p.robotica}`);
  if (p.tipo === "criada") {
    linhas.push(`Seu RGM: ${p.rgm}`, `Senha temporária: ${p.senhaTemporaria ?? ""}`);
  } else if (p.tipo === "reativada") {
    linhas.push(`Sua conta foi reativada: entre com o seu RGM (${p.rgm}) e a mesma senha de antes.`);
  } else {
    linhas.push(`Sua conta continua a mesma: entre com o seu RGM (${p.rgm}) e a senha que você já usa.`);
  }
  linhas.push(`Endereço do site: ${urlDoSite}`);
  if (p.tipo === "criada") linhas.push("Troque a senha no primeiro acesso.");
  return linhas.join("\n");
}

export interface DadosBoasVindas {
  nome: string;
  rgm: string;
  tipo: "criada" | "reativada";
  senhaTemporaria?: string;
}

export function mensagemDeBoasVindas(p: DadosBoasVindas, urlDoSite: string): string {
  const primeiroNome = p.nome.trim().split(/\s+/)[0] || p.nome;
  if (p.tipo === "reativada") {
    return [
      `Olá, ${primeiroNome}! Sua inscrição no Projeto AID foi aprovada.`,
      `Sua conta foi reativada: entre com o seu RGM (${p.rgm}) e a mesma senha de antes.`,
      `Endereço do site: ${urlDoSite}`,
    ].join("\n");
  }
  return [
    `Olá, ${primeiroNome}! Sua inscrição no Projeto AID foi aprovada.`,
    `Seu RGM: ${p.rgm}`,
    `Senha temporária: ${p.senhaTemporaria ?? ""}`,
    `Endereço do site: ${urlDoSite}`,
    "Troque a senha no primeiro acesso.",
  ].join("\n");
}
