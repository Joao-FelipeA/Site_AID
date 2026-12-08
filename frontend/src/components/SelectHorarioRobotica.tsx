import { HORARIO_ROBOTICA, labelHorarioRobotica } from "../lib/horarioRobotica";
import type { HorarioRobotica } from "../lib/types";

interface Props {
  id?: string;
  value: HorarioRobotica | "";
  onChange: (valor: HorarioRobotica | "") => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
  /** So para quem ainda precisa agir sobre horarios antigos (aula de quem ja esta neles). */
  opcoes?: HorarioRobotica[];
}

export function SelectHorarioRobotica({ id, value, onChange, placeholder, required, className, opcoes = [HORARIO_ROBOTICA] }: Props) {
  return (
    <select
      id={id}
      required={required}
      value={value}
      onChange={(e) => onChange(e.target.value as HorarioRobotica | "")}
      className={className ?? "bg-sunken border border-cyan/40 text-cyan text-sm rounded block w-full p-2"}
    >
      {placeholder && <option value="">{placeholder}</option>}
      {opcoes.map((horario) => (
        <option key={horario} value={horario}>
          {labelHorarioRobotica(horario)}
          {horario !== HORARIO_ROBOTICA ? " (horário antigo)" : ""}
        </option>
      ))}
    </select>
  );
}
