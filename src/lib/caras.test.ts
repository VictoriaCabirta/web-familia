import { describe, expect, it } from 'vitest';
import { alinearCara, carasDeYunet, coseno, entradaSface, entradaYunet, escalarCara, quienEs, semejanza, solape, type Cara } from './caras.ts';

describe('entradas de los modelos', () => {
  it('YuNet: BGR, canales separados, arriba a la izquierda de un lienzo negro de 640', () => {
    const rgb = new Uint8Array([10, 20, 30, 40, 50, 60]); // 2×1 píxeles
    const t = entradaYunet(rgb, 2, 1);
    expect(t.length).toBe(3 * 640 * 640);
    expect([t[0], t[640 * 640], t[2 * 640 * 640]]).toEqual([30, 20, 10]);
    expect([t[1], t[640 * 640 + 1], t[2 * 640 * 640 + 1]]).toEqual([60, 50, 40]);
    expect(t[2]).toBe(0);
    expect(() => entradaYunet(new Uint8Array(3 * 700), 700, 1)).toThrow();
  });
  it('SFace: RGB, canales separados', () => {
    const cara = new Uint8Array(112 * 112 * 3);
    cara.set([1, 2, 3]);
    const t = entradaSface(cara);
    expect([t[0], t[112 * 112], t[2 * 112 * 112]]).toEqual([1, 2, 3]);
  });
});

describe('carasDeYunet', () => {
  const vacias = () => {
    const s: Record<string, Float32Array> = {};
    for (const paso of [8, 16, 32]) {
      const n = (640 / paso) ** 2;
      s[`cls_${paso}`] = new Float32Array(n);
      s[`obj_${paso}`] = new Float32Array(n);
      s[`bbox_${paso}`] = new Float32Array(n * 4);
      s[`kps_${paso}`] = new Float32Array(n * 10);
    }
    return s;
  };
  it('decodifica caja y puntos de la celda, como OpenCV', () => {
    const s = vacias();
    const i = 3 * 40 + 5; // paso 16: fila 3, columna 5 (40 columnas)
    s.cls_16[i] = 0.95;
    s.obj_16[i] = 0.95;
    s.bbox_16.set([0.5, 0.5, Math.log(4), Math.log(5)], i * 4);
    s.kps_16.set([0, 0, 1, 0, 0.5, 0.5, 0, 1, 1, 1], i * 10);
    const [c] = carasDeYunet(s);
    expect(c.puntuacion).toBeCloseTo(0.95);
    expect([c.x, c.y, c.ancho, c.alto].map((v) => Math.round(v * 100) / 100)).toEqual([(5.5 * 16) - 32, (3.5 * 16) - 40, 64, 80]);
    expect(c.puntos[0]).toEqual([80, 48]);
    expect(c.puntos[4]).toEqual([96, 64]);
  });
  it('quita las que no llegan al umbral y las repetidas que se solapan', () => {
    const s = vacias();
    for (const [i, p] of [[100, 0.95], [101, 0.93], [3000, 0.5]] as const) {
      s.cls_8[i] = p;
      s.obj_8[i] = p;
      s.bbox_8.set([0, 0, Math.log(6), Math.log(6)], i * 4); // cajas de 48 px: la 100 y la 101 se solapan mucho
    }
    const caras = carasDeYunet(s);
    expect(caras).toHaveLength(1);
    expect(caras[0].puntuacion).toBeCloseTo(0.95);
  });
});

describe('geometría', () => {
  it('solape de dos cajas', () => {
    const a = { x: 0, y: 0, ancho: 10, alto: 10 } as Cara;
    expect(solape(a, { x: 5, y: 0, ancho: 10, alto: 10 } as Cara)).toBeCloseTo(50 / 150);
    expect(solape(a, { x: 20, y: 0, ancho: 10, alto: 10 } as Cara)).toBe(0);
  });
  it('la semejanza recupera un giro, una escala y un desplazamiento conocidos', () => {
    const ang = 0.3;
    const e = 2;
    const de: [number, number][] = [[10, 20], [40, 22], [25, 40], [12, 60], [38, 61]];
    const a = de.map(([x, y]) => [e * (Math.cos(ang) * x - Math.sin(ang) * y) + 7, e * (Math.sin(ang) * x + Math.cos(ang) * y) - 3] as [number, number]);
    const [m0, m1, m2, m3, m4, m5] = semejanza(de, a);
    expect(m0).toBeCloseTo(e * Math.cos(ang));
    expect(m1).toBeCloseTo(-e * Math.sin(ang));
    expect(m2).toBeCloseTo(7);
    expect(m3).toBeCloseTo(e * Math.sin(ang));
    expect(m4).toBeCloseTo(e * Math.cos(ang));
    expect(m5).toBeCloseTo(-3);
  });
  it('alinear con los puntos ya en su sitio copia la imagen tal cual', () => {
    const rgb = new Uint8Array(112 * 112 * 3).map((_, i) => i % 251);
    const puntos: [number, number][] = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];
    expect(alinearCara(rgb, 112, 112, puntos)).toEqual(rgb);
  });
  it('escalar una cara multiplica caja y puntos', () => {
    const c: Cara = { x: 1, y: 2, ancho: 3, alto: 4, puntos: [[1, 1], [2, 2], [3, 3], [4, 4], [5, 5]], puntuacion: 0.9 };
    expect(escalarCara(c, 2)).toMatchObject({ x: 2, y: 4, ancho: 6, alto: 8, puntuacion: 0.9 });
    expect(escalarCara(c, 2).puntos[4]).toEqual([10, 10]);
  });
});

describe('quienEs', () => {
  const refs = new Map([
    ['Ana', [[1, 0, 0], [0.9, 0.1, 0]]],
    ['Luis', [[0, 1, 0]]],
  ]);
  it('elige la persona más parecida si llega al umbral', () => {
    expect(coseno([1, 0, 0], [2, 0, 0])).toBeCloseTo(1);
    expect(quienEs([0.95, 0.05, 0], refs)).toBe('Ana');
    expect(quienEs([0.1, 1, 0], refs)).toBe('Luis');
    expect(quienEs([0, 0, 1], refs)).toBeNull();
  });
  it('si dos personas quedan casi igual de cerca, no decide', () => {
    expect(quienEs([0.66, 0.75, 0], refs)).toBeNull(); // 0,739 con Ana y 0,75 con Luis
  });
});
