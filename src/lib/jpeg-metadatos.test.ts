import exifr from 'exifr';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  conCambios,
  leerDescripcionExif,
  leerDescripcionXmp,
  leerEtiquetasExif,
  leerEtiquetasXmp,
  leerFechaExif,
  leerMeta,
  type Meta,
  partirJpeg,
  ponerMeta,
  unirJpeg,
} from './jpeg-metadatos.ts';

const conDescripcion = (b: Uint8Array, descripcion: string, base?: Meta) => conCambios(b, { descripcion }, base);

const imagen = () =>
  sharp({ create: { width: 32, height: 24, channels: 3, background: '#3a7' } })
    .composite([{ input: Buffer.from([255, 0, 0, 255]), raw: { width: 1, height: 1, channels: 4 }, top: 3, left: 5 }])
    .jpeg({ quality: 90 });
const sinMeta = async () => new Uint8Array(await imagen().toBuffer());
const conExif = async () =>
  new Uint8Array(
    await imagen()
      .withExif({ IFD0: { Make: 'Marca', Model: 'Modelo X' }, IFD2: { DateTimeOriginal: '2019:05:12 14:03:07' } })
      .toBuffer(),
  );
const pixeles = (b: Uint8Array) => sharp(b).raw().toBuffer();
const contiene = (b: Uint8Array, texto: string) => Buffer.from(b).includes(Buffer.from(texto));

/** EXIF big endian (MM) hecho a mano, con una descripción de cámara de las de siempre. */
function exifMM(): Uint8Array {
  const desc = new TextEncoder().encode('OLYMPUS DIGITAL CAMERA\0');
  const make = new TextEncoder().encode('OLYMPUS\0');
  const tiff = new Uint8Array(8 + 2 + 24 + 4 + desc.length + make.length);
  const v = new DataView(tiff.buffer);
  tiff.set([0x4d, 0x4d]);
  v.setUint16(2, 42);
  v.setUint32(4, 8);
  v.setUint16(8, 2);
  const datos = 8 + 2 + 24 + 4;
  // 0x010E ImageDescription, 0x010F Make
  v.setUint16(10, 0x010e); v.setUint16(12, 2); v.setUint32(14, desc.length); v.setUint32(18, datos);
  v.setUint16(22, 0x010f); v.setUint16(24, 2); v.setUint32(26, make.length); v.setUint32(30, datos + desc.length);
  v.setUint32(34, 0);
  tiff.set(desc, datos);
  tiff.set(make, datos + desc.length);
  return new Uint8Array([...new TextEncoder().encode('Exif\0\0'), ...tiff]);
}

