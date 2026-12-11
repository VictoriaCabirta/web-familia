// Lee privado/ (retos y fotos sin cifrar), lo comprueba y lo publica cifrado en public/datos/.
//
//   npm run cifrar                     usa la contraseña de CLAVE_FAMILIA en .env
//   npm run cifrar -- --comprobar      solo revisa los retos y las fotos, no escribe nada
//   npm run cifrar -- --nueva-clave    cambia la contraseña (todos tendrán que escribir la nueva)
import { access, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import {
  abrirConContrasena,
  cifrar,
  crearDatosClave,
  exportarClave,
  idFoto,
  type Bytes,
  type DatosClave,
} from '../src/lib/cifrado.ts';
import type { Foto, Reto, RetoFuente, Retos } from '../src/lib/tipos.ts';
import { validarReto } from '../src/lib/validar.ts';

const LADO_MAXIMO = 1600;
const CALIDAD = 80;

const raiz = new URL('../', import.meta.url);
const privado = new URL('privado/', raiz);
const carpetaRetos = new URL('retos/', privado);
const destino = new URL('public/datos/', raiz);
const destinoFotos = new URL('fotos/', destino);

const soloComprobar = process.argv.includes('--comprobar');
const nuevaClave = process.argv.includes('--nueva-clave');

function salir(mensaje: string): never {
  console.error(`✗ ${mensaje}`);
  process.exit(1);
}

async function existe(url: URL): Promise<boolean> {
  return access(url).then(
    () => true,
    () => false,
  );
}

// 1. Leer y comprobar los retos.
if (!(await existe(carpetaRetos))) salir('No existe la carpeta privado/retos/. Mira el README.');

const fuentes = new Map<string, RetoFuente>();
let hayErrores = false;
for (const fichero of (await readdir(carpetaRetos)).sort()) {
  if (!fichero.endsWith('.json')) continue;
  const fecha = fichero.slice(0, -'.json'.length);
  let errores: string[];
  let datos: unknown;
  try {
    datos = JSON.parse(await readFile(new URL(fichero, carpetaRetos), 'utf8'));
    errores = validarReto(fecha, datos);
  } catch (e) {
    errores = [`JSON no válido: ${(e as Error).message}`];
  }
  if (errores.length === 0) {
    const reto = datos as RetoFuente;
    for (const ruta of [reto.foto, reto.premio?.foto]) {
      if (ruta && !(await existe(new URL(ruta, privado)))) errores.push(`no existe la foto privado/${ruta}`);
    }
  }
  if (errores.length > 0) {
    hayErrores = true;
    console.error(`✗ ${fichero}\n${errores.map((e) => `    - ${e}`).join('\n')}`);
  } else {
    fuentes.set(fecha, datos as RetoFuente);
  }
}

if (hayErrores) salir('Corrige los errores; no se ha publicado nada.');
console.log(`${fuentes.size} retos correctos.`);
if (soloComprobar) process.exit(0);

// 2. Obtener la clave.
const contrasena = process.env.CLAVE_FAMILIA;
if (!contrasena) salir('Falta CLAVE_FAMILIA en el fichero .env (mira el README).');
if (contrasena.length < 12) salir('La contraseña debe tener al menos 12 caracteres (mejor 3 o 4 palabras).');

const ficheroClave = new URL('clave.json', destino);
let datosClave: DatosClave;
let clave: CryptoKey;
if ((await existe(ficheroClave)) && !nuevaClave) {
  datosClave = JSON.parse(await readFile(ficheroClave, 'utf8')) as DatosClave;
  clave =
    (await abrirConContrasena(contrasena, datosClave)) ??
    salir(
      'La contraseña de .env no es la que está publicada. Para cambiarla usa: npm run cifrar -- --nueva-clave',
    );
} else {
  ({ datos: datosClave, clave } = await crearDatosClave(contrasena));
  console.log(nuevaClave ? 'Contraseña cambiada.' : 'Contraseña creada.');
}
const claveExportada = await exportarClave(clave);

// 3. Procesar las fotos: girar según EXIF, reducir, quitar metadatos (incluida la ubicación) y cifrar.
await mkdir(destinoFotos, { recursive: true });
const fotosUsadas = new Set<string>();
const fotosPorRuta = new Map<string, Foto>();
let fotosNuevas = 0;

async function publicarFoto(ruta: string): Promise<Foto> {
  const guardada = fotosPorRuta.get(ruta);
  if (guardada) return guardada;

  const original: Bytes = new Uint8Array(await readFile(new URL(ruta, privado)));
  const id = await idFoto(claveExportada, original);
  const ficheroCifrado = new URL(`${id}.bin`, destinoFotos);
  let foto: Foto;

  try {
    if (await existe(ficheroCifrado)) {
      // Ya publicada: solo hacen falta sus medidas.
      const { width = 1, height = 1, orientation = 1 } = await sharp(original).metadata();
      const girada = orientation >= 5;
      const [ancho, alto] = girada ? [height, width] : [width, height];
      const escala = Math.min(1, LADO_MAXIMO / Math.max(ancho, alto));
      foto = { id, ancho: Math.round(ancho * escala), alto: Math.round(alto * escala) };
    } else {
      const { data, info } = await sharp(original)
        .rotate()
        .resize({ width: LADO_MAXIMO, height: LADO_MAXIMO, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: CALIDAD })
        .toBuffer({ resolveWithObject: true });
      await writeFile(ficheroCifrado, await cifrar(clave, new Uint8Array(data)));
      foto = { id, ancho: info.width, alto: info.height };
      fotosNuevas++;
    }
  } catch (e) {
    salir(`No se pudo procesar privado/${ruta}: ${(e as Error).message}`);
  }

  fotosUsadas.add(id);
  fotosPorRuta.set(ruta, foto);
  return foto;
}

const retos: Retos = {};
for (const [fecha, fuente] of fuentes) {
  const { foto, premio, ...resto } = fuente;
  const reto: Reto = { ...resto };
  if (foto) reto.foto = await publicarFoto(foto);
  if (premio) {
    reto.premio = { mensaje: premio.mensaje };
    if (premio.foto) reto.premio.foto = await publicarFoto(premio.foto);
  }
  retos[fecha] = reto;
}

// 4. Escribir los retos y la clave, y borrar fotos que ya no se usan.
await writeFile(new URL('retos.bin', destino), await cifrar(clave, new TextEncoder().encode(JSON.stringify(retos))));
await writeFile(ficheroClave, `${JSON.stringify(datosClave, null, 2)}\n`);

let fotosBorradas = 0;
for (const fichero of await readdir(destinoFotos)) {
  if (!fotosUsadas.has(fichero.replace(/\.bin$/, ''))) {
    await rm(new URL(fichero, destinoFotos));
    fotosBorradas++;
  }
}

console.log(
  `✓ Publicados ${fuentes.size} retos y ${fotosUsadas.size} fotos (${fotosNuevas} nuevas, ${fotosBorradas} borradas) en public/datos/.`,
);
console.log('  Ahora: git add public/datos && git commit -m "Retos" && git push');
