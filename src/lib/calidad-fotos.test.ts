import { describe, expect, it } from 'vitest';
import { medirGrises, motivoDescarte, puntuacion, type MedidasCalidad } from './calidad-fotos.ts';

const lado = 64;
const imagen = (f: (x: number, y: number) => number) => {
  const g = new Uint8Array(lado * lado);
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) g[y * lado + x] = f(x, y);
  return g;
};
const buena: MedidasCalidad = { pixeles: 12e6, nitidez: 300, media: 120, oscuros: 0.05, quemados: 0.02 };

describe('medirGrises', () => {
  it('un tablero de ajedrez es más nítido que un degradado suave', () => {
    const tablero = medirGrises(imagen((x, y) => ((x >> 2) + (y >> 2)) % 2 ? 230 : 30), lado, lado);
    const degradado = medirGrises(imagen((x) => 60 + x * 2), lado, lado);
    expect(tablero.nitidez).toBeGreaterThan(1000);
    expect(degradado.nitidez).toBeLessThan(1);
  });
  it('cuenta los píxeles negros y quemados', () => {
    const m = medirGrises(imagen((x) => (x < lado / 4 ? 0 : x < lado / 2 ? 255 : 128)), lado, lado);
    expect(m.oscuros).toBeCloseTo(0.25, 2);
    expect(m.quemados).toBeCloseTo(0.25, 2);
    expect(m.media).toBeCloseTo((255 + 2 * 128) / 4, 0);
  });
});

describe('motivoDescarte', () => {
  it('una foto buena sirve', () => {
    expect(motivoDescarte('IMG_20190512_120000.jpg', false, buena)).toBeNull();
  });
  it('descarta vídeos, capturas y fotos ilegibles', () => {
    expect(motivoDescarte('VID_1.mp4', true, null)).toBe('vídeo');
    expect(motivoDescarte('Screenshot_20190512.png', false, buena)).toBe('captura de pantalla');
    expect(motivoDescarte('Captura de pantalla 2024.png', false, buena)).toBe('captura de pantalla');
    expect(motivoDescarte('a.heic', false, null)).toBe('no se puede leer');
  });
  it('descarta por resolución, nitidez y exposición, en ese orden', () => {
    expect(motivoDescarte('a.jpg', false, { ...buena, pixeles: 640 * 480 })).toBe('poca resolución');
    expect(motivoDescarte('a.jpg', false, { ...buena, nitidez: 3 })).toBe('movida o desenfocada');
    expect(motivoDescarte('a.jpg', false, { ...buena, oscuros: 0.9 })).toBe('muy oscura');
    expect(motivoDescarte('a.jpg', false, { ...buena, quemados: 0.8 })).toBe('quemada');
    // Una foto de noche, oscura pero no negra, sirve.
    expect(motivoDescarte('a.jpg', false, { ...buena, oscuros: 0.6, media: 40 })).toBeNull();
  });
  it('los umbrales se pueden cambiar', () => {
    expect(motivoDescarte('a.jpg', false, { ...buena, pixeles: 2e6 }, { megapixeles: 3, nitidez: 10 })).toBe('poca resolución');
  });
});

describe('puntuacion', () => {
  it('más resolución y nitidez, más puntuación, sin pasar de 1', () => {
    const p = puntuacion(buena);
    expect(p).toBeGreaterThan(puntuacion({ ...buena, pixeles: 1e6 }));
    expect(p).toBeGreaterThan(puntuacion({ ...buena, nitidez: 20 }));
    expect(puntuacion({ ...buena, pixeles: 50e6, nitidez: 1e5, oscuros: 0, quemados: 0 })).toBe(1);
  });
});
