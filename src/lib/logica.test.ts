import { describe, expect, it } from 'vitest';
import { hoyLocal } from './fecha.ts';
import { calcularRacha, type Registro } from './racha.ts';
import { esCorrecta, huella, normalizarNumero, normalizarTexto } from './respuesta.ts';
import { validarReto } from './validar.ts';

describe('normalizar', () => {
  it('ignora mayúsculas, tildes, signos y artículo inicial', () => {
    expect(normalizarTexto('  ¡Un  AGUJERO! ')).toBe('agujero');
    expect(normalizarTexto('El camión')).toBe('camion');
    expect(normalizarTexto('No hay humo')).toBe('no hay humo');
  });

  it('extrae el número', () => {
    expect(normalizarNumero('2 kilos')).toBe('2');
    expect(normalizarNumero('2,50')).toBe('2.5');
    expect(normalizarNumero('05')).toBe('5');
    expect(normalizarNumero('dos')).toBe('');
  });
});

describe('respuestas', () => {
  it('acepta variantes de la misma respuesta y depende de la fecha', async () => {
    const h = (await huella('2026-12-11', 'texto', 'agujero'))!;
    expect(await esCorrecta('2026-12-11', 'texto', [h], 'Un agujero.')).toBe(true);
    expect(await esCorrecta('2026-12-11', 'texto', [h], 'pozo')).toBe(false);
    expect(await esCorrecta('2026-12-12', 'texto', [h], 'agujero')).toBe(false);
  });

  it('no acepta respuestas vacías', async () => {
    expect(await huella('2026-12-11', 'numero', 'nada')).toBeNull();
  });
});

describe('racha', () => {
  const fechas = ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05'];
  const resuelto = (...dias: string[]): Registro =>
    Object.fromEntries(dias.map((d) => [d, { intentos: 1, pistas: 0, resueltoEl: d }]));

  it('los días sin reto no rompen la racha', () => {
    expect(calcularRacha(fechas, resuelto('2026-12-02', '2026-12-04', '2026-12-05'), '2026-12-05')).toEqual({
      actual: 3,
      mejor: 3,
    });
  });

  it('el reto de hoy pendiente no rompe la racha, el de ayer sí', () => {
    const registro = resuelto('2026-12-01', '2026-12-02', '2026-12-04');
    expect(calcularRacha(fechas, registro, '2026-12-05').actual).toBe(3);
    expect(calcularRacha(fechas, resuelto('2026-12-01', '2026-12-02'), '2026-12-05')).toEqual({
      actual: 0,
      mejor: 2,
    });
  });

  it('un reto resuelto otro día no cuenta', () => {
    const registro: Registro = { '2026-12-05': { intentos: 1, pistas: 0, resueltoEl: '2026-12-06' } };
    expect(calcularRacha(fechas, registro, '2026-12-06').actual).toBe(0);
  });

  it('ignora retos futuros', () => {
    expect(calcularRacha(fechas, resuelto('2026-12-01'), '2026-12-01').actual).toBe(1);
  });
});

describe('validarReto', () => {
  it('detecta opciones con más de una correcta', async () => {
    const fecha = '2026-12-20';
    const a = (await huella(fecha, 'opciones', 'A'))!;
    const b = (await huella(fecha, 'opciones', 'B'))!;
    const reto = { tipo: 'opciones', titulo: 't', enunciado: 'e', opciones: ['A', 'B'], respuestas: [a, b] };
    expect(await validarReto(fecha, reto)).toContain('debe haber exactamente una opción correcta (hay 2)');
    expect(await validarReto(fecha, { ...reto, respuestas: [a] })).toEqual([]);
  });

  it('rechaza respuestas en claro', async () => {
    const errores = await validarReto('2026-12-20', { tipo: 'texto', titulo: 't', enunciado: 'e', respuestas: ['pera'] });
    expect(errores).toHaveLength(1);
  });
});

it('hoyLocal usa la fecha local', () => {
  expect(hoyLocal(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
});
