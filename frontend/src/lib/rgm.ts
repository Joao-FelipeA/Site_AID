/** RGM tem so numeros: o que for digitado ou colado alem disso e descartado. */
export const soNumeros = (texto: string) => texto.replace(/\D/g, "");
