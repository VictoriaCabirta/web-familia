// Cifrado compartido por la web (navegador) y por scripts/cifrar.ts (Node).
// Contraseña → PBKDF2-SHA256 → clave AES-GCM de 256 bits. Cada fichero cifrado es IV (12 bytes) + datos.

export type Bytes = Uint8Array<ArrayBuffer>;

/** Contenido de public/datos/clave.json. No es secreto. */
export interface DatosClave {
  version: 1;
  sal: string;
  iteraciones: number;
  /** Texto conocido cifrado: sirve para saber si la contraseña es correcta. */
  comprobacion: string;
}

const ITERACIONES = 600_000;
const TEXTO_COMPROBACION = 'web-familia';

export function aBase64(bytes: Bytes): string {
  let texto = '';
  for (const b of bytes) texto += String.fromCharCode(b);
  return btoa(texto);
}

export function deBase64(texto: string): Bytes {
  return Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));
}

async function derivarClave(contrasena: string, sal: Bytes, iteraciones: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(contrasena.normalize('NFC')),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iteraciones },
    base,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  );
}

export async function cifrar(clave: CryptoKey, datos: Bytes): Promise<Bytes> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, clave, datos));
  const resultado = new Uint8Array(iv.length + cifrado.length);
  resultado.set(iv);
  resultado.set(cifrado, iv.length);
  return resultado;
}

/** Lanza un error si la clave no es la correcta o los datos están dañados. */
export async function descifrar(clave: CryptoKey, datos: Bytes): Promise<Bytes> {
  const iv = datos.subarray(0, 12);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, clave, datos.subarray(12)));
}

export async function crearDatosClave(contrasena: string): Promise<{ datos: DatosClave; clave: CryptoKey }> {
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const clave = await derivarClave(contrasena, sal, ITERACIONES);
  const comprobacion = await cifrar(clave, new TextEncoder().encode(TEXTO_COMPROBACION));
  return {
    datos: { version: 1, sal: aBase64(sal), iteraciones: ITERACIONES, comprobacion: aBase64(comprobacion) },
    clave,
  };
}

export async function esClaveCorrecta(clave: CryptoKey, datos: DatosClave): Promise<boolean> {
  try {
    const texto = new TextDecoder().decode(await descifrar(clave, deBase64(datos.comprobacion)));
    return texto === TEXTO_COMPROBACION;
  } catch {
    return false;
  }
}

/** Devuelve la clave si la contraseña es correcta, o null. */
export async function abrirConContrasena(contrasena: string, datos: DatosClave): Promise<CryptoKey | null> {
  const clave = await derivarClave(contrasena, deBase64(datos.sal), datos.iteraciones);
  return (await esClaveCorrecta(clave, datos)) ? clave : null;
}

export async function exportarClave(clave: CryptoKey): Promise<string> {
  return aBase64(new Uint8Array(await crypto.subtle.exportKey('raw', clave)));
}

export async function importarClave(texto: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', deBase64(texto), 'AES-GCM', true, ['encrypt', 'decrypt']);
}

/**
 * Nombre del fichero cifrado de una foto. Depende de la clave y del contenido, así que no revela
 * nada de la foto y cambia si cambia la contraseña.
 */
export async function idFoto(claveExportada: string, contenido: Bytes): Promise<string> {
  const prefijo = deBase64(claveExportada);
  const datos = new Uint8Array(prefijo.length + contenido.length);
  datos.set(prefijo);
  datos.set(contenido, prefijo.length);
  const resumen = new Uint8Array(await crypto.subtle.digest('SHA-256', datos));
  return Array.from(resumen.subarray(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}
