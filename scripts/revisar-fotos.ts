// Genera privado/revisar-fotos.html para revisar a mano lo que encontró ordenar-fotos:
// repetidas, ráfagas y parecidas, con miniaturas y un enlace a cada original.
// Desde la página se marcan las fotos que sobran y se genera una orden de PowerShell
// que las manda a la papelera de reciclaje (se pueden recuperar).
//
// Todo es local: la página no carga nada de internet (lo impide su política de seguridad)
// y las miniaturas se guardan en privado/cache-fotos/miniaturas/.
//
//   npm run ordenar-fotos -- --origen "privado/fotos/Fotos y videos"
//   npm run revisar-fotos
import { createHash } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');
const carpetaMiniaturas = join(privado, 'cache-fotos', 'miniaturas');
const destino = join(privado, 'revisar-fotos.html');

interface Calendario {
  origen: string;
  dias: Record<string, { ruta: string; hora: string | null; video?: boolean }[]>;
  fueraDeRango: { ruta: string; dia: string; hora: string | null; video?: boolean }[];
  sinFecha: string[];
  repetidas: { principal: string; copias: string[]; motivo: string }[];
  rafagas: { dia: string; desde: string; hasta: string; fotos: string[] }[];
  parecidas: string[][];
}

const calendario: Calendario = await readFile(join(privado, 'calendario-fotos.json'), 'utf8')
  .then((t) => JSON.parse(t))
  .catch(() => {
    console.error('✗ Falta privado/calendario-fotos.json: ejecuta antes `npm run ordenar-fotos`.');
    process.exit(1);
  });
if (!calendario.origen) {
  console.error('✗ calendario-fotos.json es de una versión anterior: vuelve a ejecutar `npm run ordenar-fotos`.');
  process.exit(1);
}
const huellas: Record<string, { tamaño: number; pixeles: number }> = await readFile(
  join(privado, 'cache-fotos', 'huellas.json'),
  'utf8',
)
  .then((t) => JSON.parse(t))
  .catch(() => ({}));

// Fecha de cada foto (las copias de repetidas no están en el calendario: toman la de su principal).
const fecha = new Map<string, string>();
for (const [dia, fotos] of Object.entries(calendario.dias)) for (const f of fotos) fecha.set(f.ruta, `${dia} ${f.hora ?? ''}`);
for (const f of calendario.fueraDeRango) fecha.set(f.ruta, `${f.dia} ${f.hora ?? ''} (fuera de rango)`);
for (const r of calendario.repetidas) for (const c of r.copias) fecha.set(c, fecha.get(r.principal) ?? '');

const VIDEOS = /\.(mp4|mov|m4v|3gp|avi)$/i;

// ── Miniaturas ───────────────────────────────────────────────────────────────

const existe = (p: string) => access(p).then(() => true, () => false);
const nombreMiniatura = (ruta: string) => `${createHash('sha1').update(ruta).digest('hex').slice(0, 20)}.jpg`;

const todas = new Set<string>();
for (const r of calendario.repetidas) [r.principal, ...r.copias].forEach((x) => todas.add(x));
for (const r of calendario.rafagas) r.fotos.forEach((x) => todas.add(x));
for (const g of calendario.parecidas) g.forEach((x) => todas.add(x));

await mkdir(carpetaMiniaturas, { recursive: true });
let hechas = 0;
const sinMiniatura = new Set<string>();
for (const ruta of todas) {
  if (VIDEOS.test(ruta)) {
    sinMiniatura.add(ruta);
    continue;
  }
  const salida = join(carpetaMiniaturas, nombreMiniatura(ruta));
  if (await existe(salida)) continue;
  try {
    await sharp(join(calendario.origen, ruta))
      .rotate()
      .resize(240, 240, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 70 })
      .toFile(salida);
  } catch {
    sinMiniatura.add(ruta);
  }
  if (++hechas % 500 === 0) console.log(`  ${hechas} miniaturas...`);
}

// ── Página ───────────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const mb = (b: number) => `${(b / 1048576).toFixed(1)} MB`;

