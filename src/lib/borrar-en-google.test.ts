import { describe, expect, it } from 'vitest';
import { decidir, indexar, sonOriginalYEditada, type Fichero } from './borrar-en-google.ts';

// dHash de 64 bits en hexadecimal: «0…0» y uno que se diferencia en 2 bits, y otro muy distinto.
const H0 = '0000000000000000';
const H2 = '0000000000000003';
const LEJOS = 'ffffffffffffffff';

const guardados: Fichero[] = [
  { ruta: 'A/Takeout/Google Fotos/Fotos del 2019/IMG_1.jpg', sha: 's1', dhash: H0 },
  { ruta: 'B/Takeout/Google Fotos/Fotos del 2020/IMG_9.jpg', sha: 's9', dhash: LEJOS },
  { ruta: 'A/Takeout/Google Fotos/Fotos del 2019/IMG_5-editado.jpg', sha: 's5e', dhash: '00000000ffffffff' },
  { ruta: 'A/Takeout/Google Fotos/Fotos del 2019/VID_3.mp4', sha: 'v3', dhash: null, tamaño: 1000 },
];
const indice = indexar(guardados);

describe('decidir', () => {
  it('idéntica en la misma cuenta (año y álbum): no se borra, es la misma foto de Google', () => {
    expect(decidir({ ruta: 'A/Takeout/Google Fotos/Viaje/IMG_1.jpg', sha: 's1', dhash: H0 }, indice)).toMatchObject({
      tipo: 'no-borrar',
      motivo: 'misma-foto-de-google',
    });
  });
  it('original de una editada que se guarda: no se borra', () => {
    expect(decidir({ ruta: 'A/Takeout/Google Fotos/Fotos del 2019/IMG_5.jpg', sha: 'x', dhash: LEJOS }, indice)).toMatchObject({
      tipo: 'no-borrar',
      motivo: 'version-editada',
    });
  });
  it('idéntica en otra cuenta: se puede borrar en esta', () => {
    expect(decidir({ ruta: 'A/Takeout/Google Fotos/Fotos del 2020/IMG_9.jpg', sha: 's9', dhash: LEJOS }, indice)).toEqual({
      tipo: 'borrar',
      motivo: 'copia-otra-cuenta',
      gemela: guardados[1].ruta,
    });
  });
  it('mismo nombre y misma imagen en otra carpeta de la misma cuenta: no se borra', () => {
    expect(decidir({ ruta: 'A/Takeout/Google Fotos/Viaje/img_1.JPG', sha: 'otro', dhash: H2 }, indice)).toMatchObject({
      tipo: 'no-borrar',
      motivo: 'misma-foto-de-google',
    });
  });
  it('vídeo con el mismo nombre y casi el mismo tamaño en la misma cuenta: no se borra', () => {
    expect(decidir({ ruta: 'A/Takeout/Google Fotos/Viaje/VID_3.mp4', sha: 'x', dhash: null, tamaño: 1020 }, indice)).toMatchObject({ tipo: 'no-borrar' });
    expect(decidir({ ruta: 'A/Takeout/Google Fotos/Viaje/VID_3.mp4', sha: 'x', dhash: null, tamaño: 5000 }, indice)).toMatchObject({ tipo: 'borrar' });
  });
  it('mismo nombre en otra cuenta: es otra foto de Google, se puede borrar', () => {
    expect(decidir({ ruta: 'B/Takeout/Google Fotos/Viaje/IMG_1.jpg', sha: 'otro', dhash: H2 }, indice)).toMatchObject({ tipo: 'borrar' });
  });
  it('casi igual en la misma cuenta: hay que mirarlo antes', () => {
    expect(decidir({ ruta: 'A/x/IMG_7.jpg', sha: 'otro', dhash: H2 }, indice)).toMatchObject({ tipo: 'mirar', gemela: guardados[0].ruta });
  });
  it('casi igual en otra cuenta: se puede borrar', () => {
    expect(decidir({ ruta: 'B/x/IMG_7.jpg', sha: 'otro', dhash: H2 }, indice)).toMatchObject({ tipo: 'borrar', motivo: 'parecida-otra-cuenta' });
  });
  it('sin ninguna copia: se quitó al revisar, se puede borrar', () => {
    expect(decidir({ ruta: 'B/x/IMG_8.jpg', sha: 'otro', dhash: '0f0f0f0f0f0f0f0f' }, indice)).toEqual({ tipo: 'borrar', motivo: 'sin-copia' });
  });
  it('los vídeos (sin huella) solo se comparan por el fichero', () => {
    expect(decidir({ ruta: 'B/x/VID_1.mp4', sha: null, dhash: null }, indice)).toEqual({ tipo: 'borrar', motivo: 'sin-copia' });
  });
});

describe('sonOriginalYEditada', () => {
  it('reconoce la versión editada', () => {
    expect(sonOriginalYEditada('A/IMG_5.jpg', 'A/b/IMG_5-editado.jpg')).toBe(true);
    expect(sonOriginalYEditada('A/IMG_5-edited.JPG', 'A/IMG_5.jpg')).toBe(true);
  });
  it('no confunde fotos distintas ni la misma foto', () => {
    expect(sonOriginalYEditada('A/IMG_5.jpg', 'A/IMG_5.jpg')).toBe(false);
    expect(sonOriginalYEditada('A/IMG_5.jpg', 'A/IMG_51.jpg')).toBe(false);
    expect(sonOriginalYEditada('A/IMG_5.jpg', 'A/IMG_5(1).jpg')).toBe(false);
  });
});
