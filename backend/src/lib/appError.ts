export class AppError extends Error {
  readonly status: number;

  /** Campos a mais no corpo da resposta, ao lado de `erro`. */
  readonly extra?: Record<string, unknown>;

  constructor(status: number, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.extra = extra;
    this.name = "AppError";
  }
}
