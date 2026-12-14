// Fecha de grabación de un vídeo MP4/MOV/3GP, leída de la caja moov → mvhd.
// Solo lee las cabeceras de las cajas, no el vídeo entero (los vídeos pesan cientos de MB
// y moov puede estar al final del fichero).
//
// La fecha de mvhd son segundos desde el 1-1-1904 en UTC. Algunas cámaras antiguas guardan
// ahí la hora local; con ellas la fecha puede salir corrida unas horas.

/** Lee `longitud` bytes a partir de `posicion` (menos si se acaba el fichero). */
export type Lector = (posicion: number, longitud: number) => Promise<Uint8Array>;

const SEGUNDOS_1904_A_1970 = 2_082_844_800;

interface Caja {
  tipo: string;
  inicio: number; // posición del contenido (tras la cabecera)
  fin: number;
}

async function* cajas(leer: Lector, desde: number, hasta: number): AsyncGenerator<Caja> {
  let pos = desde;
  while (pos + 8 <= hasta) {
    const cab = await leer(pos, 16);
    if (cab.length < 8) return;
    const vista = new DataView(cab.buffer, cab.byteOffset, cab.byteLength);
    let tamaño = vista.getUint32(0);
    const tipo = String.fromCharCode(cab[4], cab[5], cab[6], cab[7]);
    let cabecera = 8;
    if (tamaño === 1) {
      if (cab.length < 16) return;
      tamaño = Number(vista.getBigUint64(8));
      cabecera = 16;
    } else if (tamaño === 0) {
      tamaño = hasta - pos; // la caja llega hasta el final
    }
    if (tamaño < cabecera) return; // fichero dañado o no es MP4
    yield { tipo, inicio: pos + cabecera, fin: Math.min(pos + tamaño, hasta) };
    pos += tamaño;
  }
}

/** Instante de creación del vídeo en milisegundos UTC, o null si no lo tiene. */
export async function instanteDeVideo(leer: Lector, tamañoFichero: number): Promise<number | null> {
  for await (const caja of cajas(leer, 0, tamañoFichero)) {
    if (caja.tipo !== 'moov') continue;
    for await (const hija of cajas(leer, caja.inicio, caja.fin)) {
      if (hija.tipo !== 'mvhd') continue;
      const d = await leer(hija.inicio, 12);
      if (d.length < 8) return null;
      const vista = new DataView(d.buffer, d.byteOffset, d.byteLength);
      const version = d[0];
      if (version === 1 && d.length < 12) return null;
      const segundos = version === 1 ? Number(vista.getBigUint64(4)) : vista.getUint32(4);
      if (segundos === 0) return null; // la cámara no puso fecha
      return (segundos - SEGUNDOS_1904_A_1970) * 1000;
    }
    return null;
  }
  return null;
}
