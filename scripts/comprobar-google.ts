// Comprueba, con un Takeout nuevo de una cuenta de Google Fotos, qué se ha borrado de verdad en
// Google después de la limpieza: lo que se pasó de «Puedes borrarlas» y, sobre todo, si ha
// desaparecido alguna foto que se guarda (¿borrada por error?). Sin conexión y sin IA: no abre
// ninguna foto, solo compara nombres, tamaños y la fecha de los .json de Takeout.
//
//   npm run comprobar-google -- --cuenta VC --takeout "privado/fotos/takeout-nuevo/VC"
//
// --cuenta: la carpeta de primer nivel de esa cuenta en la carpeta de fotos (como en borrar-en-google).
// --takeout: dónde se ha descomprimido el Takeout nuevo de esa cuenta, dentro de privado/.
// Resultado: privado/comprobar-google-<cuenta>.html. Por la consola, solo totales.
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { cuentaDe, decidir, type Fichero, indexar } from '../src/lib/borrar-en-google.ts';
import { type Antiguo, compararTakeouts, type Nuevo } from '../src/lib/comprobar-google.ts';
import { buscarJsonTakeout } from '../src/lib/fotos-fecha.ts';
import { existe, nombreMiniatura } from './miniaturas-fotos.ts';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');
const USO = '  Uso: npm run comprobar-google -- --cuenta VC --takeout "privado/fotos/takeout-nuevo/VC"';
const MEDIOS = /\.(jpe?g|png|webp|gif|heic|heif|mp4|mov|m4v|3gp|avi)$/i;

let opciones;
try {
  opciones = parseArgs({ options: { cuenta: { type: 'string' }, takeout: { type: 'string' } }, strict: true }).values;
} catch (e) {
  console.error(`✗ ${(e as Error).message}`);
  console.error(USO);
  process.exit(1);
}
if (!opciones.cuenta || !opciones.takeout) {
  console.error('✗ Faltan --cuenta y --takeout.');
  console.error(USO);
  process.exit(1);
}
const carpetaNueva = resolve(raiz, opciones.takeout);
if (!carpetaNueva.startsWith(privado + sep)) {
  console.error('✗ El Takeout nuevo tiene que estar dentro de privado/ (que no se sube a git).');
  process.exit(1);
}

const calendario: { origen: string } = await readFile(join(privado, 'calendario-fotos.json'), 'utf8')
  .then((t) => JSON.parse(t))
  .catch(() => {
    console.error('✗ Falta privado/calendario-fotos.json: ejecuta antes `npm run ordenar-fotos`.');
    process.exit(1);
  });
