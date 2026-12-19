// Propone álbumes para imprimir con las fotos útiles (ver calidad-fotos.ts), sin IA.
//
//   1. De cada ráfaga, y de cada grupo de parecidas del mismo día, una sola foto: la mejor
//      (o todas las favoritas y las que tienen descripción). Las demás quedan como alternativas
//      para cambiarla después en el editor.
//   2. Días especiales: un día con al menos `min` fotos útiles es su propio álbum.
//   3. Con lo que queda de cada año:
//      - si cabe (hasta `max`), un álbum del año;
//      - si no, se parte en estaciones, y la estación que no cabe, en meses; después se vuelven a
//        juntar los trozos seguidos que caben juntos, y los que no llegan a `min` se juntan en
//        «resto del año»;
//      - un año con menos de `min` se junta con los años de al lado que también tienen pocas.
//   4. Grupos propios (de la página del calendario) con al menos `min` fotos útiles.
// Si un álbum pasa de `max`, se quedan las mejores y el resto va a la reserva.

export interface FotoAlbum {
  ruta: string;
  dia: string;
  hora: string | null;
  puntuacion: number;
  favorita: boolean;
  descripcion: string | null;
  rafaga?: number;
  parecidas?: number;
}

export interface Opciones {
  min: number;
  max: number;
}

export type TipoAlbum = 'día' | 'año' | 'años' | 'estación' | 'meses' | 'resto' | 'grupo';

export interface Album {
  id: string;
  tipo: TipoAlbum;
  titulo: string;
  desde: string;
  hasta: string;
  /** Fotos del álbum, en orden cronológico. */
  fotos: string[];
  /** Fotos útiles que no caben (pasa de `max`), por si se quiere cambiar alguna. */
  reserva: string[];
  portada: string;
  avisos: string[];
}

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Estaciones dentro del año natural (diciembre va aparte: es invierno, pero del año siguiente). */
const ESTACIONES = [
  { nombre: 'invierno', meses: [1, 2] },
  { nombre: 'primavera', meses: [3, 4, 5] },
  { nombre: 'verano', meses: [6, 7, 8] },
  { nombre: 'otoño', meses: [9, 10, 11] },
  { nombre: 'diciembre', meses: [12] },
];

export const fechaLarga = (dia: string) => `${Number(dia.slice(8, 10))} de ${MESES[Number(dia.slice(5, 7)) - 1]} de ${dia.slice(0, 4)}`;
const mes = (f: FotoAlbum) => Number(f.dia.slice(5, 7));
const lista = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);
const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const cronologico = (a: FotoAlbum, b: FotoAlbum) =>
  a.dia.localeCompare(b.dia) || (a.hora ?? '99').localeCompare(b.hora ?? '99') || a.ruta.localeCompare(b.ruta);

/** Primero la mejor: favorita, con descripción, más puntuación. */
export const mejor = (a: FotoAlbum, b: FotoAlbum) =>
  Number(b.favorita) - Number(a.favorita) ||
  Number(Boolean(b.descripcion)) - Number(Boolean(a.descripcion)) ||
  b.puntuacion - a.puntuacion ||
  a.ruta.localeCompare(b.ruta);

// ── 1. Una foto por ráfaga o grupo de parecidas del mismo día ────────────────

export function elegirRepresentantes(fotos: readonly FotoAlbum[]): { elegidas: FotoAlbum[]; alternativas: Map<string, string[]> } {
  // Unión de conjuntos: una foto puede estar en una ráfaga y en un grupo de parecidas a la vez.
  const padre = fotos.map((_, i) => i);
  const raizDe = (i: number): number => (padre[i] === i ? i : (padre[i] = raizDe(padre[i])));
  const primeraCon = new Map<string, number>();
  fotos.forEach((f, i) => {
    const claves = [f.rafaga !== undefined && `r${f.rafaga}`, f.parecidas !== undefined && `p${f.parecidas}@${f.dia}`].filter(Boolean) as string[];
    for (const c of claves) {
      const j = primeraCon.get(c);
      if (j === undefined) primeraCon.set(c, i);
      else padre[raizDe(i)] = raizDe(j);
    }
  });
  const grupos = new Map<number, FotoAlbum[]>();
  fotos.forEach((f, i) => grupos.set(raizDe(i), [...(grupos.get(raizDe(i)) ?? []), f]));

  const elegidas: FotoAlbum[] = [];
  const alternativas = new Map<string, string[]>();
  for (const grupo of grupos.values()) {
    const ordenadas = [...grupo].sort(mejor);
    const quedan = ordenadas.filter((f) => f.favorita || f.descripcion);
    if (!quedan.length) quedan.push(ordenadas[0]);
    const resto = ordenadas.filter((f) => !quedan.includes(f)).map((f) => f.ruta);
    for (const f of quedan) {
      elegidas.push(f);
      if (resto.length) alternativas.set(f.ruta, resto);
    }
  }
  return { elegidas: elegidas.sort(cronologico), alternativas };
}

