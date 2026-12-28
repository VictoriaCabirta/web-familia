// Escribe una descripción y una fecha dentro de un JPEG sin tocar la imagen.
//
// Un JPEG es una lista de segmentos de cabecera (EXIF, XMP, tablas…) seguida de los datos de
// la imagen. Aquí solo se cambian dos segmentos de cabecera; los datos de la imagen y todo lo
// que vaya detrás (p. ej. el vídeo de una «foto en movimiento») se copian tal cual, byte a byte.
//
// La descripción va en dos sitios, para que la lea el mayor número de programas:
//   - EXIF ImageDescription (la que lee Google Fotos, y en Windows sale en Propiedades);
//   - XMP dc:description (el estándar moderno, en UTF-8).
// Las etiquetas (palabras clave) también van en dos sitios:
//   - XMP dc:subject (el estándar: Lightroom, digiKam, Bridge…);
//   - EXIF XPKeywords (las «Etiquetas» de Propiedades en Windows).
// Las palabras clave que ya traía la foto se conservan; las de la página se añaden detrás.
// La fecha va en EXIF DateTimeOriginal (la que usan Google Fotos y ordenar-fotos), DateTimeDigitized
// y DateTime. Si el XMP traía otra fecha de la foto, se quita para que no lleve la contraria.
//
// Para cambiar el EXIF no se mueve nada de lo que ya hay: los directorios que cambian (IFD0 y,
// para la fecha, el de EXIF) se escriben de nuevo al final y se apunta a las copias. Así siguen
// valiendo todas las posiciones del resto (GPS, notas del fabricante, miniatura). Los valores
// sustituidos y los directorios viejos se ponen a cero, para que no quede nada escondido.

export interface Segmento {
  marcador: number;
  datos: Uint8Array; // sin el marcador ni la longitud
}
export interface Cambios {
  /** Texto de la descripción; vacío o ausente = no se toca. */
  descripcion?: string;
  /** Fecha y hora «AAAA-MM-DDTHH:MM:SS»; vacía o ausente = no se toca. */
  fecha?: string;
  /** Etiquetas (palabras clave); vacía o ausente = no se toca. */
  etiquetas?: string[];
}
const hayEtiquetas = (c: Cambios) => Boolean(c.etiquetas?.length);
/** Las de antes y las nuevas, sin repetir (sin distinguir mayúsculas), en ese orden. */
function juntar(antes: string[], nuevas: string[]): string[] {
  const lista: string[] = [];
  for (const e of [...antes, ...nuevas].map((x) => x.trim()).filter(Boolean)) {
    if (!lista.some((x) => x.toLocaleLowerCase('es') === e.toLocaleLowerCase('es'))) lista.push(e);
  }
  return lista;
}
export interface Meta {
  exif: Uint8Array | null;
  xmp: Uint8Array | null;
}

const texto = (s: string) => new TextEncoder().encode(s);
const EXIF_ID = texto('Exif\0\0');
const XMP_ID = texto('http://ns.adobe.com/xap/1.0/\0');
const MAX_SEGMENTO = 0xffff - 2;
const ETIQUETA = {
  descripcion: 0x010e,
  palabrasClave: 0x9c9e, // XPKeywords: UTF-16LE, separadas por «;»
  fechaModificacion: 0x0132,
  punteroExif: 0x8769,
  fechaOriginal: 0x9003,
  fechaDigitalizada: 0x9004,
};
// Bytes por valor de cada tipo TIFF (1 BYTE, 2 ASCII, 3 SHORT, 4 LONG, 5 RATIONAL…).
const BYTES_TIPO: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 13: 4 };

const empieza = (a: Uint8Array, b: Uint8Array) => a.length >= b.length && b.every((x, i) => a[i] === x);
export const esExif = (s: Segmento) => s.marcador === 0xe1 && empieza(s.datos, EXIF_ID);
export const esXmp = (s: Segmento) => s.marcador === 0xe1 && empieza(s.datos, XMP_ID);

