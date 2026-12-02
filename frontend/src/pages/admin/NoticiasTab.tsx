import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { NoticiasDeForaAdmin } from "./NoticiasDeForaAdmin";
import { Modal } from "../../components/Modal";
import { api, ApiError, baixarArquivo, enviarImagemNoticia } from "../../lib/api";
import type { NoticiaAdmin } from "../../lib/types";
import type { MostrarMensagem } from "./AdminDashboard";

const LIMITE_IMAGEM = 5 * 1024 * 1024;
const CAMPO =
  "mt-1 w-full rounded-[9px] border border-cyan/30 bg-black/35 px-3 py-2 text-sm text-ice focus:border-cyan focus:outline-none";
const BOTAO = "rounded-[9px] border px-3 py-1.5 text-xs transition-colors disabled:opacity-50";
const BOTAO_CYAN = `${BOTAO} bg-cyan/10 border-cyan/50 text-ice hover:bg-cyan hover:text-black`;
const BOTAO_VERMELHO = `${BOTAO} bg-red-900/30 border-red-700 text-red-300 hover:bg-red-700 hover:text-white`;

const mensagemDe = (e: unknown, padrao: string) => (e instanceof ApiError ? e.message : padrao);

export function NoticiasTab({ mostrarMensagem }: { mostrarMensagem: MostrarMensagem }) {
  // null = ainda não carregou: não dá para afirmar que não há notícias.
  const [noticias, setNoticias] = useState<NoticiaAdmin[] | null>(null);
  const [falhou, setFalhou] = useState(false);
  // "nova" abre o formulário vazio; uma notícia abre a edição.
  const [formulario, setFormulario] = useState<NoticiaAdmin | "nova" | null>(null);
  const [ocupada, setOcupada] = useState<number | null>(null);
  // O botão que abriu o formulário recebe o foco de volta ao fechá-lo.
  const gatilho = useRef<HTMLElement | null>(null);

  function abrirFormulario(destino: NoticiaAdmin | "nova") {
    gatilho.current = document.activeElement as HTMLElement | null;
    setFormulario(destino);
  }

  function fecharFormulario() {
    setFormulario(null);
    // A lista volta a aceitar foco só depois da renderização.
    requestAnimationFrame(() => gatilho.current?.focus());
  }

  async function recarregar() {
    try {
      setNoticias(await api.get<NoticiaAdmin[]>("/admin-noticias"));
      setFalhou(false);
    } catch (e) {
      setFalhou(true);
      mostrarMensagem(mensagemDe(e, "Falha ao carregar notícias."));
    }
  }

  useEffect(() => {
    recarregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function executar(noticia: NoticiaAdmin, acao: () => Promise<unknown>, sucesso: string, falha: string) {
    setOcupada(noticia.id);
    try {
      await acao();
      mostrarMensagem(sucesso, "sucesso");
      await recarregar();
    } catch (e) {
      mostrarMensagem(mensagemDe(e, falha));
    } finally {
      setOcupada(null);
    }
  }

  function alternarPublicacao(noticia: NoticiaAdmin) {
    return executar(
      noticia,
      () => api.put(`/admin-noticias/${noticia.id}`, { publicada: !noticia.publicada }),
      noticia.publicada ? "Notícia despublicada." : "Notícia publicada.",
      noticia.publicada ? "Falha ao despublicar notícia." : "Falha ao publicar notícia.",
    );
  }

  function excluir(noticia: NoticiaAdmin) {
    if (!confirm(`Excluir a notícia "${noticia.titulo}"? Esta ação não pode ser desfeita.`)) return;
    return executar(
      noticia,
      () => api.delete(`/admin-noticias/${noticia.id}`),
      "Notícia excluída.",
      "Falha ao excluir notícia.",
    );
  }

  return (
    <div>
      {/* Com o formulário aberto, nada na lista recebe foco ou clique (o React 18 não tipa "inert"). */}
      <div {...(formulario ? { inert: "" } : {})}>
        <div className="flex justify-between items-center gap-3 flex-wrap mb-4">
          <h3 className="font-sub text-lg text-ice">Gerenciar notícias</h3>
          <button onClick={() => abrirFormulario("nova")} className={BOTAO_CYAN}>
            Nova notícia
          </button>
        </div>

        <div className="overflow-x-auto cartao">
          <table className="w-full text-left text-sm text-gray-300">
            <thead className="bg-black/25 text-cyan text-xs">
              <tr>
                <th className="px-4 py-3">Título</th>
                <th className="px-4 py-3">Situação</th>
                <th className="px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cyan/10">
              {!noticias?.length ? (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-gray-500">
                    {noticias
                      ? "Nenhuma notícia cadastrada."
                      : falhou
                        ? "Não foi possível carregar as notícias."
                        : "Carregando notícias…"}
                  </td>
                </tr>
              ) : (
                noticias.map((noticia) => (
                  <tr key={noticia.id} className="hover:bg-cyan/5 transition-colors">
                    <td className="px-4 py-3 min-w-[14rem] font-semibold text-ice [overflow-wrap:anywhere]">
                      {noticia.titulo}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full border ${
                          noticia.publicada
                            ? "bg-green-500/20 text-green-400 border-green-500/50"
                            : "bg-gray-500/20 text-gray-400 border-gray-500/50"
                        }`}
                      >
                        {noticia.publicada ? "Publicada" : "Rascunho"}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex justify-end gap-2">
                        <button onClick={() => abrirFormulario(noticia)} disabled={ocupada !== null} className={BOTAO_CYAN}>
                          Editar
                        </button>
                        <button onClick={() => alternarPublicacao(noticia)} disabled={ocupada !== null} className={BOTAO_CYAN}>
                          {noticia.publicada ? "Despublicar" : "Publicar"}
                        </button>
                        <button onClick={() => excluir(noticia)} disabled={ocupada !== null} className={BOTAO_VERMELHO}>
                          Excluir
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <NoticiasDeForaAdmin mostrarMensagem={mostrarMensagem} />
      </div>

      {formulario && (
        <FormularioNoticia
          // Outro item é outro formulário: o estado de um nunca é salvo no outro.
          key={formulario === "nova" ? "nova" : formulario.id}
          noticia={formulario === "nova" ? null : formulario}
          onFechar={fecharFormulario}
          onSalva={() => {
            fecharFormulario();
            mostrarMensagem("Notícia salva.", "sucesso");
            recarregar();
          }}
        />
      )}
    </div>
  );
}

/** O que fazer com a imagem ao salvar. "chave" guarda o envio já feito, para não repetir. */
type EscolhaImagem =
  | { acao: "manter" }
  | { acao: "remover" }
  | { acao: "nova"; arquivo: File; chave?: string };

function FormularioNoticia({
  noticia,
  onFechar,
  onSalva,
}: {
  noticia: NoticiaAdmin | null;
  onFechar: () => void;
  onSalva: () => void;
}) {
  const [titulo, setTitulo] = useState(noticia?.titulo ?? "");
  const [resumo, setResumo] = useState(noticia?.resumo ?? "");
  const [texto, setTexto] = useState(noticia?.texto ?? "");
  const [imagemDescricao, setImagemDescricao] = useState(noticia?.imagemDescricao ?? "");
  const [publicada, setPublicada] = useState(noticia?.publicada ?? false);
  const [imagem, setImagem] = useState<EscolhaImagem>({ acao: "manter" });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const campoArquivo = useRef<HTMLInputElement>(null);

  const temImagemAtual = Boolean(noticia?.imagemChave) && imagem.acao === "manter";

  function escolherArquivo(evento: ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0];
    setErro(null);
    if (arquivo && arquivo.size > LIMITE_IMAGEM) {
      evento.target.value = "";
      setImagem({ acao: "manter" });
      setErro("A imagem passa de 5 MB. Escolha um arquivo menor.");
      return;
    }
    setImagem(arquivo ? { acao: "nova", arquivo } : { acao: "manter" });
  }

  function removerImagem() {
    if (campoArquivo.current) campoArquivo.current.value = "";
    // Sem imagem salva não há o que remover: só descarta o arquivo escolhido.
    setImagem(noticia?.imagemChave ? { acao: "remover" } : { acao: "manter" });
  }

  async function verImagemAtual() {
    setErro(null);
    try {
      await baixarArquivo(`/admin-noticias/${noticia!.id}/imagem`, "imagem", false);
    } catch (e) {
      setErro(mensagemDe(e, "Falha ao abrir a imagem."));
    }
  }

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    setErro(null);
    if (!titulo.trim() || !texto.trim()) {
      setErro("Preencha o título e o texto.");
      return;
    }

    setSalvando(true);
    try {
      // Sem mudança, imagemChave fica de fora: um formulário antigo não pode
      // reenviar a chave velha e apagar a imagem que estiver no lugar dela.
      let imagemChave: string | null | undefined;
      if (imagem.acao === "remover") imagemChave = null;
      if (imagem.acao === "nova") {
        imagemChave = imagem.chave ?? (await enviarImagemNoticia(imagem.arquivo)).chave;
        setImagem({ ...imagem, chave: imagemChave });
      }

      const dados = { titulo, resumo, texto, imagemDescricao, publicada, imagemChave };
      if (noticia) await api.put(`/admin-noticias/${noticia.id}`, dados);
      else await api.post("/admin-noticias", dados);
      onSalva();
    } catch (e) {
      setErro(mensagemDe(e, "Falha ao salvar notícia."));
      setSalvando(false);
    }
  }

  return (
    <Modal
      aberto
      // Fechar no meio do envio esconderia um eventual erro.
      onFechar={() => !salvando && onFechar()}
      titulo={noticia ? "Editar notícia" : "Nova notícia"}
    >
      <form onSubmit={salvar}>
        <fieldset disabled={salvando} className="flex min-w-0 flex-col gap-3">
          <label className="text-sm text-gray-400">
            Título *
            <input autoFocus required maxLength={150} value={titulo} onChange={(e) => setTitulo(e.target.value)} className={CAMPO} />
          </label>
          <label className="text-sm text-gray-400">
            Resumo
            <textarea rows={2} maxLength={300} value={resumo} onChange={(e) => setResumo(e.target.value)} className={CAMPO} />
          </label>
          <label className="text-sm text-gray-400">
            Texto *
            <textarea
              required
              rows={8}
              maxLength={10000}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className={CAMPO}
            />
          </label>

          <div className="flex flex-col gap-2">
            <label className="text-sm text-gray-400">
              Imagem (PNG, JPG ou WebP, até 5 MB)
              <input
                ref={campoArquivo}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={escolherArquivo}
                className={CAMPO}
              />
            </label>
            {temImagemAtual && <p className="text-xs text-gray-400">Esta notícia já tem uma imagem.</p>}
            {imagem.acao === "remover" && noticia?.imagemChave && (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-xs text-gray-400">A imagem será removida ao salvar.</p>
                <button type="button" onClick={() => setImagem({ acao: "manter" })} className={BOTAO_CYAN}>
                  Manter imagem atual
                </button>
              </div>
            )}
            {(temImagemAtual || imagem.acao === "nova") && (
              <div className="flex flex-wrap gap-2">
                {temImagemAtual && (
                  <button type="button" onClick={verImagemAtual} className={BOTAO_CYAN}>
                    Ver imagem atual
                  </button>
                )}
                <button type="button" onClick={removerImagem} className={BOTAO_VERMELHO}>
                  Remover imagem
                </button>
              </div>
            )}
          </div>

          <label className="text-sm text-gray-400">
            Descrição da imagem (para leitores de tela)
            <input
              maxLength={200}
              value={imagemDescricao}
              onChange={(e) => setImagemDescricao(e.target.value)}
              className={CAMPO}
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-ice">
            <input
              type="checkbox"
              checked={publicada}
              onChange={(e) => setPublicada(e.target.checked)}
              className="w-4 h-4 accent-cyan"
            />
            Publicar
          </label>

          {erro && (
            <p role="alert" className="rounded-md border border-red-500 bg-red-500/20 px-4 py-2 text-sm text-red-200">
              {erro}
            </p>
          )}

          <div className="flex gap-2 mt-1">
            <button type="submit" className={`${BOTAO_CYAN} flex-1 !py-2`}>
              {salvando ? "Salvando…" : "Salvar"}
            </button>
            <button
              type="button"
              onClick={onFechar}
              className={`${BOTAO} flex-1 !py-2 bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700`}
            >
              Cancelar
            </button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
