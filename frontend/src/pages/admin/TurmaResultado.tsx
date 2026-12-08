import { useEffect, useState } from "react";
import { Banner } from "../../components/Banner";
import { Modal } from "../../components/Modal";
import { baixarCredenciais, copiarTexto, segurarSaida } from "../../lib/credenciais";
import { labelDiaSemana } from "../../lib/diasSemana";
import { labelHorarioRobotica } from "../../lib/horarioRobotica";
import type { PessoaDaTurma, ResultadoTurma } from "../../lib/types";
import { ASSUNTO_DA_TURMA, linkEmail, linkWhatsApp, mensagemDaTurma } from "../../lib/whatsapp";
import { BOTAO_CIANO, BOTAO_NEUTRO, BOTAO_PERIGO } from "./turmaEstilos";

const TIPO: Record<PessoaDaTurma["tipo"], string> = {
  criada: "conta criada",
  reativada: "conta reativada",
  atualizada: "conta atualizada",
};

const MOTIVO: Record<string, string> = {
  "conta de administrador": "é conta de administrador",
  "mais de uma conta com esse RGM, mudando so os zeros a esquerda":
    "há mais de uma conta com esse RGM, mudando só os zeros à esquerda",
  "outro candidato corresponde a mesma conta": "outro candidato corresponde à mesma conta",
};

function mensagemPara(p: PessoaDaTurma): string {
  return mensagemDaTurma(
    {
      nome: p.nome,
      rgm: p.rgm,
      tipo: p.tipo,
      dia: p.diaAula ? labelDiaSemana(p.diaAula) : null,
      robotica: p.horarioRobotica ? labelHorarioRobotica(p.horarioRobotica) : null,
      senhaTemporaria: p.senhaTemporaria,
    },
    window.location.origin,
  );
}

interface Props {
  resultado: ResultadoTurma;
  /** Nome de quem foi ignorado (a resposta so traz o RGM). */
  nomes: Record<string, string>;
  /** A pessoa usou o Voltar com a janela aberta. */
  tentouVoltar: boolean;
  onFechar: () => void;
}

