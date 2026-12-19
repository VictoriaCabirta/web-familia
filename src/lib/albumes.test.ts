import { describe, expect, it } from 'vitest';
import { elegirRepresentantes, type FotoAlbum, proponerAlbumes } from './albumes.ts';

let n = 0;
const foto = (dia: string, extra: Partial<FotoAlbum> = {}): FotoAlbum => ({
  ruta: `f${String(++n).padStart(5, '0')}.jpg`,
  dia,
  hora: '12:00:00',
  puntuacion: 0.5,
  favorita: false,
  descripcion: null,
  ...extra,
});
/** `cuantas` fotos repartidas en días distintos del mes (máximo 28 por mes, una por día). */
const delMes = (año: number, mes: number, cuantas: number) =>
  Array.from({ length: cuantas }, (_, i) => foto(`${año}-${String(mes).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`, { hora: `${String(i % 24).padStart(2, '0')}:00:00` }));
const opciones = { min: 10, max: 30 };

describe('elegirRepresentantes', () => {
  it('de una ráfaga se queda la mejor, y las demás son alternativas', () => {
    const a = foto('2019-05-12', { rafaga: 1, puntuacion: 0.4 });
    const b = foto('2019-05-12', { rafaga: 1, puntuacion: 0.9 });
    const c = foto('2019-05-12');
    const { elegidas, alternativas } = elegirRepresentantes([a, b, c]);
    expect(elegidas.map((f) => f.ruta).sort()).toEqual([b.ruta, c.ruta].sort());
    expect(alternativas.get(b.ruta)).toEqual([a.ruta]);
  });
  it('se quedan todas las favoritas y las que tienen descripción', () => {
    const a = foto('2019-05-12', { rafaga: 2, favorita: true, puntuacion: 0.1 });
    const b = foto('2019-05-12', { rafaga: 2, descripcion: 'En la playa' });
    const c = foto('2019-05-12', { rafaga: 2, puntuacion: 0.9 });
    const { elegidas, alternativas } = elegirRepresentantes([a, b, c]);
    expect(elegidas.map((f) => f.ruta).sort()).toEqual([a.ruta, b.ruta].sort());
    expect(alternativas.get(a.ruta)).toEqual([c.ruta]);
  });
  it('las parecidas solo se juntan si son del mismo día', () => {
    const a = foto('2019-05-12', { parecidas: 3 });
    const b = foto('2020-05-12', { parecidas: 3 });
    expect(elegirRepresentantes([a, b]).elegidas).toHaveLength(2);
  });
  it('une una ráfaga con las parecidas de una de sus fotos', () => {
    const a = foto('2019-05-12', { rafaga: 4 });
    const b = foto('2019-05-12', { rafaga: 4, parecidas: 5 });
    const c = foto('2019-05-12', { parecidas: 5, puntuacion: 0.9 });
    expect(elegirRepresentantes([a, b, c]).elegidas.map((f) => f.ruta)).toEqual([c.ruta]);
  });
});

