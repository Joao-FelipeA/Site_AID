import { baixarArquivo } from "./api";

/**
 * Baixa as planilhas (Excel) para a coordenação. `de` e `ate` (AAAA-MM-DD)
 * limitam as aulas incluídas; sem eles vai tudo.
 */
export function baixarPlanilhasDoSemestre(de?: string, ate?: string): Promise<void> {
  const consulta = new URLSearchParams();
  if (de) consulta.set("de", de);
  if (ate) consulta.set("ate", ate);
  const texto = consulta.toString();
  const hoje = new Date().toISOString().slice(0, 10);
  return baixarArquivo(`/exportacao/semestre.xlsx${texto ? `?${texto}` : ""}`, `aid-semestre-${hoje}.xlsx`, true);
}