/** Entrega do acesso. As senhas so existem na memoria desta tela e somem quando ela fecha. */
export function TurmaResultado({ resultado, nomes, tentouVoltar, onFechar }: Props) {
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // Quem ja teve a senha copiada (ou baixada na lista): nao precisa de aviso ao fechar.
  const [salvas, setSalvas] = useState<Set<string>>(new Set());
  const [confirmandoFechar, setConfirmandoFechar] = useState(false);
  // O resultado aparece no proprio botao: o aviso do topo fica fora da vista em listas longas.
  const [copia, setCopia] = useState<{ rgm: string; ok: boolean } | null>(null);

  const criadas = resultado.pessoas.filter((p) => p.senhaTemporaria);
  const faltaSalvar = criadas.some((p) => !salvas.has(p.rgm));

  // Recarregar ou fechar a aba do navegador tambem perderia as senhas.
  useEffect(() => {
    if (!faltaSalvar) return;
    window.addEventListener("beforeunload", segurarSaida);
    return () => window.removeEventListener("beforeunload", segurarSaida);
  }, [faltaSalvar]);

  function tentarFechar() {
    if (faltaSalvar) setConfirmandoFechar(true);
    else onFechar();
  }

  async function copiar(p: PessoaDaTurma) {
    const ok = await copiarTexto(mensagemPara(p));
    setCopia({ rgm: p.rgm, ok });
    if (ok) {
      setErro(null);
      setSalvas((s) => new Set(s).add(p.rgm));
      setAviso(`Mensagem de ${p.nome} copiada.`);
    } else {
      setAviso(null);
      setErro("Não foi possível copiar. Use WhatsApp ou E-mail, ou baixe a lista de senhas.");
    }
  }

  function baixarSenhas() {
    try {
      baixarCredenciais(criadas.map((p) => ({ nome: p.nome, rgm: p.rgm, senhaTemporaria: p.senhaTemporaria ?? "" })));
      setErro(null);
      setSalvas((s) => new Set([...s, ...criadas.map((p) => p.rgm)]));
    } catch {
      setErro("Não foi possível gerar o arquivo de senhas.");
    }
  }

  return (
    <>
      <Modal aberto onFechar={tentarFechar} fecharAoClicarFora={false} titulo="Turma confirmada: entregar o acesso">
        <div className="flex flex-col gap-4 text-sm text-gray-300 [overflow-wrap:anywhere]">
          {criadas.length > 0 && (
            <p role="note" className="border border-yellow-500 bg-yellow-500/10 text-yellow-300 rounded-md px-3 py-2">
              As senhas aparecem só agora. Envie as mensagens ou baixe a lista antes de fechar esta janela.
            </p>
          )}
          {tentouVoltar && (
            <p role="alert" className="border border-yellow-500 bg-yellow-500/10 text-yellow-300 rounded-md px-3 py-2">
              Para sair desta tela, feche esta janela. Baixe a lista de senhas antes.
            </p>
          )}
          <Banner texto={erro} />
          <Banner texto={aviso} tipo="sucesso" />

          <ul className="flex flex-col gap-3">
            {resultado.pessoas.map((p) => {
              const mensagem = mensagemPara(p);
              const zap = p.telefone ? linkWhatsApp(p.telefone, mensagem) : null;
              const email = p.email ? linkEmail(p.email, ASSUNTO_DA_TURMA, mensagem) : null;
              return (
                <li key={p.rgm} className="border border-cyan/20 rounded-md p-3 flex flex-col gap-2">
                  <div>
                    <p className="text-white font-bold">{p.nome}</p>
                    <p className="text-xs text-gray-400">
                      RGM {p.rgm} · {TIPO[p.tipo]}
                      {p.diaAula ? ` · ${labelDiaSemana(p.diaAula)}` : ""}
                      {p.horarioRobotica ? ` · robótica ${labelHorarioRobotica(p.horarioRobotica)}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {zap ? (
                      <a href={zap} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp para ${p.nome}`} className={BOTAO_CIANO}>
                        WhatsApp
                      </a>
                    ) : (
                      <button type="button" disabled aria-label={`WhatsApp para ${p.nome}`} className={BOTAO_CIANO}>
                        WhatsApp
                      </button>
                    )}
                    {email ? (
                      // Em outra aba: um programa de e-mail no navegador nao pode tomar o lugar desta tela.
                      <a href={email} target="_blank" rel="noopener noreferrer" aria-label={`E-mail para ${p.nome}`} className={BOTAO_CIANO}>
                        E-mail
                      </a>
                    ) : (
                      <button type="button" disabled aria-label={`E-mail para ${p.nome}`} className={BOTAO_CIANO}>
                        E-mail
                      </button>
                    )}
                    <button type="button" onClick={() => void copiar(p)} aria-label={`Copiar mensagem de ${p.nome}`} className={BOTAO_CIANO}>
                      <span aria-live="polite">{copia?.rgm !== p.rgm ? "Copiar" : copia.ok ? "Copiado" : "Não copiou"}</span>
                    </button>
                  </div>
                  {(!zap || !email) && (
                    <p className="text-xs text-yellow-400">
                      {!zap && (p.telefone ? `O telefone (${p.telefone}) não serve para o WhatsApp. ` : "Sem telefone. ")}
                      {!email && (p.email ? `O e-mail (${p.email}) não pôde ser usado.` : "Sem e-mail.")}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>

          {criadas.length > 0 && (
            <button type="button" onClick={baixarSenhas} className={`${BOTAO_CIANO} self-start`}>
              Baixar lista de senhas
            </button>
          )}

          {resultado.ignoradas.length > 0 && (
            <div>
              <p className="font-semibold text-ice mb-1">Ignorados (nenhuma conta foi criada ou alterada)</p>
              <ul className="list-disc pl-5 text-gray-400">
                {resultado.ignoradas.map((ig) => (
                  <li key={ig.rgm}>
                    {nomes[ig.rgm] ?? "Candidato"} (RGM {ig.rgm}): {MOTIVO[ig.motivo] ?? ig.motivo}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex justify-end">
            <button type="button" onClick={tentarFechar} className={BOTAO_NEUTRO}>
              Fechar
            </button>
          </div>
        </div>
      </Modal>

      <Modal aberto={confirmandoFechar} onFechar={() => setConfirmandoFechar(false)} fecharAoClicarFora={false} titulo="Fechar sem baixar ou copiar as senhas?">
        <div className="flex flex-col gap-4 text-sm text-gray-300">
          <p>Fechar sem baixar ou copiar as senhas? Elas não poderão ser vistas de novo.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setConfirmandoFechar(false)} className={BOTAO_NEUTRO}>
              Voltar
            </button>
            <button type="button" onClick={onFechar} className={BOTAO_PERIGO}>
              Fechar mesmo assim
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
