// Decide, para cada foto o vídeo que se borró en local después de la revisión, si también se
// puede borrar en Google Fotos sin perder nada que se quiera conservar (ver scripts/borrar-en-google.ts).
//
// El peligro: Takeout exporta a veces la MISMA foto de Google dos veces (en la carpeta del año y
// en la del álbum, o la original y la «-editado»). Si en local se borró una de esas dos, en Google
// es la misma foto que la que se guarda: borrarla allí borraría también la que se quiere conservar.
import { distancia } from './repetidas.ts';

export interface Fichero {
  /** Ruta relativa a la carpeta de Takeout, con «/»; la primera carpeta es la cuenta. */
  ruta: string;
  sha?: string | null;
  dhash?: string | null;
  /** Tamaño en bytes (para comparar vídeos, que no tienen huella). */
  tamaño?: number;
}

export type Decision =
  | { tipo: 'borrar'; motivo: 'copia-otra-cuenta' | 'parecida-otra-cuenta' | 'sin-copia'; gemela?: string }
  | { tipo: 'mirar'; motivo: 'parecida-misma-cuenta'; gemela: string }
  | { tipo: 'no-borrar'; motivo: 'misma-foto-de-google' | 'version-editada'; gemela: string };

/** Bits de dHash hasta los que dos fotos se consideran casi iguales. */
export const BITS_CASI_IGUAL = 4;

export const cuentaDe = (ruta: string) => ruta.split('/')[0];
const nombreDe = (ruta: string) => ruta.split('/').at(-1)!;

/** «IMG_1.jpg» y «IMG_1-editado.jpg» (o «-edited») son la misma foto en Google: la original y su edición. */
export function sonOriginalYEditada(a: string, b: string): boolean {
  const base = (n: string) => n.toLowerCase().replace(/\.[^.]+$/, '');
  const sinEdicion = (n: string) => base(n).replace(/-(editado|edited|bearbeitet|modifié|modificato)$/, '');
  const [na, nb] = [nombreDe(a), nombreDe(b)];
  return base(na) !== base(nb) && sinEdicion(na) === sinEdicion(nb);
}

/** Índice de los ficheros que se guardan (los que siguen en la carpeta). */
export function indexar(guardados: readonly Fichero[]) {
  const porSha = new Map<string, Fichero[]>();
  for (const f of guardados) if (f.sha) porSha.set(f.sha, [...(porSha.get(f.sha) ?? []), f]);
  const conHuella = guardados.filter((f) => f.dhash);
  const porCuenta = new Map<string, Fichero[]>();
  for (const f of guardados) porCuenta.set(cuentaDe(f.ruta), [...(porCuenta.get(cuentaDe(f.ruta)) ?? []), f]);
  return { porSha, conHuella, porCuenta };
}

/**
 * Qué hacer en Google con un fichero que se borró en local. Primero se buscan las razones para NO
 * borrarlo (que sea la misma foto de Google que una que se guarda); si no hay ninguna, se puede borrar.
 */
export function decidir(borrado: Fichero, indice: ReturnType<typeof indexar>): Decision {
  const cuenta = cuentaDe(borrado.ruta);
  const identicas = borrado.sha ? (indice.porSha.get(borrado.sha) ?? []) : [];
  // 1. Idéntica en la misma cuenta: Google no guarda dos veces el mismo fichero; es la misma foto.
  const mismaCuenta = identicas.find((f) => cuentaDe(f.ruta) === cuenta);
  if (mismaCuenta) return { tipo: 'no-borrar', motivo: 'misma-foto-de-google', gemela: mismaCuenta.ruta };
  // 2. Original y editada en la misma cuenta: en Google son una sola foto.
  const editada = (indice.porCuenta.get(cuenta) ?? []).find((f) => sonOriginalYEditada(f.ruta, borrado.ruta));
  if (editada) return { tipo: 'no-borrar', motivo: 'version-editada', gemela: editada.ruta };
  // 3. Mismo nombre en otra carpeta de la misma cuenta y la misma imagen (o, en vídeos, casi el mismo
  //    tamaño): Takeout la exportó en el año y en el álbum, con algún byte distinto. Es la misma foto.
  const mismoNombre = (indice.porCuenta.get(cuenta) ?? []).find(
    (f) =>
      nombreDe(f.ruta).toLowerCase() === nombreDe(borrado.ruta).toLowerCase() &&
      (f.dhash && borrado.dhash
        ? distancia(f.dhash, borrado.dhash) <= BITS_CASI_IGUAL
        : !f.dhash && !borrado.dhash && !!f.tamaño && !!borrado.tamaño && Math.abs(f.tamaño / borrado.tamaño - 1) <= 0.1),
  );
  if (mismoNombre) return { tipo: 'no-borrar', motivo: 'misma-foto-de-google', gemela: mismoNombre.ruta };
  // 4. Casi igual a una de la misma cuenta: puede ser la misma foto de Google (recomprimida) o otra.
  let parecida: Fichero | undefined;
  let parecidaOtra: Fichero | undefined;
  if (borrado.dhash) {
    for (const f of indice.conHuella) {
      if (distancia(f.dhash!, borrado.dhash) > BITS_CASI_IGUAL) continue;
      if (cuentaDe(f.ruta) === cuenta) {
        parecida = f;
        break;
      }
      parecidaOtra ??= f;
    }
  }
  if (parecida) return { tipo: 'mirar', motivo: 'parecida-misma-cuenta', gemela: parecida.ruta };
  // 5. La copia que se guarda está en otra cuenta: en esta se puede borrar.
  if (identicas.length) return { tipo: 'borrar', motivo: 'copia-otra-cuenta', gemela: identicas[0].ruta };
  if (parecidaOtra) return { tipo: 'borrar', motivo: 'parecida-otra-cuenta', gemela: parecidaOtra.ruta };
  // 6. Sin otra copia: se quitó al revisar. En Google se puede borrar (desaparece del todo).
  return { tipo: 'borrar', motivo: 'sin-copia' };
}

/**
 * Desde el 1-jun-2021 todo lo que se sube ocupa espacio. Lo subido antes en «Alta calidad»
 * (fotos de hasta 16 MP, vídeos de hasta 1080p) no ocupa: borrarlo no libera nada, y volver a
 * subirlo sí ocuparía. No se puede saber seguro si se subió en «Alta calidad» o en «Original».
 */
export const FIN_ALTA_CALIDAD_GRATIS = Date.UTC(2021, 5, 1);
