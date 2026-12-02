import { app } from "./app";
import { env } from "./config/env";
import { limparDecididasAntigas } from "./modules/inscricoes/inscricoes.service";
import { usandoSupabase } from "./modules/planejamento/armazenamento";

if (!usandoSupabase) {
  console.warn("Aviso: materiais salvos em disco local. Em hospedagem sem disco permanente, configure SUPABASE_URL e SUPABASE_SERVICE_KEY.");
}

console.log(`TRUST_PROXY=${env.trustProxy}`);
if (env.trustProxy === 0) {
  console.warn("Aviso: com TRUST_PROXY=0, atras de um proxy todos os usuarios dividem o mesmo IP no limite de tentativas.");
}

app.listen(env.port, () => {
  console.log(`Servidor rodando em http://localhost:${env.port}`);
});

// Retencao: apaga inscricoes decididas ha mais de 90 dias ao iniciar e a cada 24 h
// (alem da limpeza que ja ocorre ao listar e aprovar). Falha so e registrada.
async function limparInscricoesAntigas(): Promise<void> {
  try {
    const apagadas = await limparDecididasAntigas();
    if (apagadas > 0) console.log(`Inscricoes decididas antigas removidas: ${apagadas}`);
  } catch (erro) {
    console.error("Falha na limpeza de inscricoes antigas:", erro);
  }
}
void limparInscricoesAntigas();
setInterval(() => void limparInscricoesAntigas(), 24 * 60 * 60 * 1000).unref();
