import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Banner } from "../components/Banner";
import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { BOTAO_CIANO, BOTAO_NEUTRO, BOTAO_PERIGO, CAMPO } from "../components/ForumPecas";
import { Layout } from "../components/Layout";
import { Modal } from "../components/Modal";
import { encerrarSessaoVisitante, getTokenVisitante } from "../lib/api";
import { useAuth } from "../lib/auth";
import { errosPorCampo } from "../lib/erros";
import { mensagemDoErro } from "../lib/forum";
import { tokenExpirado } from "../lib/token";
import type { ContaVisitante } from "../lib/types";
import { apagarContaVisitante, definirFotoVisitante, erroDoApelido, obterConta, renomearVisitante } from "../lib/visitante";

/** So visitante: sem a sessao dele, volta para o forum. */
export function MinhaConta() {
  const { visitante } = useAuth();
  const token = getTokenVisitante();
  // O token pode vencer com a aba aberta.
  const expirado = Boolean(visitante && token && tokenExpirado(token));
  useEffect(() => {
    // O cabecalho do forum mostra o aviso de sessao terminada.
    if (expirado) encerrarSessaoVisitante();
  }, [expirado]);

  if (expirado) return null;
  if (!visitante) return <Navigate to="/forum" replace />;

  return (
    <Layout publica largura="max-w-xl">
      <CabecalhoPagina titulo="Minha conta" descricao="Sua conta de visitante do fórum." />
      <Conta key={visitante.uuid} />
    </Layout>
  );
}