function concatenar(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

// ── Segmentos del JPEG ───────────────────────────────────────────────────────

/** Separa la cabecera (segmentos hasta el inicio de la imagen) del resto, que no se toca. */
export function partirJpeg(buf: Uint8Array): { segmentos: Segmento[]; resto: Uint8Array } {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('no es un JPEG');
  const segmentos: Segmento[] = [];
  let p = 2;
  for (;;) {
    if (p + 4 > buf.length || buf[p] !== 0xff) throw new Error('JPEG mal formado');
    const m = buf[p + 1];
    if (m === 0xda || m === 0xd9) break; // empieza la imagen (o se acaba): el resto se copia tal cual
    if (m === 0xff || m === 0x01 || (m >= 0xd0 && m <= 0xd8)) throw new Error('JPEG con marcadores raros en la cabecera');
    const largo = (buf[p + 2] << 8) | buf[p + 3];
    if (largo < 2 || p + 2 + largo > buf.length) throw new Error('JPEG mal formado');
    segmentos.push({ marcador: m, datos: buf.subarray(p + 4, p + 2 + largo) });
    p += 2 + largo;
  }
  return { segmentos, resto: buf.subarray(p) };
}

export function unirJpeg(segmentos: Segmento[], resto: Uint8Array): Uint8Array {
  const total = 2 + segmentos.reduce((t, s) => t + 4 + s.datos.length, 0) + resto.length;
  const out = new Uint8Array(total);
  out[0] = 0xff;
  out[1] = 0xd8;
  let p = 2;
  for (const s of segmentos) {
    if (s.datos.length > MAX_SEGMENTO) throw new Error('la cabecera no cabe en un segmento JPEG (descripción demasiado larga)');
    const largo = s.datos.length + 2;
    out.set([0xff, s.marcador, largo >> 8, largo & 0xff], p);
    out.set(s.datos, p + 4);
    p += 4 + s.datos.length;
  }
  out.set(resto, p);
  return out;
}

/** Los segmentos EXIF y XMP tal como están (null si no hay). */
export function leerMeta(buf: Uint8Array): Meta {
  const { segmentos } = partirJpeg(buf);
  return { exif: segmentos.find(esExif)?.datos ?? null, xmp: segmentos.find(esXmp)?.datos ?? null };
}

/** Pone estos EXIF y XMP (null = quitarlo) en su sitio; el resto del fichero no cambia. */
export function ponerMeta(buf: Uint8Array, meta: Meta): Uint8Array {
  const { segmentos, resto } = partirJpeg(buf);
  const nuevos: Segmento[] = [];
  let exifPuesto = false;
  let xmpPuesto = false;
  for (const s of segmentos) {
    if (esExif(s)) {
      if (!exifPuesto && meta.exif) nuevos.push({ marcador: 0xe1, datos: meta.exif });
      exifPuesto = true;
    } else if (esXmp(s)) {
      if (!xmpPuesto && meta.xmp) nuevos.push({ marcador: 0xe1, datos: meta.xmp });
      xmpPuesto = true;
    } else nuevos.push(s);
  }
  // Si no estaban: detrás de los APP0 del principio (JFIF), que es donde los espera todo el mundo.
  let pos = 0;
  while (pos < nuevos.length && nuevos[pos].marcador === 0xe0) pos++;
  if (!exifPuesto && meta.exif) nuevos.splice(pos++, 0, { marcador: 0xe1, datos: meta.exif });
  if (!xmpPuesto && meta.xmp) {
    const trasExif = nuevos.findIndex((s) => esExif(s));
    nuevos.splice(trasExif >= 0 ? trasExif + 1 : pos, 0, { marcador: 0xe1, datos: meta.xmp });
  }
  return unirJpeg(nuevos, resto);
}

// ── EXIF (TIFF) ──────────────────────────────────────────────────────────────

interface Valor {
  tipo: number;
  cuenta: number;
  bytes: Uint8Array;
}
const ascii = (s: string): Valor => {
  const bytes = texto(s + '\0');
  return { tipo: 2, cuenta: bytes.length, bytes };
};
/** XPKeywords: bytes en UTF-16LE (siempre, sea cual sea el orden del TIFF), con dos ceros al final. */
const ucs2 = (s: string): Valor => {
  const bytes = new Uint8Array((s.length + 1) * 2);
  for (let k = 0; k < s.length; k++) {
    bytes[k * 2] = s.charCodeAt(k) & 0xff;
    bytes[k * 2 + 1] = s.charCodeAt(k) >> 8;
  }
  return { tipo: 1, cuenta: bytes.length, bytes };
};
const deUcs2 = (b: Uint8Array) => {
  let t = '';
  for (let k = 0; k + 1 < b.length; k += 2) t += String.fromCharCode(b[k] | (b[k + 1] << 8));
  return t.replace(/\0+$/, '');
};
const partirPalabras = (t: string) => t.split(';').map((x) => x.trim()).filter(Boolean);
const fechaExif = (f: string) => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(f)) throw new Error(`fecha no válida: ${f}`);
  return f.replace(/-/g, ':').replace('T', ' ');
};

