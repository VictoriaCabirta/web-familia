// Viajes, excursiones y salidas para proponer álbumes (los usa src/lib/albumes.ts), sin IA y
// sin conexión, con tres señales:
//
//   1. GPS: los días lejos de casa. «Casa» es el lugar con más días con fotos (cuadrículas de
//      unos 5 km); un día está fuera si la mitad de sus fotos con lugar están a más de `kmFuera`.
//      Varios días seguidos fuera son un viaje; uno solo, con fotos repartidas en varias horas,
//      una excursión. El lugar nunca sale de privado/ (y aquí no se pone nombre a ningún sitio).
//   2. Álbumes de Google Fotos (carpetas de Takeout): los de pocos días seguidos son una salida o
//      un acontecimiento, con el nombre que le pusiste; los que abarcan mucho tiempo son temáticos.
//   3. Rachas: varios días seguidos con muchas más fotos de lo normal. Sin GPS no se sabe si es un
//      viaje, así que se proponen como «días seguidos con muchas fotos».

import { distanciaKm, type Lugar } from './senales-fotos.ts';

export interface FotoConSenales {
  ruta: string;
  dia: string;
  hora: string | null;
  lugar?: Lugar;
  /** Álbumes de Google Fotos en los que está (el de la foto y el de sus copias). */
  albumes?: string[];
}

export interface OpcionesSalidas {
  /** A partir de cuántos km de casa un día está fuera. */
  kmFuera: number;
  /** Horas entre la primera y la última foto para que un día fuera sea una excursión. */
  horasExcursion: number;
  /** Un álbum de Google Fotos de hasta estos días es una salida; si abarca más, es temático. */
  diasMaxSalida: number;
  /** Días seguidos que hacen una racha. */
  diasRacha: number;
  /** Un día de racha tiene al menos tantas veces las fotos de un día normal (la mediana)... */
  factorRacha: number;
  /** ...y al menos estas fotos. */
  minFotosRacha: number;
}

export const OPCIONES_SALIDAS: OpcionesSalidas = { kmFuera: 30, horasExcursion: 2, diasMaxSalida: 21, diasRacha: 3, factorRacha: 3, minFotosRacha: 15 };

export type TipoSalida = 'viaje' | 'excursión' | 'salida' | 'racha';

export interface Salida {
  tipo: TipoSalida;
  /** Nombre del álbum de Google Fotos, si sale de uno. */
  nombre: string | null;
  dias: string[];
  rutas: string[];
}

export interface Tematico {
  nombre: string;
  rutas: string[];
}

const DIA_MS = 864e5;
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DIA_MS);
const mediana = (xs: number[]) => {
  const o = [...xs].sort((a, b) => a - b);
  return o.length ? (o.length % 2 ? o[(o.length - 1) / 2] : (o[o.length / 2 - 1] + o[o.length / 2]) / 2) : 0;
};
const segundos = (h: string | null) => (h ? Number(h.slice(0, 2)) * 3600 + Number(h.slice(3, 5)) * 60 + Number(h.slice(6, 8) || 0) : null);

/** Casa: el centro del lugar (cuadrícula de unos 5 km) con más días con fotos. null si hay menos de 5 días con lugar. */
export function casaDe(fotos: readonly FotoConSenales[]): Lugar | null {
  const celdas = new Map<string, { dias: Set<string>; lugares: Lugar[] }>();
  for (const f of fotos) {
    if (!f.lugar) continue;
    const k = `${Math.round(f.lugar[0] / 0.05)},${Math.round(f.lugar[1] / 0.05)}`;
    const c = celdas.get(k) ?? { dias: new Set(), lugares: [] };
    c.dias.add(f.dia);
    c.lugares.push(f.lugar);
    celdas.set(k, c);
  }
  const diasConLugar = new Set(fotos.filter((f) => f.lugar).map((f) => f.dia));
  if (diasConLugar.size < 5) return null;
  const mejor = [...celdas.values()].reduce((a, b) => (b.dias.size > a.dias.size ? b : a));
  return [mediana(mejor.lugares.map((l) => l[0])), mediana(mejor.lugares.map((l) => l[1]))];
}

