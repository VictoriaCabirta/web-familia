// Comprueba todos los ficheros de retos/. Sale con código 1 si alguno tiene errores.
import { readdir, readFile } from 'node:fs/promises';
import { validarReto } from '../src/lib/validar.ts';

const carpeta = new URL('../retos/', import.meta.url);
const ficheros = (await readdir(carpeta)).filter((f) => f.endsWith('.json')).sort();
let conErrores = 0;

for (const fichero of ficheros) {
  let errores: string[];
  try {
    const datos: unknown = JSON.parse(await readFile(new URL(fichero, carpeta), 'utf8'));
    errores = await validarReto(fichero.slice(0, -'.json'.length), datos);
  } catch (e) {
    errores = [`JSON no válido: ${(e as Error).message}`];
  }
  if (errores.length > 0) {
    conErrores++;
    console.error(`✗ ${fichero}\n${errores.map((e) => `    - ${e}`).join('\n')}`);
  }
}

const otros = (await readdir(carpeta)).filter((f) => !f.endsWith('.json'));
for (const f of otros) console.error(`✗ ${f}: en retos/ solo puede haber ficheros .json`);

console.log(`${ficheros.length} retos revisados, ${conErrores} con errores.`);
if (conErrores > 0 || otros.length > 0) process.exit(1);
