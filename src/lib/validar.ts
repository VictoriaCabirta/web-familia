import { FORMATO_FECHA } from './fecha.ts';
import { esCorrecta, normalizar, type TipoReto } from './respuesta.ts';

const TIPOS: readonly string[] = ['texto', 'numero', 'opciones'];
const CAMPOS: readonly string[] = ['tipo', 'titulo', 'enunciado', 'foto', 'opciones', 'pistas', 'respuestas', 'premio'];
const CAMPOS_PREMIO: readonly string[] = ['mensaje', 'foto'];
const IMAGEN = /\.(jpe?g|png|webp|avif|gif|tiff?)$/i;

export function esTipo(valor: unknown): valor is TipoReto {
  return typeof valor === 'string' && TIPOS.includes(valor);
}

function esListaDeTextos(valor: unknown): valor is string[] {
  return Array.isArray(valor) && valor.every((v) => typeof v === 'string' && v.trim() !== '');
}

function textoNoVacio(valor: unknown): valor is string {
  return typeof valor === 'string' && valor.trim() !== '';
}

function errorFoto(campo: string, valor: unknown): string | null {
  if (!textoNoVacio(valor)) return `«${campo}» debe ser la ruta de una foto, por ejemplo "fotos/playa.jpg"`;
  if (/\.hei[cf]$/i.test(valor)) return `«${campo}»: las fotos HEIC no se pueden leer; descárgala o expórtala como JPG`;
  if (!IMAGEN.test(valor)) return `«${campo}»: «${valor}» no parece una imagen (jpg, png, webp…)`;
  return null;
}

/** Comprueba un reto de privado/retos/. Devuelve la lista de errores (vacía si es válido). */
export function validarReto(fecha: string, datos: unknown): string[] {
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
  if (!esTipo(r.tipo)) errores.push('«tipo» debe ser texto, numero u opciones');
  if (!textoNoVacio(r.titulo)) errores.push('falta «titulo»');
  if (!textoNoVacio(r.enunciado)) errores.push('falta «enunciado»');
  if (r.pistas !== undefined && !esListaDeTextos(r.pistas)) errores.push('«pistas» debe ser una lista de textos');
  if (r.foto !== undefined) {
    const error = errorFoto('foto', r.foto);
    if (error) errores.push(error);
  }

  if (!esListaDeTextos(r.respuestas) || r.respuestas.length === 0) {
    errores.push('«respuestas» debe ser una lista con al menos una respuesta');
  } else if (esTipo(r.tipo)) {
    const tipo = r.tipo;
    for (const respuesta of r.respuestas) {
      if (normalizar(tipo, respuesta) === '') {
        errores.push(`la respuesta «${respuesta}» queda vacía al compararla${tipo === 'numero' ? ' (no tiene ningún número)' : ''}`);
      }
    }
  }

  if (r.tipo === 'opciones') {
    if (!esListaDeTextos(r.opciones) || r.opciones.length < 2) {
      errores.push('«opciones» debe ser una lista de al menos dos textos');
    } else if (esListaDeTextos(r.respuestas)) {
      const respuestas = r.respuestas;
      const correctas = r.opciones.filter((o) => esCorrecta('opciones', respuestas, o)).length;
      if (correctas !== 1) errores.push(`debe haber exactamente una opción correcta (hay ${correctas})`);
    }
  } else if (r.opciones !== undefined) {
    errores.push('«opciones» solo vale para el tipo opciones');
  }

  if (r.premio !== undefined) {
    if (typeof r.premio !== 'object' || r.premio === null || Array.isArray(r.premio)) {
      errores.push('«premio» debe ser un objeto con «mensaje» y/o «foto»');
    } else {
      const premio = r.premio as Record<string, unknown>;
      for (const clave of Object.keys(premio)) {
        if (!CAMPOS_PREMIO.includes(clave)) errores.push(`campo desconocido «premio.${clave}»`);
      }
      if (premio.mensaje !== undefined && !textoNoVacio(premio.mensaje)) {
        errores.push('«premio.mensaje» debe ser un texto');
      }
      if (premio.foto !== undefined) {
        const error = errorFoto('premio.foto', premio.foto);
        if (error) errores.push(error);
      }
    }
  }

  return errores;
}
