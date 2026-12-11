export type Hijo = Node | string | null | false | undefined;

export function h<K extends keyof HTMLElementTagNameMap>(
  etiqueta: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...hijos: Hijo[]
): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(etiqueta), props);
  for (const hijo of hijos) if (hijo) el.append(hijo);
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';

export function s(etiqueta: string, atributos: Record<string, string | number> = {}, ...hijos: Hijo[]): SVGElement {
  const el = document.createElementNS(SVG, etiqueta) as SVGElement;
  for (const [nombre, valor] of Object.entries(atributos)) el.setAttribute(nombre, String(valor));
  for (const hijo of hijos) if (hijo) el.append(hijo);
  return el;
}