const { origen } = calendario;
if (carpetaNueva === origen || carpetaNueva.startsWith(origen + sep)) {
  console.error('✗ El Takeout nuevo no puede estar dentro de la carpeta de fotos de siempre: ponlo aparte (p. ej. privado/fotos/takeout-nuevo/).');
  process.exit(1);
}
const cuentas = (await readdir(origen, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
const cuenta = opciones.cuenta;
if (!cuentas.includes(cuenta)) {
  console.error(`✗ No hay ninguna cuenta «${cuenta}» en la carpeta de fotos. Las cuentas son: ${cuentas.sort().join(', ')}.`);
  process.exit(1);
}

// ── Takeout de antes: lo que había (huellas.json lo recuerda todo, también lo borrado en local) ──
const huellas: Record<string, { tamaño: number; dhash: string | null; sha?: string }> = await readFile(
  join(privado, 'cache-fotos', 'huellas.json'),
  'utf8',
).then(JSON.parse, () => ({}));
const todas = Object.keys(huellas).filter((r) => cuentas.includes(cuentaDe(r)));
const vivas = new Set<string>();
for (const r of todas) if (await existe(join(origen, r))) vivas.add(r);
// Las mismas decisiones que la página «Borrar en Google» (con todas las cuentas: una copia puede estar en otra).
const indice = indexar([...vivas].map((ruta): Fichero => ({ ruta, sha: huellas[ruta].sha, dhash: huellas[ruta].dhash, tamaño: huellas[ruta].tamaño })));

const jsonsDe = new Map<string, string[]>();
async function fechaDeJson(fichero: string): Promise<number | null> {
  const carpeta = dirname(fichero);
  if (!jsonsDe.has(carpeta)) jsonsDe.set(carpeta, await readdir(carpeta).then((n) => n.filter((x) => x.endsWith('.json')), () => []));
  const json = buscarJsonTakeout(basename(fichero), jsonsDe.get(carpeta)!);
  if (!json) return null;
  try {
    const s = Number(JSON.parse(await readFile(join(carpeta, json), 'utf8'))?.photoTakenTime?.timestamp);
    return Number.isFinite(s) && s > 0 ? s * 1000 : null;
  } catch {
    return null;
  }
}

const antiguos: Antiguo[] = [];
for (const ruta of todas) {
  if (cuentaDe(ruta) !== cuenta) continue;
  const estado = vivas.has(ruta) ? 'guardada' : decidir({ ruta, sha: huellas[ruta].sha, dhash: huellas[ruta].dhash, tamaño: huellas[ruta].tamaño }, indice).tipo;
  antiguos.push({ ruta, estado, nombre: basename(ruta), tamaño: huellas[ruta].tamaño, fecha: await fechaDeJson(join(origen, ruta)) });
}

// ── Takeout nuevo ──
const ficherosNuevos = (await readdir(carpetaNueva, { withFileTypes: true, recursive: true }).catch(() => null))
  ?.filter((e) => e.isFile() && MEDIOS.test(e.name))
  .map((e) => join(e.parentPath, e.name));
if (!ficherosNuevos) {
  console.error(`✗ No existe ${relative(raiz, carpetaNueva)}/. Descomprime ahí el Takeout nuevo de la cuenta ${cuenta}.`);
  process.exit(1);
}
if (!ficherosNuevos.length) {
  console.error(`✗ En ${relative(raiz, carpetaNueva)}/ no hay fotos ni vídeos.`);
  process.exit(1);
}
const nuevos: (Nuevo & { ruta: string })[] = [];
for (const f of ficherosNuevos) nuevos.push({ ruta: relative(carpetaNueva, f), nombre: basename(f), tamaño: (await stat(f)).size, fecha: await fechaDeJson(f) });

const r = compararTakeouts(antiguos, nuevos);

// ── Página ──
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fecha = (ms: number | null) => (ms === null ? 'fecha desconocida' : new Date(ms).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', year: 'numeric' }));
const mb = (b: number) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1).replace('.', ',')} GB` : `${Math.round(b / 1048576)} MB`);
async function tarjeta(a: Antiguo) {
  const mini = (await existe(join(privado, 'cache-fotos', 'miniaturas', nombreMiniatura(a.ruta)))) ? nombreMiniatura(a.ruta) : '';
  const enLocal = vivas.has(a.ruta);
  const imagen = mini ? `<img loading="lazy" src="cache-fotos/miniaturas/${mini}" alt="">` : '<div class="sin">sin miniatura</div>';
  return `<figure>${enLocal ? `<a href="${esc(pathToFileURL(join(origen, a.ruta)).href)}" target="_blank">${imagen}</a>` : imagen}
<figcaption><span class="nombre"><code title="${esc(a.ruta)}">${esc(a.nombre)}</code> <button type="button" data-copiar="${esc(a.nombre)}">Copiar</button></span>
<span>${esc(fecha(a.fecha))} · ${mb(a.tamaño)}</span></figcaption></figure>`;
}
const seccion = async (clase: string, titulo: string, texto: string, lista: Antiguo[], abierta = true) =>
  lista.length
    ? `<details class="${clase}"${abierta ? ' open' : ''}><summary><h2>${titulo} (${lista.length})</h2><p>${texto}</p></summary><div class="fila">${(await Promise.all(lista.map(tarjeta))).join('')}</div></details>`
    : '';

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Comprobar Google Fotos · ${esc(cuenta)}</title>
<style>
  body { font: 14px/1.45 system-ui, sans-serif; margin: 0 0 40px; color: #222; background: #f6f5f2; }
  header { padding: 16px 24px; background: #fff; border-bottom: 1px solid #ddd; } header p { margin: 4px 0; max-width: 980px; }
  h1 { margin: 0 0 6px; font-size: 20px; } h2 { font-size: 17px; margin: 0; }
  main { padding: 0 24px; }
  .resumen { margin: 16px 0; padding: 12px 16px; background: #fff; border: 1px solid #ddd; border-radius: 10px; max-width: 980px; }
  .bien { color: #2e7d32; font-weight: 600; } .mal { color: #c0392b; font-weight: 600; }
  details { margin: 16px 0; } summary { cursor: pointer; padding: 10px 14px; background: #fff; border: 1px solid #ddd; border-radius: 10px; }
  summary p { margin: 4px 0 0; color: #555; font-weight: normal; }
  details.alerta > summary { border-left: 5px solid #c0392b; background: #fdecea; }
  details.pasadas > summary { border-left: 5px solid #d39e00; }
  details.mirar > summary { border-left: 5px solid #8a7fb8; }
  details.nuevas > summary { border-left: 5px solid #2f5d8a; }
  .fila { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
  figure { margin: 0; width: 200px; background: #fff; border: 2px solid #e2e0da; border-radius: 8px; overflow: hidden; }
  figure img, .sin { display: block; width: 200px; height: 140px; object-fit: cover; background: #ddd; }
  .sin { display: grid; place-items: center; color: #666; }
  figcaption { padding: 6px 8px; display: grid; gap: 3px; font-size: 12px; }
  .nombre { display: flex; gap: 4px; align-items: center; } .nombre code { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
  .nombre button { font-size: 11px; padding: 0 5px; }
  ul.nuevas-lista { columns: 3; font-size: 12px; }
</style>
</head>
<body>
<header>
  <h1>Comprobación de Google Fotos · cuenta ${esc(cuenta)}</h1>
  <p>Compara el Takeout nuevo de esta cuenta con el de antes de la limpieza, por nombre, tamaño y fecha (sin abrir ninguna foto). Lo que se ha borrado en Google sigue en su papelera 60 días: si falta algo que no debía, recupéralo desde la papelera de photos.google.com.</p>
</header>
<main>
<div class="resumen">
  <p>${r.faltanGuardadas.length ? `<span class="mal">⚠ ${r.faltanGuardadas.length} ${r.faltanGuardadas.length === 1 ? 'foto que guardas ya no está' : 'fotos que guardas ya no están'} en Google.</span> Míralas abajo y recupéralas de la papelera de Google si las borraste por error.` : '<span class="bien">✓ Están en Google todas las fotos que guardas de esta cuenta.</span>'}</p>
  <p>${r.borradas} bien borradas · ${r.siguenParaBorrar.length} de «Puedes borrarlas» siguen en Google · ${r.siguenParaMirar.length} de «Míralas antes» siguen en Google · ${r.nuevas.length} nuevas en el Takeout (subidas después).</p>
</div>
${await seccion('alerta', '⚠ Fotos que guardas y ya no están en Google', 'Puede que se borraran por error (por ejemplo, una de «No las borres», que en Google era la misma foto). Búscalas en la papelera de Google Fotos y recupéralas. Siguen en tu carpeta: pulsa la miniatura para ver el original.', r.faltanGuardadas)}
${await seccion('pasadas', 'Siguen en Google: se pueden borrar', 'Eran de «Puedes borrarlas» en la página «Borrar en Google» y todavía están.', r.siguenParaBorrar)}
${await seccion('mirar', 'De «Míralas antes» que siguen en Google', 'Puede estar bien: si en Google era la misma foto que una que guardas, no había que borrarla.', r.siguenParaMirar, false)}
${r.nuevas.length ? `<details class="nuevas"><summary><h2>Nuevas en el Takeout (${r.nuevas.length})</h2><p>No estaban en el Takeout de antes: se subieron después (por ejemplo, desde el móvil). No se tocan.</p></summary><ul class="nuevas-lista">${r.nuevas.map((n) => `<li><code>${esc(n.nombre)}</code> · ${esc(fecha(n.fecha))}</li>`).join('')}</ul></details>` : ''}
</main>
<script>
for (const b of document.querySelectorAll('button[data-copiar]'))
  b.onclick = () => navigator.clipboard.writeText(b.dataset.copiar).then(() => { b.textContent = '✓'; setTimeout(() => (b.textContent = 'Copiar'), 1500); }, () => {});
</script>
</body>
</html>
`;
const destino = join(privado, `comprobar-google-${cuenta}.html`);
await writeFile(destino, html);

console.log(`Cuenta ${cuenta}: ${antiguos.length} ficheros en el Takeout de antes · ${nuevos.length} en el nuevo`);
const nf = r.faltanGuardadas.length;
console.log(nf ? `  ⚠ ${nf} ${nf === 1 ? 'foto que guardas ya no está' : 'fotos que guardas ya no están'} en Google: mira la página y recupéralas de la papelera de Google si fue un error` : '  ✓ Están en Google todas las fotos que guardas de esta cuenta');
console.log(`  bien borradas: ${r.borradas} · siguen para borrar: ${r.siguenParaBorrar.length} · de «mirar antes» siguen: ${r.siguenParaMirar.length} · nuevas: ${r.nuevas.length}`);
console.log(`→ ${relative(raiz, destino)} (ábrela con doble clic)`);
