import { describe, expect, it } from 'vitest';
import {
  type AlbumPropuesto,
  avisosElemento,
  type ElementoFoto,
  type ElementoTexto,
  encuadre,
  fotosPorPagina,
  marcos,
  maquetarInicial,
  maquetarPagina,
  pppEfectivos,
  PRODUCTOS,
} from './album-maqueta.ts';

const a4 = PRODUCTOS[0];
const area = { x: 10, y: 10, ancho: 277, alto: 190 };
const dentro = (r: { x: number; y: number; ancho: number; alto: number }, a = area) =>
  r.x >= a.x - 1e-9 && r.y >= a.y - 1e-9 && r.x + r.ancho <= a.x + a.ancho + 1e-9 && r.y + r.alto <= a.y + a.alto + 1e-9;
const solapan = (a: { x: number; y: number; ancho: number; alto: number }, b: typeof a) =>
  a.x < b.x + b.ancho - 1e-9 && b.x < a.x + a.ancho - 1e-9 && a.y < b.y + b.alto - 1e-9 && b.y < a.y + a.alto - 1e-9;

describe('marcos', () => {
  it.each([1, 2, 3, 4, 5, 6])('%i fotos: dentro del área y sin solaparse', (n) => {
    for (const a of [area, { x: 10, y: 10, ancho: 190, alto: 277 }]) {
      const rs = marcos(n, a, 5);
      expect(rs).toHaveLength(n);
      for (const r of rs) expect(dentro(r, a)).toBe(true);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(solapan(rs[i], rs[j])).toBe(false);
    }
  });
  it('dos fotos en una página horizontal van una al lado de la otra', () => {
    const [a, b] = marcos(2, area, 5);
    expect(a.y).toBe(b.y);
    expect(b.x).toBeGreaterThan(a.x);
  });
});

describe('maquetarPagina', () => {
  let n = 0;
  const id = () => `x${++n}`;
  it('pone el pie debajo de su foto y enlazado a ella', () => {
    const els = maquetarPagina([{ ruta: 'a.jpg', pie: 'En la playa' }, { ruta: 'b.jpg' }], null, a4, id);
    const fotos = els.filter((e): e is ElementoFoto => e.tipo === 'foto');
    const [pie] = els.filter((e): e is ElementoTexto => e.tipo === 'texto');
    expect(fotos).toHaveLength(2);
    expect(pie).toMatchObject({ rol: 'pie', texto: 'En la playa', deFoto: fotos[0].id, pieOriginal: 'En la playa' });
    expect(pie.y).toBeGreaterThanOrEqual(fotos[0].y + fotos[0].alto);
    expect(solapan(pie, fotos[0])).toBe(false);
  });
  it('el título va arriba y las fotos debajo, todo dentro del margen', () => {
    const els = maquetarPagina([{ ruta: 'a.jpg' }, { ruta: 'b.jpg' }, { ruta: 'c.jpg' }], 'La boda', a4, id);
    const titulo = els.find((e) => e.tipo === 'texto')!;
    expect(titulo).toMatchObject({ rol: 'titulo', texto: 'La boda' });
    for (const e of els) {
      expect(dentro(e)).toBe(true);
      if (e !== titulo) expect(e.y).toBeGreaterThan(titulo.y + titulo.alto);
    }
    expect(els.every((e) => avisosElemento(e, a4, { ancho: 4000, alto: 3000 }).length === 0)).toBe(true);
  });
});

describe('encuadre y ppp', () => {
  it('la foto cubre el marco entero sin deformarse', () => {
    const e = encuadre({ ancho: 4000, alto: 3000 }, { ancho: 100, alto: 100 }, 1, 0.5, 0.5);
    expect(e.alto).toBeCloseTo(100);
    expect(e.ancho).toBeCloseTo(133.33, 1);
    expect(e.x).toBeCloseTo(-16.67, 1); // centrada
    expect(e.y).toBe(0);
  });
  it('no deja huecos aunque el centro pedido esté en el borde', () => {
    const e = encuadre({ ancho: 4000, alto: 3000 }, { ancho: 100, alto: 100 }, 2, 0, 1);
    expect(e.x).toBe(0);
    expect(e.y + e.alto).toBeCloseTo(100);
  });
  it('los ppp bajan al agrandar el marco o hacer zoom', () => {
    expect(pppEfectivos({ ancho: 3508, alto: 2480 }, { ancho: 297, alto: 210 }, 1)).toBe(300);
    expect(pppEfectivos({ ancho: 3508, alto: 2480 }, { ancho: 297, alto: 210 }, 2)).toBe(150);
  });
});