describe('proponerAlbumes', () => {
  it('un año que cabe es un álbum del año', () => {
    const albumes = proponerAlbumes([...delMes(2019, 3, 8), ...delMes(2019, 7, 8)], opciones);
    expect(albumes.map((a) => [a.tipo, a.titulo, a.fotos.length])).toEqual([['año', 'Álbum de 2019', 16]]);
  });

  it('un día con muchas fotos es su propio álbum, y su descripción es el título', () => {
    const boda = Array.from({ length: 12 }, () => foto('2019-06-15'));
    const albumes = proponerAlbumes([...boda, ...delMes(2019, 3, 12)], opciones, { titulosDias: { '2019-06-15': 'La boda' } });
    expect(albumes.map((a) => [a.tipo, a.titulo, a.fotos.length])).toEqual([
      ['año', 'Álbum de 2019', 12],
      ['día', 'La boda', 12],
    ]);
  });

  it('un año que no cabe se parte en estaciones y vuelve a juntar las que caben', () => {
    // invierno 12, primavera 8, verano 25, otoño 14: total 59 > 30.
    const fotos = [...delMes(2019, 1, 12), ...delMes(2019, 4, 8), ...delMes(2019, 7, 25), ...delMes(2019, 10, 14)];
    const albumes = proponerAlbumes(fotos, opciones);
    expect(albumes.map((a) => [a.titulo, a.fotos.length])).toEqual([
      ['Invierno y primavera de 2019', 20],
      ['Verano de 2019', 25],
      ['Otoño de 2019', 14],
    ]);
    expect(albumes.every((a) => a.reserva.length === 0)).toBe(true);
  });

  it('una estación que no cabe se parte en meses', () => {
    const fotos = [...delMes(2019, 6, 20), ...delMes(2019, 7, 20), ...delMes(2019, 8, 15)];
    const albumes = proponerAlbumes(fotos, opciones);
    expect(albumes.map((a) => [a.titulo, a.fotos.length])).toEqual([
      ['Junio de 2019', 20],
      ['Julio de 2019', 20],
      ['Agosto de 2019', 15],
    ]);
  });

  it('las fotos sueltas del año se juntan en «el resto del año»', () => {
    // verano 28 y otoño 28 no caben juntos; invierno 5 y diciembre 6 no llegan al mínimo.
    const fotos = [...delMes(2019, 1, 5), ...delMes(2019, 7, 28), ...delMes(2019, 10, 28), ...delMes(2019, 12, 6)];
    const albumes = proponerAlbumes(fotos, opciones);
    expect(albumes.map((a) => [a.tipo, a.titulo, a.fotos.length])).toEqual([
      ['resto', '2019: el resto del año', 11],
      ['estación', 'Verano de 2019', 28],
      ['estación', 'Otoño de 2019', 28],
    ]);
  });

  it('si las sueltas no llegan al mínimo, van con el trozo más pequeño', () => {
    const fotos = [...delMes(2019, 1, 3), ...delMes(2019, 7, 28), ...delMes(2019, 10, 20)];
    const albumes = proponerAlbumes(fotos, opciones);
    expect(albumes.map((a) => [a.titulo, a.fotos.length])).toEqual([
      ['De enero a octubre de 2019', 23],
      ['Verano de 2019', 28],
    ]);
  });

  it('un mes que no cabe se queda con las mejores y el resto va a la reserva', () => {
    const fotos = delMes(2019, 12, 28).concat(delMes(2019, 12, 12));
    fotos[0].favorita = true;
    fotos[0].puntuacion = 0;
    const [a] = proponerAlbumes(fotos, opciones);
    expect(a.titulo).toBe('Diciembre de 2019');
    expect([a.fotos.length, a.reserva.length]).toEqual([30, 10]);
    expect(a.fotos).toContain(fotos[0].ruta);
    expect(a.portada).toBe(fotos[0].ruta);
    expect(a.avisos.join(' ')).toMatch(/reserva/);
  });

  it('los años con pocas fotos se juntan con los de al lado', () => {
    const fotos = [...delMes(2005, 5, 4), ...delMes(2006, 5, 4), ...delMes(2007, 5, 4), ...delMes(2008, 5, 20), ...delMes(2010, 5, 3)];
    const albumes = proponerAlbumes(fotos, opciones);
    expect(albumes.map((a) => [a.tipo, a.titulo, a.fotos.length, a.avisos.length])).toEqual([
      ['años', 'Álbum de 2005 a 2007', 12, 0],
      ['año', 'Álbum de 2008', 20, 0],
      ['año', 'Álbum de 2010', 3, 1],
    ]);
  });

  it('los grupos propios con bastantes fotos también se proponen, sin quitar fotos a los demás', () => {
    const fotos = delMes(2019, 5, 15);
    const albumes = proponerAlbumes(fotos, opciones, { grupos: [{ nombre: 'Primos', fotos: fotos.slice(0, 11).map((f) => f.ruta) }, { nombre: 'Pocos', fotos: [fotos[0].ruta] }] });
    expect(albumes.map((a) => [a.tipo, a.titulo, a.fotos.length])).toEqual([
      ['año', 'Álbum de 2019', 15],
      ['grupo', 'Primos', 11],
    ]);
  });

  it('cada foto va a un solo álbum (salvo los grupos propios) y los identificadores no se repiten', () => {
    const fotos = [...delMes(2019, 1, 28), ...delMes(2019, 2, 28), ...delMes(2019, 6, 9), ...delMes(2019, 9, 28), ...delMes(2020, 3, 5)];
    const albumes = proponerAlbumes(fotos, opciones);
    const todas = albumes.flatMap((a) => [...a.fotos, ...a.reserva]);
    expect(new Set(todas).size).toBe(todas.length);
    expect(todas.length).toBe(fotos.length);
    expect(new Set(albumes.map((a) => a.id)).size).toBe(albumes.length);
  });

  it('rechaza opciones imposibles', () => {
    expect(() => proponerAlbumes([], { min: 50, max: 10 })).toThrow();
  });
});
