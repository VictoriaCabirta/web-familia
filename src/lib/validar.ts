import { FORMATO_FECHA } from './fecha.ts';
import { huella, type TipoReto } from './respuesta.ts';

const TIPOS: readonly string[] = ['texto', 'numero', 'opciones'];
const CAMPOS: readonly string[] = ['tipo', 'titulo', 'enunciado', 'opciones', 'pistas', 'respuestas'];
const HUELLA = /^[0-9a-f]{64}$/;

function esListaDeTextos(valor: unknown): valor is string[] {
  return Array.isArray(valor) && valor.every((v) => typeof v === 'string' && v.trim() !== '');
}

/** Devuelve la lista de errores del reto (vacía si es válido). */
export async function validarReto(fecha: string, datos: unknown): Promise<string[]> {
  const errores: string[] = [];
  if (!FORMATO_FECHA.test(fecha) || Number.isNaN(Date.parse(fecha))) {
    errores.push('el nombre del fichero no es una fecha AAAA-MM-DD');
  }
  if (typeof datos !== 'object' || datos === null || Array.isArray(datos)) {
    return [...errores, 'el contenido no es un objeto JSON'];
  }
  const r = datos as Record<string, unknown>;

  for (const clave of Object.keys(r)) {
    if (!CAMPOS.includes(clave)) errores.push(`campo desconocido «${clave}»`);
  }
  if (typeof r.tipo !== 'string' || !TIPOS.includes(r.tipo)) {
    errores.push('«tipo» debe ser texto, numero u opciones');
  }
  for (const campo of ['titulo', 'enunciado']) {
    const valor = r[campo];
    if (typeof valor !== 'string' || valor.trim() === '') errores.push(`falta «${campo}»`);
  }
  if (r.pistas !== undefined && !esListaDeTextos(r.pistas)) {
    errores.push('«pistas» debe ser una lista de textos');
  }
  if (!esListaDeTextos(r.respuestas) || r.respuestas.length === 0) {
    errores.push('«respuestas» debe ser una lista con al menos una huella');
  } else if (r.respuestas.some((h) => !HUELLA.test(h))) {
    errores.push('«respuestas» contiene algo que no es una huella (genérala con npm run huella)');
  }

  if (r.tipo === 'opciones') {
    if (!esListaDeTextos(r.opciones) || r.opciones.length < 2) {
      errores.push('«opciones» debe ser una lista de al menos dos textos');
    } else if (esListaDeTextos(r.respuestas)) {
      const respuestas = r.respuestas;
      const huellas = await Promise.all(r.opciones.map((o) => huella(fecha, 'opciones', o)));
      const correctas = huellas.filter((h) => h !== null && respuestas.includes(h)).length;
      if (correctas !== 1) errores.push(`debe haber exactamente una opción correcta (hay ${correctas})`);
    }
  } else if (r.opciones !== undefined) {
    errores.push('«opciones» solo vale para el tipo opciones');
  }

  return errores;
}

export function esTipo(valor: string): valor is TipoReto {
  return TIPOS.includes(valor);
}
