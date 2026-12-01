import { app } from "./app";
import { env } from "./config/env";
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
