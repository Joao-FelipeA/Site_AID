import { HorarioRobotica, OrigemHorarioRobotica } from "@prisma/client";
import { HORARIO_ROBOTICA } from "../utils/horarioRobotica";

export interface PedidoAlocacaoRobotica {
  /** Identificador do aluno dentro da leva de importacao (ex: RGM). */
  chave: string;
  horarioPedido: HorarioRobotica;
}

export interface ResultadoAlocacaoRobotica {
  chave: string;
  horarioPedido: HorarioRobotica;
  /** null quando nenhum horario tinha vaga. */
  horario: HorarioRobotica | null;
  origem: OrigemHorarioRobotica | null;
}

export type OcupacaoPorHorario = Record<HorarioRobotica, number>;

export function ocupacaoRoboticaVazia(): OcupacaoPorHorario {
  return { H13: 0, H14: 0, H15: 0, H16: 0 };
}

/**
 * Robotica so as 15h: cada pedido entra enquanto houver vaga; sem vaga, o
 * horario fica null e deve ser reportado ao admin. Pedido antigo de outro
 * horario (inscricao ainda pendente) vai para as 15h como REALOCADO.
 */
export function alocarHorariosRobotica(
  pedidos: PedidoAlocacaoRobotica[],
  ocupacaoInicial: OcupacaoPorHorario,
  capacidade: number,
): { resultados: ResultadoAlocacaoRobotica[]; ocupacaoFinal: OcupacaoPorHorario } {
  const ocupacao: OcupacaoPorHorario = { ...ocupacaoInicial };

  const resultados = pedidos.map(({ chave, horarioPedido }): ResultadoAlocacaoRobotica => {
    if (ocupacao[HORARIO_ROBOTICA] >= capacidade) return { chave, horarioPedido, horario: null, origem: null };
    ocupacao[HORARIO_ROBOTICA] += 1;
    const origem =
      horarioPedido === HORARIO_ROBOTICA ? OrigemHorarioRobotica.PEDIDO : OrigemHorarioRobotica.REALOCADO;
    return { chave, horarioPedido, horario: HORARIO_ROBOTICA, origem };
  });

  return { resultados, ocupacaoFinal: ocupacao };
}
