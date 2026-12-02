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
