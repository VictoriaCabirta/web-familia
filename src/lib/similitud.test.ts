import { describe, expect, it } from 'vitest';
import { agruparParecidas, clasificar, coseno, media, normalizar, parecidoAReferencias } from './similitud.ts';
import { instanteDeVideo, type Lector } from './video-fecha.ts';
import { elegirFecha, fechaDeInstante } from './fotos-fecha.ts';

const v = (...xs: number[]) => normalizar(Float32Array.from(xs));

describe('vectores', () => {
  it('normaliza y compara', () => {
    expect(coseno(v(3, 4), v(3, 4))).toBeCloseTo(1);
    expect(coseno(v(1, 0), v(0, 1))).toBeCloseTo(0);
    expect(coseno(media([v(1, 0), v(0, 1)]), v(1, 1))).toBeCloseTo(1);
  });
});

describe('clasificar', () => {
  const categorias = [
    { nombre: 'perro', vector: v(1, 0, 0) },
    { nombre: 'playa', vector: v(0, 1, 0) },
    { nombre: 'comida', vector: v(0, 0, 1) },
  ];
  it('da la categoría más parecida', () => {
    expect(clasificar(v(1, 0.1, 0), categorias).map((e) => e.nombre)).toEqual(['perro']);
  });
  it('admite varias categorías a la vez', () => {
    expect(clasificar(v(1, 1, 0), categorias).map((e) => e.nombre).sort()).toEqual(['perro', 'playa']);
  });
  it('descarta segundas etiquetas mucho más flojas que la principal', () => {
    // perro ≈ 0.73, playa ≈ 0.27: pasa del umbral 0.2 pero no llega a la mitad de 0.73
    const etiquetas = clasificar(v(1, 0.986, 0), categorias);
    expect(etiquetas[0].nombre).toBe('perro');
    expect(etiquetas.map((e) => e.nombre)).toEqual(['perro']);
  });
  it('no fuerza una categoría si ninguna destaca', () => {
    expect(clasificar(v(1, 1, 1), categorias, { umbral: 0.5 })).toEqual([]);
  });
});

describe('referencias y grupos', () => {
  it('se queda con la referencia más parecida', () => {
    expect(parecidoAReferencias(v(1, 0), [v(0, 1), v(1, 0.01)])).toBeCloseTo(1, 3);
  });
  it('agrupa las parecidas y descarta las solas', () => {
    const grupos = agruparParecidas(
      [
        { id: 'perro1', vector: v(1, 0.05, 0) },
        { id: 'playa1', vector: v(0, 1, 0) },
        { id: 'perro2', vector: v(1, 0, 0.05) },
        { id: 'comida', vector: v(0, 0, 1) },
        { id: 'playa2', vector: v(0.05, 1, 0) },
      ],
      0.9,
    );
    expect(grupos).toEqual([
      ['perro1', 'perro2'],
      ['playa1', 'playa2'],
    ]);
  });
});

describe('fecha de vídeos', () => {
  function caja(tipo: string, contenido: Uint8Array): Uint8Array {
    const b = new Uint8Array(8 + contenido.length);
    new DataView(b.buffer).setUint32(0, b.length);
    b.set([...tipo].map((c) => c.charCodeAt(0)), 4);
    b.set(contenido, 8);
    return b;
  }
  function unir(...partes: Uint8Array[]): Uint8Array {
    const b = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
    let i = 0;
    for (const p of partes) (b.set(p, i), (i += p.length));
    return b;
  }
  function mvhd(segundos1904: number): Uint8Array {
    const c = new Uint8Array(100); // versión 0, flags, creation_time, ...
    new DataView(c.buffer).setUint32(4, segundos1904);
    return caja('mvhd', c);
  }
  const lector =
    (f: Uint8Array): Lector =>
    async (pos, n) =>
      f.subarray(pos, pos + n);

  // 2019-05-12 23:30 UTC en segundos desde 1904
  const marca = Date.UTC(2019, 4, 12, 23, 30) / 1000 + 2_082_844_800;

  it('lee mvhd aunque moov esté detrás de los datos', () => {
    const f = unir(caja('ftyp', new Uint8Array(12)), caja('mdat', new Uint8Array(5000)), caja('moov', mvhd(marca)));
    return instanteDeVideo(lector(f), f.length).then((ms) => {
      expect(ms).toBe(Date.UTC(2019, 4, 12, 23, 30));
      expect(fechaDeInstante(ms!, 'Europe/Madrid', 'video')?.dia).toBe('2019-05-13');
    });
  });
  it('null si la cámara no puso fecha o no es un MP4', async () => {
    const sinFecha = unir(caja('ftyp', new Uint8Array(12)), caja('moov', mvhd(0)));
    expect(await instanteDeVideo(lector(sinFecha), sinFecha.length)).toBeNull();
    const basura = new TextEncoder().encode('esto no es un vídeo');
    expect(await instanteDeVideo(lector(basura), basura.length)).toBeNull();
  });
  it('la fecha del vídeo va por delante de la de Takeout', () => {
    const video = fechaDeInstante(Date.UTC(2020, 0, 1), 'UTC', 'video');
    expect(video).not.toBeNull();
    const takeout = fechaDeInstante(1e12, 'UTC', 'takeout');
    expect(elegirFecha(takeout, video)).toBe(video);
  });
});
