import { useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import Avatar from "../components/Avatar";
import { Banner } from "../components/Banner";
import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { Icone } from "../components/Icone";
import { Layout } from "../components/Layout";
import { Modal } from "../components/Modal";
import { api, ApiError, atualizarPerfil, enviarFoto, removerFoto } from "../lib/api";
import { useAuth } from "../lib/auth";
import type { Usuario } from "../lib/types";

const LIMITE_BYTES = 5 * 1024 * 1024;
/** Primeira mensagem de cada campo em `detalhes.fieldErrors`; sem ela, so a mensagem geral. */
function mensagemDeErro(e: unknown, padrao: string): string {
  if (!(e instanceof ApiError)) return padrao;
  const campos = (e.detalhes as { fieldErrors?: Record<string, string[] | undefined> } | undefined)?.fieldErrors;
  const mensagens = Object.values(campos ?? {}).flatMap((m) => (m?.[0] ? [m[0]] : []));
  return mensagens.length ? mensagens.join(" ") : e.message;
}

const CLASSE_CAMPO =
  "w-full rounded-md input-glow-border bg-sunken px-3 py-2.5 text-base text-ice focus:outline-none";

export function Perfil() {
  const { usuario, atualizarUsuario } = useAuth();
  const seletor = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erroFoto, setErroFoto] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);

  const [telefone, setTelefone] = useState(usuario?.telefone ?? "");
  const [email, setEmail] = useState(usuario?.email ?? "");
  const [curso, setCurso] = useState(usuario?.curso ?? "");
  const [periodo, setPeriodo] = useState(usuario?.periodo ?? "");
  const [salvando, setSalvando] = useState(false);
  const [erroDados, setErroDados] = useState<string | null>(null);
  const [okDados, setOkDados] = useState<string | null>(null);

  if (!usuario) return null;

  const mudou =
    telefone !== (usuario.telefone ?? "") ||
    email !== (usuario.email ?? "") ||
    curso !== (usuario.curso ?? "") ||
    periodo !== (usuario.periodo ?? "");

  /** Envio e remocao nao devolvem o usuario: busca de novo para temFoto/dtaAtualizacao mudarem. */
  async function recarregarUsuario() {
    atualizarUsuario(await api.get<Usuario>("/usuarios/me"));
  }

  async function escolherArquivo(arquivo: File | undefined) {
    if (seletor.current) seletor.current.value = "";
    if (!arquivo) return;
    setErroFoto(null);
    if (arquivo.size > LIMITE_BYTES) {
      setErroFoto("A imagem passa de 5 MB. Escolha uma menor.");
      return;
    }
    setOcupado(true);
    try {
      await enviarFoto(arquivo);
    } catch (e) {
      setErroFoto(e instanceof ApiError ? e.message : "Falha ao enviar a foto.");
      setOcupado(false);
      return;
    }
    try {
      await recarregarUsuario();
    } catch {
      setErroFoto("Foto enviada, mas não foi possível atualizar a tela. Recarregue a página.");
    } finally {
      setOcupado(false);
    }
  }

  async function remover() {
    setConfirmando(false);
    setErroFoto(null);
    setOcupado(true);
    try {
      await removerFoto();
    } catch (e) {
      setErroFoto(e instanceof ApiError ? e.message : "Falha ao remover a foto.");
      setOcupado(false);
      return;
    }
    try {
      await recarregarUsuario();
    } catch {
      setErroFoto("Foto removida, mas não foi possível atualizar a tela. Recarregue a página.");
    } finally {
      setOcupado(false);
    }
  }

  const editar = (definir: (v: string) => void) => (v: string) => {
    definir(v);
    setOkDados(null);
  };

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setErroDados(null);
    setOkDados(null);
    setSalvando(true);
    try {
      const novo = await atualizarPerfil({ telefone, email, curso, periodo });
      atualizarUsuario(novo);
      setTelefone(novo.telefone ?? "");
      setEmail(novo.email ?? "");
      setCurso(novo.curso ?? "");
      setPeriodo(novo.periodo ?? "");
      setOkDados("Dados salvos.");
    } catch (e) {
      setErroDados(mensagemDeErro(e, "Falha ao salvar os dados."));
    } finally {
      setSalvando(false);
    }
  }

  const botao =
    "btn-outline-cyan rounded-md px-4 py-2 text-sm font-semibold text-ice disabled:opacity-50 disabled:cursor-not-allowed";

  return (
    <Layout largura="max-w-2xl">
      <CabecalhoPagina titulo="Meu perfil" descricao="Sua foto e seus dados de contato." />

      <section className="cartao p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-5">
          <Avatar tamanho="perfil" />
          <div className="flex flex-col gap-2 min-w-0">
            {!usuario.temFoto && <p className="text-gray-300">Você ainda não tem foto.</p>}
            <div className="flex flex-wrap gap-2">
              <input
                ref={seletor}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                hidden
                aria-label="Escolher foto"
                onChange={(e) => escolherArquivo(e.target.files?.[0])}
              />
              <button type="button" disabled={ocupado} onClick={() => seletor.current?.click()} className={botao}>
                {ocupado ? "Enviando…" : usuario.temFoto ? "Trocar foto" : "Adicionar foto"}
              </button>
              {usuario.temFoto && (
                <button type="button" disabled={ocupado} onClick={() => setConfirmando(true)} className={botao}>
                  Remover foto
                </button>
              )}
            </div>
            <p className="flex items-center gap-1.5 text-sm text-gray-400">
              <Icone nome="lock" className="text-[16px]" />
              Só você vê esta foto (por enquanto).
            </p>
          </div>
        </div>
        <Banner texto={erroFoto} tipo="erro" />
      </section>

      <form onSubmit={salvar} className="cartao p-5 flex flex-col gap-4">
        <div>
          <p className="text-xs text-gray-400">Nome</p>
          <p className="text-ice break-words">{usuario.nome}</p>
        </div>
        <div>
          <p className="text-xs text-gray-400">RGM</p>
          <p className="text-ice">{usuario.rgm}</p>
        </div>

        <Campo id="perfil-telefone" rotulo="Telefone" valor={telefone} onChange={editar(setTelefone)} tipo="tel" />
        <Campo id="perfil-email" rotulo="E-mail" valor={email} onChange={editar(setEmail)} tipo="email" />
        <Campo id="perfil-curso" rotulo="Curso" valor={curso} onChange={editar(setCurso)} />
        <Campo id="perfil-periodo" rotulo="Período" valor={periodo} onChange={editar(setPeriodo)} />

        <Banner texto={erroDados} tipo="erro" />
        <Banner texto={okDados} tipo="sucesso" />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="submit" disabled={!mudou || salvando} className="btn-neon-fill rounded-md px-6 py-2">
            <span className="font-headline font-bold text-sm">{salvando ? "Salvando…" : "Salvar"}</span>
          </button>
          <Link to="/trocar-senha" className="text-sm text-cyan hover:underline">
            Trocar senha
          </Link>
        </div>
      </form>

      <Modal aberto={confirmando} onFechar={() => setConfirmando(false)} titulo="Remover foto?">
        <p className="text-gray-300 mb-5">Sua foto será apagada e voltará a aparecer só a inicial do seu nome.</p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => setConfirmando(false)} className={botao}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={remover}
            className="rounded-md border border-red-500/40 bg-red-500/15 px-4 py-2 text-sm font-semibold text-red-200 hover:bg-red-500/25"
          >
            Remover
          </button>
        </div>
      </Modal>
    </Layout>
  );
}

function Campo({
  id,
  rotulo,
  valor,
  onChange,
  tipo = "text",
}: {
  id: string;
  rotulo: string;
  valor: string;
  onChange: (valor: string) => void;
  tipo?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-semibold text-gray-300">
        {rotulo}
      </label>
      <input id={id} type={tipo} value={valor} onChange={(e) => onChange(e.target.value)} className={CLASSE_CAMPO} />
    </div>
  );
}
