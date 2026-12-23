// Partes puras de los archivos por año (scripts/archivar-fotos.ts y scripts/recuperar-archivo.ts):
// qué ficheros van en cada año, cuándo hace falta rehacer un archivo y cómo es su índice.
import { createHash } from 'node:crypto';

export interface Entrada {
  /** Ruta relativa a la carpeta de fotos, con «/». */
  ruta: string;
  dia: string | null;
  hora: string | null;
  /** De dónde salió la fecha (exif, video, takeout, nombre, corregida). */
  origenFecha: string | null;
}

/** Nombre del archivo de una foto: su año, o «sin-fecha». */
export const grupoDe = (e: Pick<Entrada, 'dia'>) => (e.dia && /^\d{4}-/.test(e.dia) ? e.dia.slice(0, 4) : 'sin-fecha');

export function porAño<E extends Pick<Entrada, 'dia' | 'ruta'>>(entradas: readonly E[]): Map<string, E[]> {
  const m = new Map<string, E[]>();
  for (const e of entradas) m.set(grupoDe(e), [...(m.get(grupoDe(e)) ?? []), e]);
  for (const l of m.values()) l.sort((a, b) => a.ruta.localeCompare(b.ruta));
  return new Map([...m].sort(([a], [b]) => a.localeCompare(b)));
}

/** Las JPG se guardan como JPEG XL sin pérdida (se recupera el fichero idéntico); lo demás, tal cual. */
export const seConvierte = (ruta: string) => /\.jpe?g$/i.test(ruta);

/**
 * Huella de la lista de un año (rutas, tamaños y fechas de modificación): si no cambia, el archivo
 * de ese año ya está hecho y no hace falta rehacerlo.
 */
export function huellaLista(ficheros: readonly { ruta: string; tamaño: number; modificado: number }[]): string {
  const h = createHash('sha256');
  for (const f of [...ficheros].sort((a, b) => a.ruta.localeCompare(b.ruta))) h.update(`${f.ruta}\n${f.tamaño}\n${Math.round(f.modificado)}\n`);
  return h.digest('hex');
}

/** Cada fichero del índice que va dentro de cada archivo (cifrado con él). */
export interface FicheroIndice {
  ruta: string;
  /** «jxl»: dentro va `<ruta>.jxl` y se recupera la JPG idéntica con djxl. «original»: va tal cual. */
  formato: 'jxl' | 'original';
  tamaño: number;
  sha256: string;
  dia: string | null;
  hora: string | null;
  origenFecha: string | null;
}

export interface Indice {
  tipo: 'indice-archivo-fotos';
  version: 1;
  año: string;
  creado: string;
  ficheros: FicheroIndice[];
}

/** Ruta del fichero dentro del archivo. */
export const dentroDelArchivo = (f: Pick<FicheroIndice, 'ruta' | 'formato'>) => (f.formato === 'jxl' ? `${f.ruta}.jxl` : f.ruta);

export function validarIndice(x: unknown): x is Indice {
  const i = x as Indice;
  return (
    i?.tipo === 'indice-archivo-fotos' &&
    Array.isArray(i.ficheros) &&
    i.ficheros.every(
      (f) =>
        typeof f.ruta === 'string' &&
        !f.ruta.startsWith('/') &&
        !/^[a-z]:/i.test(f.ruta) &&
        !f.ruta.split('/').includes('..') &&
        (f.formato === 'jxl' || f.formato === 'original') &&
        /^[0-9a-f]{64}$/.test(f.sha256),
    )
  );
}

/** Contraseña aceptable: al menos 12 caracteres y sin espacios al principio ni al final. */
export function problemaContraseña(c: string): string | null {
  if (c.length < 12) return 'tiene que tener al menos 12 caracteres';
  if (c.trim() !== c) return 'no puede empezar ni terminar con espacios';
  return null;
}
