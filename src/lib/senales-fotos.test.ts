import { describe, expect, it } from 'vitest';
import { albumDe, camaraDe, distanciaKm, lugarDeTakeout, lugarValido } from './senales-fotos.ts';

describe('camaraDe', () => {
  it('junta marca y modelo sin repetir la marca', () => {
    expect(camaraDe('Canon', 'Canon EOS 600D')).toBe('Canon EOS 600D');
    expect(camaraDe('samsung', 'SM-G991B')).toBe('samsung SM-G991B');
    expect(camaraDe('  Sony\0 ', ' ILCE  6000 ')).toBe('Sony ILCE 6000');
  });
  it('sin datos, null', () => {
    expect(camaraDe(undefined, undefined)).toBeNull();
    expect(camaraDe('', ' ')).toBeNull();
    expect(camaraDe(undefined, 'iPhone 12')).toBe('iPhone 12');
  });
});

describe('lugares', () => {
  it('descarta 0,0, valores raros y fuera de rango', () => {
    expect(lugarValido(0, 0)).toBeNull();
    expect(lugarValido(null, 3)).toBeNull();
    expect(lugarValido(95, 3)).toBeNull();
    expect(lugarValido('x', 3)).toBeNull();
    expect(lugarValido(40.416775, -3.70379)).toEqual([40.4168, -3.7038]);
  });
  it('del .json de Takeout prefiere el de la foto', () => {
    expect(lugarDeTakeout({ geoData: { latitude: 1, longitude: 2 }, geoDataExif: { latitude: 3, longitude: 4 } })).toEqual([3, 4]);
    expect(lugarDeTakeout({ geoData: { latitude: 1, longitude: 2 }, geoDataExif: { latitude: 0, longitude: 0 } })).toEqual([1, 2]);
    expect(lugarDeTakeout({ geoData: { latitude: 0, longitude: 0 } })).toBeNull();
    expect(lugarDeTakeout(null)).toBeNull();
  });
  it('distancia en km', () => {
    expect(distanciaKm([40.4168, -3.7038], [41.3874, 2.1686])).toBeCloseTo(505, -1); // Madrid–Barcelona
    expect(distanciaKm([10, 10], [10, 10])).toBe(0);
  });
});

describe('albumDe', () => {
  it('las carpetas de año no son álbumes', () => {
    expect(albumDe('Cuenta/Takeout/Google Fotos/Fotos del 2019/a.jpg')).toBeNull();
    expect(albumDe('Cuenta/Takeout/Google Photos/Photos from 2019/a.jpg')).toBeNull();
    expect(albumDe('a.jpg')).toBeNull();
  });
  it('el mismo álbum en dos cuentas cuenta como el mismo', () => {
    const a = albumDe('Cuenta1/Takeout/Google Fotos/Viaje a la playa 2019/a.jpg');
    expect(a).toBe('viaje a la playa 2019');
    expect(albumDe('Cuenta2/Takeout/Google Fotos/Viaje a la playa 2019/b.jpg')).toBe(a);
  });
});
