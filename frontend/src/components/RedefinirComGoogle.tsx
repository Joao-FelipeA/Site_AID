import { useState, type FormEvent } from "react";
import { Banner } from "./Banner";
import { BotaoCredencialGoogle } from "./BotaoCredencialGoogle";
import { BOTAO_CIANO, CAMPO } from "./ForumPecas";
import { api, ApiError } from "../lib/api";
import { acentuar, errosPorCampo } from "../lib/erros";

/** "Esqueci minha senha": quem vinculou o Google cria a senha nova aqui mesmo. */
export function RedefinirComGoogle({ onPronto }: { onPronto: (rgm: string) => void }) {
  const [credential, setCredential] = useState<string | null>(null);
  const [senha, setSenha] = useState("");
  const [repetida, setRepetida] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setErro(null);
    if (senha !== repetida) return setErro("As duas senhas estão diferentes.");
    setEnviando(true);
    try {
      const r = await api.post<{ rgm: string }>("/auth/redefinir-com-google", { credential, novaSenha: senha });
      setCredential(null);
      setSenha("");
      setRepetida("");
      onPronto(r.rgm);
    } catch (e) {
      const campo = errosPorCampo(e).novaSenha;
      setErro(campo ?? (e instanceof ApiError ? acentuar(e.message) : "Falha ao redefinir a senha."));
      // Conta sem vinculo ou credencial vencida: volta ao botao para escolher outra conta.
      if (e instanceof ApiError && !campo && e.status === 404) setCredential(null);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-gray-300 text-[0.8rem]">Vinculou sua conta Google em Meu perfil? Crie a senha nova agora:</p>
      {!credential ? (
        <BotaoCredencialGoogle
          onCredencial={(c) => {
            setErro(null);
            setCredential(c);
          }}
        />
      ) : (
        <form onSubmit={salvar} className="flex flex-col gap-2">
          <label className="text-sm text-gray-300">
            Senha nova (8 caracteres ou mais)
            <input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={senha}
              onChange={(e) => setSenha(e.target.value)} className={CAMPO} />
          </label>
          <label className="text-sm text-gray-300">
            Repita a senha nova
            <input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={repetida}
              onChange={(e) => setRepetida(e.target.value)} className={CAMPO} />
          </label>
          <button type="submit" disabled={enviando} className={BOTAO_CIANO}>
            {enviando ? "Salvando..." : "Salvar senha nova"}
          </button>
        </form>
      )}
      <Banner texto={erro} tipo="erro" />
    </div>
  );
}