// ── Álbum a partir de un trozo ───────────────────────────────────────────────

interface Trozo {
  tipo: TipoAlbum;
  titulo: string;
  fotos: FotoAlbum[];
  /** Para juntar trozos: nombre de la estación, o null si es un mes. */
  estacion?: string | null;
}

function album(t: Trozo, { min, max }: Opciones, id: string): Album {
  const ordenadas = [...t.fotos].sort(cronologico);
  const mejores = new Set([...ordenadas].sort(mejor).slice(0, max));
  const fotos = ordenadas.filter((f) => mejores.has(f));
  const reserva = ordenadas.filter((f) => !mejores.has(f));
  const avisos: string[] = [];
  if (fotos.length < min) avisos.push(`Solo ${fotos.length} fotos útiles: menos que el mínimo (${min}).`);
  if (reserva.length) avisos.push(`Tiene ${ordenadas.length} fotos útiles: van las ${max} mejores y ${reserva.length} quedan en reserva.`);
  return {
    id,
    tipo: t.tipo,
    titulo: t.titulo,
    desde: ordenadas[0].dia,
    hasta: ordenadas.at(-1)!.dia,
    fotos: fotos.map((f) => f.ruta),
    reserva: reserva.map((f) => f.ruta),
    portada: [...fotos].sort(mejor)[0].ruta,
    avisos,
  };
}

// ── 3. Un año: entero, por estaciones o por meses ────────────────────────────

/** Junta trozos seguidos mientras quepan en `max`. */
function juntarSeguidos(trozos: Trozo[], max: number, año: string): Trozo[] {
  const salida: Trozo[][] = [];
  for (const t of trozos) {
    const ultimo = salida.at(-1);
    if (ultimo && ultimo.reduce((n, x) => n + x.fotos.length, 0) + t.fotos.length <= max) ultimo.push(t);
    else salida.push([t]);
  }
  return salida.map((partes) => (partes.length === 1 ? partes[0] : unirTrozos(partes, año)));
}

function unirTrozos(partes: Trozo[], año: string): Trozo {
  const fotos = partes.flatMap((p) => p.fotos).sort(cronologico);
  const estaciones = partes.map((p) => p.estacion);
  let titulo: string;
  if (estaciones.every((e) => e && e !== 'diciembre')) titulo = `${mayuscula(lista(estaciones as string[]))} de ${año}`;
  else {
    const [a, b] = [mes(fotos[0]), mes(fotos.at(-1)!)];
    titulo = a === b ? `${mayuscula(MESES[a - 1])} de ${año}` : `De ${MESES[a - 1]} a ${MESES[b - 1]} de ${año}`;
  }
  return { tipo: partes.every((p) => p.estacion && p.estacion !== 'diciembre') ? 'estación' : 'meses', titulo, fotos };
}

function partirAño(año: string, fotos: FotoAlbum[], { min, max }: Opciones): Trozo[] {
  if (fotos.length <= max) return [{ tipo: 'año', titulo: `Álbum de ${año}`, fotos }];
  const trozos: Trozo[] = [];
  for (const e of ESTACIONES) {
    const deLaEstacion = fotos.filter((f) => e.meses.includes(mes(f)));
    if (!deLaEstacion.length) continue;
    if (deLaEstacion.length <= max || e.meses.length === 1) {
      const titulo = e.nombre === 'diciembre' ? `Diciembre de ${año}` : `${mayuscula(e.nombre)} de ${año}`;
      trozos.push({ tipo: e.nombre === 'diciembre' ? 'meses' : 'estación', titulo, fotos: deLaEstacion, estacion: e.nombre });
      continue;
    }
    for (const m of e.meses) {
      const delMes = deLaEstacion.filter((f) => mes(f) === m);
      if (delMes.length) trozos.push({ tipo: 'meses', titulo: `${mayuscula(MESES[m - 1])} de ${año}`, fotos: delMes, estacion: null });
    }
  }
  const juntos = juntarSeguidos(trozos, max, año);
  const grandes = juntos.filter((t) => t.fotos.length >= min);
  const sueltas = juntos.filter((t) => t.fotos.length < min).flatMap((t) => t.fotos);
  if (!sueltas.length) return grandes;
  // Las fotos sueltas del año, juntas en un álbum; si ni así llegan al mínimo, van con el trozo más pequeño.
  if (sueltas.length >= min || !grandes.length) return [...grandes, { tipo: 'resto', titulo: `${año}: el resto del año`, fotos: sueltas }];
  const menor = grandes.reduce((a, b) => (b.fotos.length < a.fotos.length ? b : a));
  menor.fotos = [...menor.fotos, ...sueltas].sort(cronologico);
  const [a, b] = [mes(menor.fotos[0]), mes(menor.fotos.at(-1)!)];
  menor.tipo = 'meses';
  menor.titulo = a === b ? `${mayuscula(MESES[a - 1])} de ${año}` : `De ${MESES[a - 1]} a ${MESES[b - 1]} de ${año}`;
  return grandes;
}