/** Un bloque TIFF que solo crece: lo nuevo se añade al final y lo viejo se pone a cero. */
class Tiff {
  buf: Uint8Array;
  le: boolean;
  constructor(buf: Uint8Array) {
    this.buf = buf;
    const marca = String.fromCharCode(buf[0], buf[1]);
    if (marca !== 'II' && marca !== 'MM') throw new Error('EXIF con cabecera desconocida');
    this.le = marca === 'II';
    if (this.vista().getUint16(2, this.le) !== 42) throw new Error('EXIF con cabecera desconocida');
  }
  vista() {
    return new DataView(this.buf.buffer, this.buf.byteOffset, this.buf.byteLength);
  }
  get ifd0() {
    return this.vista().getUint32(4, this.le);
  }
  set ifd0(off: number) {
    this.vista().setUint32(4, off, this.le);
  }
  /** Añade bytes al final (en posición par) y devuelve dónde empiezan. */
  añadir(bytes: Uint8Array): number {
    const inicio = this.buf.length + (this.buf.length % 2);
    const nuevo = new Uint8Array(inicio + bytes.length);
    nuevo.set(this.buf);
    nuevo.set(bytes, inicio);
    this.buf = nuevo;
    return inicio;
  }
  entradas(off: number): { entradas: Uint8Array[]; siguiente: number } {
    const v = this.vista();
    if (off + 2 > this.buf.length) throw new Error('EXIF dañado');
    const n = v.getUint16(off, this.le);
    if (off + 2 + n * 12 + 4 > this.buf.length) throw new Error('EXIF dañado');
    const entradas = Array.from({ length: n }, (_, k) => this.buf.slice(off + 2 + k * 12, off + 14 + k * 12));
    return { entradas, siguiente: v.getUint32(off + 2 + n * 12, this.le) };
  }
  etiqueta(e: Uint8Array) {
    return new DataView(e.buffer, e.byteOffset, 12).getUint16(0, this.le);
  }
  /** Bytes del valor de una entrada (dentro de la entrada si caben en 4; si no, donde apunta). */
  valor(e: Uint8Array): { off: number | null; bytes: Uint8Array } {
    const v = new DataView(e.buffer, e.byteOffset, 12);
    const largo = (BYTES_TIPO[v.getUint16(2, this.le)] ?? 1) * v.getUint32(4, this.le);
    if (largo <= 4) return { off: null, bytes: e.subarray(8, 8 + largo) };
    const off = v.getUint32(8, this.le);
    if (off + largo > this.buf.length) throw new Error('EXIF dañado');
    return { off, bytes: this.buf.subarray(off, off + largo) };
  }
  buscar(ifd: number, etiqueta: number) {
    return this.entradas(ifd).entradas.find((e) => this.etiqueta(e) === etiqueta) ?? null;
  }
  /**
   * Escribe al final una copia del directorio en «off» (o uno nuevo si es null) con estos cambios
   * (null = quitar la etiqueta). Pone a cero el directorio viejo y los valores sustituidos.
   */
  reescribir(off: number | null, cambios: Map<number, Valor | null>): number {
    const { entradas, siguiente } = off === null ? { entradas: [], siguiente: 0 } : this.entradas(off);
    const quedan = entradas.filter((e) => {
      if (!cambios.has(this.etiqueta(e))) return true;
      const { off: o, bytes } = this.valor(e);
      if (o !== null) this.buf.fill(0, o, o + bytes.length);
      return false;
    });
    if (off !== null) this.buf.fill(0, off, off + 2 + entradas.length * 12 + 4);
    for (const [etiqueta, valor] of cambios) {
      if (!valor) continue;
      const e = new Uint8Array(12);
      const v = new DataView(e.buffer);
      v.setUint16(0, etiqueta, this.le);
      v.setUint16(2, valor.tipo, this.le);
      v.setUint32(4, valor.cuenta, this.le);
      if (valor.bytes.length <= 4) e.set(valor.bytes, 8);
      else v.setUint32(8, this.añadir(valor.bytes), this.le);
      quedan.push(e);
    }
    // Las entradas de un directorio van ordenadas por etiqueta.
    quedan.sort((a, b) => this.etiqueta(a) - this.etiqueta(b));
    const ifd = new Uint8Array(2 + quedan.length * 12 + 4);
    const v = new DataView(ifd.buffer);
    v.setUint16(0, quedan.length, this.le);
    quedan.forEach((e, k) => ifd.set(e, 2 + k * 12));
    v.setUint32(2 + quedan.length * 12, siguiente, this.le);
    return this.añadir(ifd);
  }
  largo(n: number): Valor {
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, n, this.le);
    return { tipo: 4, cuenta: 1, bytes };
  }
}

