import { useEffect, useState } from "react";
import { Banner } from "./Banner";
import { BotaoCredencialGoogle } from "./BotaoCredencialGoogle";
import { CAMPO } from "./ForumPecas";
import { api, ApiError } from "../lib/api";
import { acentuar } from "../lib/erros";
import { GOOGLE_CLIENT_ID } from "../lib/google";

const mensagemDe = (e: unknown, padrao: string) => (e instanceof ApiError ? acentuar(e.message) : padrao);

/** Secao "Meu perfil": vincular a conta Google que podera redefinir a senha. */
export function RecuperacaoGoogle() {
  const [email, setEmail] = useState<string | null | undefined>(undefined);
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    api
      .get<{ email: string | null }>("/usuarios/me/google")
      .then((r) => setEmail(r.email))
      .catch((e) => setErro(mensagemDe(e, "Falha ao consultar a conta Google.")));
  }, []);

  if (!GOOGLE_CLIENT_ID) return null;

  async function vincular(credential: string) {
    setErro(null);
    setOk(null);
    if (!senha) return setErro("Digite sua senha atual e depois clique no botão do Google.");
    try {
      const r = await api.put<{ email: string }>("/usuarios/me/google", { credential, senhaAtual: senha });
      setEmail(r.email);
      setSenha("");
      setOk("Conta Google vinculada. Se esquecer a senha, use ela na tela de entrada.");
    } catch (e) {
      setErro(mensagemDe(e, "Falha ao vincular a conta Google."));
    }
  }

  async function desvincular() {
    setErro(null);
    setOk(null);
    try {
      await api.delete("/usuarios/me/google");
      setEmail(null);
      setOk("Conta Google desvinculada.");
    } catch (e) {
      setErro(mensagemDe(e, "Falha ao desvincular."));
    }
  }

  return (
    <section aria-labelledby="titulo-recuperacao" className="cartao p-5 flex flex-col gap-3">
      <h2 id="titulo-recuperacao" className="font-sub text-lg text-ice">Recuperar a senha</h2>
      <p className="text-sm text-gray-400">
        Vincule sua conta Google para criar uma senha nova sozinho, sem precisar de um administrador.
      </p>
      {email === null && (
        <>
          <label className="text-sm text-gray-300">
            Sua senha atual
            <input type="password" autoComplete="current-password" value={senha} maxLength={128}
              onChange={(e) => setSenha(e.target.value)} className={CAMPO} />
          </label>
          <BotaoCredencialGoogle onCredencial={vincular} />
        </>
      )}
      {email && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="break-all text-ice">Vinculada: {email}</p>
          <button type="button" onClick={desvincular}
            className="btn-outline-cyan rounded-md px-4 py-2 text-sm font-semibold text-ice">
            Desvincular
          </button>
        </div>
      )}
      <Banner texto={erro} tipo="erro" />
      <Banner texto={ok} tipo="sucesso" />
    </section>
  );
}
