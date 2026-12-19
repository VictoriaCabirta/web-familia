import { describe, expect, it } from 'vitest';
import { deFechas, elegirRepresentantes, type FotoAlbum, proponerAlbumes, trozosPorAños } from './albumes.ts';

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

  it('los álbumes hechos a mano van primero, con todas sus fotos (sin mínimo ni máximo) y en orden', () => {
    const fotos = delMes(2019, 5, 15);
    const tarde = foto('2019-04-01', { rafaga: 1 });
    const otraDeRafaga = foto('2019-04-01', { rafaga: 1 });
    const muchas = Array.from({ length: 40 }, (_, i) => foto('2018-01-' + String((i % 28) + 1).padStart(2, '0')));
    const albumes = proponerAlbumes(fotos, opciones, {
      propios: [
        { nombre: 'Cumpleaños', fotos: [fotos[3], tarde, otraDeRafaga, fotos[3]], avisos: ['Un aviso'] },
        { nombre: '  ', fotos: muchas },
        { nombre: 'Vacío', fotos: [] },
      ],
    });
    // Primero los hechos a mano (entre ellos, por fechas).
    expect(albumes.slice(0, 2).map((x) => x.tipo)).toEqual(['propio', 'propio']);
    const a = albumes.find((x) => x.titulo === 'Cumpleaños')!;
    const b = albumes.find((x) => x.id === 'propio-2')!;
    expect(a.id).toBe('propio-1');
    // Las dos de la misma ráfaga entran (las eligió alguien), la repetida una vez, en orden de fecha.
    expect(a.fotos).toEqual([tarde.ruta, otraDeRafaga.ruta, fotos[3].ruta]);
    expect(a.avisos).toContain('Un aviso');
    expect(a.avisos.some((x) => x.includes('mínimo'))).toBe(false);
    expect([b.tipo, b.titulo, b.fotos.length, b.reserva.length]).toEqual(['propio', 'Álbum 2', 40, 0]);
    expect(albumes.filter((x) => x.tipo === 'propio')).toHaveLength(2);
    // No quitan fotos a los demás álbumes.
    expect(albumes.find((x) => x.tipo === 'año')!.fotos).toHaveLength(15);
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

describe('salidas en las propuestas', () => {
  it('un álbum de Google Fotos de pocos días con bastantes fotos es su propio álbum, con su nombre', () => {
    const roma = Array.from({ length: 12 }, (_, i) => foto(`2019-04-${String(10 + (i % 3)).padStart(2, '0')}`, { albumes: ['roma 2019'] }));
    const albumes = proponerAlbumes([...roma, ...delMes(2019, 9, 12)], opciones);
    expect(albumes.map((a) => [a.tipo, a.titulo, a.fotos.length])).toEqual([
      ['salida', 'Roma 2019', 12],
      ['año', 'Álbum de 2019', 12],
    ]);
  });
  it('una salida pequeña se queda en el álbum del año, con su nombre como título de página', () => {
    const cumple = Array.from({ length: 4 }, () => foto('2019-03-05', { albumes: ['cumple de la abuela'] }));
    const [a] = proponerAlbumes([...cumple, ...delMes(2019, 9, 12)], opciones);
    expect(a.tipo).toBe('año');
    expect(a.fotos).toHaveLength(16);
    expect(a.titulosPagina).toEqual({ '2019-03-05': 'Cumple de la abuela' });
  });
  it('los viajes y excursiones pequeños de un año se juntan', () => {
    const LEJOS: [number, number] = [41.3874, 2.1686];
    const casa = Array.from({ length: 12 }, (_, i) => foto(`2019-01-${String(i + 1).padStart(2, '0')}`, { lugar: [40.4168, -3.7038] }));
    const viaje = ['2019-08-10', '2019-08-11', '2019-08-12'].flatMap((d) => Array.from({ length: 2 }, () => foto(d, { lugar: LEJOS })));
    const excursion = [foto('2019-10-04', { lugar: LEJOS, hora: '09:00:00' }), ...Array.from({ length: 4 }, () => foto('2019-10-04', { lugar: LEJOS, hora: '18:00:00' }))];
    const albumes = proponerAlbumes([...casa, ...viaje, ...excursion], opciones);
    expect(albumes.map((a) => [a.tipo, a.titulo, a.fotos.length])).toEqual([
      ['año', 'Álbum de 2019', 12],
      ['salidas', 'Viajes y excursiones de 2019', 11],
    ]);
    expect(albumes[1].titulosPagina).toEqual({ '2019-08-10': 'Viaje del 10 al 12 de agosto de 2019', '2019-10-04': 'Excursión del 4 de octubre de 2019' });
  });
  it('un álbum temático de Google Fotos se propone aparte, sin quitar fotos a los demás', () => {
    const perro = [...delMes(2018, 5, 6), ...delMes(2019, 5, 6)].map((f) => ({ ...f, albumes: ['el perro'] }));
    const albumes = proponerAlbumes(perro, opciones);
    expect(albumes.map((a) => [a.tipo, a.titulo, a.fotos.length])).toEqual([
      ['años', 'Álbum de 2018 a 2019', 12],
      ['google', 'El perro', 12],
    ]);
  });
  it('fechas de una salida', () => {
    expect(deFechas('2019-08-10', '2019-08-12')).toBe('del 10 al 12 de agosto de 2019');
    expect(deFechas('2019-07-30', '2019-08-02')).toBe('del 30 de julio al 2 de agosto de 2019');
    expect(deFechas('2019-12-30', '2020-01-02')).toBe('del 30 de diciembre de 2019 al 2 de enero de 2020');
  });
});

describe('personas', () => {
  it('un álbum por persona con bastantes fotos, sin quitar fotos a los demás', () => {
    const fotos = delMes(2019, 5, 15);
    const albumes = proponerAlbumes(fotos, opciones, { personas: [{ nombre: 'Ana', fotos: fotos.slice(0, 12).map((f) => f.ruta) }, { nombre: 'Luis', fotos: [fotos[0].ruta] }] });
    expect(albumes.map((a) => [a.tipo, a.titulo, a.fotos.length])).toEqual([
      ['año', 'Álbum de 2019', 15],
      ['persona', 'Ana', 12],
    ]);
  });
  it('si pasa del máximo, se parte por años seguidos', () => {
    const fotos = [...delMes(2017, 5, 20), ...delMes(2018, 5, 8), ...delMes(2019, 5, 25)];
    const albumes = proponerAlbumes(fotos, opciones, { personas: [{ nombre: 'Ana', fotos: fotos.map((f) => f.ruta) }] }).filter((a) => a.tipo === 'persona');
    expect(albumes.map((a) => [a.titulo, a.fotos.length])).toEqual([
      ['Ana: 2017 a 2018', 28],
      ['Ana: 2019', 25],
    ]);
    expect(new Set(albumes.map((a) => a.id)).size).toBe(2);
  });
  it('trozosPorAños: un año que no cabe va solo', () => {
    const fotos = [...delMes(2017, 5, 5), ...delMes(2018, 5, 28), ...delMes(2018, 6, 10), ...delMes(2019, 5, 5)];
    expect(trozosPorAños(fotos, 30).map((t) => t.length)).toEqual([5, 38, 5]);
  });
});