function tarjeta(ruta: string, papel: 'queda' | 'copia' | 'normal', grupo: string): string {
  const abs = join(calendario.origen, ruta);
  const h = huellas[ruta];
  const datos = [
    fecha.get(ruta)?.trim() || 'sin fecha',
    h?.pixeles ? `${Math.round(h.pixeles / 1e5) / 10} Mpx` : '',
    h ? mb(h.tamaño) : '',
  ].filter(Boolean);
  const imagen = sinMiniatura.has(ruta)
    ? `<div class="sin">${VIDEOS.test(ruta) ? 'vídeo' : 'sin miniatura'}</div>`
    : `<img loading="lazy" src="cache-fotos/miniaturas/${nombreMiniatura(ruta)}" alt="">`;
  const etiqueta = papel === 'queda' ? '<b class="queda">se queda</b>' : papel === 'copia' ? '<b class="copia">copia</b>' : '';
  return `<figure data-grupo="${grupo}" data-ruta="${esc(abs)}" data-bytes="${h?.tamaño ?? 0}">
<a href="${esc(pathToFileURL(abs).href)}" target="_blank" title="Abrir el original">${imagen}</a>
<figcaption>${etiqueta}<label><input type="checkbox"${papel === 'copia' ? ' checked' : ''}> borrar</label>
<span>${esc(datos.join(' · '))}</span><small title="${esc(abs)}">${esc(ruta)}</small></figcaption></figure>`;
}

const bloque = (titulo: string, cabecera: string, tarjetas: string[]) =>
  `<section><h3>${esc(titulo)}</h3>${cabecera}<div class="fila">${tarjetas.join('')}</div></section>`;

const secRepetidas = calendario.repetidas.map((r, n) =>
  bloque(
    `${r.motivo === 'idénticas' ? 'Idénticas' : 'Misma foto (otra copia)'} · ${r.copias.length + 1} ficheros`,
    '',
    [tarjeta(r.principal, 'queda', `r${n}`), ...r.copias.map((c) => tarjeta(c, 'copia', `r${n}`))],
  ),
);
const secRafagas = [...calendario.rafagas]
  .sort((a, b) => b.fotos.length - a.fotos.length)
  .map((r, n) =>
    bloque(`${r.dia} · ${r.desde}–${r.hasta} · ${r.fotos.length} fotos`, '', r.fotos.map((f) => tarjeta(f, 'normal', `f${n}`))),
  );
const secParecidas = [...calendario.parecidas]
  .sort((a, b) => b.length - a.length)
  .map((g, n) => bloque(`${g.length} fotos`, '', g.map((f) => tarjeta(f, 'normal', `p${n}`))));