/** Segmento EXIF con estos cambios, partiendo del que había (o de ninguno). */
export function exifConCambios(exif: Uint8Array | null, cambios: Cambios): Uint8Array | null {
  if (!cambios.descripcion && !cambios.fecha && !hayEtiquetas(cambios)) return exif;
  // Sin EXIF: se parte de una cabecera TIFF vacía (little endian), sin IFD0 todavía.
  const tiff = new Tiff(exif ? exif.slice(EXIF_ID.length) : new Uint8Array([0x49, 0x49, 42, 0, 0, 0, 0, 0]));
  const ifd0 = exif ? tiff.ifd0 : null;
  const c0 = new Map<number, Valor | null>();
  if (cambios.descripcion) c0.set(ETIQUETA.descripcion, ascii(cambios.descripcion));
  if (hayEtiquetas(cambios)) {
    const antes = ifd0 !== null ? tiff.buscar(ifd0, ETIQUETA.palabrasClave) : null;
    const previas = antes ? partirPalabras(deUcs2(tiff.valor(antes).bytes)) : [];
    c0.set(ETIQUETA.palabrasClave, ucs2(juntar(previas, cambios.etiquetas!).join(';')));
  }
  if (cambios.fecha) {
    const f = fechaExif(cambios.fecha);
    c0.set(ETIQUETA.fechaModificacion, ascii(f));
    const puntero = ifd0 !== null ? tiff.buscar(ifd0, ETIQUETA.punteroExif) : null;
    const exifIfd = puntero ? new DataView(puntero.buffer, puntero.byteOffset, 12).getUint32(8, tiff.le) : null;
    const nuevo = tiff.reescribir(exifIfd, new Map([
      [ETIQUETA.fechaOriginal, ascii(f)],
      [ETIQUETA.fechaDigitalizada, ascii(f)],
    ]));
    c0.set(ETIQUETA.punteroExif, tiff.largo(nuevo));
  }
  tiff.ifd0 = tiff.reescribir(ifd0, c0);
  return concatenar(EXIF_ID, tiff.buf);
}

function leerEtiqueta(buf: Uint8Array, enExif: boolean, etiqueta: number): string | null {
  const exif = leerMeta(buf).exif;
  if (!exif) return null;
  const tiff = new Tiff(exif.slice(EXIF_ID.length));
  let ifd = tiff.ifd0;
  if (enExif) {
    const p = tiff.buscar(ifd, ETIQUETA.punteroExif);
    if (!p) return null;
    ifd = new DataView(p.buffer, p.byteOffset, 12).getUint32(8, tiff.le);
  }
  const e = tiff.buscar(ifd, etiqueta);
  return e ? new TextDecoder().decode(tiff.valor(e).bytes).replace(/\0+$/, '') : null;
}

/** Descripción EXIF tal cual (UTF-8), para comprobar lo escrito sin depender de otras librerías. */
export const leerDescripcionExif = (buf: Uint8Array) => leerEtiqueta(buf, false, ETIQUETA.descripcion);

/** Etiquetas EXIF (XPKeywords). */
export function leerEtiquetasExif(buf: Uint8Array): string[] {
  const exif = leerMeta(buf).exif;
  if (!exif) return [];
  const tiff = new Tiff(exif.slice(EXIF_ID.length));
  const e = tiff.buscar(tiff.ifd0, ETIQUETA.palabrasClave);
  return e ? partirPalabras(deUcs2(tiff.valor(e).bytes)) : [];
}

