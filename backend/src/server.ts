import { app } from "./app";
import { env } from "./config/env";
import { usandoSupabase } from "./modules/planejamento/armazenamento";

if (!usandoSupabase) {
  console.warn("Aviso: materiais salvos em disco local. Em hospedagem sem disco permanente, configure SUPABASE_URL e SUPABASE_SERVICE_KEY.");
}

app.listen(env.port, () => {
  console.log(`Servidor rodando em http://localhost:${env.port}`);
});