const nCopias = calendario.repetidas.reduce((s, r) => s + r.copias.length, 0);

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Revisar fotos</title>
<style>
  body { font: 14px/1.4 system-ui, sans-serif; margin: 0 0 120px; color: #222; background: #f6f5f2; }
  header { padding: 16px 24px; background: #fff; border-bottom: 1px solid #ddd; }
  h1 { margin: 0 0 4px; font-size: 20px; } h2 { margin: 0; font-size: 17px; }
  details { margin: 12px 24px; background: #fff; border: 1px solid #ddd; border-radius: 8px; }
  summary { padding: 12px 16px; cursor: pointer; } summary p { margin: 4px 0 0; color: #555; font-weight: normal; }
  section { padding: 8px 16px; border-top: 1px solid #eee; }
  h3 { margin: 4px 0 8px; font-size: 14px; color: #444; }
  .fila { display: flex; flex-wrap: wrap; gap: 10px; }
  figure { margin: 0; width: 200px; background: #fafafa; border: 2px solid #e5e5e5; border-radius: 6px; overflow: hidden; }
  figure.marcada { border-color: #c0392b; background: #fdecea; } figure.marcada img { opacity: .55; }
  figure img, .sin { display: block; width: 200px; height: 150px; object-fit: cover; background: #ddd; }
  .sin { display: grid; place-items: center; color: #666; }
  figcaption { padding: 6px 8px; display: grid; gap: 2px; font-size: 12px; }
  figcaption small { color: #777; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .queda { color: #1e7d32; } .copia { color: #b3541e; }
  footer { position: fixed; bottom: 0; left: 0; right: 0; padding: 12px 24px; background: #fff; border-top: 1px solid #ccc; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  .aviso { color: #c0392b; font-weight: 600; }
  button { font: inherit; padding: 6px 12px; cursor: pointer; }
  #orden { display: none; position: fixed; inset: 10% 10% auto; height: 60%; background: #fff; border: 1px solid #999; border-radius: 8px; padding: 16px; box-shadow: 0 8px 40px #0004; }
  #orden textarea { width: 100%; height: calc(100% - 90px); font: 12px monospace; }
</style>
</head>
<body>
<header>
  <h1>Revisar fotos</h1>
  <div>${esc(calendario.origen)} · ${nCopias} copias repetidas, ${calendario.rafagas.length} ráfagas, ${calendario.parecidas.length} grupos de parecidas.
  Pulsa una miniatura para abrir el original. Las copias repetidas vienen marcadas para borrar; revisa y cambia lo que quieras.</div>
</header>
<details open><summary><h2>Repetidas (${calendario.repetidas.length} grupos)</h2>
<p>Se queda la de más resolución y mejor fecha; las demás son copias del mismo fichero o de la misma foto.</p></summary>
${secRepetidas.join('\n')}</details>
<details><summary><h2>Ráfagas (${calendario.rafagas.length})</h2>
<p>Fotos distintas hechas con pocos segundos de diferencia. Ninguna viene marcada: elige tú si sobra alguna.</p></summary>
${secRafagas.join('\n')}</details>
<details><summary><h2>Parecidas (${calendario.parecidas.length} grupos)</h2>
<p>Encuadre muy parecido en otro momento, o la misma imagen con algo añadido. Ninguna viene marcada.</p></summary>
${secParecidas.join('\n')}</details>
<footer>
  <span id="resumen"></span><span id="aviso" class="aviso"></span>
  <button id="generar">Generar orden para mandarlas a la papelera</button>
</footer>
<div id="orden">
  <b>Copia esto y pégalo en una ventana de PowerShell.</b> Manda los ficheros a la papelera de reciclaje (se pueden recuperar). Después vuelve a ejecutar <code>npm run ordenar-fotos</code> y <code>npm run revisar-fotos</code>.
  <textarea readonly></textarea>
  <button id="copiar">Copiar</button> <button id="descargar">Descargar .ps1</button> <button id="cerrar">Cerrar</button>
</div>
<script>
const CLAVE = 'revisar-fotos:' + ${JSON.stringify(calendario.origen)};
const guardado = JSON.parse(localStorage.getItem(CLAVE) || '{}');
const figuras = [...document.querySelectorAll('figure')];
for (const f of figuras) {
  const c = f.querySelector('input');
  if (f.dataset.ruta in guardado) c.checked = guardado[f.dataset.ruta];
  c.addEventListener('change', () => { guardado[f.dataset.ruta] = c.checked; localStorage.setItem(CLAVE, JSON.stringify(guardado)); actualizar(); });
}
function marcadas() {
  // Una misma foto puede salir en varios grupos (repetidas y ráfaga): cuenta si está marcada en alguno.
  const m = new Map();
  for (const f of figuras) if (f.querySelector('input').checked) m.set(f.dataset.ruta, Number(f.dataset.bytes));
  return m;
}
function actualizar() {
  const m = marcadas();
  for (const f of figuras) f.classList.toggle('marcada', m.has(f.dataset.ruta));
  const bytes = [...m.values()].reduce((a, b) => a + b, 0);
  document.getElementById('resumen').textContent = m.size + ' marcadas para borrar · ' + (bytes / 1048576).toFixed(0) + ' MB';
  // Grupos en los que se borraría todo: no quedaría ninguna copia.
  const grupos = {};
  for (const f of figuras) (grupos[f.dataset.grupo] ??= []).push(m.has(f.dataset.ruta));
  const vacios = Object.values(grupos).filter((g) => g.every(Boolean)).length;
  document.getElementById('aviso').textContent = vacios ? '⚠ En ' + vacios + ' grupo(s) has marcado todas las fotos: no quedaría ninguna.' : '';
}
function orden() {
  const rutas = [...marcadas().keys()].map((r) => "  '" + r.replaceAll("'", "''") + "'");
  return ['Add-Type -AssemblyName Microsoft.VisualBasic', '$ficheros = @(', ...rutas, ')',
    'foreach ($f in $ficheros) {',
    '  if (Test-Path -LiteralPath $f) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($f, "OnlyErrorDialogs", "SendToRecycleBin"); "A la papelera: $f" }',
    '}'].join('\\r\\n');
}
const panel = document.getElementById('orden');
document.getElementById('generar').onclick = () => { panel.querySelector('textarea').value = orden(); panel.style.display = 'block'; };
document.getElementById('cerrar').onclick = () => (panel.style.display = 'none');
document.getElementById('copiar').onclick = () => { const t = panel.querySelector('textarea'); t.select(); document.execCommand('copy'); };
document.getElementById('descargar').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\\ufeff' + orden()], { type: 'text/plain' }));
  a.download = 'mandar-a-la-papelera.ps1';
  a.click();
};
actualizar();
</script>
</body>
</html>
`;

await writeFile(destino, html);
console.log(`${todas.size} fotos en grupos · ${hechas} miniaturas nuevas · ${sinMiniatura.size} sin miniatura (vídeos)`);
console.log(`→ privado/revisar-fotos.html (ábrela con doble clic)`);
