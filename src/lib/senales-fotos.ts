// Señales de cada foto, aparte de la imagen, que ayudan a saber si dos fotos van juntas:
// la cámara que la hizo, dónde se hizo (GPS) y el álbum en el que estaba.
// Las lee ordenar-fotos (sin IA) y las usa el ajuste de analizar-fotos (src/lib/ia-grupos.ts).
// Todo se queda en privado/: no se publica nada.

/** «Marca Modelo» de la cámara, sin espacios de sobra; null si no lo dice. */
export function camaraDe(marca: unknown, modelo: unknown): string | null {
  const limpia = (v: unknown) => (typeof v === 'string' ? v.replace(/\0/g, '').replace(/\s+/g, ' ').trim() : '');
  const m = limpia(marca);
  const mo = limpia(modelo);
  if (!m && !mo) return null;
  // Muchos modelos ya empiezan por la marca («Canon Canon EOS…»): no se repite.
  if (!m || mo.toLowerCase().startsWith(m.toLowerCase())) return mo;
  return mo ? `${m} ${mo}` : m;
}

export type Lugar = [latitud: number, longitud: number];

/** Coordenadas válidas, redondeadas a unos 10 m; null si faltan o son 0,0 (Takeout pone 0,0 cuando no hay). */
export function lugarValido(latitud: unknown, longitud: unknown): Lugar | null {
  const la = Number(latitud);
  const lo = Number(longitud);
  if (latitud == null || longitud == null || !Number.isFinite(la) || !Number.isFinite(lo)) return null;
  if (Math.abs(la) > 90 || Math.abs(lo) > 180 || (la === 0 && lo === 0)) return null;
  const r = (x: number) => Math.round(x * 10_000) / 10_000;
  return [r(la), r(lo)];
}

/** Lugar del .json de Takeout: el de la foto (geoDataExif) o, si no, el que puso Google (geoData). */
export function lugarDeTakeout(json: unknown): Lugar | null {
  const j = json as { geoDataExif?: { latitude?: unknown; longitude?: unknown }; geoData?: { latitude?: unknown; longitude?: unknown } } | null;
  return lugarValido(j?.geoDataExif?.latitude, j?.geoDataExif?.longitude) ?? lugarValido(j?.geoData?.latitude, j?.geoData?.longitude);
}

/** Distancia en km entre dos lugares (fórmula del haversine). */
export function distanciaKm(a: Lugar, b: Lugar): number {
  const rad = Math.PI / 180;
  const dLa = (b[0] - a[0]) * rad;
  const dLo = (b[1] - a[1]) * rad;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLo / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Carpetas que Takeout crea solo por año («Fotos del 2019», «Photos from 2019»): no son álbumes. */
const CARPETA_DE_AÑO = /^(fotos del?|photos from|fotos de|photos of)\s+\d{4}$/i;

/**
 * Álbum de una foto (ruta relativa con /): el nombre de su carpeta, si no es una de las automáticas
 * por año. Solo el nombre: el mismo álbum en dos cuentas de Google cuenta como el mismo.
 * null si está en una carpeta de año o en la raíz.
 */
export function albumDe(ruta: string): string | null {
  const partes = ruta.split('/');
  if (partes.length < 2) return null;
  const carpeta = partes.at(-2)!.trim();
  return CARPETA_DE_AÑO.test(carpeta) ? null : carpeta.toLowerCase();
}