/** Fecha EXIF DateTimeOriginal como «AAAA-MM-DDTHH:MM:SS». */
export function leerFechaExif(buf: Uint8Array): string | null {
  const f = leerEtiqueta(buf, true, ETIQUETA.fechaOriginal);
  const m = f && /^(\d{4}):(\d{2}):(\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(f);
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}` : null;
}

// ── XMP ──────────────────────────────────────────────────────────────────────

const escXml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const deXml = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
/** Las palabras de dc:subject de un XMP. */
function etiquetasDeXml(xml: string): string[] {
  const m = xml.match(/<dc:subject[\s>][\s\S]*?<\/dc:subject>/);
  if (!m) return [];
  return [...m[0].matchAll(/<rdf:li[^>]*>([\s\S]*?)<\/rdf:li>/g)].map((x) => deXml(x[1]).trim()).filter(Boolean);
}
// Fechas de la foto que algunos programas guardan en XMP: si se corrige la fecha, se quitan.
const FECHAS_XMP = ['xmp:CreateDate', 'photoshop:DateCreated', 'exif:DateTimeOriginal', 'exif:DateTimeDigitized'];

function quitarPropiedad(xml: string, nombre: string): string {
  const n = nombre.replace(':', '\\:');
  return xml
    .replace(new RegExp(`<${n}\\s*/>`, 'g'), '')
    .replace(new RegExp(`<${n}[\\s>][\\s\\S]*?</${n}>`, 'g'), '')
    .replace(new RegExp(`\\s${n}\\s*=\\s*("[^"]*"|'[^']*')`, 'g'), '');
}

/** Segmento XMP con estos cambios. Conserva el resto del XMP que había; sin XMP, solo se crea si hay descripción. */
export function xmpConCambios(xmp: Uint8Array | null, cambios: Cambios): Uint8Array | null {
  const xmlAntes = xmp ? new TextDecoder('utf-8', { fatal: true }).decode(xmp.subarray(XMP_ID.length)) : '';
  const propiedades: string[] = [];
  if (cambios.descripcion) {
    propiedades.push(`<dc:description><rdf:Alt><rdf:li xml:lang="x-default">${escXml(cambios.descripcion)}</rdf:li></rdf:Alt></dc:description>`);
  }
  if (hayEtiquetas(cambios)) {
    const todas = juntar(etiquetasDeXml(xmlAntes), cambios.etiquetas!);
    propiedades.push(`<dc:subject><rdf:Bag>${todas.map((e) => `<rdf:li>${escXml(e)}</rdf:li>`).join('')}</rdf:Bag></dc:subject>`);
  }
  const bloque = propiedades.length
    ? `<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">${propiedades.join('')}</rdf:Description>`
    : '';
  if (!xmp) {
    if (!bloque) return null;
    const paquete =
      '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/">' +
      `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${bloque}</rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
    return concatenar(XMP_ID, texto(paquete));
  }
  if (!cambios.descripcion && !cambios.fecha && !hayEtiquetas(cambios)) return xmp;
  let xml = xmlAntes;
  if (!xml.includes('</rdf:RDF>')) throw new Error('XMP sin rdf:RDF');
  if (cambios.descripcion) xml = quitarPropiedad(xml, 'dc:description');
  if (hayEtiquetas(cambios)) xml = quitarPropiedad(xml, 'dc:subject');
  if (bloque) xml = xml.replace('</rdf:RDF>', bloque + '</rdf:RDF>');
  if (cambios.fecha) for (const p of FECHAS_XMP) xml = quitarPropiedad(xml, p);
  return concatenar(XMP_ID, texto(xml));
}

/** Descripción XMP (dc:description, x-default). */
export function leerDescripcionXmp(buf: Uint8Array): string | null {
  const xmp = leerMeta(buf).xmp;
  if (!xmp) return null;
  const xml = new TextDecoder().decode(xmp.subarray(XMP_ID.length));
  const m = xml.match(/<dc:description[\s>][\s\S]*?<rdf:li[^>]*>([\s\S]*?)<\/rdf:li>/);
  if (!m) return null;
  return m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
}

/** Etiquetas XMP (dc:subject). */
export function leerEtiquetasXmp(buf: Uint8Array): string[] {
  const xmp = leerMeta(buf).xmp;
  return xmp ? etiquetasDeXml(new TextDecoder().decode(xmp.subarray(XMP_ID.length))) : [];
}

// ── Todo junto ───────────────────────────────────────────────────────────────

/**
 * El JPEG con estos cambios, partiendo de los metadatos «base» (los originales del fichero).
 * Partir siempre de los originales hace que cambiar una descripción o una fecha no acumule restos.
 */
export function conCambios(buf: Uint8Array, cambios: Cambios, base: Meta = leerMeta(buf)): Uint8Array {
  return ponerMeta(buf, { exif: exifConCambios(base.exif, cambios), xmp: xmpConCambios(base.xmp, cambios) });
}
