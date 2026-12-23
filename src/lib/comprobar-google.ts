// Compara un Takeout nuevo de una cuenta de Google Fotos con el de antes de la limpieza, para saber
// qué se ha borrado de verdad en Google (ver scripts/comprobar-google.ts). Solo nombres, tamaños y
// la fecha de los .json de Takeout: no abre ninguna foto.

/** Qué se decidió de cada fichero del Takeout de antes (ver src/lib/borrar-en-google.ts). */
export type Estado = 'guardada' | 'borrar' | 'mirar' | 'no-borrar';

export interface Antiguo {
  ruta: string;
  estado: Estado;
  nombre: string;
  tamaño: number;
  /** Fecha de la foto según el .json de Takeout (ms), o null. */
  fecha: number | null;
}

export interface Nuevo {
  nombre: string;
  tamaño: number;
  fecha: number | null;
}

export interface Resultado {
  /** ALERTA: fotos que se guardan y ya no están en Google (¿borradas por error?). */
  faltanGuardadas: Antiguo[];
  /** Para borrar que siguen en Google (se pasaron). */
  siguenParaBorrar: Antiguo[];
  /** De «mirar antes» que siguen en Google (puede estar bien). */
  siguenParaMirar: Antiguo[];
  /** Cuántas de «borrar» o «mirar» ya no están: bien borradas. */
  borradas: number;
  /** Ficheros del Takeout nuevo que no estaban en el de antes (subidos después). */
  nuevas: Nuevo[];
}

const clave = (nombre: string, extra: number | string) => nombre.toLowerCase() + '\n' + extra;

/**
 * Se considera que un fichero sigue en Google si en el Takeout nuevo hay uno con el mismo nombre y
 * el mismo tamaño, o con el mismo nombre y la misma fecha de la foto (por si Google lo ha vuelto a
 * guardar con otro tamaño). Solo el nombre no basta: las cámaras repiten nombres (IMG_0001.jpg).
 */
export function compararTakeouts(antiguos: readonly Antiguo[], nuevos: readonly Nuevo[]): Resultado {
  const porTamaño = new Map<string, Nuevo[]>();
  const porFecha = new Map<string, Nuevo[]>();
  const meter = (m: Map<string, Nuevo[]>, k: string, n: Nuevo) => m.set(k, [...(m.get(k) ?? []), n]);
  for (const n of nuevos) {
    meter(porTamaño, clave(n.nombre, n.tamaño), n);
    if (n.fecha !== null) meter(porFecha, clave(n.nombre, n.fecha), n);
  }
  const usados = new Set<Nuevo>();
  const buscar = (a: Antiguo) => {
    const candidatos = [...(porTamaño.get(clave(a.nombre, a.tamaño)) ?? []), ...(a.fecha !== null ? (porFecha.get(clave(a.nombre, a.fecha)) ?? []) : [])];
    candidatos.forEach((c) => usados.add(c));
    return candidatos.length > 0;
  };
  const r: Resultado = { faltanGuardadas: [], siguenParaBorrar: [], siguenParaMirar: [], borradas: 0, nuevas: [] };
  for (const a of antiguos) {
    const esta = buscar(a);
    if (a.estado === 'guardada' && !esta) r.faltanGuardadas.push(a);
    else if (a.estado === 'borrar') esta ? r.siguenParaBorrar.push(a) : r.borradas++;
    else if (a.estado === 'mirar') esta ? r.siguenParaMirar.push(a) : r.borradas++;
    // «no-borrar»: es la misma foto de Google que una que se guarda; la cuenta esa.
  }
  r.nuevas = nuevos.filter((n) => !usados.has(n));
  return r;
}
