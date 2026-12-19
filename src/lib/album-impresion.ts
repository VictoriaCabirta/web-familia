// Cálculos para imprimir un álbum (los usa maquetar-album): qué trozo de cada foto va a qué sitio
// de la página, y con qué letra se escribe cada texto. Sin dependencias, para poder probarlo.
import { type ElementoFoto, type ElementoTexto, encuadre } from './album-maqueta.ts';

export interface Caja {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Para una foto de la página: el trozo de la foto original (en píxeles de la foto ya girada) que
 * se ve en su marco, a qué tamaño hay que dejarlo y dónde va en el lienzo de la página. El lienzo
 * incluye el sangrado. Lo que se sale del lienzo no se dibuja; null si no se ve nada.
 * Se recorta antes de cambiar el tamaño: así no hace falta agrandar la foto entera si tiene zoom.
 */
export function recorteFoto(
  e: ElementoFoto,
  px: { ancho: number; alto: number },
  ppmm: number,
  sangradoMm: number,
  lienzo: { ancho: number; alto: number },
): { fuente: Caja; tamaño: { width: number; height: number }; destino: { left: number; top: number } } | null {
  const r = encuadre(px, e, e.zoom, e.cx, e.cy); // mm, relativo al marco
  const fx = (e.x + sangradoMm) * ppmm;
  const fy = (e.y + sangradoMm) * ppmm;
  const x0 = Math.max(0, Math.round(fx));
  const y0 = Math.max(0, Math.round(fy));
  const x1 = Math.min(lienzo.ancho, Math.round(fx + e.ancho * ppmm));
  const y1 = Math.min(lienzo.alto, Math.round(fy + e.alto * ppmm));
  if (x1 <= x0 || y1 <= y0) return null;
  const escala = (r.ancho * ppmm) / px.ancho; // píxeles del lienzo por píxel de la foto
  const ix = fx + r.x * ppmm; // esquina de la foto (entera, ya escalada) en el lienzo
  const iy = fy + r.y * ppmm;
  const limitar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
  const width = Math.max(1, Math.min(px.ancho, Math.round((x1 - x0) / escala)));
  const height = Math.max(1, Math.min(px.alto, Math.round((y1 - y0) / escala)));
  const left = limitar(Math.round((x0 - ix) / escala), 0, px.ancho - width);
  const top = limitar(Math.round((y0 - iy) / escala), 0, px.alto - height);
  return { fuente: { left, top, width, height }, tamaño: { width: x1 - x0, height: y1 - y0 }, destino: { left: x0, top: y0 } };
}

/** Parte de una imagen colocada en (left, top) que cae dentro del lienzo; null si no cae nada. */
export function dentroDelLienzo(img: { width: number; height: number }, left: number, top: number, lienzo: { ancho: number; alto: number }): { extraer: Caja; destino: { left: number; top: number } } | null {
  const x0 = Math.max(0, left);
  const y0 = Math.max(0, top);
  const x1 = Math.min(lienzo.ancho, left + img.width);
  const y1 = Math.min(lienzo.alto, top + img.height);
  if (x1 <= x0 || y1 <= y0) return null;
  return { extraer: { left: x0 - left, top: y0 - top, width: x1 - x0, height: y1 - y0 }, destino: { left: x0, top: y0 } };
}

// Las mismas letras que usa el editor, con los ficheros de Windows.
const LETRAS: Record<ElementoTexto['fuente'], { familia: string; ficheros: [normal: string, negrita: string, cursiva: string, ambas: string] }> = {
  sans: { familia: 'Segoe UI', ficheros: ['segoeui.ttf', 'segoeuib.ttf', 'segoeuii.ttf', 'segoeuiz.ttf'] },
  serif: { familia: 'Georgia', ficheros: ['georgia.ttf', 'georgiab.ttf', 'georgiai.ttf', 'georgiaz.ttf'] },
  // Segoe Print no tiene cursiva: se usa la normal (o la negrita).
  manuscrita: { familia: 'Segoe Print', ficheros: ['segoepr.ttf', 'segoeprb.ttf', 'segoepr.ttf', 'segoeprb.ttf'] },
};

/** Letra de un texto para Pango (la librería de textos de sharp): descripción y fichero. */
export function letraDe(e: ElementoTexto): { descripcion: string; fichero: string } {
  const l = LETRAS[e.fuente] ?? LETRAS.sans;
  const estilo = (e.negrita ? ' Bold' : '') + (e.cursiva && e.fuente !== 'manuscrita' ? ' Italic' : '');
  return { descripcion: `${l.familia}${estilo} ${e.tamaño}`, fichero: l.ficheros[(e.negrita ? 1 : 0) + (e.cursiva ? 2 : 0)] };
}

/** Texto en el marcado de Pango, con su color. */
export function marcadoTexto(e: ElementoTexto): string {
  const esc = e.texto.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  const color = /^#[0-9a-f]{6}$/i.test(e.color) ? e.color : '#222222';
  return `<span foreground="${color}">${esc}</span>`;
}

export const ALINEACION_PANGO = { left: 'left', center: 'centre', right: 'right' } as const;