/** Tramos de días seguidos, dejando pasar huecos de hasta `hueco` días sin fotos. */
export function tramos(dias: readonly string[], hueco = 1): string[][] {
  const salida: string[][] = [];
  for (const d of [...new Set(dias)].sort()) {
    const ultimo = salida.at(-1);
    if (ultimo && diasEntre(ultimo.at(-1)!, d) <= hueco + 1) ultimo.push(d);
    else salida.push([d]);
  }
  return salida;
}

export function buscarSalidas(fotos: readonly FotoConSenales[], o: OpcionesSalidas = OPCIONES_SALIDAS): { salidas: Salida[]; tematicos: Tematico[]; casa: boolean } {
  const salidas: Salida[] = [];
  const usadas = new Set<string>(); // rutas
  const porDia = new Map<string, FotoConSenales[]>();
  for (const f of fotos) porDia.set(f.dia, [...(porDia.get(f.dia) ?? []), f]);
  const libres = (dias: string[]) => dias.flatMap((d) => porDia.get(d) ?? []).filter((f) => !usadas.has(f.ruta));
  const anotar = (s: Salida) => {
    if (!s.rutas.length) return;
    s.rutas.forEach((r) => usadas.add(r));
    salidas.push(s);
  };

  // 2. Álbumes de Google Fotos: primero, porque tienen nombre.
  const porAlbum = new Map<string, FotoConSenales[]>();
  for (const f of fotos) for (const a of new Set(f.albumes ?? [])) porAlbum.set(a, [...(porAlbum.get(a) ?? []), f]);
  const tematicos: Tematico[] = [];
  for (const [nombre, deAlbum] of [...porAlbum].sort(([a], [b]) => a.localeCompare(b))) {
    const dias = [...new Set(deAlbum.map((f) => f.dia))].sort();
    if (diasEntre(dias[0], dias.at(-1)!) + 1 > o.diasMaxSalida) {
      tematicos.push({ nombre, rutas: deAlbum.map((f) => f.ruta) });
      continue;
    }
    anotar({ tipo: 'salida', nombre, dias, rutas: deAlbum.filter((f) => !usadas.has(f.ruta)).map((f) => f.ruta) });
  }

  // 1. GPS: días fuera de casa.
  const casa = casaDe(fotos);
  if (casa) {
    const fuera = [...porDia]
      .filter(([, fs]) => {
        const km = fs.filter((f) => f.lugar).map((f) => distanciaKm(casa, f.lugar!));
        return km.length > 0 && mediana(km) > o.kmFuera;
      })
      .map(([d]) => d);
    // Los días sin lugar entre dos días fuera también cuentan (otra cámara, o el móvil sin GPS).
    for (const tramo of tramos(fuera, 1)) {
      const dias = [...porDia.keys()].filter((d) => d >= tramo[0] && d <= tramo.at(-1)!).sort();
      const fs = libres(dias);
      if (!fs.length) continue;
      if (dias.length === 1) {
        const s = fs.map((f) => segundos(f.hora)).filter((x): x is number => x !== null);
        if (!s.length || Math.max(...s) - Math.min(...s) < o.horasExcursion * 3600) continue;
      }
      anotar({ tipo: dias.length === 1 ? 'excursión' : 'viaje', nombre: null, dias, rutas: fs.map((f) => f.ruta) });
    }
  }

  // 3. Rachas: días seguidos con muchas más fotos de lo normal.
  const umbral = Math.max(o.minFotosRacha, o.factorRacha * mediana([...porDia.values()].map((fs) => fs.length)));
  const intensos = [...porDia].filter(([, fs]) => fs.length >= umbral).map(([d]) => d);
  for (const tramo of tramos(intensos, 0)) {
    if (tramo.length < o.diasRacha) continue;
    anotar({ tipo: 'racha', nombre: null, dias: tramo, rutas: libres(tramo).map((f) => f.ruta) });
  }

  return { salidas: salidas.sort((a, b) => a.dias[0].localeCompare(b.dias[0])), tematicos, casa: Boolean(casa) };
}