// ── Todo junto ───────────────────────────────────────────────────────────────

export interface Extras {
  /** Descripción de cada día (página del calendario): título del álbum de ese día. */
  titulosDias?: Record<string, string>;
  /** Grupos propios (página del calendario), con rutas como las de las fotos. */
  grupos?: { nombre: string; fotos: string[] }[];
}

export function proponerAlbumes(elegidas: readonly FotoAlbum[], opciones: Opciones, extras: Extras = {}): Album[] {
  const { min, max } = opciones;
  if (!(min > 0 && max >= min)) throw new Error('Hace falta 0 < mínimo ≤ máximo.');
  const albumes: Album[] = [];

  // 2. Días especiales.
  const porDia = new Map<string, FotoAlbum[]>();
  for (const f of elegidas) porDia.set(f.dia, [...(porDia.get(f.dia) ?? []), f]);
  const usadas = new Set<FotoAlbum>();
  for (const [dia, fotos] of [...porDia].sort(([a], [b]) => a.localeCompare(b))) {
    if (fotos.length < min) continue;
    fotos.forEach((f) => usadas.add(f));
    const titulo = extras.titulosDias?.[dia]?.trim() || mayuscula(fechaLarga(dia));
    albumes.push(album({ tipo: 'día', titulo, fotos }, opciones, `dia-${dia}`));
  }

  // 3. Lo que queda, por años.
  const porAño = new Map<string, FotoAlbum[]>();
  for (const f of elegidas) if (!usadas.has(f)) porAño.set(f.dia.slice(0, 4), [...(porAño.get(f.dia.slice(0, 4)) ?? []), f]);
  const años = [...porAño.keys()].sort();
  let pocos: string[] = []; // años seguidos con menos del mínimo, para juntarlos
  const cerrarPocos = () => {
    // Se juntan mientras quepan; un año que se queda solo sale con su aviso de «pocas».
    let grupo: string[] = [];
    const sacar = () => {
      if (!grupo.length) return;
      const fotos = grupo.flatMap((a) => porAño.get(a)!);
      const [a, b] = [grupo[0], grupo.at(-1)!];
      const t: Trozo = a === b ? { tipo: 'año', titulo: `Álbum de ${a}`, fotos } : { tipo: 'años', titulo: `Álbum de ${a} a ${b}`, fotos };
      albumes.push(album(t, opciones, a === b ? `ano-${a}` : `anos-${a}-${b}`));
      grupo = [];
    };
    for (const a of pocos) {
      const n = grupo.reduce((s, x) => s + porAño.get(x)!.length, 0);
      if (n >= min || n + porAño.get(a)!.length > max) sacar();
      grupo.push(a);
    }
    sacar();
    pocos = [];
  };
  for (const año of años) {
    const fotos = porAño.get(año)!;
    if (fotos.length < min) {
      pocos.push(año);
      continue;
    }
    cerrarPocos();
    for (const t of partirAño(año, fotos, opciones)) {
      const id = t.tipo === 'año' ? `ano-${año}` : `${t.tipo === 'estación' ? 'estacion' : t.tipo}-${año}-${t.fotos[0].dia.slice(5, 7)}`;
      albumes.push(album(t, opciones, id));
    }
  }
  cerrarPocos();

  // 4. Grupos propios: no quitan fotos a los demás álbumes.
  const porRuta = new Map(elegidas.map((f) => [f.ruta, f]));
  (extras.grupos ?? []).forEach((g, i) => {
    const fotos = [...new Set(g.fotos)].map((r) => porRuta.get(r)).filter((f): f is FotoAlbum => Boolean(f));
    if (fotos.length >= min) albumes.push(album({ tipo: 'grupo', titulo: g.nombre.trim() || `Grupo ${i + 1}`, fotos }, opciones, `grupo-${i + 1}`));
  });

  // Por fechas; los grupos propios, al final.
  return albumes.sort(
    (a, b) =>
      Number(a.tipo === 'grupo') - Number(b.tipo === 'grupo') ||
      a.desde.localeCompare(b.desde) ||
      a.hasta.localeCompare(b.hasta) ||
      a.id.localeCompare(b.id),
  );
}
