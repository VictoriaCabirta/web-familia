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
import { join, relative } from 'node:path';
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

// Si alguna foto ya no está (se borró después de ordenar-fotos), los datos están desfasados.
// No se genera la página: con datos viejos podría proponer borrar la única copia que queda.
const origenRelativo = relative(raiz, calendario.origen).replaceAll('\\', '/');
let desaparecidas = 0;
for (const ruta of todas) if (!(await existe(join(calendario.origen, ruta)))) desaparecidas++;
if (desaparecidas > 0) {
  console.error(`✗ ${desaparecidas} fotos de calendario-fotos.json ya no existen: los datos son de antes de borrar.`);
  console.error(`  Ejecuta antes: npm run ordenar-fotos -- --origen "${origenRelativo}"`);
  process.exit(1);
}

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
  return `<figure data-grupo="${grupo}" data-ruta="${esc(abs)}" data-bytes="${h?.tamaño ?? 0}"${VIDEOS.test(ruta) ? ' data-video="1"' : ''}>
<a href="${esc(pathToFileURL(abs).href)}" target="_blank" title="Ver en grande">${imagen}</a>
<figcaption>${etiqueta}<div class="acciones"><label><input type="checkbox"${papel === 'copia' ? ' checked' : ''}> borrar</label><button type="button" class="guardar" title="Mantener esta foto y dejar de compararla con el resto del grupo">Guardar</button></div>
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
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; media-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Revisar fotos</title>
<style>
  body { font: 14px/1.4 system-ui, sans-serif; margin: 0 0 120px; color: #222; background: #f6f5f2; }
  header { padding: 16px 24px; background: #fff; border-bottom: 1px solid #ddd; }
  h1 { margin: 0 0 4px; font-size: 20px; } h2 { margin: 0; font-size: 17px; }
  details { margin: 16px 24px; }
  summary { padding: 12px 16px; cursor: pointer; background: #fff; border: 1px solid #ddd; border-radius: 10px; }
  details[open] summary { margin-bottom: 14px; }
  summary p { margin: 4px 0 0; color: #555; font-weight: normal; }
  /* Cada grupo es una tarjeta del ancho de sus fotos; las tarjetas se colocan una al lado de
     otra mientras quepan, para aprovechar todo el ancho de la pantalla. */
  .grupos { display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start; }
  section { flex: 0 1 auto; max-width: 100%; box-sizing: border-box; padding: 10px 12px 12px; background: #fff;
    border: 1px solid #e2e0da; border-radius: 10px; box-shadow: 0 1px 3px #0000000d; }
  h3 { margin: 0 0 8px; font-size: 13px; font-weight: 600; color: #555; }
  .fila { display: flex; flex-wrap: wrap; gap: 8px; }
  figure { margin: 0; width: 180px; background: #fafafa; border: 2px solid #ebe9e4; border-radius: 8px; overflow: hidden; }
  figure.marcada { border-color: #c0392b; background: #fdecea; } figure.marcada img { opacity: .5; }
  figure.guardada { border-color: #2e7d32; background: #edf7ee; }
  .acciones { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
  button.guardar { font-size: 12px; padding: 2px 8px; border: 1px solid #2e7d32; border-radius: 5px; background: #fff; color: #2e7d32; }
  button.guardar:hover { background: #edf7ee; }
  details.guardadas summary { background: #edf7ee; border-color: #a5d6a7; }
  .vacia { display: none !important; }
  figure img, .sin { display: block; width: 180px; height: 135px; object-fit: cover; background: #ddd; }
  .sin { display: grid; place-items: center; color: #666; }
  figcaption { padding: 6px 8px; display: grid; gap: 2px; font-size: 12px; }
  figcaption small { color: #777; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .queda { color: #1e7d32; } .copia { color: #b3541e; }
  footer { position: fixed; bottom: 0; left: 0; right: 0; padding: 12px 24px; background: #fff; border-top: 1px solid #ccc; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  .aviso { color: #c0392b; font-weight: 600; }
  button { font: inherit; padding: 6px 12px; cursor: pointer; }
  /* Visor a pantalla completa: flechas del teclado o botones para pasar de una foto a otra del grupo. */
  #visor { position: fixed; inset: 0; z-index: 10; background: #111e; display: none; flex-direction: column; color: #eee; }
  #visor.abierto { display: flex; }
  #v-medio { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 16px 72px 0; }
  #v-medio img, #v-medio video { max-width: 100%; max-height: 100%; object-fit: contain; box-shadow: 0 4px 30px #0008; }
  #v-medio .aviso-video { color: #ccc; }
  .v-flecha { position: absolute; top: 50%; transform: translateY(-50%); width: 52px; height: 52px; border-radius: 50%; border: 0; background: #fff2; color: #fff; font-size: 30px; line-height: 1; }
  .v-flecha:hover { background: #fff4; } .v-flecha:disabled { opacity: .2; cursor: default; }
  #v-ant { left: 12px; } #v-sig { right: 12px; }
  #v-cerrar { position: absolute; top: 10px; right: 14px; border: 0; background: none; color: #fff; font-size: 30px; }
  #v-pie { display: flex; gap: 18px; align-items: center; justify-content: center; flex-wrap: wrap; padding: 12px 16px 16px; font-size: 14px; }
  #v-pie a { color: #9cf; } #v-pie .marcado { color: #ff8a80; font-weight: 600; }
  #v-pie kbd { border: 1px solid #666; border-radius: 4px; padding: 0 5px; font-size: 12px; }
  #orden { display: none; position: fixed; top: 15%; left: 50%; transform: translateX(-50%); width: min(760px, 90vw); background: #fff; border: 1px solid #999; border-radius: 10px; padding: 20px; box-shadow: 0 8px 40px #0004; }
  #orden ol { padding-left: 20px; } #orden li { margin: 8px 0; }
  #orden code { display: block; margin-top: 6px; padding: 8px; background: #f3f3f3; border-radius: 6px; font: 12px monospace; word-break: break-all; user-select: all; }
</style>
</head>
<body>
<header>
  <h1>Revisar fotos</h1>
  <div>${esc(calendario.origen)} · ${nCopias} copias repetidas, ${calendario.rafagas.length} ráfagas, ${calendario.parecidas.length} grupos de parecidas.
  Pulsa una miniatura para abrir el original. Las copias repetidas vienen marcadas para borrar; revisa y cambia lo que quieras.</div>
</header>
<details open data-nombre="Repetidas"><summary><h2>Repetidas (${calendario.repetidas.length} grupos)</h2>
<p>Se queda la de más resolución y mejor fecha; las demás son copias del mismo fichero o de la misma foto.</p></summary>
<div class="grupos">${secRepetidas.join('\n')}</div></details>
<details data-nombre="Ráfagas"><summary><h2>Ráfagas (${calendario.rafagas.length})</h2>
<p>Fotos distintas hechas con pocos segundos de diferencia. Ninguna viene marcada: elige tú si sobra alguna.</p></summary>
<div class="grupos">${secRafagas.join('\n')}</div></details>
<details data-nombre="Parecidas"><summary><h2>Parecidas (${calendario.parecidas.length} grupos)</h2>
<p>Encuadre muy parecido en otro momento, o la misma imagen con algo añadido. Ninguna viene marcada.</p></summary>
<div class="grupos">${secParecidas.join('\n')}</div></details>
<footer>
  <span id="resumen"></span><span id="aviso" class="aviso"></span>
  <button id="generar">Mandar las marcadas a la papelera…</button>
</footer>
<div id="orden">
  <b>Mandar <span id="cuantas"></span> ficheros a la papelera de reciclaje</b> (se pueden recuperar desde la papelera).
  <ol>
    <li><button id="descargar">Descargar la orden</button> <span id="nombre"></span></li>
    <li>Abre PowerShell y ejecuta esta línea <button id="copiar">Copiar</button>
      <code id="comando"></code>
      La línea busca sola tu carpeta de Descargas; si el navegador guarda en otra, cambia la ruta.</li>
    <li>Después, en la carpeta del proyecto, ejecuta estas dos órdenes y recarga esta página:
      <code>npm run ordenar-fotos -- --origen "${esc(origenRelativo)}"</code>
      <code>npm run revisar-fotos</code></li>
  </ol>
  <button id="cerrar">Cerrar</button>
</div>
<div id="visor" role="dialog" aria-label="Foto en grande">
  <button id="v-cerrar" title="Cerrar (Esc)">×</button>
  <button id="v-ant" class="v-flecha" title="Anterior (←)">‹</button>
  <div id="v-medio"></div>
  <button id="v-sig" class="v-flecha" title="Siguiente (→)">›</button>
  <div id="v-pie">
    <span id="v-pos"></span><span id="v-datos"></span>
    <label><input type="checkbox" id="v-borrar"> <span id="v-borrar-texto">borrar</span></label>
    <button id="v-guardar" type="button">Guardar</button>
    <a id="v-abrir" target="_blank">Abrir el original</a>
    <span><kbd>←</kbd> <kbd>→</kbd> pasar · <kbd>B</kbd> marcar · <kbd>G</kbd> guardar · <kbd>Esc</kbd> cerrar</span>
  </div>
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
// ── Guardar: fotos que se mantienen y dejan de compararse con su grupo ──
// Van a «<sección> guardadas», no se pueden marcar para borrar y se recuerdan en el navegador.
// Se guarda la foto (el fichero): si sale en varias secciones, se guarda en todas.
const CLAVE_GUARDADAS = CLAVE + ':guardadas';
const guardadas = new Set(JSON.parse(localStorage.getItem(CLAVE_GUARDADAS) || '[]'));
const destinos = new Map();
for (const d of document.querySelectorAll('details[data-nombre]')) {
  const g = document.createElement('details');
  g.className = 'guardadas';
  g.open = true;
  g.dataset.nombre = d.dataset.nombre + ' guardadas';
  g.innerHTML = '<summary><h2></h2><p>Fotos que has decidido mantener: ya no se comparan con el resto de su grupo y no se pueden marcar para borrar. «Devolver al grupo» las vuelve a su sitio.</p></summary><div class="grupos"></div>';
  d.after(g);
  destinos.set(d, g);
}
figuras.forEach((f, i) => { f._fila = f.parentElement; f._orden = i; });
function insertarEnOrden(fila, f) {
  const siguiente = [...fila.children].find((x) => x._orden > f._orden);
  fila.insertBefore(f, siguiente || null);
}
function ponerGuardada(f, si) {
  const casilla = f.querySelector('input');
  if (si) {
    const destino = destinos.get(f._fila.closest('details'));
    let tarjeta = [...destino.querySelectorAll('section')].find((t) => t.dataset.grupo === f.dataset.grupo);
    if (!tarjeta) {
      tarjeta = document.createElement('section');
      tarjeta.dataset.grupo = f.dataset.grupo;
      tarjeta.innerHTML = '<h3></h3><div class="fila"></div>';
      tarjeta.querySelector('h3').textContent = f._fila.closest('section').querySelector('h3').textContent;
      destino.querySelector('.grupos').append(tarjeta);
    }
    insertarEnOrden(tarjeta.querySelector('.fila'), f);
    casilla.checked = false;
  } else {
    insertarEnOrden(f._fila, f);
  }
  casilla.disabled = si;
  f.classList.toggle('guardada', si);
  f.querySelector('button.guardar').textContent = si ? 'Devolver al grupo' : 'Guardar';
}
function guardar(ruta, si) {
  for (const f of figuras) if (f.dataset.ruta === ruta) ponerGuardada(f, si);
  if (si) {
    guardadas.add(ruta);
    guardado[ruta] = false;
  } else guardadas.delete(ruta);
  localStorage.setItem(CLAVE_GUARDADAS, JSON.stringify([...guardadas]));
  localStorage.setItem(CLAVE, JSON.stringify(guardado));
  refrescar();
}
function refrescar() {
  // Los grupos que se quedan sin fotos desaparecen; las secciones de guardadas, si están vacías, también.
  for (const t of document.querySelectorAll('details section')) t.classList.toggle('vacia', !t.querySelector('figure'));
  for (const g of destinos.values()) {
    const n = g.querySelectorAll('figure').length;
    g.classList.toggle('vacia', n === 0);
    g.querySelector('h2').textContent = g.dataset.nombre + ' (' + n + ')';
  }
  actualizar();
}
for (const f of figuras) {
  f.querySelector('button.guardar').addEventListener('click', () => guardar(f.dataset.ruta, !f.classList.contains('guardada')));
}
for (const ruta of guardadas) for (const f of figuras) if (f.dataset.ruta === ruta) ponerGuardada(f, true);

function marcadas() {
  // Una misma foto puede salir en varios grupos (repetidas y ráfaga): cuenta si está marcada en alguno.
  // Las guardadas nunca: se ha decidido mantenerlas.
  const m = new Map();
  for (const f of figuras) {
    if (f.querySelector('input').checked && !guardadas.has(f.dataset.ruta)) m.set(f.dataset.ruta, Number(f.dataset.bytes));
  }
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
  return ['Add-Type -AssemblyName Microsoft.VisualBasic', '$ficheros = @(', ...rutas, ')', '$n = 0',
    'foreach ($f in $ficheros) {',
    '  if (Test-Path -LiteralPath $f) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($f, "OnlyErrorDialogs", "SendToRecycleBin"); $n++; "A la papelera: $f" }',
    '}',
    '"Listo: $n de " + $ficheros.Count + " ficheros enviados a la papelera."'].join('\\r\\n');
}
const panel = document.getElementById('orden');
let nombre = '';
// ── Visor ──
const visor = document.getElementById('visor');
let grupoVisor = [], posVisor = 0;
function mostrar() {
  const f = grupoVisor[posVisor];
  const url = f.querySelector('a').href;
  const medio = document.getElementById('v-medio');
  medio.replaceChildren();
  if (f.dataset.video) {
    const v = document.createElement('video');
    v.src = url; v.controls = true; v.autoplay = true;
    v.onerror = () => { medio.innerHTML = '<p class="aviso-video">El navegador no puede reproducir este vídeo. Usa «Abrir el original».</p>'; };
    medio.append(v);
  } else {
    const img = document.createElement('img');
    img.src = url; img.alt = '';
    medio.append(img);
    // Precarga la siguiente para que pasar sea instantáneo.
    const sig = grupoVisor[posVisor + 1];
    if (sig && !sig.dataset.video) new Image().src = sig.querySelector('a').href;
  }
  const etiqueta = f.querySelector('figcaption b');
  document.getElementById('v-pos').textContent = (posVisor + 1) + ' de ' + grupoVisor.length + (etiqueta ? ' · ' + etiqueta.textContent : '');
  document.getElementById('v-datos').textContent = f.querySelector('figcaption span').textContent;
  document.getElementById('v-abrir').href = url;
  const marcada = f.querySelector('input').checked;
  const esGuardada = f.classList.contains('guardada');
  document.getElementById('v-borrar').checked = marcada;
  document.getElementById('v-borrar').disabled = esGuardada;
  document.getElementById('v-guardar').textContent = esGuardada ? 'Devolver al grupo' : 'Guardar';
  document.getElementById('v-borrar-texto').className = marcada ? 'marcado' : '';
  document.getElementById('v-ant').disabled = posVisor === 0;
  document.getElementById('v-sig').disabled = posVisor === grupoVisor.length - 1;
}
function abrirVisor(figura) {
  grupoVisor = [...figura.parentElement.querySelectorAll('figure')];
  posVisor = grupoVisor.indexOf(figura);
  visor.classList.add('abierto');
  document.body.style.overflow = 'hidden';
  mostrar();
}
function cerrarVisor() {
  visor.classList.remove('abierto');
  document.body.style.overflow = '';
  document.getElementById('v-medio').replaceChildren(); // para el vídeo si se estaba reproduciendo
  grupoVisor[posVisor]?.scrollIntoView({ block: 'nearest' });
}
function mover(d) {
  const nueva = posVisor + d;
  if (nueva < 0 || nueva >= grupoVisor.length) return;
  posVisor = nueva;
  mostrar();
}
function guardarEnVisor() {
  // La foto sale de esta tarjeta (va a guardadas o vuelve a su grupo): se pasa a la siguiente.
  const f = grupoVisor[posVisor];
  guardar(f.dataset.ruta, !f.classList.contains('guardada'));
  grupoVisor.splice(posVisor, 1);
  if (!grupoVisor.length) return cerrarVisor();
  posVisor = Math.min(posVisor, grupoVisor.length - 1);
  mostrar();
}
function alternarMarca() {
  if (grupoVisor[posVisor].classList.contains('guardada')) return;
  const input = grupoVisor[posVisor].querySelector('input');
  input.checked = !input.checked;
  input.dispatchEvent(new Event('change'));
  mostrar();
}
for (const f of figuras) {
  f.querySelector('a').addEventListener('click', (e) => { e.preventDefault(); abrirVisor(f); });
}
document.getElementById('v-ant').onclick = () => mover(-1);
document.getElementById('v-sig').onclick = () => mover(1);
document.getElementById('v-cerrar').onclick = cerrarVisor;
document.getElementById('v-borrar').onchange = alternarMarca;
document.getElementById('v-guardar').onclick = guardarEnVisor;
visor.addEventListener('click', (e) => { if (e.target === visor || e.target.id === 'v-medio') cerrarVisor(); });
document.addEventListener('keydown', (e) => {
  if (!visor.classList.contains('abierto')) return;
  if (e.key === 'ArrowLeft') mover(-1);
  else if (e.key === 'ArrowRight') mover(1);
  else if (e.key === 'Escape') cerrarVisor();
  else if (e.key === 'b' || e.key === 'B') alternarMarca();
  else if (e.key === 'g' || e.key === 'G') guardarEnVisor();
  else return;
  e.preventDefault();
});

document.getElementById('generar').onclick = () => {
  // Nombre con fecha y hora: así el navegador no lo renombra a «(1)» y la línea de abajo siempre acierta.
  const t = new Date(), d = (n) => String(n).padStart(2, '0');
  nombre = 'mandar-a-la-papelera-' + t.getFullYear() + d(t.getMonth() + 1) + d(t.getDate()) + '-' + d(t.getHours()) + d(t.getMinutes()) + d(t.getSeconds()) + '.ps1';
  document.getElementById('cuantas').textContent = marcadas().size;
  document.getElementById('nombre').textContent = nombre;
  document.getElementById('comando').textContent =
    // Windows sabe dónde está la carpeta de Descargas (puede estar en otra unidad, como E:).
    'powershell -NoProfile -ExecutionPolicy Bypass -File "$((New-Object -ComObject Shell.Application).NameSpace(' + "'shell:Downloads'" + ').Self.Path)\\\\' + nombre + '"';
  panel.style.display = 'block';
};
document.getElementById('cerrar').onclick = () => (panel.style.display = 'none');
document.getElementById('copiar').onclick = () => navigator.clipboard.writeText(document.getElementById('comando').textContent)
  .catch(() => { getSelection().selectAllChildren(document.getElementById('comando')); document.execCommand('copy'); });
document.getElementById('descargar').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\\ufeff' + orden()], { type: 'text/plain' }));
  a.download = nombre;
  a.click();
};
refrescar();
</script>
</body>
</html>
`;

await writeFile(destino, html);
console.log(`${todas.size} fotos en grupos · ${hechas} miniaturas nuevas · ${sinMiniatura.size} sin miniatura (vídeos)`);
console.log(`→ privado/revisar-fotos.html (ábrela con doble clic)`);
