import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Layout } from "../components/Layout";
import { Banner } from "../components/Banner";
import { CabecalhoPagina } from "../components/CabecalhoPagina";
import { SelectDiaSemana } from "../components/SelectDiaSemana";
import { SelectHorarioRobotica } from "../components/SelectHorarioRobotica";
import { HORARIO_ROBOTICA } from "../lib/horarioRobotica";
import { api, ApiError } from "../lib/api";
import { acentuar, errosPorCampo, type ErrosPorCampo } from "../lib/erros";
import type { DiaSemana, HorarioRobotica } from "../lib/types";
import { soNumeros } from "../lib/rgm";

const CAMPO =
  "w-full rounded-[10px] border border-cyan/30 bg-black/35 px-3.5 py-2.5 text-ice placeholder:text-gray-600 focus:border-cyan focus:outline-none";
const SELECT = `${CAMPO} text-sm`;

type Situacao = "verificando" | "fechada" | "aberta" | "enviada";

function Campo({ id, rotulo, erro, children }: { id: string; rotulo: string; erro?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <label htmlFor={id} className="text-sm font-semibold text-gray-300">
        {rotulo}
      </label>
      {children}
      {erro && (
        <p id={`${id}-erro`} className="text-sm text-red-300">
          {erro}
        </p>
      )}
    </div>
  );
}

