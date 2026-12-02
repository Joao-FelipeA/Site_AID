export interface Credencial {
  nome: string;
  rgm: string;
  senhaTemporaria: string;
}

function celula(valor: string): string {
  return `"${valor.replace(/"/g, '""')}"`;
}

/**
 * Baixa as senhas temporarias como CSV. O conteudo so existe na memoria
 * da pagina: nada vai para localStorage, sessionStorage ou cookies.
 */
export function baixarCredenciais(lista: Credencial[]): void {
  const linhas = ["nome,rgm,senha_temporaria"];
  for (const c of lista) linhas.push([c.nome, c.rgm, c.senhaTemporaria].map(celula).join(","));
  // BOM para o Excel reconhecer os acentos.
  const blob = new Blob(["\uFEFF" + linhas.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "senhas-temporarias.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