describe('jpeg-metadatos: descripción', () => {
  it('separa y vuelve a unir un JPEG sin cambiar un byte', async () => {
    const b = await conExif();
    const { segmentos, resto } = partirJpeg(b);
    expect(unirJpeg(segmentos, resto)).toEqual(b);
  });

  it('rechaza lo que no es un JPEG', () => {
    expect(() => partirJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toThrow('no es un JPEG');
  });

  it('escribe la descripción en un JPEG sin metadatos (con acentos y saltos de línea)', async () => {
    const b = await sinMeta();
    const texto = 'Cumpleaños de la abuela\nen Cañada & «amigos» <3';
    const n = conDescripcion(b, texto);
    expect(leerDescripcionExif(n)).toBe(texto);
    expect(leerDescripcionXmp(n)).toBe(texto);
    expect(await pixeles(n)).toEqual(await pixeles(b));
    // exifr no traduce las entidades XML (&amp;…): se comprueba con un texto sin ellas.
    const leido = await exifr.parse(Buffer.from(conDescripcion(b, 'Cumpleaños de la abuela')), { xmp: true });
    expect(leido.description?.value ?? leido.description).toBe('Cumpleaños de la abuela');
  });

  it('conserva el resto del EXIF (marca, modelo, fecha) y la imagen', async () => {
    const b = await conExif();
    const n = conDescripcion(b, 'Excursión');
    const antes = await exifr.parse(Buffer.from(b));
    const despues = await exifr.parse(Buffer.from(n));
    expect(despues.Make).toBe('Marca');
    expect(despues.Model).toBe('Modelo X');
    expect(despues.DateTimeOriginal).toEqual(antes.DateTimeOriginal);
    expect(leerDescripcionExif(n)).toBe('Excursión');
    expect(await pixeles(n)).toEqual(await pixeles(b));
  });

  it('descripciones de 4 bytes o menos van dentro de la entrada', async () => {
    const n = conDescripcion(await conExif(), 'Mar');
    expect(leerDescripcionExif(n)).toBe('Mar');
    expect((await exifr.parse(Buffer.from(n))).ImageDescription).toBe('Mar');
  });

  it('sustituye la descripción de la cámara (big endian) y no la deja escondida', async () => {
    const b = ponerMeta(await sinMeta(), { exif: exifMM(), xmp: null });
    expect(leerDescripcionExif(b)).toBe('OLYMPUS DIGITAL CAMERA');
    const n = conDescripcion(b, 'Playa');
    expect(leerDescripcionExif(n)).toBe('Playa');
    expect((await exifr.parse(Buffer.from(n))).Make).toBe('OLYMPUS');
    expect(contiene(n, 'DIGITAL CAMERA')).toBe(false);
  });

  it('cambiar la descripción partiendo del original no acumula textos viejos', async () => {
    const b = await conExif();
    const base = leerMeta(b);
    const primera = conDescripcion(b, 'Primera versión');
    const segunda = conDescripcion(primera, 'Segunda', base);
    expect(leerDescripcionExif(segunda)).toBe('Segunda');
    expect(leerDescripcionXmp(segunda)).toBe('Segunda');
    expect(contiene(segunda, 'Primera')).toBe(false);
    expect(segunda.length).toBeLessThan(primera.length + 20);
  });

  it('conserva el XMP que había y quita su descripción anterior', async () => {
    const xmp =
      '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
      '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:GCamera="http://ns.google.com/photos/1.0/camera/" GCamera:MicroVideo="1" dc:description="vieja atributo">' +
      '<dc:description><rdf:Alt><rdf:li xml:lang="x-default">vieja</rdf:li></rdf:Alt></dc:description>' +
      '</rdf:Description></rdf:RDF></x:xmpmeta>';
    const b = new Uint8Array(await imagen().withXmp(xmp).toBuffer());
    const n = conDescripcion(b, 'Nueva');
    expect(leerDescripcionXmp(n)).toBe('Nueva');
    expect(contiene(n, 'vieja')).toBe(false);
    expect(contiene(n, 'GCamera:MicroVideo="1"')).toBe(true);
  });

  it('lo que va detrás de la imagen (vídeo de una foto en movimiento) se copia igual', async () => {
    const extra = new TextEncoder().encode('....ftypmp42 datos de vídeo....');
    const b = new Uint8Array([...(await conExif()), ...extra]);
    const n = conDescripcion(b, 'Con vídeo');
    expect(n.subarray(n.length - extra.length)).toEqual(extra);
    expect(partirJpeg(n).resto.length).toBe(partirJpeg(b).resto.length);
  });

  it('volver a poner los metadatos originales deja el fichero idéntico', async () => {
    for (const b of [await sinMeta(), await conExif()]) {
      const original = leerMeta(b);
      const n = conDescripcion(b, 'Para deshacer');
      expect(ponerMeta(n, original)).toEqual(b);
    }
  });

  it('una descripción demasiado larga para la cabecera da error en vez de romper el fichero', async () => {
    const b = await sinMeta();
    expect(() => conDescripcion(b, 'x'.repeat(70000))).toThrow('demasiado larga');
  });
});

describe('jpeg-metadatos: fecha', () => {
  it('cambia la fecha de la foto y conserva el resto del EXIF y la imagen', async () => {
    const b = await conExif();
    const n = conCambios(b, { fecha: '2009-12-24T21:30:05' });
    expect(leerFechaExif(n)).toBe('2009-12-24T21:30:05');
    const e = await exifr.parse(Buffer.from(n), { reviveValues: false });
    expect(e.DateTimeOriginal).toBe('2009:12:24 21:30:05');
    expect(e.CreateDate).toBe('2009:12:24 21:30:05');
    expect(e.ModifyDate).toBe('2009:12:24 21:30:05');
    expect(e.Make).toBe('Marca');
    expect(e.Model).toBe('Modelo X');
    expect(contiene(n, '2019:05:12')).toBe(false);
    expect(await pixeles(n)).toEqual(await pixeles(b));
  });

  it('pone fecha a una foto sin EXIF', async () => {
    const b = await sinMeta();
    const n = conCambios(b, { fecha: '2010-01-02T03:04:05' });
    expect(leerFechaExif(n)).toBe('2010-01-02T03:04:05');
    expect((await exifr.parse(Buffer.from(n), { reviveValues: false })).DateTimeOriginal).toBe('2010:01:02 03:04:05');
    expect(leerMeta(n).xmp).toBeNull(); // para la fecha sola no hace falta XMP
  });

  it('pone fecha a un EXIF big endian sin directorio EXIF', async () => {
    const b = ponerMeta(await sinMeta(), { exif: exifMM(), xmp: null });
    const n = conCambios(b, { fecha: '2008-08-08T08:08:08', descripcion: 'Verano' });
    expect(leerFechaExif(n)).toBe('2008-08-08T08:08:08');
    expect(leerDescripcionExif(n)).toBe('Verano');
    const e = await exifr.parse(Buffer.from(n), { reviveValues: false });
    expect(e.DateTimeOriginal).toBe('2008:08:08 08:08:08');
    expect(e.Make).toBe('OLYMPUS');
  });

  it('fecha y descripción juntas, y se deshace dejando el fichero idéntico', async () => {
    for (const b of [await sinMeta(), await conExif()]) {
      const original = leerMeta(b);
      const n = conCambios(b, { fecha: '2011-03-04T05:06:07', descripcion: 'Las dos cosas' });
      expect(leerFechaExif(n)).toBe('2011-03-04T05:06:07');
      expect(leerDescripcionXmp(n)).toBe('Las dos cosas');
      expect(ponerMeta(n, original)).toEqual(b);
    }
  });

  it('solo la fecha no toca la descripción que ya tenía', async () => {
    const b = ponerMeta(await sinMeta(), { exif: exifMM(), xmp: null });
    expect(leerDescripcionExif(conCambios(b, { fecha: '2012-01-01T00:00:00' }))).toBe('OLYMPUS DIGITAL CAMERA');
  });

  it('cambiar la fecha otra vez partiendo del original no deja la anterior', async () => {
    const b = await conExif();
    const base = leerMeta(b);
    const una = conCambios(b, { fecha: '2001-01-01T01:01:01' });
    const otra = conCambios(una, { fecha: '2002-02-02T02:02:02' }, base);
    expect(leerFechaExif(otra)).toBe('2002-02-02T02:02:02');
    expect(contiene(otra, '2001:01:01')).toBe(false);
  });

  it('quita del XMP las fechas que llevarían la contraria y conserva lo demás', async () => {
    const xmp =
      '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
      '<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/" ' +
      'xmp:CreateDate="2007-01-01T00:00:00" xmp:CreatorTool="Camara">' +
      '<photoshop:DateCreated>2007-01-01T00:00:00</photoshop:DateCreated></rdf:Description></rdf:RDF></x:xmpmeta>';
    const b = new Uint8Array(await imagen().withXmp(xmp).toBuffer());
    const n = conCambios(b, { fecha: '2013-06-07T08:09:10' });
    expect(contiene(n, '2007-01-01')).toBe(false);
    expect(contiene(n, 'xmp:CreatorTool="Camara"')).toBe(true);
  });

  it('rechaza una fecha mal escrita', async () => {
    const b = await sinMeta();
    expect(() => conCambios(b, { fecha: '2013-6-7 08:09' })).toThrow('fecha no válida');
  });
});

describe('jpeg-metadatos: etiquetas', () => {
  it('escribe las etiquetas en XMP y en EXIF (Windows) sin tocar la imagen, y otros programas las leen', async () => {
    const b = await conExif();
    const nuevo = conCambios(b, { etiquetas: ['playa', 'Mamá & yo', 'Navidad 2019'] });
    expect(leerEtiquetasXmp(nuevo)).toEqual(['playa', 'Mamá & yo', 'Navidad 2019']);
    expect(leerEtiquetasExif(nuevo)).toEqual(['playa', 'Mamá & yo', 'Navidad 2019']);
    expect(await pixeles(nuevo)).toEqual(await pixeles(b));
    const leido = await exifr.parse(Buffer.from(nuevo), { xmp: true });
    expect(leido.Make).toBe('Marca');
    // exifr no traduce las entidades del XML («&amp;»): eso es cosa suya, el XMP es correcto.
    expect([leido.subject].flat().map((e: string) => e.replace(/&amp;/g, '&'))).toEqual(['playa', 'Mamá & yo', 'Navidad 2019']);
  });

  it('pone etiquetas a una foto sin metadatos', async () => {
    const b = await sinMeta();
    const nuevo = conCambios(b, { etiquetas: ['abuela'] });
    expect(leerEtiquetasXmp(nuevo)).toEqual(['abuela']);
    expect(leerEtiquetasExif(nuevo)).toEqual(['abuela']);
  });

  it('etiquetas, descripción y fecha juntas; deshacer deja el fichero idéntico', async () => {
    const b = await conExif();
    const original = leerMeta(b);
    const nuevo = conCambios(b, { descripcion: 'En la playa', fecha: '2020-08-01T10:00:00', etiquetas: ['playa', 'verano'] }, original);
    expect(leerDescripcionExif(nuevo)).toBe('En la playa');
    expect(leerDescripcionXmp(nuevo)).toBe('En la playa');
    expect(leerFechaExif(nuevo)).toBe('2020-08-01T10:00:00');
    expect(leerEtiquetasXmp(nuevo)).toEqual(['playa', 'verano']);
    expect(leerEtiquetasExif(nuevo)).toEqual(['playa', 'verano']);
    expect(ponerMeta(nuevo, original)).toEqual(b);
  });

  it('conserva las palabras clave que ya traía la foto y no repite (sin distinguir mayúsculas)', async () => {
    const xmp = '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
      '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:Rating="5">' +
      '<dc:subject><rdf:Bag><rdf:li>Viaje</rdf:li><rdf:li>Tom &amp; Jerry</rdf:li></rdf:Bag></dc:subject></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';
    const conXmp = ponerMeta(await conExif(), { exif: leerMeta(await conExif()).exif, xmp: new Uint8Array([...new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0'), ...new TextEncoder().encode(xmp)]) });
    const conPalabras = conCambios(conXmp, { etiquetas: ['Antiguas'] }); // como si Windows ya hubiera puesto XPKeywords
    const nuevo = conCambios(conPalabras, { etiquetas: ['viaje', 'playa'] }, leerMeta(conPalabras));
    expect(leerEtiquetasXmp(nuevo)).toEqual(['Viaje', 'Tom & Jerry', 'Antiguas', 'playa']);
    expect(leerEtiquetasExif(nuevo)).toEqual(['Antiguas', 'viaje', 'playa']);
    expect(contiene(nuevo, 'xmp:Rating="5"')).toBe(true);
    expect(new TextDecoder().decode(leerMeta(nuevo).xmp!).match(/<dc:subject>/g)).toHaveLength(1);
  });

  it('cambiar las etiquetas partiendo del original no deja las anteriores', async () => {
    const b = await conExif();
    const original = leerMeta(b);
    const una = conCambios(b, { etiquetas: ['playa', 'abuela'] }, original);
    const otra = conCambios(una, { etiquetas: ['montaña'] }, original);
    expect(leerEtiquetasXmp(otra)).toEqual(['montaña']);
    expect(leerEtiquetasExif(otra)).toEqual(['montaña']);
    expect(contiene(otra, 'abuela')).toBe(false);
  });

  it('sin etiquetas no se toca nada de eso', async () => {
    const b = await conExif();
    expect(conCambios(b, { etiquetas: [] })).toEqual(b);
  });
});