describe('avisosElemento', () => {
  const foto: ElementoFoto = { id: 'f', tipo: 'foto', ruta: 'a.jpg', zoom: 1, cx: 0.5, cy: 0.5, x: 10, y: 10, ancho: 277, alto: 190 };
  it('avisa de las fotos que se verán pixeladas', () => {
    expect(avisosElemento(foto, a4, { ancho: 4000, alto: 3000 })).toEqual([]);
    expect(avisosElemento(foto, a4, { ancho: 1600, alto: 1200 })[0].nivel).toBe('ámbar');
    expect(avisosElemento(foto, a4, { ancho: 800, alto: 600 })[0].nivel).toBe('rojo');
  });
  it('avisa de los textos fuera del margen y de lo que se sale de la página', () => {
    const texto = maquetarPagina([{ ruta: 'a.jpg', pie: 'x' }], null, a4, () => 't').find((e) => e.tipo === 'texto')!;
    expect(avisosElemento({ ...texto, x: 2 }, a4, undefined)[0].nivel).toBe('rojo');
    expect(avisosElemento({ ...foto, x: 400 }, a4, { ancho: 4000, alto: 3000 })[0].texto).toMatch(/fuera de la página/);
    // Una foto puede llegar al sangrado: no es un aviso.
    expect(avisosElemento({ ...foto, x: -3, y: -3, ancho: 303, alto: 216 }, a4, { ancho: 6000, alto: 4000 })).toEqual([]);
  });
});

describe('maquetarInicial', () => {
  const fotos = (n: number, dia = '2019-05-12') => Array.from({ length: n }, (_, i) => ({ ruta: `${dia}-${i}.jpg`, dia }));
  const album = (extra: Partial<AlbumPropuesto>): AlbumPropuesto => ({ id: 'a', titulo: 'Álbum de 2019', fotos: fotos(80), reserva: [], portada: '2019-05-12-0.jpg', titulosDias: {}, ...extra });

  it('fotos por página según el tamaño del álbum', () => {
    expect([40, 80, 100, 150, 400].map(fotosPorPagina)).toEqual([1, 2, 3, 4, 4]);
  });
  it('portada con el título y todas las fotos en páginas, una vez cada una', () => {
    const p = maquetarInicial(album({ reserva: [{ ruta: 'r.jpg' }] }), a4, 'C:/fotos');
    expect(p.paginas[0].elementos.find((e) => e.tipo === 'texto')).toMatchObject({ texto: 'Álbum de 2019', rol: 'titulo' });
    const rutas = p.paginas.slice(1).flatMap((pg) => pg.elementos.filter((e): e is ElementoFoto => e.tipo === 'foto').map((e) => e.ruta));
    expect(rutas).toEqual(fotos(80).map((f) => f.ruta));
    expect(p.paginas).toHaveLength(41);
    expect(p.bandeja).toEqual(['r.jpg']);
    expect(new Set(p.paginas.flatMap((pg) => pg.elementos.map((e) => e.id))).size).toBe(p.paginas.reduce((n, pg) => n + pg.elementos.length, 0));
  });
  it('una favorita va sola en su página', () => {
    const fs = fotos(80).map((f, i) => ({ ...f, favorita: i === 5 }));
    const p = maquetarInicial(album({ fotos: fs }), a4, 'C:/fotos');
    const pg = p.paginas.find((pg) => pg.elementos.some((e) => e.tipo === 'foto' && e.ruta === fs[5].ruta))!;
    expect(pg.elementos.filter((e) => e.tipo === 'foto')).toHaveLength(1);
  });
  it('un día con descripción empieza página con su título, también si empieza por una favorita', () => {
    const fs = [...fotos(3, '2019-05-12'), ...fotos(3, '2019-05-13').map((f, i) => ({ ...f, favorita: i === 0 }))];
    const p = maquetarInicial(album({ fotos: [...fs, ...fotos(74, '2019-06-01')], titulosDias: { '2019-05-13': 'Excursión' } }), a4, 'C:/fotos');
    const conTitulo = p.paginas.slice(1).find((pg) => pg.elementos.some((e) => e.tipo === 'texto' && e.texto === 'Excursión'))!;
    expect(conTitulo.elementos.filter((e) => e.tipo === 'foto').map((e) => (e as ElementoFoto).ruta)).toEqual(['2019-05-13-0.jpg']);
  });
});
