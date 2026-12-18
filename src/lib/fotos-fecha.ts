// Averigua la fecha en que se hizo cada foto y las agrupa por día.
//
// Fuentes, de más a menos fiable:
//   1. EXIF de la propia imagen (DateTimeOriginal o CreateDate): hora local de la cámara.
//      En los vídeos MP4/MOV, la fecha de creación de la cabecera (en UTC; ver video-fecha.ts).
//   2. JSON que acompaña a cada foto en una exportación de Google Takeout (photoTakenTime, en UTC).
//   3. El nombre del fichero (IMG_20190512_..., PXL_..., WhatsApp Image 2026-10-14 at ...).
// La fecha de modificación del fichero no se usa: en una exportación es la de la descarga.

/** «corregida»: la puso a mano quien revisa las fotos (página del calendario); manda sobre todas. */
export type OrigenFecha = 'corregida' | 'exif' | 'video' | 'takeout' | 'nombre';

export interface FechaFoto {
  /** Día en formato AAAA-MM-DD. */
  dia: string;
  /** Hora HH:MM:SS si se conoce, para ordenar las fotos de un mismo día. */
  hora: string | null;
  origen: OrigenFecha;
  /** Milésimas de segundo (EXIF SubSecTimeOriginal), para separar disparos de una ráfaga. */
  milis?: number;
}

export interface FotoFechada extends FechaFoto {
  ruta: string;
  video?: boolean;
}

const AÑO_MINIMO = 1990;

function fechaValida(a: number, m: number, d: number): boolean {
  if (a < AÑO_MINIMO || a > 2100 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(a, m, 0)).getUTCDate();
}

function componer(a: number, m: number, d: number): string {
  return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * «2019:05:12 14:03:22» (formato EXIF) → día y hora locales, tal como los marcó la cámara.
 * `subsegundos` es la fracción de segundo de SubSecTimeOriginal («123» = 0,123 s).
 */
export function fechaDeExif(valor: unknown, subsegundos?: unknown): FechaFoto | null {
  if (typeof valor !== 'string') return null;
  const r = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(valor.trim());
  if (!r) return null;
  const [a, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  if (!fechaValida(a, m, d)) return null; // p. ej. «0000:00:00 00:00:00» en cámaras sin hora
  const f: FechaFoto = { dia: componer(a, m, d), hora: `${r[4]}:${r[5]}:${r[6]}`, origen: 'exif' };
  const sub = String(subsegundos ?? '').trim();
  if (/^\d+$/.test(sub)) f.milis = Math.round(Number(`0.${sub}`) * 1000);
  return f;
}

/** JSON de Google Takeout → día y hora en la zona horaria indicada. */
export function fechaDeTakeout(json: unknown, zonaHoraria: string): FechaFoto | null {
  const marca = (json as { photoTakenTime?: { timestamp?: unknown } } | null)?.photoTakenTime?.timestamp;
  const segundos = Number(marca);
  if (!Number.isFinite(segundos) || segundos <= 0) return null;
  return fechaDeInstante(segundos * 1000, zonaHoraria, 'takeout');
}

/** Instante en milisegundos UTC → día y hora en la zona horaria indicada. */
export function fechaDeInstante(ms: number, zonaHoraria: string, origen: OrigenFecha): FechaFoto | null {
  if (!Number.isFinite(ms)) return null;
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zonaHoraria,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(ms))
      .map((p) => [p.type, p.value]),
  );
  const [a, m, d] = [Number(partes.year), Number(partes.month), Number(partes.day)];
  if (!fechaValida(a, m, d)) return null;
  return { dia: componer(a, m, d), hora: `${partes.hour}:${partes.minute}:${partes.second}`, origen };
}

// AAAA MM DD seguidos o separados por - _ . y, opcionalmente, HH MM SS.
const PATRON_NOMBRE =
  /(?<!\d)((?:19|20)\d{2})[-_.]?(\d{2})[-_.]?(\d{2})(?:(?:[-_. ]|\s+at\s+|T)(\d{2})[-_.:]?(\d{2})[-_.:]?(\d{2}))?(?!\d)/;

