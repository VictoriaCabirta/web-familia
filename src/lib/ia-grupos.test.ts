import { describe, expect, it } from 'vitest';
import {
  acierto,
  aciertoValidado,
  agruparConModelo,
  entrenar,
  type Ejemplo,
  type Par,
  PESOS_INICIALES,
  probabilidad,
  SEÑALES,
  SEÑALES_BASICAS,
} from './ia-grupos.ts';

const par = (coseno: number, extra: Partial<Par> = {}): Par => ({ coseno, bits: null, color: null, horas: null, ...extra });

describe('probabilidad con los pesos de partida', () => {
  it('la frontera está en un coseno de 0,9', () => {
    expect(probabilidad(PESOS_INICIALES, par(0.9))).toBeCloseTo(0.5, 5);
    expect(probabilidad(PESOS_INICIALES, par(0.95))).toBeGreaterThan(0.6);
    expect(probabilidad(PESOS_INICIALES, par(0.8))).toBeLessThan(0.2);
  });
  it('huellas muy distintas y mucho tiempo restan', () => {
    const base = probabilidad(PESOS_INICIALES, par(0.92));
    expect(probabilidad(PESOS_INICIALES, par(0.92, { bits: 40, color: 90, horas: 24 * 365 }))).toBeLessThan(base);
    expect(probabilidad(PESOS_INICIALES, par(0.92, { bits: 2, color: 5, horas: 0 }))).toBeGreaterThan(base);
  });
  it('la misma cámara, el mismo álbum y el mismo día suman; la distancia resta', () => {
    const base = probabilidad(PESOS_INICIALES, par(0.9));
    expect(probabilidad(PESOS_INICIALES, par(0.9, { mismaCamara: true }))).toBeGreaterThan(base);
    expect(probabilidad(PESOS_INICIALES, par(0.9, { mismaCamara: false }))).toBeLessThan(base);
    expect(probabilidad(PESOS_INICIALES, par(0.9, { mismoAlbum: true }))).toBeGreaterThan(base);
    expect(probabilidad(PESOS_INICIALES, par(0.9, { mismoAlbum: false }))).toBeCloseTo(base, 10); // distinto álbum no resta
    expect(probabilidad(PESOS_INICIALES, par(0.9, { mismoDia: true }))).toBeGreaterThan(base);
    expect(probabilidad(PESOS_INICIALES, par(0.9, { km: 0 }))).toBeCloseTo(base, 10);
    expect(probabilidad(PESOS_INICIALES, par(0.9, { km: 1000 }))).toBeLessThan(base);
  });
  it('hay un peso por señal', () => {
    expect(PESOS_INICIALES).toHaveLength(SEÑALES.length);
  });
});

describe('entrenar', () => {
  // Esta familia junta fotos del mismo momento aunque el contenido cambie (coseno 0,85, pocos
  // segundos), y separa fotos muy parecidas de contenido pero de años distintos (coseno 0,95).
  // Los pesos de partida hacen justo lo contrario.
  const ejemplos: Ejemplo[] = [
    ...Array.from({ length: 20 }, (_, k) => ({ par: par(0.85 + (k % 5) * 0.004, { bits: 20, color: 30, horas: 0.001 }), juntas: true })),
    ...Array.from({ length: 20 }, (_, k) => ({ par: par(0.95 + (k % 5) * 0.004, { bits: 10, color: 15, horas: 20000 }), juntas: false })),
  ];
  it('sin ejemplos se queda con los pesos de partida', () => {
    expect(entrenar([])).toEqual(PESOS_INICIALES);
  });
  it('aprende de las decisiones lo que los pesos de partida hacían mal', () => {
    expect(acierto(PESOS_INICIALES, ejemplos)).toBeLessThan(0.1);
    const w = entrenar(ejemplos);
    expect(acierto(w, ejemplos)).toBeGreaterThan(0.9);
  });
  it('con muy pocos ejemplos se mueve poco', () => {
    const w = entrenar(ejemplos.slice(0, 1), { regularizacion: 50 });
    expect(Math.abs(w[1] - PESOS_INICIALES[1])).toBeLessThan(3);
  });
  it('con solo las señales básicas, las nuevas valen 0', () => {
    const w = entrenar(ejemplos, { activas: SEÑALES_BASICAS });
    expect(w.slice(5)).toEqual([0, 0, 0, 0]);
    expect(w[1]).not.toBe(PESOS_INICIALES[1]);
  });
});

describe('aciertoValidado', () => {
  // Las parejas que van juntas son de la misma cámara; las que no, de cámaras distintas.
  // El contenido (coseno) no distingue nada: solo la señal de la cámara sirve.
  const ejemplos: Ejemplo[] = Array.from({ length: 40 }, (_, k) => ({
    par: par(0.88 + (k % 4) * 0.01, { mismaCamara: k % 2 === 0 }),
    juntas: k % 2 === 0,
  }));
  const decisionDe = ejemplos.map((_, k) => Math.floor(k / 2));
  it('con la señal útil acierta con ejemplos que no ha visto; sin ella, no', () => {
    const conTodas = aciertoValidado(ejemplos, decisionDe)!;
    const basicas = aciertoValidado(ejemplos, decisionDe, { activas: SEÑALES_BASICAS })!;
    expect(conTodas).toBeGreaterThan(0.9);
    expect(basicas).toBeLessThan(0.75);
  });
  it('sin al menos 2 decisiones no se puede validar', () => {
    expect(aciertoValidado(ejemplos.slice(0, 2), [0, 0])).toBeNull();
  });
});

describe('agruparConModelo', () => {
  it('compara con el líder y no encadena', () => {
    // 0~1 y 1~2 se parecen, pero 0 y 2 no: 2 no entra en el grupo de 0.
    const p = (i: number, j: number) => (Math.abs(i - j) === 1 ? 0.9 : 0.1);
    expect(agruparConModelo(3, p)).toEqual([[0, 1]]);
  });
  it('respeta las fotos que hay que mantener separadas', () => {
    expect(agruparConModelo(3, () => 0.9, { separadas: (a, b) => a + b === 2 && a !== b })).toEqual([[0, 1]]);
  });
});
