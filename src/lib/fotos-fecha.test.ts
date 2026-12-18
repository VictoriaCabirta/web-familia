import { describe, expect, it } from 'vitest';
import {
  agruparPorDia,
  buscarJsonTakeout,
  elegirFecha,
  fechaCorregida,
  fechaDeExif,
  fechaDeNombre,
  fechaDeTakeout,
  restarAños,
  type FotoFechada,
} from './fotos-fecha.ts';

describe('fechaDeExif', () => {
  it('lee el formato EXIF', () => {
    expect(fechaDeExif('2019:05:12 14:03:22')).toEqual({ dia: '2019-05-12', hora: '14:03:22', origen: 'exif' });
  });
  it('descarta fechas vacías o imposibles', () => {
    expect(fechaDeExif('0000:00:00 00:00:00')).toBeNull();
    expect(fechaDeExif('2019:02:30 10:00:00')).toBeNull();
    expect(fechaDeExif(undefined)).toBeNull();
  });
});

describe('fechaDeTakeout', () => {
  it('pasa la marca UTC a la zona horaria local', () => {
    // 2019-05-12 23:30 UTC = 13 de mayo, 01:30 en Madrid (horario de verano)
    const json = { photoTakenTime: { timestamp: String(Date.UTC(2019, 4, 12, 23, 30) / 1000) } };
    expect(fechaDeTakeout(json, 'Europe/Madrid')).toEqual({ dia: '2019-05-13', hora: '01:30:00', origen: 'takeout' });
    expect(fechaDeTakeout(json, 'UTC')?.dia).toBe('2019-05-12');
  });
  it('ignora JSON sin fecha', () => {
    expect(fechaDeTakeout({}, 'UTC')).toBeNull();
    expect(fechaDeTakeout({ photoTakenTime: { timestamp: '0' } }, 'UTC')).toBeNull();
  });
});

describe('fechaDeNombre', () => {
  it.each([
    ['IMG_20190512_140322.jpg', '2019-05-12', '14:03:22'],
    ['PXL_20231224_201500123.jpg', '2023-12-24', null],
    ['WhatsApp Image 2026-10-14 at 19.22.24.jpeg', '2026-10-14', '19:22:24'],
    ['Screenshot_2020-03-01-09-15-00.png', '2020-03-01', '09:15:00'],
    ['IMG-20180704-WA0012.jpg', '2018-07-04', null],
    ['20150815_183000.jpg', '2015-08-15', '18:30:00'],
  ])('%s', (nombre, dia, hora) => {
    expect(fechaDeNombre(nombre)).toEqual({ dia, hora, origen: 'nombre' });
  });
  it('no inventa fechas', () => {
    expect(fechaDeNombre('IMG_1234.jpg')).toBeNull();
    expect(fechaDeNombre('playa.jpg')).toBeNull();
    expect(fechaDeNombre('foto_20191345.jpg')).toBeNull();
  });
});

describe('elegirFecha', () => {
  it('prefiere EXIF, luego Takeout, luego el nombre', () => {
    const exif = fechaDeExif('2019:05:12 14:03:22');
    const nombre = fechaDeNombre('IMG_20190513.jpg');
    expect(elegirFecha(nombre, null, exif)).toBe(exif);
    expect(elegirFecha(nombre, null)).toBe(nombre);
    expect(elegirFecha(null, null)).toBeNull();
  });
});

describe('buscarJsonTakeout', () => {
  it('encuentra los nombres habituales', () => {
    expect(buscarJsonTakeout('a.jpg', ['a.jpg.json'])).toBe('a.jpg.json');
    expect(buscarJsonTakeout('a.jpg', ['a.jpg.supplemental-metadata.json'])).toBe('a.jpg.supplemental-metadata.json');
    expect(buscarJsonTakeout('a(1).jpg', ['a.jpg.json', 'a.jpg(1).json'])).toBe('a.jpg(1).json');
  });
  it('encuentra nombres recortados', () => {
    const imagen = 'vacaciones-en-la-playa-de-cullera-con-los-primos.jpg';
    const json = 'vacaciones-en-la-playa-de-cullera-con-los-p.json';
    expect(buscarJsonTakeout(imagen, ['otra.jpg.json', json])).toBe(json);
  });
  it('devuelve null si no hay', () => {
    expect(buscarJsonTakeout('a.jpg', ['b.jpg.json'])).toBeNull();
  });
});

describe('agruparPorDia', () => {
  const foto = (ruta: string, dia: string, hora: string | null = null): FotoFechada => ({
    ruta,
    dia,
    hora,
    origen: 'exif',
  });

  it('resta años respetando el 29 de febrero', () => {
    expect(restarAños('2026-12-14', 15)).toBe('2011-12-14');
    expect(restarAños('2024-02-29', 15)).toBe('2009-02-28');
  });

  it('ordena por día y hora y deja fuera lo que no entra en 15 años', () => {
    const c = agruparPorDia(
      [
        foto('c.jpg', '2020-01-01', '18:00:00'),
        foto('b.jpg', '2020-01-01', '09:00:00'),
        foto('sin-hora.jpg', '2020-01-01'),
        foto('a.jpg', '2011-12-14'),
        foto('vieja.jpg', '2011-12-13'),
        foto('futura.jpg', '2027-01-01'),
      ],
      '2026-12-14',
      15,
    );
    expect(c.desde).toBe('2011-12-14');
    expect([...c.dias.keys()]).toEqual(['2011-12-14', '2020-01-01']);
    expect(c.dias.get('2020-01-01')!.map((f) => f.ruta)).toEqual(['b.jpg', 'c.jpg', 'sin-hora.jpg']);
    expect(c.fueraDeRango.map((f) => f.ruta)).toEqual(['vieja.jpg', 'futura.jpg']);
  });

  it('sin límite empieza en la foto más antigua y solo deja fuera las futuras', () => {
    const c = agruparPorDia(
      [foto('2010.jpg', '2010-07-04'), foto('1995.jpg', '1995-08-15'), foto('futura.jpg', '2027-01-01')],
      '2026-12-14',
    );
    expect(c.desde).toBe('1995-08-15');
    expect([...c.dias.keys()]).toEqual(['1995-08-15', '2010-07-04']);
    expect(c.fueraDeRango.map((f) => f.ruta)).toEqual(['futura.jpg']);
  });
});

describe('fechaCorregida', () => {
  it('lee la fecha corregida a mano y manda sobre la del EXIF', () => {
    const c = fechaCorregida('2009-12-24T21:30:05');
    expect(c).toEqual({ dia: '2009-12-24', hora: '21:30:05', origen: 'corregida' });
    expect(elegirFecha(fechaDeExif('2007:01:01 00:00:12'), c)).toBe(c);
  });
  it('descarta lo que no es una fecha corregida válida', () => {
    expect(fechaCorregida(undefined)).toBeNull();
    expect(fechaCorregida('2009-02-30T10:00:00')).toBeNull();
    expect(fechaCorregida('ayer')).toBeNull();
  });
});