/** Fecha escrita en el nombre del fichero, como la ponen los móviles, WhatsApp o las capturas. */
export function fechaDeNombre(nombre: string): FechaFoto | null {
  const r = PATRON_NOMBRE.exec(nombre);
  if (!r) return null;
  const [a, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  if (!fechaValida(a, m, d)) return null;
  let hora: string | null = null;
  if (r[4] && Number(r[4]) < 24 && Number(r[5]) < 60 && Number(r[6]) < 60) hora = `${r[4]}:${r[5]}:${r[6]}`;
  return { dia: componer(a, m, d), hora, origen: 'nombre' };
}

/** Instante de la foto (hora local tratada como UTC, solo para comparar), o null sin hora. */
export function instanteLocal(f: FechaFoto): number | null {
  if (!f.hora) return null;
  const [a, m, d] = f.dia.split('-').map(Number);
  const [h, mi, s] = f.hora.split(':').map(Number);
  return Date.UTC(a, m - 1, d, h, mi, s) + (f.milis ?? 0);
}

/** Primera fecha disponible, en el orden de fiabilidad: corregida a mano, EXIF o vídeo, Takeout, nombre. */
export function elegirFecha(...candidatas: (FechaFoto | null)[]): FechaFoto | null {
  const orden: OrigenFecha[] = ['corregida', 'exif', 'video', 'takeout', 'nombre'];
  for (const origen of orden) {
    const f = candidatas.find((c) => c?.origen === origen);
    if (f) return f;
  }
  return null;
}

/**
 * Busca el JSON de Takeout que acompaña a una imagen entre los JSON de su misma carpeta.
 * Takeout los nombra de varias formas:
 *   foto.jpg.json · foto.jpg.supplemental-metadata.json (desde 2024)
 *   foto(1).jpg → foto.jpg(1).json (duplicados)
 *   nombres largos recortados: «una-foto-con-un-nombre-muy-l.json»
 */
export function buscarJsonTakeout(imagen: string, jsons: readonly string[]): string | null {
  const disponibles = new Set(jsons);
  const candidatos = [`${imagen}.json`, `${imagen}.supplemental-metadata.json`];
  const dup = /^(.*)\((\d+)\)(\.[^.]+)$/.exec(imagen);
  if (dup) {
    const original = `${dup[1]}${dup[3]}`;
    candidatos.push(`${original}(${dup[2]}).json`, `${original}.supplemental-metadata(${dup[2]}).json`);
  }
  for (const c of candidatos) if (disponibles.has(c)) return c;

  // Nombre recortado: el JSON es un prefijo de «imagen.supplemental-metadata». Se queda el más largo.
  if (dup) return null; // en los duplicados recortados no se puede saber cuál es cuál
  const completo = `${imagen}.supplemental-metadata`;
  let mejor: string | null = null;
  for (const j of jsons) {
    const base = j.slice(0, -'.json'.length);
    if (base.length >= 20 && completo.startsWith(base) && (!mejor || j.length > mejor.length)) mejor = j;
  }
  return mejor;
}

/** Resta años a una fecha AAAA-MM-DD (el 29 de febrero pasa al 28 si hace falta). */
export function restarAños(dia: string, años: number): string {
  const [a, m, d] = dia.split('-').map(Number);
  const año = a - años;
  const ultimo = new Date(Date.UTC(año, m, 0)).getUTCDate();
  return componer(año, m, Math.min(d, ultimo));
}

export interface Calendario {
  desde: string;
  hasta: string;
  /** Días con fotos, en orden cronológico; las fotos de cada día, por hora. */
  dias: Map<string, FotoFechada[]>;
  /** Fotos con fecha fuera del rango (en el futuro, o más antiguas que el límite si lo hay). */
  fueraDeRango: FotoFechada[];
}

/**
 * Ordena las fotos por fecha y las agrupa por día hasta `hoy`. Sin límite, empieza en la foto
 * más antigua; con `años`, solo hasta hace esos años. Las fechas futuras (cámara con la hora
 * mal) se quedan siempre fuera.
 */
export function agruparPorDia(fotos: readonly FotoFechada[], hoy: string, años?: number): Calendario {
  const pasadas = fotos.filter((f) => f.dia <= hoy).map((f) => f.dia);
  const desde =
    años !== undefined ? restarAños(hoy, años) : pasadas.reduce((min, d) => (d < min ? d : min), hoy);
  const ordenadas = [...fotos].sort(
    (x, y) =>
      x.dia.localeCompare(y.dia) || (x.hora ?? '99').localeCompare(y.hora ?? '99') || x.ruta.localeCompare(y.ruta),
  );
  const dias = new Map<string, FotoFechada[]>();
  const fueraDeRango: FotoFechada[] = [];
  for (const f of ordenadas) {
    if (f.dia < desde || f.dia > hoy) {
      fueraDeRango.push(f);
      continue;
    }
    const lista = dias.get(f.dia);
    if (lista) lista.push(f);
    else dias.set(f.dia, [f]);
  }
  return { desde, hasta: hoy, dias, fueraDeRango };
}

/** Fecha corregida a mano («AAAA-MM-DDTHH:MM:SS»), o null si no tiene ese formato o no es una fecha real. */
export function fechaCorregida(valor: unknown): FechaFoto | null {
  if (typeof valor !== 'string') return null;
  const f = fechaDeExif(valor.replace('T', ' '));
  return f && { ...f, origen: 'corregida' };
}