export function QueroParticipar() {
  const [situacao, setSituacao] = useState<Situacao>("verificando");
  const [falhaStatus, setFalhaStatus] = useState(false);
  const [nome, setNome] = useState("");
  const [rgm, setRgm] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [curso, setCurso] = useState("");
  const [periodo, setPeriodo] = useState("");
  const [dia1, setDia1] = useState<DiaSemana | "">("");
  const [dia2, setDia2] = useState<DiaSemana | "">("");
  const [robotica, setRobotica] = useState(false);
  const [horario, setHorario] = useState<HorarioRobotica | "">("");
  const [site, setSite] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erros, setErros] = useState<ErrosPorCampo>({});
  const [erroGeral, setErroGeral] = useState<string | null>(null);

  useEffect(() => {
    let atual = true;
    api
      .get<{ aberta: boolean }>("/inscricoes/status")
      .then((r) => atual && setSituacao(r.aberta ? "aberta" : "fechada"))
      .catch(() => {
        // Sem resposta: deixa tentar; o servidor recusa se estiver fechada.
        if (atual) {
          setFalhaStatus(true);
          setSituacao("aberta");
        }
      });
    return () => {
      atual = false;
    };
  }, []);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (enviando) return;
    setErroGeral(null);
    const locais: ErrosPorCampo = {};
    if (dia1 && dia1 === dia2) locais.diaPedido2 = "Escolha dois dias diferentes.";
    if (robotica && !horario) locais.horarioRoboticaPedido = "Escolha o horário de robótica.";
    setErros(locais);
    if (Object.keys(locais).length) return;

    setEnviando(true);
    try {
      await api.post("/inscricoes", {
        nome: nome.trim(),
        rgm: rgm.trim(),
        telefone: telefone.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(curso.trim() ? { curso: curso.trim() } : {}),
        ...(periodo.trim() ? { periodo: periodo.trim() } : {}),
        diaPedido1: dia1,
        diaPedido2: dia2,
        interesseRobotica: robotica,
        ...(robotica && horario ? { horarioRoboticaPedido: horario } : {}),
        site,
      });
      setSituacao("enviada");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setSituacao("fechada");
      } else if (e instanceof ApiError && e.status === 429) {
        setErroGeral("Muitas tentativas. Aguarde um pouco e tente de novo.");
      } else if (e instanceof ApiError && e.status === 503) {
        setErroGeral("No momento não estamos recebendo novas inscrições. Tente mais tarde.");
      } else if (e instanceof ApiError && e.status === 400) {
        const campos = errosPorCampo(e);
        setErros(campos);
        setErroGeral(Object.keys(campos).length ? "Confira os campos destacados." : acentuar(e.message));
      } else {
        setErroGeral("Não foi possível enviar agora. Tente de novo em instantes.");
      }
    } finally {
      setEnviando(false);
    }
  }

  const erroDe = (campo: string) => erros[campo];
  const ligar = (campo: string) => ({
    "aria-invalid": erros[campo] ? true : undefined,
    "aria-describedby": erros[campo] ? `${campo}-erro` : undefined,
  });

  return (
    <Layout publica largura="max-w-3xl">
      <CabecalhoPagina
        titulo="Quero participar"
        descricao="Peça sua vaga nas aulas do Projeto AID. O grupo entra em contato depois de analisar os pedidos."
      />

      {situacao === "verificando" && <p className="text-gray-400">Verificando as inscrições…</p>}

      {situacao === "fechada" && (
        <div role="status" className="cartao p-6 flex flex-col gap-3">
          <p className="font-sub text-lg text-ice">As inscrições estão fechadas no momento.</p>
          <p className="text-gray-300">Volte em outra ocasião para conferir se abriram novas vagas.</p>
          <Link to="/" className="btn-outline-cyan self-start rounded-[10px] px-4 py-2 text-sm font-semibold text-ice">
            Voltar ao início
          </Link>
        </div>
      )}

      {situacao === "enviada" && (
        <div role="status" className="cartao p-6 flex flex-col gap-3">
          <p className="font-sub text-lg text-ice">Recebemos sua inscrição. O AID entrará em contato.</p>
          <Link to="/" className="btn-outline-cyan self-start rounded-[10px] px-4 py-2 text-sm font-semibold text-ice">
            Voltar ao início
          </Link>
        </div>
      )}

      {situacao === "aberta" && (
        <>
          {falhaStatus && (
            <Banner texto="Não foi possível conferir se as inscrições estão abertas, mas você pode tentar enviar." />
          )}
          <Banner texto={erroGeral} />

          <form onSubmit={enviar} className="cartao p-5 md:p-6 flex flex-col gap-5 mb-10">
            <h2 className="font-sub text-lg text-ice">Seus dados</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Campo id="nome" rotulo="Nome completo *" erro={erroDe("nome")}>
                <input id="nome" type="text" required maxLength={120} autoComplete="name" value={nome}
                  onChange={(e) => setNome(e.target.value)} className={CAMPO} {...ligar("nome")} />
              </Campo>
              <Campo id="rgm" rotulo="RGM *" erro={erroDe("rgm")}>
                <input id="rgm" type="text" required maxLength={40} inputMode="numeric" value={rgm}
                  onChange={(e) => setRgm(soNumeros(e.target.value))} className={CAMPO} {...ligar("rgm")} />
              </Campo>
              <Campo id="telefone" rotulo="Telefone ou WhatsApp *" erro={erroDe("telefone")}>
                <input id="telefone" type="tel" required maxLength={20} autoComplete="tel" placeholder="(83) 9 XXXX-XXXX"
                  value={telefone} onChange={(e) => setTelefone(e.target.value)} className={CAMPO} {...ligar("telefone")} />
              </Campo>
              <Campo id="email" rotulo="E-mail (opcional)" erro={erroDe("email")}>
                <input id="email" type="email" maxLength={120} autoComplete="email" value={email}
                  onChange={(e) => setEmail(e.target.value)} className={CAMPO} {...ligar("email")} />
              </Campo>
              <Campo id="curso" rotulo="Curso (opcional)" erro={erroDe("curso")}>
                <input id="curso" type="text" maxLength={100} value={curso}
                  onChange={(e) => setCurso(e.target.value)} className={CAMPO} {...ligar("curso")} />
              </Campo>
              <Campo id="periodo" rotulo="Período (opcional)" erro={erroDe("periodo")}>
                <input id="periodo" type="text" maxLength={30} value={periodo}
                  onChange={(e) => setPeriodo(e.target.value)} className={CAMPO} {...ligar("periodo")} />
              </Campo>
            </div>

            <h2 className="border-t border-cyan/15 pt-4 font-sub text-lg text-ice">Dias de aula</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Campo id="diaPedido1" rotulo="1ª opção de dia da aula *" erro={erroDe("diaPedido1")}>
                <SelectDiaSemana id="diaPedido1" required value={dia1} onChange={setDia1}
                  placeholder="Escolha um dia" className={SELECT} />
              </Campo>
              <Campo id="diaPedido2" rotulo="2ª opção de dia da aula *" erro={erroDe("diaPedido2")}>
                <SelectDiaSemana id="diaPedido2" required value={dia2} onChange={setDia2}
                  placeholder="Escolha outro dia" className={SELECT} />
              </Campo>
            </div>

            <div className="flex flex-col gap-3">
              <label className="flex items-center gap-2.5 text-gray-300">
                <input type="checkbox" checked={robotica}
                  onChange={(e) => { setRobotica(e.target.checked); setHorario(e.target.checked ? HORARIO_ROBOTICA : ""); }}
                  className="h-4 w-4 accent-cyan" />
                Tenho interesse nas aulas de robótica (sexta-feira)
              </label>
              {robotica && (
                <div className="max-w-xs">
                  <Campo id="horarioRoboticaPedido" rotulo="Horário de robótica *" erro={erroDe("horarioRoboticaPedido")}>
                    <SelectHorarioRobotica id="horarioRoboticaPedido" required value={horario} onChange={setHorario}
                      placeholder="Escolha um horário" className={SELECT} />
                  </Campo>
                </div>
              )}
            </div>

            {/* Isca para robos: fora da tela, fora da tabulacao e escondida de leitores de tela. */}
            <div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}>
              <label>
                Não preencha este campo
                <input type="text" name="site" tabIndex={-1} autoComplete="off" value={site}
                  onChange={(e) => setSite(e.target.value)} />
              </label>
            </div>

            <section className="border-t border-cyan/15 pt-4 text-sm leading-relaxed text-gray-400" aria-labelledby="uso-dados">
              <h2 id="uso-dados" className="font-sub text-base text-ice mb-1">
                O que fazemos com seus dados
              </h2>
              <p>
                Usamos as informações deste formulário só para analisar o seu pedido, criar o seu acesso ao site e
                entrar em contato com você, inclusive por WhatsApp. Elas são vistas apenas pelos administradores do
                projeto e não são divulgadas. Pedidos já respondidos são apagados depois de 90 dias; pedidos ainda sem
                resposta ficam guardados até serem respondidos. Os dados da conta criada ficam enquanto você
                participar do projeto.
              </p>
            </section>

            <p className="text-sm text-gray-400">
              Pedir a vaga não garante a aprovação: o dia final depende das vagas disponíveis.
            </p>

            <button type="submit" disabled={enviando} className="btn-neon-fill w-full rounded-[10px] py-3 font-semibold disabled:opacity-60">
              <span>{enviando ? "Enviando…" : "Enviar inscrição"}</span>
            </button>
          </form>
        </>
      )}
    </Layout>
  );
}
