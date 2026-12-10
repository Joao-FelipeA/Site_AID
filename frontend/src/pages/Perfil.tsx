import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import Avatar from "../components/Avatar";
import { Banner } from "../components/Banner";
import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { Icone } from "../components/Icone";
import { Layout } from "../components/Layout";
import { Modal } from "../components/Modal";
import { RecuperacaoGoogle } from "../components/RecuperacaoGoogle";
import { api, ApiError, atualizarPerfil, enviarFoto, removerFoto } from "../lib/api";
import { useAuth } from "../lib/auth";
import { acentuar } from "../lib/erros";
import { esquecerFotoDoAutor } from "../lib/fotos";
import type { Usuario } from "../lib/types";

const LIMITE_BYTES = 5 * 1024 * 1024;
/** Primeira mensagem de cada campo em `detalhes.fieldErrors`; sem ela, so a mensagem geral. */
function mensagemDeErro(e: unknown, padrao: string): string {
  if (!(e instanceof ApiError)) return padrao;
  const campos = (e.detalhes as { fieldErrors?: Record<string, string[] | undefined> } | undefined)?.fieldErrors;
  const mensagens = Object.values(campos ?? {}).flatMap((m) => (m?.[0] ? [m[0]] : []));
  return acentuar(mensagens.length ? mensagens.join(" ") : e.message);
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
  // null = ainda nao editado: acompanha o que vier do servidor.
  const [nomeForum, setNomeForum] = useState<string | null>(null);
  const [confirmandoPublica, setConfirmandoPublica] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erroDados, setErroDados] = useState<string | null>(null);
  const [okDados, setOkDados] = useState<string | null>(null);

  // A sessao guardada pode estar velha (admin removeu a foto, outro aparelho mudou algo).
  const aoAbrir = useRef(usuario);
  useEffect(() => {
    let ativo = true;
    api
      .get<Usuario>("/usuarios/me")
      .then((u) => {
        if (!ativo) return;
        atualizarUsuario(u);
        // Campos ainda nao mexidos passam a mostrar o valor atual do servidor.
        const antes = aoAbrir.current;
        const novo = (valor: string, velho?: string | null, atual?: string | null) => (valor === (velho ?? "") ? (atual ?? "") : valor);
        setTelefone((v) => novo(v, antes?.telefone, u.telefone));
        setEmail((v) => novo(v, antes?.email, u.email));
        setCurso((v) => novo(v, antes?.curso, u.curso));
        setPeriodo((v) => novo(v, antes?.periodo, u.periodo));
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, [atualizarUsuario]);

  if (!usuario) return null;
  const meuUuid = usuario.uuid;
  const nomeSalvo = usuario.nomeExibicao ?? "";
  const nomeDigitado = nomeForum ?? nomeSalvo;

  const mudou =
    nomeDigitado !== nomeSalvo ||
    telefone !== (usuario.telefone ?? "") ||
    email !== (usuario.email ?? "") ||
    curso !== (usuario.curso ?? "") ||
    periodo !== (usuario.periodo ?? "");

  /** Envio e remocao nao devolvem o usuario: busca de novo para temFoto/dtaAtualizacao mudarem. */
  async function recarregarUsuario() {
    esquecerFotoDoAutor(meuUuid);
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

  async function definirPublica(publica: boolean) {
    setConfirmandoPublica(false);
    setErroFoto(null);
    setOcupado(true);
    try {
      await api.put("/usuarios/me/foto-publica", { publica });
    } catch (e) {
      setErroFoto(mensagemDeErro(e, "Não foi possível mudar quem vê a foto."));
    }
    // Tambem depois de erro (409): a foto pode ter sido removida em outro lugar.
    try {
      await recarregarUsuario();
    } catch {
      setErroFoto("Não foi possível atualizar a tela. Recarregue a página.");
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
    const nome = nomeDigitado.trim();
    const tamanho = Array.from(nome).length;
    if (nome && (tamanho < 2 || tamanho > 40)) {
      setErroDados("O nome no fórum deve ter de 2 a 40 caracteres (ou ficar vazio).");
      return;
    }
    setSalvando(true);
    try {
      const novo = await atualizarPerfil({
        telefone,
        email,
        curso,
        periodo,
        ...(nomeDigitado !== nomeSalvo ? { nomeExibicao: nome } : {}),
      });
      atualizarUsuario(novo);
      setTelefone(novo.telefone ?? "");
      setEmail(novo.email ?? "");
      setCurso(novo.curso ?? "");
      setPeriodo(novo.periodo ?? "");
      setNomeForum(null);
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

      <section aria-labelledby="titulo-foto" className="cartao p-5 flex flex-col gap-4">
        <h2 id="titulo-foto" className="font-sub text-lg text-ice">Foto</h2>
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
              {!usuario.fotoPublica && <Icone nome="lock" className="text-[16px]" />}
              {usuario.fotoPublica ? "Esta foto está pública." : "Só você e os administradores veem esta foto."}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label className="flex items-start gap-2 text-ice">
            <input
              type="checkbox"
              className="mt-1 shrink-0"
              checked={Boolean(usuario.fotoPublica)}
              disabled={ocupado || !usuario.temFoto}
              onChange={(e) => (e.target.checked ? setConfirmandoPublica(true) : void definirPublica(false))}
            />
            <span>Mostrar minha foto no fórum e para o público</span>
          </label>
          <p className="text-sm text-gray-400">
            {usuario.temFoto
              ? "Ao trocar a foto, esta opção é desligada e precisa ser marcada de novo."
              : "Adicione uma foto para poder marcar esta opção."}
          </p>
        </div>
        <Banner texto={erroFoto} tipo="erro" />
      </section>

      <form onSubmit={salvar} className="cartao p-5 flex flex-col gap-4">
        <h2 className="font-sub text-lg text-ice">Seus dados</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <p className="text-xs text-gray-400">Nome</p>
          <p className="text-ice break-words">{usuario.nome}</p>
        </div>
        <div>
          <p className="text-xs text-gray-400">RGM</p>
          <p className="text-ice">{usuario.rgm}</p>
        </div>
        </div>
        <p className="text-sm text-gray-400">Nome ou RGM errado? Avise a coordenação.</p>

        <div className="grid grid-cols-1 gap-4 border-t border-cyan/15 pt-4 sm:grid-cols-2">

        <Campo id="perfil-telefone" rotulo="Telefone" valor={telefone} onChange={editar(setTelefone)} tipo="tel" />
        <Campo id="perfil-email" rotulo="E-mail" valor={email} onChange={editar(setEmail)} tipo="email" />
        <Campo id="perfil-curso" rotulo="Curso" valor={curso} onChange={editar(setCurso)} />
        <Campo id="perfil-periodo" rotulo="Período" valor={periodo} onChange={editar(setPeriodo)} />
        </div>
        <div className="flex flex-col gap-1 border-t border-cyan/15 pt-4">
          <Campo id="perfil-nome-forum" rotulo="Nome no fórum" valor={nomeDigitado} onChange={editar(setNomeForum)} />
          <p className="text-sm text-gray-400">
            De 2 a 40 caracteres; aparece para qualquer pessoa que ler o fórum. Vazio, aparece o primeiro nome e a inicial do
            sobrenome. Vale para as mensagens novas: as antigas continuam com o nome da época.
          </p>
        </div>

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

      {!usuario.eAdmin && <RecuperacaoGoogle />}

      <Modal aberto={confirmandoPublica} onFechar={() => setConfirmandoPublica(false)} titulo="Tornar a foto pública?">
        <div className="text-gray-300 flex flex-col gap-2 mb-5">
          <p>Qualquer pessoa na internet poderá ver a miniatura da sua foto ao ler o fórum, mesmo sem conta.</p>
          <p>Você pode desmarcar quando quiser, mas a mudança pode levar até 5 minutos para valer, e não apaga cópias que alguém tenha salvo.</p>
          <p>Se trocar a foto, a opção é desligada.</p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => setConfirmandoPublica(false)} className={botao}>
            Cancelar
          </button>
          <button type="button" onClick={() => void definirPublica(true)} className={botao}>
            Tornar pública
          </button>
        </div>
      </Modal>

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
