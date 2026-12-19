/** true solo en la edición que vive dentro de Claude. En la web, todo lo que cuelga de aquí desaparece al compilar. */
declare const __CLAUDE__: boolean;
/** Los archivos de public/ que la edición de Claude lleva dentro. */
declare module "virtual:datos" {
  export const man: string;
  export const tldr: string;
  export const licencias: [nombre: string, texto: string][];
}
