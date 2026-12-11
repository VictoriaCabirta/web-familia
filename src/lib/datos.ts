// Carga y descifra lo publicado en public/datos/.
import {
  abrirConContrasena,
  descifrar,
  esClaveCorrecta,
  exportarClave,
  importarClave,
  type DatosClave,
} from './cifrado.ts';
import type { Foto, Retos } from './tipos.ts';

const BASE = `${import.meta.env.BASE_URL}datos/`;
const CLAVE_GUARDADA = 'web-familia:clave';

async function descargar(ruta: string, opciones?: RequestInit): Promise<Response> {
  const respuesta = await fetch(BASE + ruta, opciones);
  if (!respuesta.ok) throw new Error(`No se pudo descargar ${ruta} (${respuesta.status})`);
  return respuesta;
}

export async function leerDatosClave(): Promise<DatosClave> {
  return (await descargar('clave.json', { cache: 'no-cache' })).json() as Promise<DatosClave>;
}

/** La clave recordada en este dispositivo, si sigue siendo válida. */
export async function claveGuardada(datos: DatosClave): Promise<CryptoKey | null> {
  const guardada = localStorage.getItem(CLAVE_GUARDADA);
  if (!guardada) return null;
  try {
    const clave = await importarClave(guardada);
    if (await esClaveCorrecta(clave, datos)) return clave;
  } catch {
    // Clave guardada dañada: se vuelve a pedir.
  }
  localStorage.removeItem(CLAVE_GUARDADA);
  return null;
}

export function hayClaveGuardada(): boolean {
  return localStorage.getItem(CLAVE_GUARDADA) !== null;
}

/** Comprueba la contraseña y, si es correcta, la recuerda en este dispositivo. */
export async function entrar(contrasena: string, datos: DatosClave): Promise<CryptoKey | null> {
  const clave = await abrirConContrasena(contrasena, datos);
  if (clave) localStorage.setItem(CLAVE_GUARDADA, await exportarClave(clave));
  return clave;
}

export function olvidarClave(): void {
  localStorage.removeItem(CLAVE_GUARDADA);
}

export async function cargarRetos(clave: CryptoKey): Promise<Retos> {
  const cifrado = new Uint8Array(await (await descargar('retos.bin', { cache: 'no-cache' })).arrayBuffer());
  return JSON.parse(new TextDecoder().decode(await descifrar(clave, cifrado))) as Retos;
}

const urlsFotos = new Map<string, Promise<string>>();

/** URL local (blob:) de una foto descifrada. Cada foto se descarga una sola vez. */
export function urlFoto(clave: CryptoKey, foto: Foto): Promise<string> {
  let url = urlsFotos.get(foto.id);
  if (!url) {
    url = descargar(`fotos/${foto.id}.bin`)
      .then(async (r) => descifrar(clave, new Uint8Array(await r.arrayBuffer())))
      .then((bytes) => URL.createObjectURL(new Blob([bytes], { type: 'image/webp' })));
    url.catch(() => urlsFotos.delete(foto.id));
    urlsFotos.set(foto.id, url);
  }
  return url;
}
