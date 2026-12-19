// Guarda las decisiones sobre los grupos tomadas en la página revisar-fotos («✂ No es del grupo»,
// «🔗 Unir con…», «Olvidar») en privado/decisiones-grupos.json. ordenar-fotos las aplica siempre
// por encima de sus reglas, y analizar-fotos (la IA local) aprende de ellas.
// También guarda las fotos «Guardadas» de esa página: ya están revisadas y dejan de salir en ella
// (y las que se quieren «Volver a revisar», que se quitan de la lista).
// No toca ninguna foto: solo lee la descarga y escribe ese .json.
//
//   npm run guardar-decisiones -- --datos "<ruta>/decisiones-grupos-AAAAMMDD-HHMMSS.json"
//   npm run actualizar-fotos
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');
const destino = join(privado, 'decisiones-grupos.json');
const USO = '  Uso: npm run guardar-decisiones -- --datos "ruta/decisiones-grupos-….json"';

let opciones;
try {
  opciones = parseArgs({ options: { datos: { type: 'string' } }, strict: true }).values;
} catch (e) {
  console.error(`✗ ${(e as Error).message}`);
  console.error(USO);
  process.exit(1);
}
if (!opciones.datos) {
  console.error('✗ Falta --datos: el fichero que descarga «Guardar las decisiones» en la página de revisar.');
  console.error(USO);
  process.exit(1);
}

interface Decision {
  id: string;
  tipo: 'unir' | 'separar';
  seccion: 'rafagas' | 'parecidas' | 'ia';
  foto?: string;
  fotos: string[];
  fecha?: string;
}
const esTexto = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
function valida(d: Partial<Decision>): d is Decision {
  return (
    esTexto(d.id) &&
    (d.tipo === 'unir' || d.tipo === 'separar') &&
    (d.seccion === 'rafagas' || d.seccion === 'parecidas' || d.seccion === 'ia') &&
    Array.isArray(d.fotos) &&
    d.fotos.every(esTexto) &&
    (d.tipo === 'unir' ? d.fotos.length > 1 : esTexto(d.foto) && d.fotos.length > 0)
  );
}

const descarga = await readFile(opciones.datos, 'utf8')
  .then((t) => JSON.parse(t))
  .catch((e) => {
    console.error(`✗ No se puede leer ${opciones.datos}: ${e.message}`);
    process.exit(1);
  });
if (descarga?.tipo !== 'decisiones-grupos' || !Array.isArray(descarga.decisiones)) {
  console.error('✗ Ese fichero no es una descarga de «Guardar las decisiones» de la página de revisar.');
  process.exit(1);
}
const { origen } = JSON.parse(await readFile(join(privado, 'calendario-fotos.json'), 'utf8'));
if (descarga.origen !== origen) {
  console.error('✗ Las decisiones son de otra carpeta de fotos que la de calendario-fotos.json; no se guarda nada.');
  process.exit(1);
}

const actual: { origen: string; decisiones: Decision[]; guardadas?: string[] } = await readFile(destino, 'utf8')
  .then((t) => JSON.parse(t))
  .catch(() => ({ origen, decisiones: [] }));
if (actual.origen !== origen) {
  // Eran de otra carpeta: ya no valen.
  actual.decisiones = [];
  actual.guardadas = [];
}

// Fotos guardadas: rutas relativas a la carpeta de fotos, sin salir de ella.
const rutaValida = (r: unknown): r is string =>
  esTexto(r) && !r.startsWith('/') && !/^[a-z]:/i.test(r) && !r.includes('\\') && !r.split('/').includes('..');
const listaDe = (x: unknown) => (Array.isArray(x) ? x : []);
const guardadas = new Set((actual.guardadas ?? []).filter(rutaValida));
const antesGuardadas = guardadas.size;
let guardadasMalas = 0;
let vuelven = 0;
for (const r of listaDe(descarga.volverARevisar)) if (rutaValida(r) && guardadas.delete(r)) vuelven++;
for (const r of listaDe(descarga.guardadas)) {
  if (rutaValida(r)) guardadas.add(r);
  else guardadasMalas++;
}

const olvidar = new Set<string>(Array.isArray(descarga.olvidar) ? descarga.olvidar : []);
const antes = actual.decisiones.length;
const quedan = actual.decisiones.filter((d) => !olvidar.has(d.id));
const yaEstaban = new Set(quedan.map((d) => d.id));
let nuevas = 0;
let malas = 0;
for (const d of descarga.decisiones) {
  if (!valida(d)) { malas++; continue; }
  if (yaEstaban.has(d.id)) continue;
  // Solo lo que hace falta: el grupo de la página («grupos», «grupo») no sirve al reordenar.
  quedan.push({ id: d.id, tipo: d.tipo, seccion: d.seccion, ...(d.foto ? { foto: d.foto } : {}), fotos: d.fotos, fecha: d.fecha });
  nuevas++;
}
await writeFile(destino, JSON.stringify({ origen, decisiones: quedan, guardadas: [...guardadas].sort() }, null, 2));

console.log(`Hecho: ${nuevas} decisiones nuevas, ${antes - (quedan.length - nuevas)} olvidadas; ${quedan.length} en total en privado/decisiones-grupos.json.`);
console.log(`Fotos guardadas (ya no salen en la página de revisar): ${guardadas.size - antesGuardadas + vuelven} nuevas, ${vuelven} vuelven a revisarse; ${guardadas.size} en total.`);
if (malas) console.log(`⚠ ${malas} decisiones del fichero no tenían el formato esperado y no se han guardado.`);
if (guardadasMalas) console.log(`⚠ ${guardadasMalas} fotos guardadas del fichero no tenían una ruta válida y no se han guardado.`);
console.log('Para ver los grupos con las decisiones aplicadas: npm run actualizar-fotos (y recarga las páginas con F5).');
