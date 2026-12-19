import { describe, expect, it } from 'vitest';
import { dentroDelLienzo, letraDe, marcadoTexto, recorteFoto } from './album-impresion.ts';
import type { ElementoFoto, ElementoTexto } from './album-maqueta.ts';
import { pdfDeImagenes } from './pdf-imagenes.ts';

const ppmm = 300 / 25.4;
const lienzo = { ancho: Math.round(303 * ppmm), alto: Math.round(216 * ppmm) }; // A4 horizontal con 3 mm de sangrado
/** Iguales con un píxel de margen (la página se dibuja en píxeles enteros). */
const casi = <T extends object>(a: T, b: T) => {
  for (const k of Object.keys(b) as (keyof T)[]) expect(Math.abs(Number(a[k]) - Number(b[k])), String(k)).toBeLessThanOrEqual(1);
};
const foto = (extra: Partial<ElementoFoto> = {}): ElementoFoto => ({ id: 'f', tipo: 'foto', ruta: 'a.jpg', zoom: 1, cx: 0.5, cy: 0.5, x: 10, y: 10, ancho: 100, alto: 100, ...extra });

describe('recorteFoto', () => {
  it('una foto 4:3 en un marco cuadrado: se coge el centro, a lo alto entero', () => {
    const r = recorteFoto(foto(), { ancho: 4000, alto: 3000 }, ppmm, 3, lienzo)!;
    casi(r.fuente, { left: 500, top: 0, width: 3000, height: 3000 });
    expect(r.tamaño.width).toBe(r.tamaño.height);
    expect(r.tamaño.width).toBe(Math.round(113 * ppmm) - Math.round(13 * ppmm)); // el marco va de 10 a 110 mm, más 3 de sangrado
    expect(r.destino).toEqual({ left: Math.round(13 * ppmm), top: Math.round(13 * ppmm) });
  });
  it('con zoom se coge un trozo más pequeño de la foto, sin agrandarla entera', () => {
    const r = recorteFoto(foto({ zoom: 2 }), { ancho: 4000, alto: 3000 }, ppmm, 3, lienzo)!;
    casi(r.fuente, { left: 1250, top: 750, width: 1500, height: 1500 });
  });
  it('el encuadre mueve el trozo, sin salirse de la foto', () => {
    const r = recorteFoto(foto({ cx: 0, cy: 1 }), { ancho: 4000, alto: 3000 }, ppmm, 3, lienzo)!;
    expect(r.fuente.left).toBeLessThanOrEqual(1);
    const z = recorteFoto(foto({ zoom: 2, cx: 1, cy: 1 }), { ancho: 4000, alto: 3000 }, ppmm, 3, lienzo)!;
    expect(z.fuente.left + z.fuente.width).toBe(4000);
    expect(z.fuente.top + z.fuente.height).toBe(3000);
  });
  it('una foto que llega al sangrado se dibuja desde el borde del lienzo', () => {
    const r = recorteFoto(foto({ x: -3, y: -3, ancho: 303, alto: 216 }), { ancho: 6000, alto: 4000 }, ppmm, 3, lienzo)!;
    expect(r.destino).toEqual({ left: 0, top: 0 });
    expect(r.tamaño).toEqual({ width: lienzo.ancho, height: lienzo.alto });
  });
  it('lo que se sale del lienzo no se dibuja', () => {
    const r = recorteFoto(foto({ x: 250, ancho: 100 }), { ancho: 4000, alto: 4000 }, ppmm, 3, lienzo)!;
    expect(r.destino.left + r.tamaño.width).toBe(lienzo.ancho);
    expect(r.fuente.left).toBe(0);
    expect(r.fuente.width).toBeLessThan(4000);
    expect(recorteFoto(foto({ x: 400 }), { ancho: 4000, alto: 3000 }, ppmm, 3, lienzo)).toBeNull();
  });
});

describe('dentroDelLienzo', () => {
  it('recorta lo que se sale por la izquierda y por abajo', () => {
    expect(dentroDelLienzo({ width: 100, height: 50 }, -20, 980, { ancho: 1000, alto: 1000 })).toEqual({
      extraer: { left: 20, top: 0, width: 80, height: 20 },
      destino: { left: 0, top: 980 },
    });
    expect(dentroDelLienzo({ width: 100, height: 50 }, 1200, 0, { ancho: 1000, alto: 1000 })).toBeNull();
  });
});

describe('textos', () => {
  const texto = (extra: Partial<ElementoTexto>): ElementoTexto => ({
    id: 't', tipo: 'texto', x: 0, y: 0, ancho: 10, alto: 10, texto: 'Hola', tamaño: 12, fuente: 'serif', color: '#123456', alineacion: 'center', negrita: false, cursiva: false, rol: 'libre', ...extra,
  });
  it('elige la letra y el fichero según negrita y cursiva', () => {
    expect(letraDe(texto({}))).toEqual({ descripcion: 'Georgia 12', fichero: 'georgia.ttf' });
    expect(letraDe(texto({ negrita: true, cursiva: true, fuente: 'sans' }))).toEqual({ descripcion: 'Segoe UI Bold Italic 12', fichero: 'segoeuiz.ttf' });
    expect(letraDe(texto({ cursiva: true, fuente: 'manuscrita' }))).toEqual({ descripcion: 'Segoe Print 12', fichero: 'segoepr.ttf' });
  });
  it('escapa el texto y pone el color', () => {
    expect(marcadoTexto(texto({ texto: 'Tom & <Jerry>' }))).toBe('<span foreground="#123456">Tom &amp; &lt;Jerry&gt;</span>');
    expect(marcadoTexto(texto({ color: 'red"><b>' }))).toContain('#222222');
  });
});

describe('pdfDeImagenes', () => {
  const jpg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
  const pdf = pdfDeImagenes([
    { jpg, anchoPx: 10, altoPx: 7, anchoMm: 303, altoMm: 216, sangradoMm: 3 },
    { jpg, anchoPx: 10, altoPx: 7, anchoMm: 303, altoMm: 216, sangradoMm: 3 },
  ]);
  const txt = new TextDecoder('latin1').decode(pdf);
  it('tiene cabecera, dos páginas y su final', () => {
    expect(txt.startsWith('%PDF-1.4\n')).toBe(true);
    expect(txt.match(/\/Type \/Page /g)).toHaveLength(2);
    expect(txt).toContain('/Count 2');
    expect(txt.trimEnd().endsWith('%%EOF')).toBe(true);
  });
  it('mide en puntos, con el corte dentro del sangrado', () => {
    expect(txt).toContain('/MediaBox [0 0 858.898 612.283]');
    expect(txt).toContain('/TrimBox [8.504 8.504 850.394 603.78]');
  });
  it('la tabla xref apunta al principio de cada objeto', () => {
    const inicio = Number(/startxref\n(\d+)/.exec(txt)![1]);
    expect(txt.slice(inicio, inicio + 4)).toBe('xref');
    const filas = txt.slice(inicio).split('\n').slice(3, 3 + 7);
    filas.forEach((fila, i) => {
      const pos = Number(fila.slice(0, 10));
      expect(txt.slice(pos, pos + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`);
    });
  });
  it('mete el JPEG tal cual', () => {
    const i = txt.indexOf('stream\n\xff\xd8');
    expect(i).toBeGreaterThan(0);
  });
});
