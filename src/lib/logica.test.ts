import { describe, expect, it } from 'vitest';
import {
  abrirConContrasena,
  cifrar,
  crearDatosClave,
  descifrar,
  esClaveCorrecta,
  exportarClave,
  idFoto,
  importarClave,
} from './cifrado.ts';
import { hoyLocal } from './fecha.ts';
import { felicitacion } from './felicitaciones.ts';
import { calcularRacha, type Registro } from './racha.ts';
import { esCorrecta, normalizarNumero, normalizarTexto } from './respuesta.ts';
import { validarReto } from './validar.ts';

describe('normalizar', () => {
  it('ignora mayúsculas, tildes, signos y artículo inicial', () => {
    expect(normalizarTexto('  ¡Un  AGUJERO! ')).toBe('agujero');
    expect(normalizarTexto('El camión')).toBe('camion');
    expect(normalizarTexto('No hay humo')).toBe('no hay humo');
  });

  it('extrae el número', () => {
    expect(normalizarNumero('2 kilos')).toBe('2');
    expect(normalizarNumero('2,50')).toBe('2.5');
    expect(normalizarNumero('05')).toBe('5');
    expect(normalizarNumero('dos')).toBe('');
  });
});

describe('esCorrecta', () => {
  it('acepta variantes de cualquier respuesta válida', () => {
    expect(esCorrecta('texto', ['agujero', 'hoyo'], 'Un hoyo.')).toBe(true);
    expect(esCorrecta('texto', ['agujero'], 'pozo')).toBe(false);
    expect(esCorrecta('numero', ['2'], '2 kg')).toBe(true);
    expect(esCorrecta('numero', ['2'], 'nada')).toBe(false);
  });
});

describe('racha', () => {
  const fechas = ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05'];
  const resuelto = (...dias: string[]): Registro =>
    Object.fromEntries(dias.map((d) => [d, { intentos: 1, pistas: 0, resueltoEl: d }]));

  it('los días sin reto no rompen la racha', () => {
    expect(calcularRacha(fechas, resuelto('2026-12-02', '2026-12-04', '2026-12-05'), '2026-12-05')).toEqual({
      actual: 3,
      mejor: 3,
    });
  });

  it('el reto de hoy pendiente no rompe la racha, el de ayer sí', () => {
    expect(calcularRacha(fechas, resuelto('2026-12-01', '2026-12-02', '2026-12-04'), '2026-12-05').actual).toBe(3);
    expect(calcularRacha(fechas, resuelto('2026-12-01', '2026-12-02'), '2026-12-05')).toEqual({ actual: 0, mejor: 2 });
  });

  it('un reto resuelto otro día no cuenta', () => {
    const registro: Registro = { '2026-12-05': { intentos: 1, pistas: 0, resueltoEl: '2026-12-06' } };
    expect(calcularRacha(fechas, registro, '2026-12-06').actual).toBe(0);
  });

  it('ignora retos futuros', () => {
    expect(calcularRacha(fechas, resuelto('2026-12-01'), '2026-12-01').actual).toBe(1);
  });
});

describe('validarReto', () => {
  const base = { tipo: 'texto', titulo: 't', enunciado: 'e', respuestas: ['pera'] };

  it('acepta un reto completo', () => {
    expect(validarReto('2026-12-20', { ...base, foto: 'fotos/a.jpg', premio: { mensaje: '¡Bien!', foto: 'fotos/b.png' } })).toEqual([]);
  });

  it('exige exactamente una opción correcta', () => {
    const reto = { ...base, tipo: 'opciones', opciones: ['Sí', 'No'], respuestas: ['si'] };
    expect(validarReto('2026-12-20', reto)).toEqual([]);
    expect(validarReto('2026-12-20', { ...reto, respuestas: ['quizá'] })).toContain(
      'debe haber exactamente una opción correcta (hay 0)',
    );
  });

  it('detecta fotos HEIC, campos desconocidos y respuestas numéricas sin número', () => {
    expect(validarReto('2026-12-20', { ...base, foto: 'fotos/a.HEIC' })[0]).toMatch(/HEIC/);
    expect(validarReto('2026-12-20', { ...base, premio: { frase: 'x' } })).toEqual(['campo desconocido «premio.frase»']);
    expect(validarReto('2026-12-20', { ...base, tipo: 'numero', respuestas: ['dos'] })).toHaveLength(1);
    expect(validarReto('20-12-2026', base)).toHaveLength(1);
  });
});

describe('cifrado', () => {
  it('cifra y descifra solo con la contraseña correcta', async () => {
    const { datos, clave } = await crearDatosClave('una contraseña larga');
    const texto = new TextEncoder().encode('hola familia');
    const cifrado = await cifrar(clave, texto);
    expect(new TextDecoder().decode(await descifrar(clave, cifrado))).toBe('hola familia');

    const buena = await abrirConContrasena('una contraseña larga', datos);
    expect(buena).not.toBeNull();
    expect(await abrirConContrasena('otra contraseña', datos)).toBeNull();

    // La clave exportada (la que recuerda el navegador) sigue sirviendo.
    const recordada = await importarClave(await exportarClave(clave));
    expect(await esClaveCorrecta(recordada, datos)).toBe(true);

    const otra = (await crearDatosClave('otra contraseña larga')).clave;
    await expect(descifrar(otra, cifrado)).rejects.toThrow();
  }, 20_000);

  it('el nombre de una foto depende de la clave y del contenido', async () => {
    const foto = new Uint8Array([1, 2, 3]);
    const a = await idFoto(btoa('clave-a'), foto);
    expect(a).toMatch(/^[0-9a-f]{24}$/);
    expect(await idFoto(btoa('clave-a'), foto)).toBe(a);
    expect(await idFoto(btoa('clave-b'), foto)).not.toBe(a);
  });
});

it('la felicitación genérica es estable para cada fecha', () => {
  expect(felicitacion('2026-12-11')).toBe(felicitacion('2026-12-11'));
});

it('hoyLocal usa la fecha local', () => {
  expect(hoyLocal(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
});
