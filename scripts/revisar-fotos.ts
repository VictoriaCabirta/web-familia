// Genera privado/revisar-fotos.html para revisar a mano lo que encontró ordenar-fotos:
// repetidas, ráfagas y parecidas, con miniaturas y un enlace a cada original.
// Desde la página se marcan las fotos que sobran y se genera una orden de PowerShell
// que las manda a la papelera de reciclaje (se pueden recuperar).
// También se les ponen etiquetas y se meten en grupos, los mismos que en el calendario y el álbum
// (scripts/etiquetas-pagina.js).
//
// Todo es local: la página no carga nada de internet (lo impide su política de seguridad)
// y las miniaturas se guardan en privado/cache-fotos/miniaturas/.
//
//   npm run ordenar-fotos -- --origen "privado/fotos/Fotos y videos"
//   npm run revisar-fotos
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existe, hacerMiniaturas, nombreMiniatura, VIDEOS } from './miniaturas-fotos.ts';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');
const carpetaMiniaturas = join(privado, 'cache-fotos', 'miniaturas');
const destino = join(privado, 'revisar-fotos.html');
// Etiquetas y grupos: el mismo código en el calendario, revisar-fotos y el álbum.
const moduloEtiquetas = await readFile(new URL('./etiquetas-pagina.js', import.meta.url), 'utf8');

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
// Decisiones ya guardadas con `npm run guardar-decisiones` (separar fotos de un grupo, unir grupos).
interface DecisionGuardada {
  id: string;
  tipo: 'unir' | 'separar';
  seccion: 'rafagas' | 'parecidas' | 'ia';
  foto?: string;
  fotos: string[];
  fecha?: string;
}
const ficheroDecisiones: { decisiones?: DecisionGuardada[]; guardadas?: string[] } | null = await readFile(join(privado, 'decisiones-grupos.json'), 'utf8')
  .then((t) => JSON.parse(t))
  .then((d) => (d.origen === calendario.origen ? d : null), () => null);
const decisionesGuardadas: DecisionGuardada[] = ficheroDecisiones?.decisiones ?? [];
// Fotos «Guardadas» que ya se exportaron (npm run guardar-decisiones): ya están revisadas y no
// vuelven a salir en sus grupos. Se ven al final de la página, por si se quiere volver a revisarlas.
const yaGuardadas = new Set<string>(Array.isArray(ficheroDecisiones?.guardadas) ? ficheroDecisiones.guardadas : []);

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

// Grupos de la IA local (npm run analizar-fotos), si se ha ejecutado. Esta página no usa IA:
// solo enseña lo que dejó ese comando. Las fotos que ya no existen se quitan.
const gruposIa: string[][] = await readFile(join(privado, 'grupos-fotos.json'), 'utf8')
  .then((t) => JSON.parse(t))
  .then((d) => (d.origen === calendario.origen ? (d.parecidas as { ruta: string }[][]).map((g) => g.map((f) => f.ruta)) : []), () => []);
for (const g of gruposIa) for (let i = g.length - 1; i >= 0; i--) if (!(await existe(join(calendario.origen, g[i])))) g.splice(i, 1);
const gruposIaVivos = gruposIa.filter((g) => g.length > 1);

// ── Miniaturas ───────────────────────────────────────────────────────────────

const todas = new Set<string>();
for (const r of calendario.repetidas) [r.principal, ...r.copias].forEach((x) => todas.add(x));
for (const r of calendario.rafagas) r.fotos.forEach((x) => todas.add(x));
for (const g of calendario.parecidas) g.forEach((x) => todas.add(x));
const conIa = new Set(todas);
for (const g of gruposIaVivos) g.forEach((x) => conIa.add(x));
const guardadasVivas: string[] = [];
for (const r of yaGuardadas) if (await existe(join(calendario.origen, r))) guardadasVivas.push(r);
guardadasVivas.forEach((x) => conIa.add(x));

// Si alguna foto ya no está (se borró después de ordenar-fotos), los datos están desfasados.
// No se genera la página: con datos viejos podría proponer borrar la única copia que queda.
let desaparecidas = 0;
for (const ruta of todas) if (!yaGuardadas.has(ruta) && !(await existe(join(calendario.origen, ruta)))) desaparecidas++;
if (desaparecidas > 0) {
  console.error(`✗ ${desaparecidas} fotos de calendario-fotos.json ya no existen: los datos son de antes de borrar.`);
  console.error('  Ejecuta: npm run actualizar-fotos (vuelve a ordenar las fotos y rehace las páginas)');
  process.exit(1);
}

