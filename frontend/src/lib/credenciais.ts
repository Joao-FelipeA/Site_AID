/** Ouvinte de `beforeunload`: pede confirmacao antes de recarregar ou fechar a pagina. */
export function segurarSaida(e: BeforeUnloadEvent): void {
  e.preventDefault();
  e.returnValue = "";
}

/** Copia para a area de transferencia; false quando o navegador nao deixa. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Sem permissao ou sem HTTPS: tenta o caminho antigo.
  }
  try {
    const area = document.createElement("textarea");
    area.value = texto;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export interface Credencial {
  nome: string;
  rgm: string;
  senhaTemporaria: string;
}

const GATILHOS_DE_FORMULA = ["=", "+", "-", "@", "\t", "\r"];

function celula(valor: string): string {
  return `"${valor.replace(/"/g, '""')}"`;
}

/** Texto vindo da planilha: neutraliza o que o Excel/Sheets leria como formula. */
function celulaTexto(valor: string): string {
  return celula(GATILHOS_DE_FORMULA.includes(valor.charAt(0)) ? `'${valor}` : valor);
}

/**
 * Baixa as senhas temporarias como CSV. O conteudo so existe na memoria
 * da pagina: nada vai para localStorage, sessionStorage ou cookies.
 */
export function baixarCredenciais(lista: Credencial[]): void {
  const linhas = ["nome,rgm,senha_temporaria"];
  for (const c of lista) linhas.push([celulaTexto(c.nome), celulaTexto(c.rgm), celula(c.senhaTemporaria)].join(","));
  // BOM para o Excel reconhecer os acentos.
  const blob = new Blob(["﻿" + linhas.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "senhas-temporarias.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
