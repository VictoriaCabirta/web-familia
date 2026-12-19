import { describe, expect, it } from 'vitest';
import { buscarSalidas, casaDe, type FotoConSenales, OPCIONES_SALIDAS, tramos } from './salidas.ts';

let n = 0;
const foto = (dia: string, extra: Partial<FotoConSenales> = {}): FotoConSenales => ({ ruta: `f${++n}.jpg`, dia, hora: '12:00:00', ...extra });
const CASA: [number, number] = [40.4168, -3.7038]; // Madrid
const LEJOS: [number, number] = [41.3874, 2.1686]; // Barcelona, a unos 500 km
const cerca = (i: number): [number, number] => [CASA[0] + (i % 3) * 0.001, CASA[1]];
/** Una foto en casa en cada uno de `dias` días de 2019, de dos en dos días. */
const enCasa = (dias: number) => Array.from({ length: dias }, (_, i) => foto(new Date(Date.UTC(2019, 0, 1 + i * 2)).toISOString().slice(0, 10), { lugar: cerca(i) }));

describe('tramos', () => {
  it('junta días seguidos y deja pasar un hueco de un día', () => {
    expect(tramos(['2019-05-01', '2019-05-02', '2019-05-04', '2019-05-08'])).toEqual([['2019-05-01', '2019-05-02', '2019-05-04'], ['2019-05-08']]);
    expect(tramos(['2019-05-01', '2019-05-03'], 0)).toEqual([['2019-05-01'], ['2019-05-03']]);
  });
});

describe('casaDe', () => {
  it('es el lugar con más días con fotos', () => {
    const casa = casaDe([...enCasa(10), foto('2019-08-01', { lugar: LEJOS }), foto('2019-08-01', { lugar: LEJOS })])!;
    expect(Math.abs(casa[0] - CASA[0])).toBeLessThan(0.01);
  });
  it('con muy pocos días con lugar no se sabe', () => {
    expect(casaDe(enCasa(3))).toBeNull();
  });
});

describe('buscarSalidas', () => {
  it('varios días seguidos lejos de casa son un viaje, también el día sin GPS de en medio', () => {
    const viaje = [
      foto('2019-08-10', { lugar: LEJOS }),
      foto('2019-08-11'), // sin GPS (otra cámara)
      foto('2019-08-12', { lugar: LEJOS }),
    ];
    const { salidas, casa } = buscarSalidas([...enCasa(20), ...viaje]);
    expect(casa).toBe(true);
    expect(salidas).toEqual([{ tipo: 'viaje', nombre: null, dias: ['2019-08-10', '2019-08-11', '2019-08-12'], rutas: viaje.map((f) => f.ruta) }]);
  });
  it('un día lejos con fotos de varias horas es una excursión; una visita corta, no', () => {
    const excursion = [foto('2019-09-01', { lugar: LEJOS, hora: '10:00:00' }), foto('2019-09-01', { lugar: LEJOS, hora: '17:30:00' })];
    const corta = [foto('2019-10-01', { lugar: LEJOS, hora: '10:00:00' }), foto('2019-10-01', { lugar: LEJOS, hora: '10:40:00' })];
    const { salidas } = buscarSalidas([...enCasa(20), ...excursion, ...corta]);
    expect(salidas.map((s) => [s.tipo, s.dias[0]])).toEqual([['excursión', '2019-09-01']]);
  });
  it('sin GPS no hay viajes ni excursiones por lugar', () => {
    const { salidas, casa } = buscarSalidas([foto('2019-08-10'), foto('2019-08-11')]);
    expect(casa).toBe(false);
    expect(salidas).toEqual([]);
  });
  it('un álbum de Google Fotos de pocos días es una salida con su nombre; uno largo, temático', () => {
    const roma = [foto('2019-04-10', { albumes: ['roma 2019'] }), foto('2019-04-13', { albumes: ['roma 2019'] })];
    const perro = [foto('2018-01-01', { albumes: ['el perro'] }), foto('2019-06-01', { albumes: ['el perro'] })];
    const { salidas, tematicos } = buscarSalidas([...roma, ...perro, foto('2019-04-11')]);
    expect(salidas).toEqual([{ tipo: 'salida', nombre: 'roma 2019', dias: ['2019-04-10', '2019-04-13'], rutas: roma.map((f) => f.ruta) }]);
    expect(tematicos).toEqual([{ nombre: 'el perro', rutas: perro.map((f) => f.ruta) }]);
  });
  it('el álbum de Google manda: sus fotos no se repiten en un viaje por GPS', () => {
    const viaje = [foto('2019-08-10', { lugar: LEJOS, albumes: ['playa'] }), foto('2019-08-11', { lugar: LEJOS }), foto('2019-08-11', { lugar: LEJOS })];
    const { salidas } = buscarSalidas([...enCasa(20), ...viaje]);
    expect(salidas.map((s) => [s.tipo, s.rutas.length])).toEqual([['salida', 1], ['viaje', 2]]);
    const rutas = salidas.flatMap((s) => s.rutas);
    expect(new Set(rutas).size).toBe(rutas.length);
  });
  it('días seguidos con muchas más fotos de lo normal son una racha', () => {
    const normales = Array.from({ length: 30 }, (_, i) => foto(`2019-02-${String((i % 28) + 1).padStart(2, '0')}`));
    const racha = ['2019-07-01', '2019-07-02', '2019-07-03'].flatMap((d) => Array.from({ length: 20 }, () => foto(d)));
    const dosDias = ['2019-07-20', '2019-07-21'].flatMap((d) => Array.from({ length: 20 }, () => foto(d)));
    const { salidas } = buscarSalidas([...normales, ...racha, ...dosDias]);
    expect(salidas.map((s) => [s.tipo, s.dias.length, s.rutas.length])).toEqual([['racha', 3, 60]]);
    expect(OPCIONES_SALIDAS.diasRacha).toBe(3);
  });
});
