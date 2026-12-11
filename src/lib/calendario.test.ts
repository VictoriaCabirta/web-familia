import { describe, expect, it } from 'vitest';
import { colorCamino, diasDelMes, disponer, empiezaArriba, repartir, estadoDia, mesesEntre, nombreMes, sumarMeses } from './calendario.ts';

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

describe('empiezaArriba', () => {
  it('alterna cada mes empezando arriba en diciembre de 2026', () => {
    expect(empiezaArriba('2026-12')).toBe(true);
    expect(empiezaArriba('2027-01')).toBe(false);
    expect(empiezaArriba('2027-02')).toBe(true);
    expect(empiezaArriba('2026-11')).toBe(false);
  });
});

describe('disponer', () => {
  const tamanos: [number, number][] = [
    [366, 640],
    [390, 500],
    [1100, 620],
    [700, 700],
    [1100, 300],
  ];
  const casos = tamanos.flatMap(([w, a]) => [28, 30, 31].map((n) => [w, a, n] as const));

  it.each(casos)('en %ix%i con %i días', (ancho, alto, n) => {
    for (const arriba of [true, false]) {
      const { puntos, radio, filas, tramos } = disponer(ancho, alto, n, arriba);
      expect(puntos).toHaveLength(n);
      expect(tramos).toHaveLength(n - 1);
      expect(filas.reduce((a, b) => a + b)).toBe(n);

      // Filas impares y repartidas a partes iguales: ninguna con días sueltos.
      expect(filas.length % 2).toBe(1);
      expect(Math.max(...filas) - Math.min(...filas)).toBeLessThanOrEqual(1);

      // Todo dentro del área.
      for (const { x, y } of puntos) {
        expect(x - radio).toBeGreaterThanOrEqual(0);
        expect(x + radio).toBeLessThanOrEqual(ancho);
        expect(y - radio).toBeGreaterThanOrEqual(0);
        expect(y + radio).toBeLessThanOrEqual(alto);
      }

      // Primer día lo más a la izquierda, último lo más a la derecha.
      const xs = puntos.map((p) => p.x);
      expect(puntos[0].x).toBe(Math.min(...xs));
      expect(puntos.at(-1)!.x).toBe(Math.max(...xs));

      // Empieza arriba o abajo, y el último día queda en el borde contrario.
      const ys = puntos.map((p) => p.y);
      expect(puntos[0].y).toBe(arriba ? Math.min(...ys) : Math.max(...ys));
      expect(puntos.at(-1)!.y).toBe(arriba ? Math.max(...ys) : Math.min(...ys));
    }
  });

  it('el último día de un mes queda a la altura del primero del siguiente', () => {
    const diciembre = disponer(390, 640, 31, true);
    const enero = disponer(390, 640, 31, false);
    const febrero = disponer(390, 640, 28, true);
    expect(diciembre.puntos.at(-1)!.y).toBe(enero.puntos[0].y);
    expect(enero.puntos.at(-1)!.y).toBe(febrero.puntos[0].y);
  });

  it('intercala filas largas y cortas', () => {
    expect(repartir(31, 9)).toEqual([3, 4, 3, 4, 3, 4, 3, 4, 3]);
    expect(repartir(31, 5)).toEqual([6, 6, 7, 6, 6]);
    expect(repartir(33, 5)).toEqual([7, 6, 7, 6, 7]);
    expect(repartir(30, 5)).toEqual([6, 6, 6, 6, 6]);
  });

  it('usa más días por fila en pantallas anchas que en móviles', () => {
    expect(disponer(1100, 620, 31).filas[0]).toBeGreaterThan(disponer(366, 640, 31).filas[0]);
  });
});

describe('colorCamino', () => {
  it('cada mes acaba con el color con el que empieza el siguiente', () => {
    expect(colorCamino('2026-12', 1)).toBe(colorCamino('2027-01', 0));
    expect(colorCamino('2027-01', 1)).toBe(colorCamino('2027-02', 0));
  });

  it('tiene 12 colores de inicio distintos', () => {
    const meses = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);
    expect(new Set(meses.map((m) => colorCamino(m, 0))).size).toBe(12);
  });
});
