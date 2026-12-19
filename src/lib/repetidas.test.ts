import { describe, expect, it } from 'vitest';
import { fechaDeExif, instanteLocal } from './fotos-fecha.ts';
import {
  agruparParecidasPorHuella,
  agruparRafagas,
  aplicarDecisiones,
  colorDeMiniatura,
  Decisiones,
  diferenciaColor,
  agruparRepetidas,
  dhashDeGrises,
  diferenciaMiniaturas,
  distancia,
  type Huella,
  principalDeCopias,
  traducirDecisiones,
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

describe('ráfagas con escena', () => {
  const t0 = Date.UTC(2007, 0, 1, 0, 0, 0);
  it('corta la ráfaga cuando la foto no se parece a la anterior', () => {
    // 0 y 2 son de un día y 1 de otro, con la misma «hora» (cámara que perdió la fecha).
    const instantes = [t0 + 5_000, t0 + 8_000, t0 + 12_000, t0 + 15_000];
    const escena = ['a', 'b', 'a', 'a'];
    expect(agruparRafagas(instantes, 10, (x, y) => escena[x] === escena[y])).toEqual([[2, 3]]);
  });
});

describe('huella de color', () => {
  const plano = (r: number, g: number, b: number) => colorDeMiniatura(Array.from({ length: 64 }, () => [r, g, b]).flat());
  it('mide la diferencia media por canal', () => {
    expect(diferenciaColor(plano(10, 20, 30), plano(10, 20, 30))).toBe(0);
    expect(diferenciaColor(plano(0, 0, 0), plano(30, 60, 90))).toBe(60);
  });
  it('exige 8×8 píxeles RGB', () => {
    expect(() => colorDeMiniatura([1, 2, 3])).toThrow('8×8');
  });
});

describe('decisiones de quien revisa', () => {
  it('separar saca la foto del grupo y deja el resto', () => {
    const d = new Decisiones([{ tipo: 'separar', foto: 'b', fotos: ['a', 'c'] }]);
    expect(aplicarDecisiones([['a', 'b', 'c']], d)).toEqual([['a', 'c']]);
  });
  it('separar en un grupo de dos lo deshace', () => {
    expect(aplicarDecisiones([['a', 'b']], new Decisiones([{ tipo: 'separar', foto: 'a', fotos: ['b'] }]))).toEqual([]);
  });
  it('unir junta dos grupos y añade fotos sueltas', () => {
    const d = new Decisiones([{ tipo: 'unir', fotos: ['a', 'c', 'x'] }]);
    const r = aplicarDecisiones([['a', 'b'], ['c', 'd'], ['e', 'f']], d).map((g) => g.sort());
    expect(r).toContainEqual(['a', 'b', 'c', 'd', 'x']);
    expect(r).toContainEqual(['e', 'f']);
  });
  it('la última decisión sobre un par es la que vale', () => {
    const d = new Decisiones([
      { tipo: 'separar', foto: 'a', fotos: ['b'] },
      { tipo: 'unir', fotos: ['a', 'b'] },
    ]);
    expect(d.separadas('a', 'b')).toBe(false);
    expect(aplicarDecisiones([['a', 'b']], d)).toEqual([['a', 'b']]);
  });
});

describe('traducirDecisiones', () => {
  const principalDe = principalDeCopias([{ principal: 'P.jpg', copias: ['c1.jpg', 'c2.jpg'] }]);
  it('cambia cada copia por su principal', () => {
    const { decisiones, traducidas, descartadas } = traducirDecisiones(
      [
        { tipo: 'separar', foto: 'c1.jpg', fotos: ['a.jpg', 'b.jpg'] },
        { tipo: 'unir', fotos: ['a.jpg', 'c2.jpg'] },
        { tipo: 'separar', foto: 'x.jpg', fotos: ['y.jpg'] },
      ],
      principalDe,
    );
    expect(decisiones).toEqual([
      { tipo: 'separar', foto: 'P.jpg', fotos: ['a.jpg', 'b.jpg'] },
      { tipo: 'unir', fotos: ['a.jpg', 'P.jpg'] },
      { tipo: 'separar', foto: 'x.jpg', fotos: ['y.jpg'] },
    ]);
    expect([traducidas, descartadas]).toEqual([2, 0]);
  });
  it('descarta lo que deja de tener sentido', () => {
    const { decisiones, descartadas } = traducirDecisiones(
      [
        { tipo: 'separar', foto: 'c1.jpg', fotos: ['P.jpg'] }, // separar una foto de sí misma
        { tipo: 'separar', foto: 'c1.jpg', fotos: ['P.jpg', 'c2.jpg', 'a.jpg'] }, // queda solo «a»
        { tipo: 'unir', fotos: ['c1.jpg', 'c2.jpg', 'P.jpg'] }, // las tres son la misma
      ],
      principalDe,
    );
    expect(decisiones).toEqual([{ tipo: 'separar', foto: 'P.jpg', fotos: ['a.jpg'] }]);
    expect(descartadas).toBe(2);
  });
  it('conserva los demás campos y no toca las que no cambian', () => {
    const d = { tipo: 'separar' as const, foto: 'x.jpg', fotos: ['y.jpg'], seccion: 'rafagas', id: 'd1' };
    const otra = { tipo: 'unir' as const, fotos: ['c1.jpg', 'y.jpg'], seccion: 'ia', id: 'd2' };
    const r = traducirDecisiones([d, otra], principalDe).decisiones;
    expect(r[0]).toBe(d);
    expect(r[1]).toEqual({ ...otra, fotos: ['P.jpg', 'y.jpg'] });
  });
});
