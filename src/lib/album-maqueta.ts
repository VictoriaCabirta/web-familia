// Maquetado de un álbum: productos (medidas de impresión), maquetas de página, encuadre de cada
// foto en su marco y avisos (fotos que quedan pixeladas, textos fuera del margen de seguridad).
//
// Todo se mide en milímetros, con el origen en la esquina de arriba a la izquierda del corte
// (la página tal como queda tras cortarla; el sangrado queda en negativo y más allá del ancho).
// Así el PDF sale exactamente como se ve en el editor.
//
// Las funciones marcadas con «(página)» se copian tal cual en el editor (privado/album.html)
// con Function.prototype.toString: no pueden usar nada de fuera de ellas, salvo otras funciones
// «(página)».

export interface Producto {
  id: string;
  nombre: string;
  anchoMm: number;
  altoMm: number;
  /** Lo que se imprime de más alrededor y se corta. */
  sangradoMm: number;
  /** Margen de seguridad: los textos y lo importante, dentro. */
  margenMm: number;
  /** Resolución de impresión. */
  ppp: number;
  paginasMin: number;
  paginasMax: number;
}

// Medidas provisionales: se confirman con la tienda (tamaños, sangrado, margen, páginas).
export const PRODUCTOS: Producto[] = [
  { id: 'a4-horizontal', nombre: 'A4 horizontal (29,7 × 21 cm)', anchoMm: 297, altoMm: 210, sangradoMm: 3, margenMm: 10, ppp: 300, paginasMin: 20, paginasMax: 100 },
  { id: 'a4-vertical', nombre: 'A4 vertical (21 × 29,7 cm)', anchoMm: 210, altoMm: 297, sangradoMm: 3, margenMm: 10, ppp: 300, paginasMin: 20, paginasMax: 100 },
  { id: 'cuadrado-30', nombre: 'Cuadrado (30 × 30 cm)', anchoMm: 300, altoMm: 300, sangradoMm: 3, margenMm: 10, ppp: 300, paginasMin: 20, paginasMax: 100 },
  { id: 'cuadrado-20', nombre: 'Cuadrado (20 × 20 cm)', anchoMm: 200, altoMm: 200, sangradoMm: 3, margenMm: 8, ppp: 300, paginasMin: 20, paginasMax: 100 },
];

