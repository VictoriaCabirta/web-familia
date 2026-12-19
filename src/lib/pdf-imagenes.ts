// PDF mínimo con una imagen JPEG por página, para la tienda de fotos. Sin dependencias.
// Cada página mide lo que la imagen (corte + sangrado) y lleva su TrimBox (el tamaño final, tras
// cortar) y su BleedBox (con el sangrado), que es lo que miran las imprentas.

export interface PaginaPdf {
  /** JPEG en RGB. */
  jpg: Uint8Array;
  anchoPx: number;
  altoPx: number;
  /** Tamaño de la página con el sangrado incluido. */
  anchoMm: number;
  altoMm: number;
  sangradoMm: number;
}

const puntos = (mm: number) => Math.round(((mm * 72) / 25.4) * 1000) / 1000;

export function pdfDeImagenes(paginas: readonly PaginaPdf[]): Uint8Array {
  const partes: Uint8Array[] = [];
  let largo = 0;
  const desplazamientos: number[] = [];
  const texto = new TextEncoder();
  const escribir = (x: string | Uint8Array) => {
    const b = typeof x === 'string' ? texto.encode(x) : x;
    partes.push(b);
    largo += b.length;
  };
  const objeto = (n: number, cuerpo: string, flujo?: Uint8Array) => {
    desplazamientos[n] = largo;
    escribir(`${n} 0 obj\n${cuerpo}\n`);
    if (flujo) {
      escribir('stream\n');
      escribir(flujo);
      escribir('\nendstream\n');
    }
    escribir('endobj\n');
  };

  // 1: catálogo; 2: páginas; desde 3, de tres en tres: página, contenido, imagen.
  escribir('%PDF-1.4\n');
  escribir(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // «%âãÏÓ»: avisa de que el fichero es binario
  const kids = paginas.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  objeto(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objeto(2, `<< /Type /Pages /Kids [${kids}] /Count ${paginas.length} >>`);
  paginas.forEach((p, i) => {
    const [np, nc, ni] = [3 + i * 3, 4 + i * 3, 5 + i * 3];
    const W = puntos(p.anchoMm);
    const H = puntos(p.altoMm);
    const b = puntos(p.sangradoMm);
    const contenido = texto.encode(`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`);
    objeto(
      np,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /BleedBox [0 0 ${W} ${H}] /TrimBox [${b} ${b} ${puntos(p.anchoMm - p.sangradoMm)} ${puntos(p.altoMm - p.sangradoMm)}] /Resources << /XObject << /Im0 ${ni} 0 R >> >> /Contents ${nc} 0 R >>`,
    );
    objeto(nc, `<< /Length ${contenido.length} >>`, contenido);
    objeto(ni, `<< /Type /XObject /Subtype /Image /Width ${p.anchoPx} /Height ${p.altoPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>`, p.jpg);
  });
  const total = 3 + paginas.length * 3;
  const inicioXref = largo;
  escribir(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let n = 1; n < total; n++) escribir(`${String(desplazamientos[n]).padStart(10, '0')} 00000 n \n`);
  escribir(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`);

  const salida = new Uint8Array(largo);
  let p = 0;
  for (const b of partes) {
    salida.set(b, p);
    p += b.length;
  }
  return salida;
}
