import { describe, expect, it } from 'vitest';
import { fechaDeExif, instanteLocal } from './fotos-fecha.ts';
import {
  agruparParecidasPorHuella,
  agruparRafagas,
  agruparRepetidas,
  dhashDeGrises,
  diferenciaMiniaturas,
  distancia,
  type Huella,
} from './repetidas.ts';

/** Cambia `n` bits de un dHash (los primeros). */
function cambiar(h: string, n: number): string {
  let bits = BigInt(`0x${h}`);
  for (let i = 0; i < n; i++) bits ^= 1n << BigInt(i * 3);
  return bits.toString(16).padStart(16, '0');
}

const BASE = 'a5c3f00f3cc35a96'; // un dHash con detalle (mitad de bits a 1)

const h = (dhash: string | null, extra: Partial<Huella> = {}): Huella => ({
  sha: null,
  dhash,
  instanteCamara: null,
  ...extra,
});

describe('dHash', () => {
  it('cuenta bits distintos', () => {
    expect(distancia(BASE, BASE)).toBe(0);
    expect(distancia(BASE, cambiar(BASE, 5))).toBe(5);
    expect(distancia('0000000000000000', 'ffffffffffffffff')).toBe(64);
  });
  it('se calcula comparando cada píxel con el de su derecha', () => {
    // Degradado de oscuro a claro: ningún píxel es más claro que el de su derecha.
    const degradado = Array.from({ length: 72 }, (_, i) => i % 9);
    expect(dhashDeGrises(degradado)).toBe('0000000000000000');
    const inverso = degradado.map((x) => 8 - x);
    expect(dhashDeGrises(inverso)).toBe('ffffffffffffffff');
  });
});

describe('agruparRepetidas', () => {
  it('ficheros idénticos', () => {
    const g = agruparRepetidas([h(null, { sha: 'x' }), h(null, { sha: 'y' }), h(null, { sha: 'x' })]);
    expect(g).toEqual([{ indices: [0, 2], motivo: 'idénticas' }]);
  });
  it('copias recomprimidas o reducidas: misma huella, distinto fichero', () => {
    const g = agruparRepetidas([h(BASE, { sha: 'a' }), h(cambiar(BASE, 2), { sha: 'b' }), h(cambiar(BASE, 12))]);
    expect(g).toEqual([{ indices: [0, 1], motivo: 'misma foto' }]);
  });
  it('dos disparos casi iguales con distinta hora de cámara no son copias', () => {
    const t = Date.UTC(2020, 0, 1, 12);
    const g = agruparRepetidas([h(BASE, { instanteCamara: t }), h(BASE, { instanteCamara: t + 400 })]);
    expect(g).toEqual([]);
  });
  it('la copia de WhatsApp (sin EXIF) sí es copia del original', () => {
    const g = agruparRepetidas([h(BASE, { instanteCamara: Date.UTC(2020, 0, 1) }), h(cambiar(BASE, 1))]);
    expect(g).toHaveLength(1);
  });
  it('descarta los candidatos que la comprobación fina no confirma (p. ej. con un dibujo encima)', () => {
    const g = agruparRepetidas([h(BASE), h(BASE), h(BASE)], { confirmar: (i, j) => i + j !== 1 && i + j !== 3 });
    // solo se confirma 0-2
    expect(g).toEqual([{ indices: [0, 2], motivo: 'misma foto' }]);
  });
  it('no junta imágenes lisas (fotos negras, pantallas en blanco)', () => {
    expect(agruparRepetidas([h('0000000000000000'), h('0000000000000001')])).toEqual([]);
  });
});

describe('diferenciaMiniaturas', () => {
  const lisa = (v: number) => new Uint8Array(300).fill(v); // 100 píxeles RGB
  it('la recompresión cambia poco cada píxel: no cuenta', () => {
    expect(diferenciaMiniaturas(lisa(100), lisa(110))).toBe(0);
  });
  it('un trazo encima cambia mucho unos pocos píxeles: sí cuenta', () => {
    const conTrazo = lisa(100);
    conTrazo.fill(250, 0, 15); // 5 píxeles
    expect(diferenciaMiniaturas(lisa(100), conTrazo)).toBeCloseTo(0.05);
  });
});

describe('agruparRafagas', () => {
  const t0 = Date.UTC(2020, 6, 1, 18, 0, 0);
  it('junta las fotos seguidas y corta cuando pasa demasiado tiempo', () => {
    const instantes = [t0 + 4_000, t0, null, t0 + 9_000, t0 + 60_000, t0 + 65_000, t0 + 3_600_000];
    expect(agruparRafagas(instantes, 10)).toEqual([
      [1, 0, 3],
      [4, 5],
    ]);
  });
  it('usa las milésimas del EXIF para ordenar disparos del mismo segundo', () => {
    const a = instanteLocal(fechaDeExif('2020:07:01 18:00:00', '850')!);
    const b = instanteLocal(fechaDeExif('2020:07:01 18:00:00', '120')!);
    expect(a! - b!).toBe(730);
    expect(agruparRafagas([a, b], 1)).toEqual([[1, 0]]);
  });
});

describe('agruparParecidasPorHuella', () => {
  it('junta las cercanas y deja fuera las distintas', () => {
    const hashes = [BASE, cambiar(BASE, 7), 'ffff0000ffff0000', cambiar(BASE, 2)];
    expect(agruparParecidasPorHuella(hashes)).toEqual([[0, 1, 3]]);
  });
  it('respeta los pares que se piden separar (p. ej. de una misma ráfaga)', () => {
    expect(agruparParecidasPorHuella([BASE, cambiar(BASE, 7)], { separar: () => true })).toEqual([]);
  });
});