export interface Rect {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

export interface ElementoFoto extends Rect {
  id: string;
  tipo: 'foto';
  ruta: string;
  /** 1 = la foto llena justo el marco; más, se acerca. */
  zoom: number;
  /** Punto de la foto (0 a 1) que queda en el centro del marco. */
  cx: number;
  cy: number;
}

export interface ElementoTexto extends Rect {
  id: string;
  tipo: 'texto';
  texto: string;
  /** Tamaño de letra en puntos. */
  tamaño: number;
  fuente: 'sans' | 'serif' | 'manuscrita';
  color: string;
  alineacion: 'left' | 'center' | 'right';
  negrita: boolean;
  cursiva: boolean;
  /** pie: pie de foto (descripción de una foto); titulo: de la página o del álbum; libre: añadido a mano. */
  rol: 'pie' | 'titulo' | 'libre';
  /** Foto de la que es pie (su id). */
  deFoto?: string;
  /** Texto de la descripción de la que salió el pie, para saber si se ha cambiado a mano. */
  pieOriginal?: string;
}

export type Elemento = ElementoFoto | ElementoTexto;

export interface Pagina {
  id: string;
  elementos: Elemento[];
}

export interface Proyecto {
  tipo: 'proyecto-album';
  version: 1;
  origen: string;
  albumId: string;
  titulo: string;
  producto: string;
  paginas: Pagina[];
  /** Fotos del álbum que no están en ninguna página (la reserva y las que se quitan). */
  bandeja: string[];
}

export interface FotoParaMaquetar {
  ruta: string;
  pie?: string | null;
}

// ── Funciones que usa también el editor (página) ─────────────────────────────

/** (página) Marcos para n fotos dentro de un área: 1, 2, 3 (una grande y dos) o rejilla. */
export function marcos(n: number, area: Rect, separacion: number): Rect[] {
  const { x, y, ancho, alto } = area;
  const g = separacion;
  const r = (x: number, y: number, ancho: number, alto: number) => ({ x, y, ancho, alto });
  const horizontal = ancho >= alto;
  if (n <= 1) return [r(x, y, ancho, alto)];
  if (n === 2) {
    return horizontal
      ? [r(x, y, (ancho - g) / 2, alto), r(x + (ancho + g) / 2, y, (ancho - g) / 2, alto)]
      : [r(x, y, ancho, (alto - g) / 2), r(x, y + (alto + g) / 2, ancho, (alto - g) / 2)];
  }
  if (n === 3) {
    if (horizontal) {
      const grande = (ancho - g) * 0.6;
      const resto = ancho - grande - g;
      return [r(x, y, grande, alto), r(x + grande + g, y, resto, (alto - g) / 2), r(x + grande + g, y + (alto + g) / 2, resto, (alto - g) / 2)];
    }
    const grande = (alto - g) * 0.6;
    const resto = alto - grande - g;
    return [r(x, y, ancho, grande), r(x, y + grande + g, (ancho - g) / 2, resto), r(x + (ancho + g) / 2, y + grande + g, (ancho - g) / 2, resto)];
  }
  const columnas = Math.ceil(Math.sqrt(n));
  const filas = Math.ceil(n / columnas);
  const [c, f] = horizontal ? [columnas, filas] : [filas, columnas];
  const w = (ancho - g * (c - 1)) / c;
  const h = (alto - g * (f - 1)) / f;
  return Array.from({ length: n }, (_, i) => r(x + (i % c) * (w + g), y + Math.floor(i / c) * (h + g), w, h));
}

/**
 * (página) Elementos de una página con estas fotos (y sus pies) y, si lo hay, un título arriba.
 * `nuevoId` da un identificador nuevo cada vez que se llama.
 */
export function maquetarPagina(fotos: FotoParaMaquetar[], titulo: string | null, producto: Producto, nuevoId: () => string): Elemento[] {
  const m = producto.margenMm;
  const g = 5; // separación entre fotos
  const altoTitulo = 14;
  const altoPie = 9;
  const texto = (rect: Rect, t: string, rol: 'pie' | 'titulo', extra: Partial<ElementoTexto> = {}): ElementoTexto => ({
    id: nuevoId(),
    tipo: 'texto',
    ...rect,
    texto: t,
    tamaño: rol === 'titulo' ? 20 : 10,
    fuente: rol === 'titulo' ? 'serif' : 'sans',
    color: '#222222',
    alineacion: 'center',
    negrita: false,
    cursiva: rol === 'pie',
    rol,
    ...extra,
  });
  const elementos: Elemento[] = [];
  let area = { x: m, y: m, ancho: producto.anchoMm - 2 * m, alto: producto.altoMm - 2 * m };
  if (titulo) {
    elementos.push(texto({ x: m, y: m, ancho: area.ancho, alto: altoTitulo - 2 }, titulo, 'titulo'));
    area = { ...area, y: area.y + altoTitulo, alto: area.alto - altoTitulo };
  }
  marcos(fotos.length, area, g).forEach((marco, i) => {
    const f = fotos[i];
    const conPie = Boolean(f.pie && f.pie.trim());
    const foto: ElementoFoto = { id: nuevoId(), tipo: 'foto', ruta: f.ruta, zoom: 1, cx: 0.5, cy: 0.5, ...marco, alto: conPie ? marco.alto - altoPie : marco.alto };
    elementos.push(foto);
    if (conPie) {
      elementos.push(texto({ x: marco.x, y: marco.y + marco.alto - altoPie + 1, ancho: marco.ancho, alto: altoPie - 1 }, f.pie!.trim(), 'pie', { deFoto: foto.id, pieOriginal: f.pie!.trim() }));
    }
  });
  return elementos;
}

/**
 * (página) Dónde queda la foto dentro de su marco, en mm relativos al marco: la foto lo cubre
 * entero (sin bandas), con el zoom pedido y el punto (cx, cy) lo más cerca posible del centro.
 */
export function encuadre(px: { ancho: number; alto: number }, marco: { ancho: number; alto: number }, zoom: number, cx: number, cy: number): Rect {
  const escala = Math.max(marco.ancho / px.ancho, marco.alto / px.alto) * Math.max(1, zoom); // mm por píxel
  const ancho = px.ancho * escala;
  const alto = px.alto * escala;
  const limitar = (v: number, min: number) => Math.min(0, Math.max(min, v));
  return { x: limitar(marco.ancho / 2 - cx * ancho, marco.ancho - ancho), y: limitar(marco.alto / 2 - cy * alto, marco.alto - alto), ancho, alto };
}

/** (página) Puntos por pulgada con que se imprimirá la foto en su marco. */
export function pppEfectivos(px: { ancho: number; alto: number }, marco: { ancho: number; alto: number }, zoom: number): number {
  const escala = Math.max(marco.ancho / px.ancho, marco.alto / px.alto) * Math.max(1, zoom);
  return Math.round(25.4 / escala);
}

/** (página) Avisos de un elemento: fotos que se verán pixeladas y textos fuera del margen de seguridad. */
export function avisosElemento(e: Elemento, producto: Producto, px: { ancho: number; alto: number } | undefined): { nivel: 'ámbar' | 'rojo'; texto: string }[] {
  const avisos: { nivel: 'ámbar' | 'rojo'; texto: string }[] = [];
  const W = producto.anchoMm;
  const H = producto.altoMm;
  if (e.x >= W || e.y >= H || e.x + e.ancho <= 0 || e.y + e.alto <= 0) avisos.push({ nivel: 'rojo', texto: 'Está fuera de la página: no se imprimirá.' });
  if (e.tipo === 'foto' && px) {
    const ppp = pppEfectivos(px, e, e.zoom);
    if (ppp < 120) avisos.push({ nivel: 'rojo', texto: `Se verá pixelada: ${ppp} ppp a este tamaño. Hazla más pequeña o quita zoom.` });
    else if (ppp < 200) avisos.push({ nivel: 'ámbar', texto: `Puede verse algo pixelada: ${ppp} ppp a este tamaño.` });
  }
  if (e.tipo === 'texto') {
    const m = producto.margenMm - 0.01;
    if (e.x < m || e.y < m || e.x + e.ancho > W - m || e.y + e.alto > H - m) {
      avisos.push({ nivel: 'rojo', texto: 'El texto se sale del margen de seguridad: puede quedar cortado o en el lomo.' });
    }
  }
  return avisos;
}

// ── Primera maqueta de un álbum propuesto ────────────────────────────────────

export interface AlbumPropuesto {
  id: string;
  titulo: string;
  fotos: { ruta: string; dia: string; pie?: string; favorita?: boolean }[];
  reserva: { ruta: string }[];
  portada: string;
  titulosDias: Record<string, string>;
}

/** Fotos por página según cuántas tiene el álbum: unas 40 páginas, de 1 a 4 fotos por página. */
export const fotosPorPagina = (n: number) => Math.min(4, Math.max(1, Math.round(n / 40)));

export function maquetarInicial(album: AlbumPropuesto, producto: Producto, origen: string): Proyecto {
  let n = 0;
  const nuevoId = () => `e${++n}`;
  const paginas: Pagina[] = [];
  const pagina = (elementos: Elemento[]) => paginas.push({ id: `p${paginas.length + 1}`, elementos });

  // Portada: la foto de portada grande y el título debajo.
  const m = producto.margenMm;
  const altoTitulo = 24;
  pagina([
    { id: nuevoId(), tipo: 'foto', ruta: album.portada, zoom: 1, cx: 0.5, cy: 0.5, x: m, y: m, ancho: producto.anchoMm - 2 * m, alto: producto.altoMm - 2 * m - altoTitulo - 4 },
    {
      id: nuevoId(), tipo: 'texto', texto: album.titulo, x: m, y: producto.altoMm - m - altoTitulo, ancho: producto.anchoMm - 2 * m, alto: altoTitulo,
      tamaño: 28, fuente: 'serif', color: '#222222', alineacion: 'center', negrita: false, cursiva: false, rol: 'titulo',
    },
  ]);

  // Páginas: en orden; las favoritas, solas; un día con descripción empieza página con su título.
  const porPagina = fotosPorPagina(album.fotos.length);
  let actual: FotoParaMaquetar[] = [];
  let titulo: string | null = null;
  const cerrar = () => {
    if (!actual.length) return; // sin fotos no hay página: el título espera a la siguiente
    pagina(maquetarPagina(actual, titulo, producto, nuevoId));
    actual = [];
    titulo = null;
  };
  let diaAnterior = '';
  for (const f of album.fotos) {
    if (f.dia !== diaAnterior && album.titulosDias[f.dia]) {
      cerrar();
      titulo = album.titulosDias[f.dia];
    }
    diaAnterior = f.dia;
    if (f.favorita && porPagina > 1) {
      cerrar(); // las anteriores (y su título) en su página; si no había, el título va con la favorita
      actual = [f];
      cerrar();
      continue;
    }
    actual.push(f);
    if (actual.length >= porPagina) cerrar();
  }
  cerrar();

  return {
    tipo: 'proyecto-album',
    version: 1,
    origen,
    albumId: album.id,
    titulo: album.titulo,
    producto: producto.id,
    paginas,
    bandeja: album.reserva.map((f) => f.ruta),
  };
}