const { hechas, sinMiniatura } = await hacerMiniaturas(calendario.origen, carpetaMiniaturas, conIa);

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
<figcaption>${etiqueta}<div class="acciones"><label><input type="checkbox" class="borrar"${papel === 'copia' ? ' checked' : ''}> borrar</label><button type="button" class="guardar" title="Mantener esta foto y dejar de compararla con el resto del grupo">Guardar</button></div>
<span>${esc(datos.join(' · '))}</span><small title="${esc(abs)}">${esc(ruta)}</small></figcaption></figure>`;
}

const bloque = (titulo: string, cabecera: string, tarjetas: string[], seccion = '', grupo = '') =>
  `<section${seccion ? ` data-seccion="${seccion}" data-grupo="${grupo}"` : ''}><h3>${esc(titulo)}</h3>${cabecera}<div class="fila">${tarjetas.join('')}</div></section>`;

// Sin las guardadas ya exportadas; un grupo que se queda con menos de dos fotos no sale.
// En ráfagas, parecidas e IA, una guardada que ahora es copia repetida cuenta como su principal (es
// la misma foto, y las copias no están en esos grupos). En repetidas, solo la propia foto.
const guardadasEnGrupos = new Set(yaGuardadas);
for (const r of calendario.repetidas) if (r.copias.some((c) => yaGuardadas.has(c))) guardadasEnGrupos.add(r.principal);
const quedan = (rutas: string[]) => rutas.filter((r) => !guardadasEnGrupos.has(r));
const repetidas = calendario.repetidas
  .map((r) => ({ ...r, principal: yaGuardadas.has(r.principal) ? null : r.principal, copias: r.copias.filter((c) => !yaGuardadas.has(c)) }))
  .filter((r) => (r.principal ? 1 : 0) + r.copias.length > 1);
const rafagas = calendario.rafagas.map((r) => ({ ...r, fotos: quedan(r.fotos) })).filter((r) => r.fotos.length > 1);
const parecidas = calendario.parecidas.map(quedan).filter((g) => g.length > 1);
const gruposIaRevisar = gruposIaVivos.map(quedan).filter((g) => g.length > 1);

const secRepetidas = repetidas.map((r, n) =>
  bloque(
    `${r.motivo === 'idénticas' ? 'Idénticas' : 'Misma foto (otra copia)'} · ${r.copias.length + (r.principal ? 1 : 0)} ficheros`,
    '',
    [...(r.principal ? [tarjeta(r.principal, 'queda', `r${n}`)] : []), ...r.copias.map((c) => tarjeta(c, 'copia', `r${n}`))],
  ),
);
const secRafagas = [...rafagas]
  .sort((a, b) => b.fotos.length - a.fotos.length)
  .map((r, n) =>
    bloque(`${r.dia} · ${r.desde}–${r.hasta} · ${r.fotos.length} fotos`, '', r.fotos.map((f) => tarjeta(f, 'normal', `f${n}`)), 'rafagas', `f${n}`),
  );
const secParecidas = [...parecidas]
  .sort((a, b) => b.length - a.length)
  .map((g, n) => bloque(`${g.length} fotos`, '', g.map((f) => tarjeta(f, 'normal', `p${n}`)), 'parecidas', `p${n}`));

const secIa = [...gruposIaRevisar]
  .sort((a, b) => b.length - a.length)
  .map((g, n) => bloque(`${g.length} fotos`, '', g.map((f) => tarjeta(f, 'normal', `i${n}`)), 'ia', `i${n}`));

// Las guardadas ya exportadas, para la lista del final: [ruta completa, miniatura o ''].
const listaGuardadas = guardadasVivas
  .sort((a, b) => (fecha.get(a) ?? '').localeCompare(fecha.get(b) ?? '') || a.localeCompare(b))
  .map((r) => [join(calendario.origen, r), sinMiniatura.has(r) ? '' : nombreMiniatura(r), fecha.get(r)?.trim() || 'sin fecha']);

const nCopias = repetidas.reduce((s, r) => s + r.copias.length, 0);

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
  figure { position: relative; margin: 0; width: 180px; background: #fafafa; border: 2px solid #ebe9e4; border-radius: 8px; overflow: hidden; }
  figure.marcada { border-color: #c0392b; background: #fdecea; } figure.marcada img { opacity: .5; }
  figure.guardada { border-color: #2e7d32; background: #edf7ee; }
  /* Selección de varias fotos */
  figure.sel { outline: 3px solid #2f5d8a; outline-offset: -1px; }
  .casilla { position: absolute; top: 5px; left: 5px; background: #fffd; border-radius: 4px; padding: 1px 3px; line-height: 1; cursor: pointer; }
  .casilla input { margin: 0; width: 16px; height: 16px; cursor: pointer; }
  section .sel-todas { font-size: 12px; padding: 1px 7px; border: 1px solid #2f5d8a; border-radius: 5px; background: #fff; color: #2f5d8a; }
  #pie-sel { flex-basis: 100%; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding-bottom: 8px; border-bottom: 1px solid #e2e0da; }
  #pie-sel button { padding: 4px 10px; }
  #nota { position: fixed; left: 50%; bottom: 120px; transform: translateX(-50%); z-index: 9; max-width: min(700px, 90vw); padding: 10px 16px; background: #333; color: #fff; border-radius: 8px; box-shadow: 0 4px 20px #0005; }
  .acciones { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
  button.guardar { font-size: 12px; padding: 2px 8px; border: 1px solid #2e7d32; border-radius: 5px; background: #fff; color: #2e7d32; }
  button.guardar:hover { background: #edf7ee; }
  details.guardadas summary { background: #edf7ee; border-color: #a5d6a7; }
  .vacia { display: none !important; }
  figure img, .sin { display: block; width: 180px; height: 135px; object-fit: cover; background: #ddd; }
  .sin { display: grid; place-items: center; color: #666; }
  figcaption { padding: 6px 8px; display: grid; gap: 2px; font-size: 12px; }
  figcaption small { color: #777; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .queda { color: #1e7d32; } .copia { color: #b3541e; } .fav { color: #b08900; }
  figure.favorita { border-color: #e0b400; }
  /* Separar y unir */
  .decidir { display: flex; gap: 4px; margin-top: 2px; }
  .decidir button, section .unir, section .unir-aqui, .pendiente button, #decisiones-guardadas button { font-size: 12px; padding: 1px 7px; border: 1px solid #8a7fb8; border-radius: 5px; background: #fff; color: #4b3f8a; }
  figure.separada { border-color: #8a7fb8; border-style: dashed; } figure.separada img { opacity: .45; }
  section .unir-aqui { display: none; background: #4b3f8a; color: #fff; }
  body.uniendo section[data-seccion].destino .unir-aqui { display: inline-block; }
  body.uniendo section[data-seccion].origen-union { outline: 3px solid #4b3f8a; }
  .pendiente { margin: 4px 0 6px; padding: 3px 8px; background: #efecf8; border-radius: 6px; font-size: 12px; color: #4b3f8a; }
  #banda-union { position: fixed; top: 0; left: 0; right: 0; z-index: 6; padding: 10px 24px; background: #4b3f8a; color: #fff; display: none; }
  body.uniendo #banda-union { display: block; }
  #decisiones-guardadas li { margin: 4px 0; } #decisiones-guardadas small { color: #777; }
  #guardadas-fuera .lista { display: flex; flex-wrap: wrap; gap: 8px; }
  #guardadas-fuera .item { width: 150px; background: #fff; border: 2px solid #a5d6a7; border-radius: 8px; overflow: hidden; font-size: 12px; }
  #guardadas-fuera .item.volver { border-color: #d39e00; border-style: dashed; }
  #guardadas-fuera .item img, #guardadas-fuera .item .sin { display: block; width: 150px; height: 110px; object-fit: cover; background: #ddd; }
  #guardadas-fuera .item div { padding: 4px 6px; display: grid; gap: 3px; }
  #guardadas-fuera .item button { font-size: 12px; padding: 1px 6px; }
  #orden-decisiones { display: none; position: fixed; top: 15%; left: 50%; transform: translateX(-50%); width: min(760px, 90vw); background: #fff; border: 1px solid #999; border-radius: 10px; padding: 20px; box-shadow: 0 8px 40px #0004; z-index: 8; }
  #orden-decisiones code { display: block; margin-top: 6px; padding: 8px; background: #f3f3f3; border-radius: 6px; font: 12px monospace; word-break: break-all; user-select: all; }
  footer { position: fixed; bottom: 0; left: 0; right: 0; padding: 12px 24px; background: #fff; border-top: 1px solid #ccc; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  .aviso { color: #c0392b; font-weight: 600; }
  button { font: inherit; padding: 6px 12px; cursor: pointer; }
  /* Visor a pantalla completa: flechas del teclado o botones para pasar de una foto a otra del grupo. */
  #visor { position: fixed; inset: 0; z-index: 10; background: #111e; display: none; flex-direction: column; color: #eee; }
  #visor.abierto { display: flex; }
  #v-medio { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 16px 72px 0; }
  #v-medio img, #v-medio video { max-width: 100%; max-height: 100%; object-fit: contain; box-shadow: 0 4px 30px #0008; }
  #v-medio .aviso-video { color: #ccc; }
  #v-medio img, #v-medio video { transition: transform .2s; }
  #v-izq, #v-der { font: 16px/1 system-ui; padding: 4px 10px; }
  .v-flecha { position: absolute; top: 50%; transform: translateY(-50%); width: 52px; height: 52px; border-radius: 50%; border: 0; background: #fff2; color: #fff; font-size: 30px; line-height: 1; }
  .v-flecha:hover { background: #fff4; } .v-flecha:disabled { opacity: .2; cursor: default; }
  #v-ant { left: 12px; } #v-sig { right: 12px; }
  #v-cerrar { position: absolute; top: 10px; right: 14px; border: 0; background: none; color: #fff; font-size: 30px; }
  #v-pie { display: flex; gap: 18px; align-items: center; justify-content: center; flex-wrap: wrap; padding: 12px 16px 16px; font-size: 14px; }
  #v-pie a { color: #9cf; } #v-pie .marcado { color: #ff8a80; font-weight: 600; }
  #v-etiquetas .et-chips-foto { display: inline-flex; margin: 0; }
  #v-pie kbd { border: 1px solid #666; border-radius: 4px; padding: 0 5px; font-size: 12px; }
  #orden { display: none; position: fixed; top: 15%; left: 50%; transform: translateX(-50%); width: min(760px, 90vw); background: #fff; border: 1px solid #999; border-radius: 10px; padding: 20px; box-shadow: 0 8px 40px #0004; }
  #orden ol { padding-left: 20px; } #orden li { margin: 8px 0; }
  #orden code { display: block; margin-top: 6px; padding: 8px; background: #f3f3f3; border-radius: 6px; font: 12px monospace; word-break: break-all; user-select: all; }
</style>
</head>
<body>
<header>
  <h1>Revisar fotos</h1>
  <div>${esc(calendario.origen)} · ${nCopias} copias repetidas, ${rafagas.length} ráfagas, ${parecidas.length} grupos de parecidas${guardadasVivas.length ? ` · ${guardadasVivas.length} fotos guardadas ya no salen (lista al final)` : ''}.
  Pulsa una miniatura para abrir el original. Las copias repetidas vienen marcadas para borrar; revisa y cambia lo que quieras.</div>
</header>
<details open data-nombre="Repetidas"><summary><h2>Repetidas (${repetidas.length} grupos)</h2>
<p>Se queda la de más resolución y mejor fecha; las demás son copias del mismo fichero o de la misma foto.</p></summary>
<div class="grupos">${secRepetidas.join('\n')}</div></details>
<details data-nombre="Ráfagas"><summary><h2>Ráfagas (${rafagas.length})</h2>
<p>Fotos distintas hechas con pocos segundos de diferencia. Ninguna viene marcada: elige tú si sobra alguna.</p></summary>
<div class="grupos">${secRafagas.join('\n')}</div></details>
<details data-nombre="Parecidas"><summary><h2>Parecidas (${parecidas.length} grupos)</h2>
<p>Encuadre muy parecido en otro momento, o la misma imagen con algo añadido. Ninguna viene marcada.</p></summary>
<div class="grupos">${secParecidas.join('\n')}</div></details>
${gruposIaRevisar.length ? `<details data-nombre="Parecidas (IA)"><summary><h2>Parecidas (IA) (${gruposIaRevisar.length} grupos)</h2>
<p>Grupos que hizo la IA local (npm run analizar-fotos) por lo que sale en las fotos, ajustada con tus decisiones. Corrígelos igual: cada «No es del grupo» o «Unir con…» le enseña.</p></summary>
<div class="grupos">${secIa.join('\n')}</div></details>` : ''}
<details id="decisiones-guardadas"${decisionesGuardadas.length ? '' : ' hidden'}><summary><h2>Decisiones guardadas (${decisionesGuardadas.length})</h2>
<p>Separaciones y uniones que ya se aplican al ordenar. «Olvidar» la deshace la próxima vez que guardes las decisiones.</p></summary>
<ul id="lista-decisiones"></ul></details>
<details id="guardadas-fuera"${listaGuardadas.length ? '' : ' hidden'}><summary><h2>Guardadas que ya no salen (${listaGuardadas.length})</h2>
<p>Fotos que guardaste y exportaste: ya están revisadas y no salen en sus grupos. «Volver a revisar» las devuelve la próxima vez que exportes.</p></summary>
<div class="lista" id="lista-guardadas"></div></details>
<div id="banda-union">Elige el grupo con el que unirlo: pulsa «Unir aquí» en otro grupo de la misma sección. <button id="cancelar-union">Cancelar (Esc)</button></div>
<div id="nota" hidden></div>
<footer>
  <div id="pie-sel" hidden>
    <b id="n-sel"></b>
    <button type="button" data-accion="borrar" title="Marcar para borrar (las guardadas y las favoritas no)">Marcar para borrar</button>
    <button type="button" data-accion="noborrar">Desmarcar</button>
    <button type="button" data-accion="guardar" title="Mantenerlas y dejar de compararlas con su grupo">Guardar</button>
    <button type="button" data-accion="devolver">Devolver al grupo</button>
    <button type="button" data-accion="separar" title="Ráfagas y parecidas: las seleccionadas salen de su grupo al volver a ordenar">✂ No son de su grupo</button>
    <button type="button" data-accion="unir" title="Ráfagas y parecidas: une los grupos de las seleccionadas (de la misma sección)">🔗 Unir sus grupos</button>
    <button type="button" data-accion="etiquetas" title="Ponerles o quitarles etiquetas, y meterlas en grupos (los mismos que en el calendario)">🏷 Etiquetas y grupos…</button>
    <button type="button" data-accion="limpiar" title="Quitar la selección (Esc)">Quitar la selección</button>
  </div>
  <span id="resumen"></span><span id="aviso" class="aviso"></span>
  <button id="generar">Mandar las marcadas a la papelera…</button>
  <span id="resumen-decisiones"></span>
  <button id="guardar-decisiones" title="Las decisiones de separar y unir, y las fotos guardadas (que dejarán de salir aquí)">Exportar decisiones y guardadas…</button>
</footer>
<div id="orden-decisiones">
  <b>Exportar <span id="n-decisiones"></span></b>. Así, al volver a ordenar, los grupos salen como has decidido, y las fotos guardadas ya no salen en esta página (quedan en la lista del final).
  <ol>
    <li><button id="descargar-decisiones">Descargar</button> <span id="nombre-decisiones"></span></li>
    <li>En PowerShell, en la carpeta del proyecto, ejecuta estas dos órdenes <button id="copiar-decisiones">Copiar las dos</button>
      <code id="comando-decisiones"></code>
      <code>npm run actualizar-fotos</code>
      y recarga esta página con F5.</li>
  </ol>
  <button id="cerrar-decisiones">Cerrar</button>
</div>
<div id="orden">
  <b>Mandar <span id="cuantas"></span> ficheros a la papelera de reciclaje</b> (se pueden recuperar desde la papelera).
  <ol>
    <li><button id="descargar">Descargar la orden</button> <span id="nombre"></span></li>
    <li>Abre PowerShell y ejecuta esta línea <button id="copiar">Copiar</button>
      <code id="comando"></code>
      La línea busca sola tu carpeta de Descargas; si el navegador guarda en otra, cambia la ruta.</li>
    <li>Después, en la carpeta del proyecto, ejecuta esta orden (vuelve a ordenar las fotos y rehace esta página y la del calendario) y recarga la página con F5:
      <code>npm run actualizar-fotos</code></li>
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
    <button id="v-et" type="button" title="Etiquetas y grupos de esta foto (E)">🏷 Etiquetas</button><span id="v-etiquetas"></span>
    <button id="v-izq" type="button" title="Girar a la izquierda (Mayús+R). Solo para verla: el fichero no cambia">↺</button>
    <button id="v-der" type="button" title="Girar a la derecha (R). Solo para verla: el fichero no cambia">↻</button>
    <a id="v-abrir" target="_blank">Abrir el original</a>
    <span><kbd>←</kbd> <kbd>→</kbd> pasar · <kbd>R</kbd> girar · <kbd>B</kbd> marcar · <kbd>G</kbd> guardar · <kbd>E</kbd> etiquetas · <kbd>S</kbd> seleccionar · <kbd>Esc</kbd> cerrar</span>
  </div>
</div>
<script>
${moduloEtiquetas}
</script>
<script>
const CLAVE = 'revisar-fotos:' + ${JSON.stringify(calendario.origen)};
const guardado = JSON.parse(localStorage.getItem(CLAVE) || '{}');
const figuras = [...document.querySelectorAll('figure')];
// Favoritas del calendario (ver-calendario): nunca se pueden marcar para borrar.
// Solo se ven aquí si el navegador comparte los datos entre las dos páginas (Chrome y Edge lo hacen).
const FAVORITAS = new Set(JSON.parse(localStorage.getItem('fotos:' + ${JSON.stringify(calendario.origen)} + ':favoritas') || '[]'));
const esFavorita = (f) => FAVORITAS.has(f.dataset.ruta);
for (const f of figuras) {
  const c = f.querySelector('input.borrar');
  if (f.dataset.ruta in guardado) c.checked = guardado[f.dataset.ruta];
  if (esFavorita(f)) {
    c.checked = false;
    c.disabled = true;
    f.classList.add('favorita');
    f.querySelector('figcaption').insertAdjacentHTML('afterbegin', '<b class="fav" title="Favorita en el calendario: protegida, no se puede borrar">★ favorita</b>');
  }
  c.addEventListener('change', () => { guardado[f.dataset.ruta] = c.checked; localStorage.setItem(CLAVE, JSON.stringify(guardado)); actualizar(); });
}
// ── Guardar: fotos que se mantienen y dejan de compararse con su grupo ──
// Van a «<sección> guardadas», no se pueden marcar para borrar y se recuerdan en el navegador.
// Se guarda la foto (el fichero): si sale en varias secciones, se guarda en todas.
const CLAVE_GUARDADAS = CLAVE + ':guardadas';
const guardadas = new Set(JSON.parse(localStorage.getItem(CLAVE_GUARDADAS) || '[]'));
// Las ya exportadas (npm run guardar-decisiones) no salen en la página: dejan de estar pendientes.
// [ruta completa, miniatura, fecha]
const YA_GUARDADAS = ${JSON.stringify(listaGuardadas).replaceAll('<', '\\u003c')};
for (const [abs] of YA_GUARDADAS) guardadas.delete(abs);
localStorage.setItem(CLAVE_GUARDADAS, JSON.stringify([...guardadas]));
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
  const casilla = f.querySelector('input.borrar');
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
  casilla.disabled = si || esFavorita(f);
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
  pintarDecisiones(); // las guardadas también se exportan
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
    if (f.querySelector('input.borrar').checked && !guardadas.has(f.dataset.ruta) && !esFavorita(f)) m.set(f.dataset.ruta, Number(f.dataset.bytes));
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
// Girar la foto en el visor: solo para verla mejor, no cambia el fichero ni se guarda.
// Al girarla 90°, el marco que le toca es el de la pantalla al revés (alto por ancho).
let giro = { clave: null, grados: 0 };
function aplicarGiro() {
  const medio = document.getElementById('v-medio');
  const m = medio.querySelector('img, video');
  if (!m) return;
  m.style.transform = giro.grados ? 'rotate(' + giro.grados + 'deg)' : '';
  if (giro.grados % 180) {
    const cs = getComputedStyle(medio);
    const ancho = medio.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    const alto = medio.clientHeight - parseFloat(cs.paddingTop || 0) - parseFloat(cs.paddingBottom || 0);
    m.style.maxWidth = alto + 'px';
    m.style.maxHeight = ancho + 'px';
  } else {
    m.style.maxWidth = '';
    m.style.maxHeight = '';
  }
}
function girar(grados) {
  giro.grados = (giro.grados + grados + 360) % 360;
  aplicarGiro();
}
/** Al cambiar de foto, vuelve derecha; si se repinta la misma (p. ej. al marcarla), sigue girada. */
function giroDe(clave) {
  if (giro.clave !== clave) giro = { clave, grados: 0 };
  aplicarGiro();
}
window.addEventListener('resize', () => { if (giro.grados % 180) aplicarGiro(); });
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
  giroDe(f);
  const etiqueta = f.querySelector('figcaption b');
  document.getElementById('v-pos').textContent = (posVisor + 1) + ' de ' + grupoVisor.length + (etiqueta ? ' · ' + etiqueta.textContent : '') + (seleccion.has(f) ? ' · seleccionada' : '');
  document.getElementById('v-datos').textContent = f.querySelector('figcaption span').textContent;
  document.getElementById('v-abrir').href = url;
  const etiquetas = ET.chips(f.dataset.ruta);
  document.getElementById('v-etiquetas').replaceChildren(...(etiquetas ? [etiquetas] : []));
  const marcada = f.querySelector('input.borrar').checked;
  const esGuardada = f.classList.contains('guardada');
  document.getElementById('v-borrar').checked = marcada;
  document.getElementById('v-borrar').disabled = esGuardada || esFavorita(f);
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
  if (grupoVisor[posVisor].classList.contains('guardada') || esFavorita(grupoVisor[posVisor])) return;
  const input = grupoVisor[posVisor].querySelector('input.borrar');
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
document.getElementById('v-izq').onclick = () => girar(-90);
document.getElementById('v-der').onclick = () => girar(90);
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
  else if (e.key === 'e' || e.key === 'E') document.getElementById('v-et').click();
  else if (e.key === 's' || e.key === 'S') { alternarSeleccion(grupoVisor[posVisor], false); mostrar(); }
  else if (e.key === 'r' || e.key === 'R') girar(e.shiftKey ? -90 : 90);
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
// ── Separar y unir: decisiones que mandan sobre las reglas al volver a ordenar ──
// Se apuntan aquí (pendientes, en el navegador) y se guardan con «Guardar las decisiones»:
// npm run guardar-decisiones las añade a privado/decisiones-grupos.json, que lee ordenar-fotos.
const ORIGEN = ${JSON.stringify(calendario.origen)};
const GUARDADAS_D = ${JSON.stringify(decisionesGuardadas).replaceAll('<', '\\u003c')};
const relativa = (abs) => abs.slice(ORIGEN.length + 1).replaceAll('\\\\', '/');
const CLAVE_DECISIONES = 'fotos:' + ORIGEN + ':decisiones';
const pendientes = JSON.parse(localStorage.getItem(CLAVE_DECISIONES) || '{}');
pendientes.decisiones = (pendientes.decisiones || []).filter((d) => !GUARDADAS_D.some((g) => g.id === d.id)); // ya guardadas
pendientes.olvidar = (pendientes.olvidar || []).filter((id) => GUARDADAS_D.some((g) => g.id === id));
// Guardadas ya exportadas que se quieren volver a revisar (rutas completas).
pendientes.volver = (pendientes.volver || []).filter((abs) => YA_GUARDADAS.some((g) => g[0] === abs));
const guardarPendientes = () => localStorage.setItem(CLAVE_DECISIONES, JSON.stringify(pendientes));
guardarPendientes();
const nuevoId = () => 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const SECCION = { f: 'rafagas', p: 'parecidas', i: 'ia' };
const NOMBRE_SECCION = { rafagas: 'ráfaga', parecidas: 'grupo de parecidas', ia: 'grupo de la IA' };
const delGrupo = (grupo) => figuras.filter((x) => x.dataset.grupo === grupo);
const separacion = (f) => pendientes.decisiones.find((d) => d.tipo === 'separar' && d.grupo === f.dataset.grupo && d.foto === relativa(f.dataset.ruta));
for (const f of figuras) {
  const seccion = SECCION[f.dataset.grupo[0]];
  if (!seccion) continue;
  const fila = document.createElement('div');
  fila.className = 'decidir';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'separar';
  b.title = 'Esta foto no es de este grupo: al volver a ordenar, sale de él y no se vuelve a juntar con estas';
  b.onclick = () => {
    const ya = separacion(f);
    if (ya) pendientes.decisiones.splice(pendientes.decisiones.indexOf(ya), 1);
    else pendientes.decisiones.push({ id: nuevoId(), tipo: 'separar', seccion, grupo: f.dataset.grupo, fecha: new Date().toISOString(),
      foto: relativa(f.dataset.ruta), fotos: delGrupo(f.dataset.grupo).filter((x) => x !== f).map((x) => relativa(x.dataset.ruta)) });
    guardarPendientes();
    pintarDecisiones();
  };
  fila.append(b);
  f.querySelector('figcaption').append(fila);
}
let unirDesde = null;
for (const t of document.querySelectorAll('section[data-seccion]')) {
  const unir = document.createElement('button');
  unir.type = 'button';
  unir.className = 'unir';
  unir.textContent = '🔗 Unir con…';
  unir.title = 'Estas fotos son del mismo grupo que otras: elige con cuál unirlo';
  unir.onclick = () => empezarUnion(t);
  const aqui = document.createElement('button');
  aqui.type = 'button';
  aqui.className = 'unir-aqui';
  aqui.textContent = 'Unir aquí';
  aqui.onclick = () => terminarUnion(t);
  const nota = document.createElement('div');
  nota.className = 'pendiente';
  nota.hidden = true;
  t.querySelector('h3').append(' ', unir, ' ', aqui);
  t.querySelector('h3').after(nota);
}
function empezarUnion(t) {
  unirDesde = t;
  document.body.classList.add('uniendo');
  for (const x of document.querySelectorAll('section[data-seccion]')) {
    x.classList.toggle('destino', x !== t && x.dataset.seccion === t.dataset.seccion);
    x.classList.toggle('origen-union', x === t);
  }
}
function cancelarUnion() {
  unirDesde = null;
  document.body.classList.remove('uniendo');
}
function terminarUnion(t) {
  const a = unirDesde.dataset.grupo, b = t.dataset.grupo;
  pendientes.decisiones.push({ id: nuevoId(), tipo: 'unir', seccion: t.dataset.seccion, grupos: [a, b], fecha: new Date().toISOString(),
    fotos: [...new Set([...delGrupo(a), ...delGrupo(b)].map((x) => relativa(x.dataset.ruta)))] });
  guardarPendientes();
  cancelarUnion();
  pintarDecisiones();
}
document.getElementById('cancelar-union').onclick = cancelarUnion;
function pintarDecisiones() {
  for (const f of figuras) {
    const b = f.querySelector('button.separar');
    if (!b) continue;
    const si = Boolean(separacion(f));
    f.classList.toggle('separada', si);
    b.textContent = si ? '✂ Deshacer (separada)' : '✂ No es del grupo';
  }
  for (const t of document.querySelectorAll('section[data-seccion]')) {
    const unidas = pendientes.decisiones.filter((d) => d.tipo === 'unir' && d.grupos.includes(t.dataset.grupo));
    const nota = t.querySelector('.pendiente');
    nota.hidden = !unidas.length;
    nota.replaceChildren();
    for (const d of unidas) {
      const otros = d.grupos.filter((g) => g !== t.dataset.grupo).map((g) => {
        const h = document.querySelector('section[data-seccion][data-grupo="' + g + '"] h3');
        return '«' + (h ? h.firstChild.textContent.trim() : 'otro grupo') + '»';
      });
      nota.append('🔗 Se unirá con ' + otros.join(', ') + ' al reordenar ');
      const x = document.createElement('button');
      x.type = 'button';
      x.textContent = 'Deshacer';
      x.onclick = () => { pendientes.decisiones.splice(pendientes.decisiones.indexOf(d), 1); guardarPendientes(); pintarDecisiones(); };
      nota.append(x, document.createElement('br'));
    }
  }
  const lista = document.getElementById('lista-decisiones');
  lista.replaceChildren(...GUARDADAS_D.map((d) => {
    const li = document.createElement('li');
    const olvidar = pendientes.olvidar.includes(d.id);
    li.append(d.tipo === 'separar'
      ? '✂ ' + d.foto + ' separada de su ' + NOMBRE_SECCION[d.seccion] + ' (' + d.fotos.length + ' fotos) '
      : '🔗 ' + d.fotos.length + ' fotos unidas en una ' + NOMBRE_SECCION[d.seccion] + ' ');
    const x = document.createElement('button');
    x.type = 'button';
    x.textContent = olvidar ? 'No olvidar' : 'Olvidar';
    x.onclick = () => {
      if (olvidar) pendientes.olvidar.splice(pendientes.olvidar.indexOf(d.id), 1);
      else pendientes.olvidar.push(d.id);
      guardarPendientes();
      pintarDecisiones();
    };
    li.append(x);
    if (olvidar) li.append(' ', Object.assign(document.createElement('small'), { textContent: 'se olvidará al guardar' }));
    return li;
  }));
  const lg = document.getElementById('lista-guardadas');
  lg.replaceChildren(...YA_GUARDADAS.map(([abs, mini, cuando]) => {
    const item = document.createElement('div');
    const volver = pendientes.volver.includes(abs);
    item.className = 'item' + (volver ? ' volver' : '');
    item.append(mini ? Object.assign(document.createElement('img'), { src: 'cache-fotos/miniaturas/' + mini, alt: '', loading: 'lazy' })
      : Object.assign(document.createElement('div'), { className: 'sin' }));
    const pie = document.createElement('div');
    pie.append(Object.assign(document.createElement('span'), { textContent: cuando, title: abs }));
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: volver ? 'No volver' : 'Volver a revisar' });
    b.onclick = () => {
      volver ? pendientes.volver.splice(pendientes.volver.indexOf(abs), 1) : pendientes.volver.push(abs);
      guardarPendientes();
      pintarDecisiones();
    };
    pie.append(b);
    if (volver) pie.append(Object.assign(document.createElement('small'), { textContent: 'volverá a su grupo al exportar' }));
    item.append(pie);
    return item;
  }));
  const partes = pendiente();
  document.getElementById('resumen-decisiones').textContent = partes.length ? enLista(partes) + ' sin exportar' : '';
  document.getElementById('guardar-decisiones').hidden = !partes.length;
}
const enLista = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' y ' + xs.at(-1));
function pendiente() {
  const nd = pendientes.decisiones.length + pendientes.olvidar.length, ng = guardadas.size, nv = pendientes.volver.length;
  const partes = [];
  if (nd) partes.push(nd + (nd === 1 ? ' decisión' : ' decisiones'));
  if (ng) partes.push(ng + (ng === 1 ? ' foto guardada' : ' fotos guardadas'));
  if (nv) partes.push(nv + (nv === 1 ? ' foto para volver a revisar' : ' fotos para volver a revisar'));
  return partes;
}
let nombreDecisiones = '';
document.getElementById('guardar-decisiones').onclick = () => {
  const t = new Date(), d = (x) => String(x).padStart(2, '0');
  nombreDecisiones = 'decisiones-grupos-' + t.getFullYear() + d(t.getMonth() + 1) + d(t.getDate()) + '-' + d(t.getHours()) + d(t.getMinutes()) + d(t.getSeconds()) + '.json';
  document.getElementById('n-decisiones').textContent = enLista(pendiente());
  document.getElementById('nombre-decisiones').textContent = nombreDecisiones;
  document.getElementById('comando-decisiones').textContent = 'npm run guardar-decisiones -- --datos "$((New-Object -ComObject Shell.Application).NameSpace(' + "'shell:Downloads'" + ').Self.Path)\\\\' + nombreDecisiones + '"';
  document.getElementById('orden-decisiones').style.display = 'block';
};
document.getElementById('descargar-decisiones').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ tipo: 'decisiones-grupos', version: 1, origen: ORIGEN, exportado: new Date().toISOString(),
    decisiones: pendientes.decisiones, olvidar: pendientes.olvidar,
    // Fotos guardadas (dejan de salir en esta página) y las que vuelven a revisarse.
    guardadas: [...guardadas].map(relativa), volverARevisar: pendientes.volver.map(relativa) }, null, 2)], { type: 'application/json' }));
  a.download = nombreDecisiones;
  a.click();
};
document.getElementById('copiar-decisiones').onclick = () =>
  navigator.clipboard.writeText(document.getElementById('comando-decisiones').textContent + '\\n' + 'npm run actualizar-fotos').catch(() => {});
document.getElementById('cerrar-decisiones').onclick = () => (document.getElementById('orden-decisiones').style.display = 'none');
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  // Si la tecla ya cerró algo (el visor), no se quita además la selección.
  const abierta = e.defaultPrevented || unirDesde || visor.classList.contains('abierto') || panel.style.display === 'block' || document.getElementById('orden-decisiones').style.display === 'block';
  if (unirDesde) cancelarUnion();
  document.getElementById('orden-decisiones').style.display = 'none';
  if (!abierta && seleccion.size) limpiarSeleccion();
});
// ── Selección de varias fotos: casilla en cada miniatura (con Mayús, el tramo desde la anterior),
// «Seleccionar todas» en cada grupo y una barra con lo que se puede hacer con todas a la vez.
const seleccion = new Set();
let ultimaSeleccion = null;
const enOrden = () => [...document.querySelectorAll('figure')];
function alternarSeleccion(f, tramo) {
  if (tramo && ultimaSeleccion && ultimaSeleccion.isConnected) {
    const todas = enOrden();
    const a = todas.indexOf(ultimaSeleccion), b = todas.indexOf(f);
    const valor = !seleccion.has(f) || seleccion.has(ultimaSeleccion);
    for (let k = Math.min(a, b); k <= Math.max(a, b); k++) {
      if (todas[k].closest('section.vacia, details.vacia')) continue;
      valor ? seleccion.add(todas[k]) : seleccion.delete(todas[k]);
    }
  } else if (seleccion.has(f)) seleccion.delete(f);
  else seleccion.add(f);
  ultimaSeleccion = f;
  pintarSeleccion();
}
function limpiarSeleccion() {
  seleccion.clear();
  pintarSeleccion();
}
function pintarSeleccion() {
  for (const f of figuras) {
    const si = seleccion.has(f);
    f.classList.toggle('sel', si);
    f.querySelector('.casilla input').checked = si;
  }
  const n = seleccion.size;
  document.getElementById('pie-sel').hidden = !n;
  document.getElementById('n-sel').textContent = n + (n === 1 ? ' seleccionada:' : ' seleccionadas:');
  const conSeccion = [...seleccion].some((f) => SECCION[f.dataset.grupo[0]]);
  for (const b of document.querySelectorAll('#pie-sel [data-accion="separar"], #pie-sel [data-accion="unir"]')) b.disabled = !conSeccion;
}
let temporizadorNota = 0;
function nota(texto) {
  const el = document.getElementById('nota');
  el.textContent = texto;
  el.hidden = false;
  clearTimeout(temporizadorNota);
  temporizadorNota = setTimeout(() => (el.hidden = true), 5000);
}
const fotos = (n) => n + (n === 1 ? ' foto' : ' fotos');
for (const f of figuras) {
  const casilla = document.createElement('label');
  casilla.className = 'casilla';
  casilla.title = 'Seleccionar (con Mayús, el tramo desde la anterior)';
  const c = document.createElement('input');
  c.type = 'checkbox';
  c.onclick = (e) => { e.stopPropagation(); alternarSeleccion(f, e.shiftKey); };
  casilla.append(c);
  f.append(casilla);
}
for (const t of document.querySelectorAll('details[data-nombre] > .grupos > section')) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'sel-todas';
  b.textContent = 'Seleccionar todas';
  b.title = 'Seleccionar (o quitar) todas las fotos de este grupo';
  b.onclick = () => {
    const del = [...t.querySelectorAll('figure')];
    const todas = del.every((f) => seleccion.has(f));
    for (const f of del) todas ? seleccion.delete(f) : seleccion.add(f);
    pintarSeleccion();
  };
  t.querySelector('h3').append(' ', b);
}
function marcarSeleccion(si) {
  let saltadas = 0;
  const rutas = new Set();
  for (const f of seleccion) {
    if (si && (guardadas.has(f.dataset.ruta) || esFavorita(f))) { saltadas++; continue; }
    rutas.add(f.dataset.ruta);
  }
  for (const f of figuras) {
    if (!rutas.has(f.dataset.ruta)) continue;
    const c = f.querySelector('input.borrar');
    if (c.disabled) continue;
    c.checked = si;
  }
  for (const r of rutas) guardado[r] = si;
  localStorage.setItem(CLAVE, JSON.stringify(guardado));
  actualizar();
  nota((si ? fotos(rutas.size) + ' marcadas para borrar' : fotos(rutas.size) + ' desmarcadas') +
    (saltadas ? ' · ' + saltadas + ' guardadas o favoritas se quedan sin marcar' : '') + '.');
}
function guardarSeleccion(si) {
  const rutas = new Set([...seleccion].map((f) => f.dataset.ruta).filter((r) => guardadas.has(r) !== si));
  for (const r of rutas) guardar(r, si);
  nota(rutas.size ? fotos(rutas.size) + (si ? ' guardadas.' : ' devueltas a su grupo.') : (si ? 'Ya estaban guardadas.' : 'Ninguna estaba guardada.'));
}
function separarSeleccion() {
  const porGrupo = new Map();
  for (const f of seleccion) if (SECCION[f.dataset.grupo[0]]) porGrupo.set(f.dataset.grupo, [...(porGrupo.get(f.dataset.grupo) || []), f]);
  let hechas = 0, enteros = 0;
  const repetidas = [...seleccion].filter((f) => !SECCION[f.dataset.grupo[0]]).length;
  for (const [grupo, sel] of porGrupo) {
    const resto = delGrupo(grupo).filter((x) => !sel.includes(x));
    if (!resto.length) { enteros++; continue; } // todo el grupo: no hay de qué separarlas
    for (const f of sel) {
      const ya = separacion(f);
      if (ya) pendientes.decisiones.splice(pendientes.decisiones.indexOf(ya), 1);
      pendientes.decisiones.push({ id: nuevoId(), tipo: 'separar', seccion: SECCION[grupo[0]], grupo, fecha: new Date().toISOString(),
        foto: relativa(f.dataset.ruta), fotos: resto.map((x) => relativa(x.dataset.ruta)) });
      hechas++;
    }
  }
  guardarPendientes();
  pintarDecisiones();
  nota((hechas ? fotos(hechas) + ' saldrán de su grupo al volver a ordenar.' : 'No se ha separado ninguna.') +
    (enteros ? ' En ' + enteros + (enteros === 1 ? ' grupo' : ' grupos') + ' estaban todas seleccionadas: no hay de qué separarlas.' : '') +
    (repetidas ? ' Las repetidas no se separan.' : ''));
}
function unirSeleccion() {
  const porSeccion = new Map();
  for (const f of seleccion) {
    const seccion = SECCION[f.dataset.grupo[0]];
    if (!seccion) continue;
    porSeccion.set(seccion, new Set([...(porSeccion.get(seccion) || []), f.dataset.grupo]));
  }
  let uniones = 0;
  for (const [seccion, grupos] of porSeccion) {
    if (grupos.size < 2) continue;
    const lista = [...grupos];
    pendientes.decisiones.push({ id: nuevoId(), tipo: 'unir', seccion, grupos: lista, fecha: new Date().toISOString(),
      fotos: [...new Set(lista.flatMap((g) => delGrupo(g)).map((x) => relativa(x.dataset.ruta)))] });
    uniones++;
  }
  guardarPendientes();
  pintarDecisiones();
  nota(uniones ? (uniones === 1 ? 'Sus grupos se unirán al volver a ordenar.' : 'Se unirán ' + uniones + ' conjuntos de grupos al volver a ordenar.')
    : 'Para unir, selecciona fotos de al menos dos grupos de la misma sección (ráfagas, parecidas o IA).');
}
document.getElementById('pie-sel').addEventListener('click', (e) => {
  const acc = e.target.closest('button')?.dataset.accion;
  if (acc === 'borrar') marcarSeleccion(true);
  else if (acc === 'noborrar') marcarSeleccion(false);
  else if (acc === 'guardar') guardarSeleccion(true);
  else if (acc === 'devolver') guardarSeleccion(false);
  else if (acc === 'separar') separarSeleccion();
  else if (acc === 'unir') unirSeleccion();
  else if (acc === 'etiquetas') ET.ventana([...seleccion].map((f) => f.dataset.ruta));
  else if (acc === 'limpiar') limpiarSeleccion();
});
// ── Etiquetas y grupos: los mismos que en el calendario y el álbum (se guardan en el navegador) ──
const ET = crearEtiquetas(ORIGEN, pintarEtiquetas);
function pintarEtiquetas() {
  for (const f of figuras) {
    f.querySelector('.et-chips-foto')?.remove();
    const c = ET.chips(f.dataset.ruta);
    if (c) f.querySelector('figcaption').append(c);
  }
  if (visor.classList.contains('abierto')) mostrar();
}
document.getElementById('v-et').onclick = () => ET.ventana([grupoVisor[posVisor].dataset.ruta]);
pintarEtiquetas();
pintarDecisiones();
refrescar();
</script>
</body>
</html>
`;

await writeFile(destino, html);
console.log(`${todas.size} fotos en grupos · ${hechas} miniaturas nuevas · ${sinMiniatura.size} sin miniatura (vídeos)`);
console.log(`→ privado/revisar-fotos.html (ábrela con doble clic)`);