function Conta() {
  const { atualizarVisitante, logoutVisitante } = useAuth();
  const navigate = useNavigate();
  const [conta, setConta] = useState<ContaVisitante | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [apelido, setApelido] = useState("");
  const [erroApelido, setErroApelido] = useState<string | null>(null);
  const [salvo, setSalvo] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [apagando, setApagando] = useState(false);
  const [erroApagar, setErroApagar] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let ativo = true;
    setErro(null);
    obterConta()
      .then((c) => {
        if (!ativo) return;
        setConta(c);
        setApelido(c.nome);
      })
      .catch((e) => ativo && setErro(mensagemDoErro(e, "Não foi possível carregar sua conta.")));
    return () => {
      ativo = false;
    };
  }, [tentativa]);

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (salvando) return;
    setSalvo(null);
    setErro(null);
    const invalido = erroDoApelido(apelido);
    setErroApelido(invalido);
    if (invalido) return;
    setSalvando(true);
    try {
      const nova = await renomearVisitante(apelido.trim());
      setConta(nova);
      setApelido(nova.nome);
      atualizarVisitante(nova);
      setSalvo("Apelido salvo. Ele vale para as próximas mensagens.");
    } catch (err) {
      const doCampo = errosPorCampo(err).nome;
      if (doCampo) setErroApelido(doCampo);
      else setErro(mensagemDoErro(err, "Não foi possível salvar o apelido."));
    } finally {
      setSalvando(false);
    }
  }

  const [mudandoFoto, setMudandoFoto] = useState(false);

  async function mudarFoto(mostrar: boolean) {
    setSalvo(null);
    setErro(null);
    setMudandoFoto(true);
    try {
      setConta(await definirFotoVisitante(mostrar));
      setSalvo(mostrar ? "Sua foto do Google vai aparecer no fórum." : "Sua foto não aparece mais no fórum.");
    } catch (err) {
      setErro(mensagemDoErro(err, "Não foi possível mudar a foto. Tente de novo."));
    } finally {
      setMudandoFoto(false);
    }
  }

  async function apagar() {
    if (apagando) return;
    setApagando(true);
    setErroApagar(null);
    try {
      await apagarContaVisitante();
      logoutVisitante();
      navigate("/forum", { replace: true });
    } catch (err) {
      setErroApagar(mensagemDoErro(err, "Não foi possível apagar a conta. Tente de novo."));
      setApagando(false);
    }
  }

  if (!conta) {
    return erro ? (
      <div className="flex flex-col gap-3 items-start">
        <Banner texto={erro} />
        <button type="button" className={BOTAO_CIANO} onClick={() => setTentativa((n) => n + 1)}>
          Tentar novamente
        </button>
      </div>
    ) : (
      <p className="text-gray-400" role="status">
        Carregando sua conta...
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4 mb-10">
      <Banner texto={erro} />
      <Banner texto={salvo} tipo="sucesso" />

      <form onSubmit={salvar} className="cartao p-5 flex flex-col gap-3">
        <label className="text-sm text-gray-400">
          Apelido (aparece para todas as pessoas)
          <input
            value={apelido}
            onChange={(e) => setApelido(e.target.value)}
            aria-invalid={Boolean(erroApelido)}
            aria-describedby="erro-apelido"
            className={CAMPO}
          />
        </label>
        <p id="erro-apelido" role="alert" className="text-xs text-red-300">
          {erroApelido}
        </p>
        <p className="text-sm text-gray-400 break-words">
          E-mail: <span className="text-ice">{conta.email}</span> (aparece só para você e para os administradores)
        </p>
        <div className="flex justify-end">
          <button type="submit" className={BOTAO_CIANO} disabled={salvando || apelido.trim() === conta.nome}>
            {salvando ? "Salvando..." : "Salvar apelido"}
          </button>
        </div>
      </form>

      <section className="cartao p-5 flex flex-col gap-2 items-start">
        <h2 className="font-headline text-lg text-ice">Foto no fórum</h2>
        <label className="flex items-center gap-2 text-sm text-gray-300">
          <input
            type="checkbox"
            checked={conta.fotoPublica}
            disabled={mudandoFoto || (!conta.temFotoGoogle && !conta.fotoPublica)}
            onChange={(e) => void mudarFoto(e.target.checked)}
            className="h-4 w-4 accent-[#00d4ff]"
          />
          Mostrar minha foto do Google no fórum
        </label>
        <p className="text-sm text-gray-400">
          {conta.temFotoGoogle
            ? "Marcada, qualquer pessoa vê a miniatura ao lado das suas mensagens. Você pode mudar quando quiser; pode levar alguns minutos para atualizar."
            : "Para usar a foto, saia e entre de novo com o Google. Se a sua conta Google não tiver foto, a opção continua desligada."}
        </p>
      </section>

      <section className="cartao p-5 flex flex-col gap-3 items-start">
        <h2 className="font-headline text-lg text-ice">Apagar conta</h2>
        <p className="text-sm text-gray-400">
          Você pode apagar sua conta e suas mensagens quando quiser. Veja também o{" "}
          <Link to="/privacidade" className="text-cyan underline">
            aviso de privacidade
          </Link>
          .
        </p>
        <button
          type="button"
          className={BOTAO_PERIGO}
          onClick={() => {
            setErroApagar(null);
            setConfirmando(true);
          }}
        >
          Apagar minha conta e minhas mensagens
        </button>
      </section>

      <Modal aberto={confirmando} onFechar={() => !apagando && setConfirmando(false)} titulo="Apagar conta e mensagens" corTitulo="text-red-300">
        <p className="text-gray-300 mb-2">Isto não pode ser desfeito. O que acontece:</p>
        <ul className="list-disc pl-5 text-gray-300 flex flex-col gap-1.5 mb-4">
          <li>sua conta de visitante é apagada, com o identificador do Google, o e-mail, o apelido e o endereço da foto;</li>
          <li>o texto das suas mensagens é apagado e o autor passa a aparecer como "Visitante removido";</li>
          <li>os tópicos que só têm a sua mensagem são excluídos;</li>
          <li>os tópicos com mensagens de outras pessoas continuam no fórum; o título dos que você criou é substituído;</li>
          <li>se a conta estiver bloqueada, o identificador do Google continua guardado junto com o bloqueio.</li>
        </ul>
        <Banner texto={erroApagar} />
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={BOTAO_NEUTRO} disabled={apagando} onClick={() => setConfirmando(false)}>
            Cancelar
          </button>
          <button type="button" className={BOTAO_PERIGO} disabled={apagando} onClick={apagar}>
            {apagando ? "Apagando..." : "Apagar tudo"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
