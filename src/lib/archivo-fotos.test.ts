import { describe, expect, it } from 'vitest';
import { dentroDelArchivo, grupoDe, huellaLista, porAño, problemaContraseña, seConvierte, validarIndice } from './archivo-fotos.ts';

describe('porAño', () => {
  it('reparte por año y deja aparte las que no tienen fecha', () => {
    const m = porAño([
      { ruta: 'b.jpg', dia: '2019-05-01' },
      { ruta: 'a.mp4', dia: '2019-01-01' },
      { ruta: 'c.jpg', dia: null },
      { ruta: 'd.jpg', dia: '2007-01-01' },
    ]);
    expect([...m.keys()]).toEqual(['2007', '2019', 'sin-fecha']);
    expect(m.get('2019')!.map((e) => e.ruta)).toEqual(['a.mp4', 'b.jpg']);
    expect(grupoDe({ dia: 'raro' })).toBe('sin-fecha');
  });
});

describe('qué se convierte', () => {
  it('solo las JPG van a JPEG XL', () => {
    expect(seConvierte('x/IMG_1.JPG')).toBe(true);
    expect(seConvierte('x/a.jpeg')).toBe(true);
    expect(seConvierte('x/a.heic')).toBe(false);
    expect(seConvierte('x/a.mp4')).toBe(false);
    expect(dentroDelArchivo({ ruta: 'x/a.jpg', formato: 'jxl' })).toBe('x/a.jpg.jxl');
    expect(dentroDelArchivo({ ruta: 'x/a.mp4', formato: 'original' })).toBe('x/a.mp4');
  });
});

describe('huellaLista', () => {
  const f = [
    { ruta: 'a.jpg', tamaño: 10, modificado: 1000.4 },
    { ruta: 'b.jpg', tamaño: 20, modificado: 2000 },
  ];
  it('no depende del orden y cambia si cambia algo', () => {
    expect(huellaLista(f)).toBe(huellaLista([...f].reverse()));
    expect(huellaLista(f)).not.toBe(huellaLista([f[0], { ...f[1], tamaño: 21 }]));
    expect(huellaLista(f)).not.toBe(huellaLista([f[0]]));
  });
});

describe('validarIndice', () => {
  const bueno = { tipo: 'indice-archivo-fotos', version: 1, año: '2019', creado: '', ficheros: [{ ruta: 'a/b.jpg', formato: 'jxl', tamaño: 1, sha256: 'a'.repeat(64), dia: null, hora: null, origenFecha: null }] };
  it('acepta un índice bien hecho', () => expect(validarIndice(bueno)).toBe(true));
  it('rechaza rutas que salen de la carpeta', () => {
    for (const ruta of ['../x.jpg', '/x.jpg', 'C:/x.jpg', 'a/../../x.jpg'])
      expect(validarIndice({ ...bueno, ficheros: [{ ...bueno.ficheros[0], ruta }] })).toBe(false);
  });
  it('rechaza otros tipos y huellas raras', () => {
    expect(validarIndice({ ...bueno, tipo: 'otro' })).toBe(false);
    expect(validarIndice({ ...bueno, ficheros: [{ ...bueno.ficheros[0], sha256: 'xyz' }] })).toBe(false);
  });
});

describe('problemaContraseña', () => {
  it('pide al menos 12 caracteres y sin espacios en los bordes', () => {
    expect(problemaContraseña('corta')).toMatch(/12/);
    expect(problemaContraseña(' una contraseña larga')).toMatch(/espacios/);
    expect(problemaContraseña('una contraseña larga')).toBeNull();
  });
});
