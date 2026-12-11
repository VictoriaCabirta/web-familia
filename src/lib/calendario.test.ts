import { describe, expect, it } from 'vitest';
import { diasDelMes, disponer, estadoDia, mesesEntre, nombreMes, sumarMeses } from './calendario.ts';

describe('meses', () => {
  it('cuenta los días de cada mes', () => {
    expect(diasDelMes('2026-12')).toHaveLength(31);
    expect(diasDelMes('2027-02')).toHaveLength(28);
    expect(diasDelMes('2028-02').at(-1)).toBe('2028-02-29');
  });

  it('pasa de año al sumar meses', () => {
    expect(sumarMeses('2026-12', 1)).toBe('2027-01');
    expect(sumarMeses('2027-01', -1)).toBe('2026-12');
    expect(mesesEntre('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('nombra el mes en español', () => {
    expect(nombreMes('2026-12')).toBe('Diciembre 2026');
  });
});

describe('estadoDia', () => {
  const hoy = '2026-12-11';
  it('distingue hecho, hoy, pendiente, futuro y sin reto', () => {
    expect(estadoDia('2026-12-05', hoy, true, true)).toBe('hecho');
    expect(estadoDia(hoy, hoy, true, true)).toBe('hecho');
    expect(estadoDia(hoy, hoy, true, false)).toBe('hoy');
    expect(estadoDia('2026-12-05', hoy, true, false)).toBe('pendiente');
    expect(estadoDia('2026-12-20', hoy, true, false)).toBe('futuro');
    expect(estadoDia('2026-12-05', hoy, false, false)).toBe('sin-reto');
  });
});

describe('disponer', () => {
  it.each([
    [390, 640, 31],
    [1280, 620, 31],
    [700, 700, 28],
  ])('en %ix%i coloca %i puntos dentro del área y en zigzag', (ancho, alto, n) => {
    const { puntos, radio, columnas, camino } = disponer(ancho, alto, n);
    expect(puntos).toHaveLength(n);
    for (const { x, y } of puntos) {
      expect(x - radio).toBeGreaterThanOrEqual(0);
      expect(x + radio).toBeLessThanOrEqual(ancho);
      expect(y - radio).toBeGreaterThanOrEqual(0);
      expect(y + radio).toBeLessThanOrEqual(alto);
    }
    // La segunda fila empieza en la columna donde acabó la primera.
    expect(puntos[columnas].x).toBe(puntos[columnas - 1].x);
    expect(puntos[columnas].y).toBeGreaterThan(puntos[columnas - 1].y);
    expect(camino.startsWith(`M${puntos[0].x} ${puntos[0].y}`)).toBe(true);
    expect(camino.match(/A/g)?.length).toBe(Math.ceil(n / columnas) - 1);
  });

  it('usa más columnas en pantallas anchas que en móviles', () => {
    expect(disponer(1280, 620, 31).columnas).toBeGreaterThan(disponer(390, 640, 31).columnas);
  });
});
