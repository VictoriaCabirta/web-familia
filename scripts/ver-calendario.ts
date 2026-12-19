// Genera privado/calendario-fotos.html: el calendario de fotos y vídeos que ordenó ordenar-fotos.
// Una vista por mes con miniaturas en cada día; al pulsar un día salen todas sus fotos, y al
// pulsar una foto se ve en grande y se pasa a la anterior o la siguiente con las flechas.
//
// Desde la página se pueden:
//   - marcar favoritas: salen en su propio calendario y no se pueden marcar para borrar
//     (tampoco desde revisar-fotos, si el navegador comparte los datos entre las dos páginas);
//   - marcar para borrar y generar una orden de PowerShell que las manda a la papelera;
//   - crear grupos propios y añadirles fotos; un grupo puede ser un álbum para imprimir
//     («📖 Crear álbum…»: lo recoge npm run proponer-albumes con la copia de «Exportar»);
//   - escribir descripciones de fotos, de días y de grupos;
//   - seleccionar varias fotos y hacer cualquiera de esas cosas con todas a la vez.
// Todo eso se guarda en el navegador; «Exportar» lo descarga en un .json como copia de seguridad.
//
// Todo es local: la página no carga nada de internet (lo impide su política de seguridad)
// y las miniaturas se guardan en privado/cache-fotos/miniaturas/ (las mismas que revisar-fotos).
//
//   npm run ordenar-fotos -- --origen "privado/fotos/Fotos y videos"
//   npm run ver-calendario
import { readFile, stat, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hacerMiniaturas, nombreMiniatura, VIDEOS } from './miniaturas-fotos.ts';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');
const carpetaMiniaturas = join(privado, 'cache-fotos', 'miniaturas');
const destino = join(privado, 'calendario-fotos.html');

interface Calendario {
  origen: string;
  desde: string;
  hasta: string;
  dias: Record<string, { ruta: string; hora: string | null; video?: boolean }[]>;
  fueraDeRango: { ruta: string; dia: string; hora: string | null; video?: boolean }[];
  sinFecha: string[];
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
const origenRelativo = relative(raiz, calendario.origen).replaceAll('\\', '/');

// ── Fotos ────────────────────────────────────────────────────────────────────

interface Elemento {
  dia: string; // '' si no tiene fecha
  hora: string | null;
  ruta: string;
  video: boolean;
  aviso?: string;
}
const fechadas: Elemento[] = Object.keys(calendario.dias)
  .sort()
  .flatMap((dia) =>
    [...calendario.dias[dia]]
      .sort((a, b) => (a.hora ?? '').localeCompare(b.hora ?? ''))
      .map((f) => ({ dia, hora: f.hora, ruta: f.ruta, video: Boolean(f.video) || VIDEOS.test(f.ruta) })),
  );
const aparte: Elemento[] = [
  ...calendario.fueraDeRango.map((f) => ({
    dia: '',
    hora: null,
    ruta: f.ruta,
    video: Boolean(f.video) || VIDEOS.test(f.ruta),
    aviso: `fecha futura: ${f.dia}${f.hora ? ' ' + f.hora : ''}`,
  })),
  ...calendario.sinFecha.map((ruta) => ({ dia: '', hora: null, ruta, video: VIDEOS.test(ruta), aviso: 'sin fecha' })),
];

// Las que se borraron después de ordenar-fotos no se enseñan (no hay nada que abrir).
const todas: (Elemento & { bytes: number })[] = [];
let desaparecidas = 0;
for (const e of [...fechadas, ...aparte]) {
  const s = await stat(join(calendario.origen, e.ruta)).catch(() => null);
  if (s) todas.push({ ...e, bytes: s.size });
  else desaparecidas++;
}

const { hechas, sinMiniatura } = await hacerMiniaturas(
  calendario.origen,
  carpetaMiniaturas,
  todas.map((e) => e.ruta),
);

// Datos para la página: [día, hora, enlace al original, miniatura, vídeo, aviso, ruta completa, bytes].
// La ruta completa es la clave de favoritas, marcas y descripciones (la misma que usa revisar-fotos).
const datos = todas.map((e) => [
  e.dia,
  e.hora ?? '',
  pathToFileURL(join(calendario.origen, e.ruta)).href,
  sinMiniatura.has(e.ruta) ? '' : nombreMiniatura(e.ruta),
  e.video ? 1 : 0,
  e.aviso ?? '',
  join(calendario.origen, e.ruta),
  e.bytes,
]);
// JSON dentro de <script>: se escapa «<» para que ninguna ruta pueda cerrar la etiqueta.
const enScript = (v: unknown) => JSON.stringify(v).replaceAll('<', '\\u003c');
const nFechadas = todas.filter((e) => e.dia).length;

// ── Página ───────────────────────────────────────────────────────────────────

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; media-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Calendario de fotos</title>
<style>
  [hidden] { display: none !important; }
  body { font: 14px/1.4 system-ui, sans-serif; margin: 0 0 110px; color: #222; background: #f6f5f2; }
  header { padding: 14px 24px 12px; background: #fff; border-bottom: 1px solid #ddd; display: flex; flex-wrap: wrap; gap: 8px 24px; align-items: center; }
  header .titulo { flex: 1 1 400px; }
  h1 { margin: 0 0 2px; font-size: 20px; }
  .nota { color: #666; }
  button, select { font: inherit; cursor: pointer; }
  button:disabled { cursor: default; }
  .vistas { display: flex; gap: 4px; }
  .vistas button { padding: 6px 14px; border: 1px solid #ccc; border-radius: 18px; background: #fff; }
  .vistas button.activo { background: #2f5d8a; border-color: #2f5d8a; color: #fff; }
  .vistas small { opacity: .7; margin-left: 4px; }
  .copia { display: flex; gap: 6px; align-items: center; font-size: 13px; color: #666; }
  .copia button { padding: 3px 9px; border: 1px solid #ccc; border-radius: 6px; background: #fff; }
  .tiras { display: grid; gap: 6px; margin-bottom: 16px; }
  .tira { display: flex; flex-wrap: wrap; gap: 4px; }
  .tira button { padding: 3px 9px; border: 1px solid #d6d3cc; border-radius: 14px; background: #fff; color: #333; }
  .tira button small { color: #888; margin-left: 4px; }
  .tira button:disabled { opacity: .35; }
  .tira button.activo { background: #2f5d8a; border-color: #2f5d8a; color: #fff; } .tira button.activo small { color: #cde; }
  main { max-width: 1200px; margin: 0 auto; padding: 16px 24px; }
  .mes { display: flex; align-items: center; justify-content: center; gap: 16px; margin-bottom: 12px; }
  .mes h2 { margin: 0; font-size: 22px; min-width: 260px; text-align: center; } .mes h2 small { display: block; font-size: 13px; font-weight: normal; color: #777; }
  .flecha { width: 40px; height: 40px; border-radius: 50%; border: 1px solid #ccc; background: #fff; font-size: 22px; line-height: 1; }
  .flecha:disabled { opacity: .3; }
  .rejilla { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
  .semana { text-align: center; font-size: 12px; font-weight: 600; color: #888; }
  .dia { position: relative; aspect-ratio: 1; border-radius: 8px; background: #fff; border: 1px solid #e2e0da; overflow: hidden; padding: 0; }
  .dia.fuera { visibility: hidden; }
  .dia.vacio { background: #efede8; }
  .dia.elegido { outline: 3px solid #2f5d8a; outline-offset: 1px; }
  .dia .num { position: absolute; top: 4px; left: 6px; z-index: 1; font-weight: 600; font-size: 13px; color: #555; }
  .dia.con .num, .dia.con .cuenta { color: #fff; text-shadow: 0 1px 3px #000c; }
  .dia .cuenta { position: absolute; bottom: 4px; right: 6px; z-index: 1; font-size: 12px; }
  .dia .hay-fav { position: absolute; top: 3px; right: 6px; z-index: 1; color: #ffc107; text-shadow: 0 1px 3px #000c; }
  .mosaico { position: absolute; inset: 0; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 1px; }
  .mosaico.uno { grid-template-columns: 1fr; grid-template-rows: 1fr; }
  .mosaico.dos { grid-template-rows: 1fr; }
  .mosaico img, .mosaico .sin { width: 100%; height: 100%; object-fit: cover; display: block; min-height: 0; }
  .sin { background: #556; color: #fff; display: grid !important; place-items: center; font-size: 13px; }
  .vacio-vista { padding: 40px; text-align: center; color: #666; background: #fff; border: 1px dashed #ccc; border-radius: 10px; }
  .detalle { margin-top: 20px; padding: 14px 16px; background: #fff; border: 1px solid #e2e0da; border-radius: 10px; }
  .detalle h3 { margin: 0 0 4px; font-size: 17px; } .detalle .aviso { color: #b3541e; margin: 6px 0; }
  .cabecera { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; }
  .cabecera button, .grupo-acciones button { padding: 3px 10px; border: 1px solid #ccc; border-radius: 6px; background: #fff; font-size: 13px; }
  .descripcion { margin: 6px 0 0; padding: 6px 10px; background: #f7f4ea; border-left: 3px solid #d6b85a; white-space: pre-wrap; }
  .fotos { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 10px; }
  .foto { margin: 0; width: 170px; border: 2px solid transparent; border-radius: 8px; background: #fafafa; }
  .foto.sel { border-color: #2f5d8a; background: #e8f0f8; }
  .foto.borrar { border-color: #c0392b; background: #fdecea; } .foto.borrar img { opacity: .5; }
  .foto.sel.borrar { border-color: #2f5d8a; }
  .marco { position: relative; cursor: zoom-in; }
  .foto img, .foto .sin { display: block; width: 166px; height: 124px; object-fit: cover; border-radius: 6px 6px 0 0; background: #ddd; }
  .casilla { position: absolute; top: 4px; left: 4px; background: #fffd; border-radius: 4px; padding: 1px 3px; line-height: 1; cursor: pointer; }
  .casilla input { margin: 0; width: 16px; height: 16px; cursor: pointer; }
  .marco .estrella { position: absolute; top: 2px; right: 6px; color: #ffc107; font-size: 20px; text-shadow: 0 1px 3px #000c; }
  .foto figcaption { padding: 3px 5px 5px; font-size: 12px; color: #666; }
  .linea { display: flex; justify-content: space-between; align-items: center; gap: 4px; }
  .linea > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .botones { display: flex; gap: 2px; flex: none; }
  .botones button { border: 1px solid #ddd; border-radius: 5px; background: #fff; padding: 0 5px; font-size: 13px; line-height: 20px; }
  .botones button.si { background: #fff3c4; border-color: #e0b400; }
  .botones button.b-borrar.si { background: #fdecea; border-color: #c0392b; }
  .foto .desc { margin-top: 3px; color: #444; font-style: italic; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .lista-grupos { display: flex; flex-wrap: wrap; gap: 12px; }
  .tarjeta-grupo { width: 220px; padding: 0; text-align: left; background: #fff; border: 2px solid #e2e0da; border-radius: 10px; overflow: hidden; }
  .tarjeta-grupo.activo { border-color: #2f5d8a; }
  .tarjeta-grupo .mosaico { position: static; height: 150px; }
  .tarjeta-grupo div.texto { padding: 6px 10px 8px; } .tarjeta-grupo b { display: block; }
  .es-album { display: inline-block; margin-bottom: 2px; padding: 0 6px; border-radius: 4px; background: #efe6d2; color: #6b4e16; font-size: 12px; }
  .tarjeta-grupo small { color: #777; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .grupo-acciones { display: flex; gap: 6px; flex-wrap: wrap; }
  footer { position: fixed; bottom: 0; left: 0; right: 0; z-index: 5; background: #fff; border-top: 1px solid #ccc; box-shadow: 0 -2px 10px #0001; }
  footer > div { padding: 8px 24px; display: flex; gap: 8px 12px; align-items: center; flex-wrap: wrap; }
  #pie-sel { background: #e8f0f8; border-bottom: 1px solid #c9d8e8; }
  #pie-sel button, #pie-sel select, #pie-borrar button { padding: 4px 10px; border: 1px solid #aab; border-radius: 6px; background: #fff; }
  #resumen-borrar { color: #a33; font-weight: 600; }
  #toast { position: fixed; left: 50%; bottom: 120px; transform: translateX(-50%); z-index: 30; background: #333; color: #fff; padding: 10px 18px; border-radius: 8px; box-shadow: 0 4px 20px #0005; }
  /* Visor a pantalla completa. */
  #visor { position: fixed; inset: 0; z-index: 10; background: #111e; display: none; flex-direction: column; color: #eee; }
  #visor.abierto { display: flex; }
  #v-medio { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; padding: 16px 72px 0; }
  #v-medio img, #v-medio video { max-width: 100%; max-height: 100%; object-fit: contain; box-shadow: 0 4px 30px #0008; }
  #v-medio img, #v-medio video { transition: transform .2s; }
  #v-izq, #v-der { font-size: 16px; line-height: 1; }
  #v-medio.borrar img { opacity: .55; outline: 4px solid #c0392b; }
  #v-medio p { color: #ccc; }
  .v-flecha { position: absolute; top: 50%; transform: translateY(-50%); width: 52px; height: 52px; border-radius: 50%; border: 0; background: #fff2; color: #fff; font-size: 30px; line-height: 1; }
  .v-flecha:hover { background: #fff4; } .v-flecha:disabled { opacity: .2; }
  #v-ant { left: 12px; } #v-sig { right: 12px; }
  #v-cerrar { position: absolute; top: 10px; right: 14px; border: 0; background: none; color: #fff; font-size: 30px; }
  #v-texto { text-align: center; padding: 10px 80px 0; color: #f3e6b5; font-style: italic; white-space: pre-wrap; }
  #v-pie { display: flex; gap: 14px; align-items: center; justify-content: center; flex-wrap: wrap; padding: 10px 16px 16px; font-size: 14px; }
  #v-pie button { padding: 4px 10px; border: 1px solid #777; border-radius: 6px; background: #333; color: #eee; }
  #v-pie button.si { background: #6b5a14; border-color: #e0b400; } #v-pie #v-borrar.si { background: #7a2318; border-color: #ff8a80; }
  #v-pie a { color: #9cf; } #v-pie kbd { border: 1px solid #666; border-radius: 4px; padding: 0 5px; font-size: 12px; }
  /* Ventanas: editor de textos y orden de borrado. */
  .ventana { position: fixed; inset: 0; z-index: 20; background: #0006; display: none; align-items: flex-start; justify-content: center; padding-top: 12vh; }
  .ventana.abierta { display: flex; }
  .caja { width: min(760px, 90vw); background: #fff; border-radius: 10px; padding: 20px; box-shadow: 0 8px 40px #0004; }
  .f-modo { display: block; margin-top: 12px; } .f-campos { margin: 6px 0 0 24px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .f-campos input { font: inherit; padding: 3px 6px; } #f-resumen { font-weight: 600; min-height: 1.4em; }
  #e-texto { display: block; width: 100%; box-sizing: border-box; margin: 10px 0; font: inherit; padding: 8px; }
  #orden ol { padding-left: 20px; } #orden li { margin: 8px 0; }
  .caja code { display: block; margin-top: 6px; padding: 8px; background: #f3f3f3; border-radius: 6px; font: 12px monospace; word-break: break-all; user-select: all; }
</style>
</head>
<body>
<header>
  <div class="titulo"><h1>Calendario de fotos</h1><div class="nota" id="resumen"></div></div>
  <div class="vistas">
    <button data-vista="todas">Todas</button>
    <button data-vista="favoritas">★ Favoritas<small id="n-fav"></small></button>
    <button data-vista="grupos">Grupos<small id="n-grupos"></small></button>
  </div>
  <div class="copia" title="Favoritas, grupos, descripciones y marcas se guardan en este navegador. Exporta una copia de vez en cuando.">
    Mis datos: <button id="exportar">Exportar</button><button id="importar">Importar</button>
    <input type="file" id="fichero" accept=".json,application/json" hidden>
  </div>
</header>
<main>
  <div id="zona-calendario">
    <div class="tiras"><div class="tira" id="años"></div><div class="tira" id="meses"></div></div>
    <div class="mes">
      <button class="flecha" id="mes-ant" title="Mes anterior con fotos (←)">‹</button>
      <h2 id="titulo-mes"></h2>
      <button class="flecha" id="mes-sig" title="Mes siguiente con fotos (→)">›</button>
    </div>
    <div class="rejilla" id="rejilla"></div>
  </div>
  <div class="vacio-vista" id="vacio" hidden></div>
  <div class="lista-grupos" id="grupos"></div>
  <section class="detalle" id="detalle" hidden></section>
  <section class="detalle" id="aparte" hidden></section>
</main>
<footer>
  <div id="pie-sel" hidden>
    <b id="n-sel"></b>
    <button data-acc="fav">★ A favoritas</button>
    <button data-acc="nofav">Quitar de favoritas</button>
    <button data-acc="borrar">🗑 Marcar para borrar</button>
    <button data-acc="noborrar">Desmarcar</button>
    <select id="a-grupo"></select>
    <button data-acc="album" title="Hacer un álbum para imprimir con estas fotos (se edita con npm run album)">📖 Crear álbum…</button>
    <button data-acc="quitar-grupo" id="quitar-grupo">Quitar del grupo</button>
    <button data-acc="describir">✎ Describir</button>
    <button data-acc="fecha">📅 Cambiar fecha</button>
    <button data-acc="limpiar">Quitar la selección (Esc)</button>
  </div>
  <div id="pie-borrar">
    <span id="resumen-borrar"></span>
    <button id="generar">Mandar las marcadas a la papelera…</button>
    <span class="nota">Marca la casilla de varias fotos (con Mayús, un tramo seguido) para actuar sobre todas a la vez.</span>
  </div>
</footer>
<div id="toast" hidden></div>
<div id="visor" role="dialog" aria-label="Foto en grande">
  <button id="v-cerrar" title="Cerrar (Esc)">×</button>
  <button id="v-ant" class="v-flecha" title="Anterior (←)">‹</button>
  <div id="v-medio"></div>
  <button id="v-sig" class="v-flecha" title="Siguiente (→)">›</button>
  <div id="v-texto"></div>
  <div id="v-pie">
    <span id="v-fecha"></span><span id="v-pos"></span>
    <button id="v-fav">☆ Favorita</button>
    <button id="v-borrar">🗑 Borrar</button>
    <button id="v-desc">✎ Describir</button>
    <button id="v-cfecha">📅 Fecha</button>
    <button id="v-izq" type="button" title="Girar a la izquierda (Mayús+R). Solo para verla: el fichero no cambia">↺</button>
    <button id="v-der" type="button" title="Girar a la derecha (R). Solo para verla: el fichero no cambia">↻</button>
    <a id="v-abrir" target="_blank">Abrir el original</a>
    <span><kbd>←</kbd> <kbd>→</kbd> pasar · <kbd>R</kbd> girar · <kbd>F</kbd> favorita · <kbd>B</kbd> borrar · <kbd>D</kbd> describir · <kbd>C</kbd> cambiar fecha · <kbd>Esc</kbd> cerrar</span>
  </div>
</div>
<div id="fecha" class="ventana" role="dialog">
  <div class="caja">
    <b id="f-titulo"></b>
    <p class="nota" id="f-actual"></p>
    <label class="f-modo"><input type="radio" name="f-modo" value="poner" checked> <b>Poner esta fecha</b></label>
    <div class="f-campos"><input type="date" id="f-dia"> <input type="time" id="f-hora" step="1">
      <span class="nota">Si dejas la hora vacía, cada foto conserva la suya (así no se desordenan).</span></div>
    <label class="f-modo" id="f-modo-mover"><input type="radio" name="f-modo" value="mover"> <b>Mover todas lo mismo</b>
      <span class="nota">(conservan el tiempo que hay entre ellas)</span></label>
    <div class="f-campos"><span id="f-ref"></span> es en realidad del <input type="date" id="f-mdia"> <input type="time" id="f-mhora" step="1"></div>
    <p id="f-resumen"></p>
    <p id="f-error" class="aviso"></p>
    <button id="f-aplicar">Aplicar</button> <button id="f-quitar">Volver a la fecha de los ficheros</button> <button id="f-cancelar">Cancelar</button>
    <p class="nota">Solo cambia en esta página. Para que quede dentro de las fotos JPG: «Exportar» y la orden escribir-en-fotos.</p>
  </div>
</div>
<div id="editor" class="ventana" role="dialog">
  <div class="caja">
    <b id="e-titulo"></b>
    <textarea id="e-texto" rows="4"></textarea>
    <button id="e-guardar">Guardar</button> <button id="e-cancelar">Cancelar</button>
    <small class="nota">Ctrl+Intro guarda · Esc cancela · vacío borra la descripción</small>
  </div>
</div>
<div id="orden" class="ventana" role="dialog">
  <div class="caja">
    <b>Mandar <span id="cuantas"></span> ficheros a la papelera de reciclaje</b> (se pueden recuperar desde la papelera). Las favoritas nunca entran.
    <ol>
      <li><button id="descargar">Descargar la orden</button> <span id="nombre"></span></li>
      <li>Abre PowerShell y ejecuta esta línea <button id="copiar">Copiar</button>
        <code id="comando"></code>
        La línea busca sola tu carpeta de Descargas; si el navegador guarda en otra, cambia la ruta.</li>
      <li>Después, en la carpeta del proyecto, ejecuta esta orden (vuelve a ordenar las fotos y rehace esta página y la de revisar) y recarga la página con F5:
        <code>npm run actualizar-fotos</code></li>
    </ol>
    <button id="cerrar-orden">Cerrar</button>
  </div>
</div>
<div id="exportado" class="ventana" role="dialog">
  <div class="caja">
    <b>Copia descargada: <span id="x-nombre"></span></b>
    <p>Tiene tus favoritas, grupos, descripciones, fechas corregidas y marcas. Guárdala en un sitio seguro y no la subas a ningún sitio.</p>
    <p><b>Para escribir las descripciones y las fechas corregidas dentro de las fotos JPG</b> (solo cambia su cabecera, la imagen no se toca),
      ejecuta en PowerShell, en la carpeta del proyecto, primero la prueba (no cambia nada, solo cuenta) y después la de verdad: <button id="x-copiar">Copiar las dos</button></p>
    <code id="x-probar"></code>
    <code id="x-escribir"></code>
    <p><b>Para los álbumes para imprimir</b> (los grupos marcados con 📖 y las propuestas automáticas), ejecuta estas dos y abre <b>privado/album.html</b>: <button id="x-copiar-albumes">Copiar las dos</button></p>
    <code id="x-proponer"></code>
    <code>npm run album</code>
    <p class="nota">Las descripciones de grupos y días van a privado/descripciones.json; las fechas de vídeos y PNG, a privado/fechas-corregidas.json.
      Antes de cambiar una foto se guardan sus metadatos originales: si le quitas el cambio aquí y vuelves a exportar y ejecutar, recupera los de antes.
      Después, para ver el calendario con las fechas nuevas: <b>npm run actualizar-fotos</b> y recarga esta página.</p>
    <button id="cerrar-exportado">Cerrar</button>
  </div>
</div>
<script>
// ── Datos ──
// [día, hora, enlace, miniatura, vídeo, aviso, ruta completa, bytes]; las fechadas van en orden y primero.
const FOTOS = ${enScript(datos)};
const ORIGEN = ${enScript(calendario.origen)};
const ORIGEN_RELATIVO = ${enScript(origenRelativo)};
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS_SEMANA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const $ = (id) => document.getElementById(id);
const ruta = (i) => FOTOS[i][6];
const indicePorRuta = new Map(FOTOS.map((f, i) => [f[6], i]));

// ── Lo que decide quien mira las fotos: se guarda en el navegador ──
// Las favoritas usan la misma clave que lee revisar-fotos, para protegerlas allí también.
const BASE = 'fotos:' + ORIGEN;
const K = { fav: BASE + ':favoritas', borrar: BASE + ':borrar', grupos: BASE + ':grupos', desc: BASE + ':descripciones', descDias: BASE + ':descripciones-dias', fechas: BASE + ':fechas' };
function leer(k, def) {
  try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; }
}
const estado = {
  favoritas: new Set(leer(K.fav, [])),
  // Las marcas de fotos que ya no existen (ya se borraron) se olvidan.
  borrar: new Set(leer(K.borrar, []).filter((r) => indicePorRuta.has(r))),
  grupos: leer(K.grupos, []),
  desc: leer(K.desc, {}),
  descDias: leer(K.descDias, {}),
  // Fechas corregidas a mano: ruta → «AAAA-MM-DDTHH:MM:SS».
  fechas: leer(K.fechas, {}),
};
// Fecha con la que sale cada foto: la corregida a mano si la hay; si no, la de los ficheros.
const DIA = [], HORA = [];
function aplicarFechas() {
  FOTOS.forEach((f, i) => {
    const c = estado.fechas[ruta(i)];
    DIA[i] = c ? c.slice(0, 10) : f[0];
    HORA[i] = c ? c.slice(11) : f[1];
  });
}
const corregida = (i) => ruta(i) in estado.fechas;
const fechaOriginal = (i) => (FOTOS[i][0] ? FOTOS[i][0].split('-').reverse().join('/') + (FOTOS[i][1] ? ' ' + FOTOS[i][1] : '') : 'sin fecha');
const esFav = (i) => estado.favoritas.has(ruta(i));
const esBorrar = (i) => estado.borrar.has(ruta(i));
function guardarEstado() {
  for (const r of estado.favoritas) estado.borrar.delete(r); // una favorita nunca se borra
  localStorage.setItem(K.fav, JSON.stringify([...estado.favoritas]));
  localStorage.setItem(K.borrar, JSON.stringify([...estado.borrar]));
  localStorage.setItem(K.grupos, JSON.stringify(estado.grupos));
  localStorage.setItem(K.desc, JSON.stringify(estado.desc));
  localStorage.setItem(K.descDias, JSON.stringify(estado.descDias));
  localStorage.setItem(K.fechas, JSON.stringify(estado.fechas));
}

// ── Utilidades ──
const n = (x, uno, varios) => x + ' ' + (x === 1 ? uno : varios);
const cuantas = (lista) => {
  const v = lista.filter((i) => FOTOS[i][4]).length;
  return n(lista.length - v, 'foto', 'fotos') + (v ? ' · ' + n(v, 'vídeo', 'vídeos') : '');
};
const fechaLarga = (dia) => {
  const [a, m, d] = dia.split('-').map(Number);
  return DIAS_SEMANA[(new Date(a, m - 1, d).getDay() + 6) % 7] + ', ' + d + ' de ' + MESES[m - 1] + ' de ' + a;
};
const fechaCorta = (i) => (DIA[i] ? DIA[i].split('-').reverse().join('/') + (HORA[i] ? ' ' + HORA[i].slice(0, 5) : '') : FOTOS[i][5]);
const sello = () => {
  const t = new Date(), d = (x) => String(x).padStart(2, '0');
  return t.getFullYear() + d(t.getMonth() + 1) + d(t.getDate()) + '-' + d(t.getHours()) + d(t.getMinutes()) + d(t.getSeconds());
};
function descargar(nombre, texto) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: 'text/plain' }));
  a.download = nombre;
  a.click();
}
let tAviso;
function aviso(texto) {
  const t = $('toast');
  t.textContent = texto;
  t.hidden = false;
  clearTimeout(tAviso);
  tAviso = setTimeout(() => (t.hidden = true), 4000);
}
// Guarda en la dirección dónde se está (#2019-05-12, #favoritas/2019-05, #grupos/<id>) para volver al recargar.
// location.replace y no history.replaceState: este último está prohibido en páginas file:// en algunos navegadores.
function marcarEnlace() {
  const clave = vista === 'grupos' ? 'grupos' + (grupoAbierto ? '/' + grupoAbierto : '')
    : (vista === 'favoritas' ? 'favoritas/' : '') + (diaElegido || mesActual || '');
  if (location.hash !== '#' + clave) location.replace('#' + clave);
}

// ── Vistas: todas, solo favoritas (su propio calendario) o grupos ──
let vista = 'todas', mesActual = null, diaElegido = null, grupoAbierto = null;
let fechadas = [], aparte = [], porDia = new Map(), porMes = new Map(), porAño = new Map(), meses = [], años = [];
function indexar() {
  aplicarFechas();
  fechadas = []; aparte = []; porDia = new Map(); porMes = new Map(); porAño = new Map();
  FOTOS.forEach((f, i) => {
    if (vista === 'favoritas' && !esFav(i)) return;
    if (!DIA[i]) aparte.push(i);
    else fechadas.push(i);
  });
  // Con fechas corregidas el orden de los ficheros ya no vale: se ordena por la fecha con la que salen.
  fechadas.sort((a, b) => (DIA[a] + HORA[a]).localeCompare(DIA[b] + HORA[b]) || a - b);
  for (const i of fechadas) {
    const d = DIA[i];
    if (!porDia.has(d)) porDia.set(d, []);
    porDia.get(d).push(i);
    porMes.set(d.slice(0, 7), (porMes.get(d.slice(0, 7)) || 0) + 1);
    porAño.set(d.slice(0, 4), (porAño.get(d.slice(0, 4)) || 0) + 1);
  }
  meses = [...porMes.keys()].sort();
  años = [...porAño.keys()].sort();
  if (!porMes.has(mesActual)) mesActual = meses[meses.length - 1] || null;
  if (diaElegido && !porDia.has(diaElegido)) diaElegido = null;
  if (grupoAbierto && !estado.grupos.some((g) => g.id === grupoAbierto)) grupoAbierto = null;
}
function cambiarVista(v) {
  vista = v;
  seleccion.clear();
  indexar();
  pintar(true);
}
/** Tras cualquier cambio: guardar, recalcular (las favoritas cambian su calendario) y volver a pintar sin mover la página. */
function cambio() {
  // Si el visor recorre el calendario, sigue a la foto que se está viendo (p. ej. si se le cambia la fecha).
  const enVisor = visor.classList.contains('abierto') && listaVisor === fechadas ? listaVisor[posVisor] : null;
  guardarEstado();
  indexar();
  if (enVisor !== null && fechadas.includes(enVisor)) {
    listaVisor = fechadas;
    posVisor = fechadas.indexOf(enVisor);
  }
  pintar(false);
}

function miniatura(i) {
  const f = FOTOS[i];
  if (f[3]) {
    const img = document.createElement('img');
    img.loading = 'lazy'; img.alt = ''; img.src = 'cache-fotos/miniaturas/' + f[3];
    return img;
  }
  const d = document.createElement('div');
  d.className = 'sin';
  d.textContent = f[4] ? '▶ vídeo' : 'sin miniatura';
  return d;
}
function mosaico(lista) {
  const m = document.createElement('div');
  m.className = 'mosaico' + (lista.length === 1 ? ' uno' : lista.length === 2 ? ' dos' : '');
  m.append(...lista.slice(0, 4).map(miniatura));
  return m;
}
function boton(texto, titulo, accion) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = texto; b.title = titulo;
  b.onclick = (e) => { e.stopPropagation(); accion(); };
  return b;
}
function parrafoDescripcion(texto) {
  const p = document.createElement('p');
  p.className = 'descripcion';
  p.textContent = texto;
  return p;
}

// ── Pintar ──
function pintar(arriba) {
  const y = scrollY;
  for (const b of document.querySelectorAll('.vistas button')) b.classList.toggle('activo', b.dataset.vista === vista);
  $('n-fav').textContent = ' ' + FOTOS.filter((f, i) => esFav(i)).length;
  $('n-grupos').textContent = ' ' + estado.grupos.length;
  const enCalendario = vista !== 'grupos';
  $('zona-calendario').hidden = !enCalendario || !meses.length;
  $('grupos').hidden = enCalendario;
  const vacio = $('vacio');
  vacio.hidden = true;
  if (enCalendario) {
    if (meses.length) pintarMes();
    else if (!aparte.length) {
      vacio.hidden = false;
      vacio.textContent = vista === 'favoritas' ? 'Aún no hay favoritas. Pulsa ☆ en una foto, o selecciona varias y pulsa «★ A favoritas».' : 'No hay fotos.';
    }
    pintarDia();
    pintarAparte();
  } else {
    pintarGrupos();
    $('aparte').hidden = true;
  }
  pintarPie();
  marcarEnlace();
  scrollTo(0, arriba ? 0 : y);
}
function pintarTiras() {
  const año = mesActual.slice(0, 4);
  $('años').replaceChildren(...años.map((a) => {
    const b = boton('', '', () => ir(meses.find((m) => m.startsWith(a))));
    b.innerHTML = a + '<small>' + porAño.get(a) + '</small>';
    b.className = a === año ? 'activo' : '';
    return b;
  }));
  $('meses').replaceChildren(...MESES.map((nombre, k) => {
    const clave = año + '-' + String(k + 1).padStart(2, '0');
    const b = boton('', '', () => ir(clave));
    b.innerHTML = nombre.slice(0, 3) + (porMes.has(clave) ? '<small>' + porMes.get(clave) + '</small>' : '');
    b.disabled = !porMes.has(clave);
    b.className = clave === mesActual ? 'activo' : '';
    return b;
  }));
}
function pintarMes() {
  const [a, m] = mesActual.split('-').map(Number);
  const delMes = fechadas.filter((i) => DIA[i].startsWith(mesActual));
  $('titulo-mes').innerHTML = (vista === 'favoritas' ? '★ ' : '') + MESES[m - 1][0].toUpperCase() + MESES[m - 1].slice(1) + ' de ' + a + '<small>' + cuantas(delMes) + '</small>';
  const pos = meses.indexOf(mesActual);
  $('mes-ant').disabled = pos <= 0;
  $('mes-sig').disabled = pos >= meses.length - 1;
  const celdas = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => {
    const e = document.createElement('div');
    e.className = 'semana'; e.textContent = d;
    return e;
  });
  const hueco = (new Date(a, m - 1, 1).getDay() + 6) % 7;
  for (let k = 0; k < hueco; k++) {
    const e = document.createElement('div');
    e.className = 'dia fuera';
    celdas.push(e);
  }
  const diasMes = new Date(a, m, 0).getDate();
  for (let d = 1; d <= diasMes; d++) {
    const clave = mesActual + '-' + String(d).padStart(2, '0');
    const lista = porDia.get(clave) || [];
    const celda = document.createElement('button');
    celda.className = 'dia' + (lista.length ? ' con' : ' vacio') + (clave === diaElegido ? ' elegido' : '');
    celda.innerHTML = '<span class="num">' + d + '</span>' + (lista.length ? '<span class="cuenta">' + lista.length + '</span>' : '');
    if (lista.length) {
      celda.prepend(mosaico(lista));
      if (vista === 'todas' && lista.some(esFav)) celda.insertAdjacentHTML('beforeend', '<span class="hay-fav" title="Tiene favoritas">★</span>');
      celda.title = fechaLarga(clave) + ': ' + cuantas(lista) + (estado.descDias[clave] ? '\\n' + estado.descDias[clave] : '');
      celda.onclick = () => elegirDia(clave, true);
    } else celda.disabled = true;
    celdas.push(celda);
  }
  $('rejilla').replaceChildren(...celdas);
  pintarTiras();
}
function pintarDia() {
  const det = $('detalle');
  const lista = diaElegido && porDia.get(diaElegido);
  det.hidden = !lista;
  if (!lista) return det.replaceChildren();
  det.replaceChildren();
  const cab = document.createElement('div');
  cab.className = 'cabecera';
  const h = document.createElement('h3');
  h.textContent = (vista === 'favoritas' ? '★ ' : '') + fechaLarga(diaElegido);
  const nota = document.createElement('span');
  nota.className = 'nota';
  nota.textContent = cuantas(lista);
  cab.append(h, nota,
    boton('✎ Describir el día', 'Descripción de este día', () => describirDia(diaElegido)),
    botonSeleccionarTodas(lista));
  det.append(cab);
  if (estado.descDias[diaElegido]) det.append(parrafoDescripcion(estado.descDias[diaElegido]));
  // Muchas fotos el 1 de enero suele ser una cámara que perdió la hora y volvió a su fecha de fábrica.
  if (diaElegido.endsWith('-01-01') && lista.length >= 100) {
    const p = document.createElement('p');
    p.className = 'aviso';
    p.textContent = 'Ojo: tantas fotos el 1 de enero suelen ser de una cámara que perdió la hora; su fecha real puede ser otra.';
    det.append(p);
  }
  det.append(listaDeFotos(lista, 'dia'));
}
function pintarAparte() {
  const sec = $('aparte');
  sec.hidden = !aparte.length;
  if (!aparte.length) return;
  sec.replaceChildren();
  const cab = document.createElement('div');
  cab.className = 'cabecera';
  const h = document.createElement('h3');
  h.textContent = 'Aparte: ' + cuantas(aparte);
  cab.append(h, botonSeleccionarTodas(aparte));
  const nota = document.createElement('div');
  nota.className = 'nota';
  nota.textContent = 'No están en el calendario porque no se les encontró fecha (o la que tienen es posterior a hoy).';
  sec.append(cab, nota, listaDeFotos(aparte, 'aparte'));
}
function fotosDeGrupo(g) {
  return g.fotos.map((r) => indicePorRuta.get(r)).filter((i) => i !== undefined).sort((a, b) => a - b);
}
function pintarGrupos() {
  const cont = $('grupos');
  const det = $('detalle');
  cont.replaceChildren();
  if (!estado.grupos.length) {
    const v = $('vacio');
    v.hidden = false;
    v.textContent = 'Aún no hay grupos ni álbumes. Selecciona fotos en el calendario (la casilla de cada foto) y elige «Añadir a grupo → Nuevo grupo…» o «📖 Crear álbum…».';
    det.hidden = true;
    return;
  }
  for (const g of estado.grupos) {
    const lista = fotosDeGrupo(g);
    const t = document.createElement('button');
    t.className = 'tarjeta-grupo' + (g.id === grupoAbierto ? ' activo' : '');
    t.onclick = () => { grupoAbierto = g.id; seleccion.clear(); pintar(false); $('detalle').scrollIntoView({ behavior: 'smooth' }); };
    const texto = document.createElement('div');
    texto.className = 'texto';
    const b = document.createElement('b');
    b.textContent = g.nombre;
    const s = document.createElement('small');
    s.textContent = cuantas(lista) + (g.descripcion ? ' · ' + g.descripcion : '');
    if (g.album) texto.append(Object.assign(document.createElement('span'), { className: 'es-album', textContent: '📖 Álbum para imprimir' }));
    texto.append(b, s);
    t.append(mosaico(lista), texto);
    cont.append(t);
  }
  const g = estado.grupos.find((x) => x.id === grupoAbierto);
  det.hidden = !g;
  if (!g) return det.replaceChildren();
  const lista = fotosDeGrupo(g);
  det.replaceChildren();
  const cab = document.createElement('div');
  cab.className = 'cabecera';
  const h = document.createElement('h3');
  h.textContent = (g.album ? '📖 ' : '') + g.nombre;
  const nota = document.createElement('span');
  nota.className = 'nota';
  const perdidas = g.fotos.length - lista.length;
  nota.textContent = cuantas(lista) + (perdidas ? ' (' + n(perdidas, 'ya no existe', 'ya no existen') + ')' : '');
  const acciones = document.createElement('div');
  acciones.className = 'grupo-acciones';
  acciones.append(
    boton('✎ Renombrar', 'Cambiar el nombre del grupo', async () => {
      const t = await editor('Nombre del grupo', g.nombre, true);
      if (t) { g.nombre = t; cambio(); }
    }),
    boton('✎ Describir el grupo', 'Descripción del grupo', async () => {
      const t = await editor('Descripción del grupo «' + g.nombre + '»', g.descripcion || '');
      if (t !== null) { g.descripcion = t; cambio(); }
    }),
    botonSeleccionarTodas(lista),
    boton(g.album ? 'Ya no es un álbum' : '📖 Hacer álbum', g.album
      ? 'Sigue siendo un grupo, pero no saldrá como álbum para imprimir'
      : 'Sale como álbum para imprimir con todas sus fotos (npm run proponer-albumes con la copia de «Exportar»)', () => {
      g.album = !g.album || undefined;
      cambio();
      aviso(g.album ? '«' + g.nombre + '» es ahora un álbum. ' + PASOS_ALBUM : '«' + g.nombre + '» ya no es un álbum.');
    }),
    boton('Eliminar el grupo', 'Las fotos no se borran: solo desaparece el grupo', () => {
      if (!confirm('¿Eliminar el grupo «' + g.nombre + '»? Las fotos no se borran.')) return;
      estado.grupos = estado.grupos.filter((x) => x !== g);
      grupoAbierto = null;
      cambio();
    }),
  );
  cab.append(h, nota, acciones);
  det.append(cab);
  if (g.descripcion) det.append(parrafoDescripcion(g.descripcion));
  det.append(listaDeFotos(lista, 'grupo'));
}

// ── Tarjetas de fotos ──
function listaDeFotos(lista, modo) {
  const cont = document.createElement('div');
  cont.className = 'fotos';
  cont.append(...lista.map((i) => {
    const f = FOTOS[i];
    const fig = document.createElement('figure');
    fig.className = 'foto' + (seleccion.has(i) ? ' sel' : '') + (esBorrar(i) ? ' borrar' : '');
    fig.dataset.i = i;
    const marco = document.createElement('div');
    marco.className = 'marco';
    marco.title = ruta(i);
    marco.append(miniatura(i));
    const casilla = document.createElement('label');
    casilla.className = 'casilla';
    casilla.title = 'Seleccionar (con Mayús, el tramo desde la anterior)';
    const c = document.createElement('input');
    c.type = 'checkbox';
    c.checked = seleccion.has(i);
    c.onclick = (e) => { e.stopPropagation(); alternarSeleccion(i, lista, e.shiftKey); };
    casilla.onclick = (e) => e.stopPropagation();
    casilla.append(c);
    marco.append(casilla);
    if (esFav(i)) marco.insertAdjacentHTML('beforeend', '<span class="estrella" title="Favorita">★</span>');
    marco.onclick = () => abrirVisor(lista, i);
    const pie = document.createElement('figcaption');
    const linea = document.createElement('div');
    linea.className = 'linea';
    const cuando = document.createElement('span');
    cuando.textContent = (corregida(i) ? '📅 ' : '') + (modo === 'dia' ? (HORA[i] || 'sin hora') + (f[4] ? ' · vídeo' : '') : fechaCorta(i));
    if (corregida(i)) cuando.title = 'Fecha corregida a mano (la de los ficheros: ' + fechaOriginal(i) + ')';
    const botones = document.createElement('span');
    botones.className = 'botones';
    const bFav = boton(esFav(i) ? '★' : '☆', esFav(i) ? 'Quitar de favoritas' : 'Añadir a favoritas (la protege del borrado)', () => ponerFavorita([i], !esFav(i)));
    bFav.classList.toggle('si', esFav(i));
    const bBorrar = boton('🗑', esFav(i) ? 'Es favorita: no se puede borrar' : esBorrar(i) ? 'Desmarcar' : 'Marcar para borrar', () => marcarBorrar([i], !esBorrar(i)));
    bBorrar.className = 'b-borrar' + (esBorrar(i) ? ' si' : '');
    bBorrar.disabled = esFav(i);
    botones.append(bFav, bBorrar, boton('✎', 'Describir esta foto', () => describir([i])), boton('📅', 'Cambiar la fecha', () => cambiarFecha([i])));
    linea.append(cuando, botones);
    pie.append(linea);
    if (estado.desc[ruta(i)]) {
      const d = document.createElement('div');
      d.className = 'desc';
      d.textContent = estado.desc[ruta(i)];
      d.title = estado.desc[ruta(i)];
      pie.append(d);
    }
    fig.append(marco, pie);
    return fig;
  }));
  return cont;
}

// ── Selección ──
const seleccion = new Set();
let ultimaSeleccion = null;
function alternarSeleccion(i, lista, tramo) {
  if (tramo && ultimaSeleccion !== null && lista.includes(ultimaSeleccion)) {
    const a = lista.indexOf(ultimaSeleccion), b = lista.indexOf(i);
    const valor = !seleccion.has(i) || seleccion.has(ultimaSeleccion);
    for (let k = Math.min(a, b); k <= Math.max(a, b); k++) valor ? seleccion.add(lista[k]) : seleccion.delete(lista[k]);
  } else if (seleccion.has(i)) seleccion.delete(i);
  else seleccion.add(i);
  ultimaSeleccion = i;
  pintarSeleccion();
}
function botonSeleccionarTodas(lista) {
  return boton('Seleccionar todas', 'Seleccionar todas las fotos de esta lista', () => {
    const todasSel = lista.every((i) => seleccion.has(i));
    for (const i of lista) todasSel ? seleccion.delete(i) : seleccion.add(i);
    pintarSeleccion();
  });
}
function pintarSeleccion() {
  for (const fig of document.querySelectorAll('figure.foto')) {
    const si = seleccion.has(Number(fig.dataset.i));
    fig.classList.toggle('sel', si);
    fig.querySelector('.casilla input').checked = si;
  }
  pintarPie();
}
function pintarPie() {
  const sel = [...seleccion];
  $('pie-sel').hidden = !sel.length;
  $('n-sel').textContent = n(sel.length, 'seleccionada', 'seleccionadas') + ':';
  $('quitar-grupo').hidden = !(vista === 'grupos' && grupoAbierto);
  const s = $('a-grupo');
  s.replaceChildren();
  s.append(new Option('Añadir a grupo o álbum…', ''), ...estado.grupos.map((g) => new Option((g.album ? '📖 ' : '') + g.nombre, g.id)), new Option('+ Nuevo grupo…', '+nuevo'));
  const marcadas = [...estado.borrar];
  const bytes = marcadas.reduce((t, r) => t + (FOTOS[indicePorRuta.get(r)]?.[7] || 0), 0);
  $('resumen-borrar').textContent = marcadas.length ? n(marcadas.length, 'marcada', 'marcadas') + ' para borrar · ' + Math.round(bytes / 1048576) + ' MB' : '';
  $('generar').disabled = !marcadas.length;
}

// ── Acciones (sobre una foto o sobre toda la selección) ──
function ponerFavorita(lista, si) {
  let quitadas = 0;
  for (const i of lista) {
    if (si) {
      if (estado.borrar.delete(ruta(i))) quitadas++;
      estado.favoritas.add(ruta(i));
    } else estado.favoritas.delete(ruta(i));
  }
  cambio();
  if (lista.length > 1 || quitadas) aviso((si ? n(lista.length, 'foto añadida', 'fotos añadidas') + ' a favoritas' : n(lista.length, 'foto quitada', 'fotos quitadas') + ' de favoritas') + (quitadas ? ' (' + quitadas + ' estaban marcadas para borrar: ya no)' : '') + '.');
}
function marcarBorrar(lista, si) {
  let protegidas = 0;
  for (const i of lista) {
    if (si && esFav(i)) { protegidas++; continue; }
    si ? estado.borrar.add(ruta(i)) : estado.borrar.delete(ruta(i));
  }
  cambio();
  if (protegidas) aviso(n(protegidas, 'es favorita', 'son favoritas') + ' y no se ' + (protegidas === 1 ? 'marca' : 'marcan') + ' para borrar. Quítalas antes de favoritas si de verdad quieres borrarlas.');
}
async function describir(lista) {
  const textos = new Set(lista.map((i) => estado.desc[ruta(i)] || ''));
  const t = await editor(lista.length === 1 ? 'Descripción de la foto (' + fechaCorta(lista[0]) + ')' : 'Descripción para ' + lista.length + ' fotos (sustituye la que tengan)', textos.size === 1 ? [...textos][0] : '');
  if (t === null) return;
  for (const i of lista) t ? (estado.desc[ruta(i)] = t) : delete estado.desc[ruta(i)];
  cambio();
}
async function describirDia(dia) {
  const t = await editor('Descripción del ' + fechaLarga(dia), estado.descDias[dia] || '');
  if (t === null) return;
  t ? (estado.descDias[dia] = t) : delete estado.descDias[dia];
  cambio();
}
async function añadirAGrupo(lista, id) {
  let g = estado.grupos.find((x) => x.id === id);
  if (id === '+nuevo') {
    const nombre = await editor('Nombre del nuevo grupo', '', true);
    if (!nombre) return;
    g = { id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nombre, descripcion: '', fotos: [] };
    estado.grupos.push(g);
  }
  if (!g) return;
  const antes = g.fotos.length;
  g.fotos = [...new Set([...g.fotos, ...lista.map(ruta)])];
  cambio();
  aviso(n(g.fotos.length - antes, 'foto añadida', 'fotos añadidas') + ' a «' + g.nombre + '»' + (g.fotos.length - antes < lista.length ? ' (las demás ya estaban)' : '') + '.');
}
// Un álbum es un grupo con «album: true»: proponer-albumes lo convierte en un álbum con todas sus
// fotos (las que se pueden imprimir), sin mínimo ni máximo, y el editor (npm run album) lo maqueta.
const PASOS_ALBUM = 'Para maquetarlo: «Exportar» (arriba) y las órdenes de álbumes que salen.';
async function crearAlbum(lista) {
  const dias = [...new Set(lista.map((i) => DIA[i]).filter(Boolean))].sort();
  const sugerido = dias.length ? (dias.length === 1 ? fechaLarga(dias[0]) : fechaLarga(dias[0]) + ' a ' + fechaLarga(dias.at(-1))) : '';
  const nombre = await editor('Nombre del álbum (' + n(lista.length, 'foto', 'fotos') + ')', sugerido.charAt(0).toUpperCase() + sugerido.slice(1), true);
  if (!nombre) return;
  const g = { id: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nombre, descripcion: '', fotos: [...new Set(lista.map(ruta))], album: true };
  estado.grupos.push(g);
  const videos = lista.filter((i) => FOTOS[i][4]).length;
  seleccion.clear();
  cambio();
  aviso('Álbum «' + nombre + '» creado con ' + n(g.fotos.length, 'foto', 'fotos') + (videos ? ' (' + n(videos, 'vídeo no se imprime', 'vídeos no se imprimen') + ')' : '') + '. Está en «Grupos». ' + PASOS_ALBUM);
}
function quitarDeGrupo(lista) {
  const g = estado.grupos.find((x) => x.id === grupoAbierto);
  if (!g) return;
  const fuera = new Set(lista.map(ruta));
  g.fotos = g.fotos.filter((r) => !fuera.has(r));
  seleccion.clear();
  cambio();
}
for (const b of document.querySelectorAll('#pie-sel button[data-acc]')) {
  b.onclick = () => {
    const lista = [...seleccion].sort((a, c) => a - c);
    const acc = b.dataset.acc;
    if (acc === 'fav') ponerFavorita(lista, true);
    else if (acc === 'nofav') ponerFavorita(lista, false);
    else if (acc === 'borrar') marcarBorrar(lista, true);
    else if (acc === 'noborrar') marcarBorrar(lista, false);
    else if (acc === 'describir') describir(lista);
    else if (acc === 'fecha') cambiarFecha(lista);
    else if (acc === 'quitar-grupo') quitarDeGrupo(lista);
    else if (acc === 'album') crearAlbum(lista);
    else if (acc === 'limpiar') { seleccion.clear(); pintarSeleccion(); }
  };
}
$('a-grupo').onchange = (e) => {
  const id = e.target.value;
  e.target.value = '';
  if (id) añadirAGrupo([...seleccion].sort((a, c) => a - c), id);
};

// ── Cambiar fecha ──
// Las fechas se tratan como hora local «de pared», sin zona: se calcula con UTC para que los cambios
// de hora de verano no muevan nada.
const aMs = (dia, hora) => {
  const [a, m, d] = dia.split('-').map(Number);
  const [h, mi, se] = (hora || '00:00:00').split(':').map(Number);
  return Date.UTC(a, m - 1, d, h, mi, se || 0);
};
const deMs = (ms) => new Date(ms).toISOString().slice(0, 19);
const ahoraLocal = () => deMs(Date.now() - new Date().getTimezoneOffset() * 60000);
const conSegundos = (h) => (h && h.length === 5 ? h + ':00' : h);
function desfase(ms) {
  const signo = ms < 0 ? 'hacia atrás' : 'hacia delante';
  let x = Math.abs(ms) / 1000;
  const dias = Math.floor(x / 86400); x -= dias * 86400;
  const horas = Math.floor(x / 3600); x -= horas * 3600;
  const minutos = Math.floor(x / 60), segundos = Math.round(x - minutos * 60);
  const partes = [];
  if (dias >= 365) partes.push('unos ' + n(Math.round(dias / 365.25 * 10) / 10, 'año', 'años').replace('.', ',') + ' (' + n(dias, 'día', 'días') + ')');
  else if (dias) partes.push(n(dias, 'día', 'días'));
  if (horas) partes.push(n(horas, 'hora', 'horas'));
  if (minutos) partes.push(n(minutos, 'minuto', 'minutos'));
  if (segundos && !dias) partes.push(n(segundos, 'segundo', 'segundos'));
  return partes.length ? partes.join(', ') + ' ' + signo : 'nada (misma fecha)';
}
let resolverFecha = null, listaFecha = [], refFecha = null;
const ordenFecha = (lista) => lista.filter((i) => DIA[i]).sort((a, b) => aMs(DIA[a], HORA[a]) - aMs(DIA[b], HORA[b]) || a - b);
/** Calcula las fechas nuevas según lo escrito en la ventana. Devuelve { nuevas: Map(i → fecha), error, resumen }. */
function calcularFechas() {
  const modo = document.querySelector('input[name="f-modo"]:checked').value;
  const nuevas = new Map();
  let resumen = '', saltadas = 0;
  if (modo === 'poner') {
    const dia = $('f-dia').value, hora = conSegundos($('f-hora').value);
    if (!dia) return { error: 'Escribe la fecha.' };
    for (const i of listaFecha) nuevas.set(i, dia + 'T' + (hora || HORA[i] || '00:00:00'));
    resumen = (listaFecha.length === 1 ? 'Pasará' : 'Pasarán ' + listaFecha.length + ' fotos') + ' al ' + fechaLarga(dia) + (hora ? ' · ' + hora : '') + '.';
  } else {
    const dia = $('f-mdia').value, hora = conSegundos($('f-mhora').value);
    if (!dia || !hora) return { error: 'Escribe la fecha y la hora reales de la foto de referencia.' };
    const d = aMs(dia, hora) - aMs(DIA[refFecha], HORA[refFecha]);
    for (const i of listaFecha) {
      if (!DIA[i]) { saltadas++; continue; }
      nuevas.set(i, deMs(aMs(DIA[i], HORA[i]) + d));
    }
    resumen = 'Se ' + (nuevas.size === 1 ? 'moverá' : 'moverán ' + nuevas.size + ' fotos') + ': ' + desfase(d) + '.' +
      (saltadas ? ' ' + n(saltadas, 'foto no tiene', 'fotos no tienen') + ' fecha y no se ' + (saltadas === 1 ? 'mueve' : 'mueven') + '.' : '');
  }
  const ahora = ahoraLocal();
  const fechas = [...nuevas.values()];
  if (fechas.some((f) => f > ahora)) return { error: 'Alguna foto quedaría en el futuro.', resumen };
  if (fechas.some((f) => f < '1900')) return { error: 'Alguna foto quedaría antes de 1900.', resumen };
  return { nuevas, resumen };
}
function refrescarFecha() {
  const r = calcularFechas();
  $('f-resumen').textContent = r.resumen || '';
  $('f-error').textContent = r.error || '';
}
function pedirFecha(lista) {
  listaFecha = lista;
  const conFecha = ordenFecha(lista);
  refFecha = conFecha[0] ?? null;
  const ultima = conFecha[conFecha.length - 1];
  const sinFecha = lista.length - conFecha.length;
  $('f-titulo').textContent = lista.length === 1 ? 'Cambiar la fecha de la foto' : 'Cambiar la fecha de ' + lista.length + ' fotos';
  $('f-actual').textContent = lista.length === 1
    ? 'Ahora: ' + (DIA[lista[0]] ? fechaLarga(DIA[lista[0]]) + (HORA[lista[0]] ? ' · ' + HORA[lista[0]] : '') : 'sin fecha') +
      (corregida(lista[0]) ? ' (corregida a mano; la de los ficheros: ' + fechaOriginal(lista[0]) + ')' : '')
    : (refFecha !== null ? 'Ahora van del ' + fechaCorta(refFecha) + ' al ' + fechaCorta(ultima) : '') +
      (sinFecha ? (refFecha !== null ? ' y ' : '') + n(sinFecha, 'no tiene fecha', 'no tienen fecha') : '') + '.';
  $('f-dia').value = lista.length === 1 ? DIA[lista[0]] || '' : '';
  $('f-hora').value = lista.length === 1 ? HORA[lista[0]] || '' : '';
  const mover = $('f-modo-mover').querySelector('input');
  mover.disabled = refFecha === null;
  document.querySelector('input[name="f-modo"][value="poner"]').checked = true;
  $('f-ref').textContent = refFecha === null ? '' : (lista.length === 1 ? 'Esta foto' : 'La primera (la del ' + fechaCorta(refFecha) + ')');
  $('f-mdia').value = refFecha === null ? '' : DIA[refFecha];
  $('f-mhora').value = refFecha === null ? '' : HORA[refFecha] || '00:00:00';
  $('f-quitar').hidden = !lista.some(corregida);
  refrescarFecha();
  $('fecha').classList.add('abierta');
  $('f-dia').focus();
  return new Promise((res) => {
    resolverFecha = (valor) => {
      $('fecha').classList.remove('abierta');
      resolverFecha = null;
      res(valor);
    };
  });
}
for (const id of ['f-dia', 'f-hora', 'f-mdia', 'f-mhora']) $(id).addEventListener('input', refrescarFecha);
for (const r of document.querySelectorAll('input[name="f-modo"]')) r.addEventListener('change', refrescarFecha);
// Al tocar los campos de un modo, ese modo queda elegido.
$('f-dia').addEventListener('focus', () => { document.querySelector('input[name="f-modo"][value="poner"]').checked = true; refrescarFecha(); });
$('f-mdia').addEventListener('focus', () => { if (refFecha !== null) { document.querySelector('input[name="f-modo"][value="mover"]').checked = true; refrescarFecha(); } });
$('f-aplicar').onclick = () => {
  const r = calcularFechas();
  if (r.error) return refrescarFecha();
  resolverFecha?.(r.nuevas);
};
$('f-quitar').onclick = () => resolverFecha?.('quitar');
$('f-cancelar').onclick = () => resolverFecha?.(null);
async function cambiarFecha(lista) {
  const r = await pedirFecha(lista);
  if (!r) return;
  if (r === 'quitar') {
    const quitadas = lista.filter(corregida);
    for (const i of quitadas) delete estado.fechas[ruta(i)];
    seleccion.clear();
    cambio();
    return aviso(n(quitadas.length, 'foto vuelve', 'fotos vuelven') + ' a la fecha de los ficheros.');
  }
  for (const [i, f] of r) {
    // Si la fecha nueva es la de los ficheros, no hace falta guardarla como corrección.
    const original = FOTOS[i][0] && FOTOS[i][0] + 'T' + (FOTOS[i][1] || '00:00:00');
    if (f === original) delete estado.fechas[ruta(i)];
    else estado.fechas[ruta(i)] = f;
  }
  seleccion.clear();
  cambio();
  const primera = [...r.values()].sort()[0];
  aviso(n(r.size, 'foto cambiada', 'fotos cambiadas') + (primera ? ' (desde el ' + fechaLarga(primera.slice(0, 10)) + ')' : '') + '. Para guardarlo en los JPG: «Exportar».');
}

// ── Editor de textos ──
let resolverEditor = null;
function editor(titulo, texto, unaLinea) {
  $('e-titulo').textContent = titulo;
  const t = $('e-texto');
  t.value = texto;
  t.rows = unaLinea ? 1 : 5;
  $('editor').classList.add('abierta');
  t.focus();
  t.select();
  return new Promise((res) => {
    resolverEditor = (valor) => {
      $('editor').classList.remove('abierta');
      resolverEditor = null;
      res(valor === null ? null : unaLinea ? valor.replace(/\\s+/g, ' ').trim() : valor.trim());
    };
  });
}
$('e-guardar').onclick = () => resolverEditor?.($('e-texto').value);
$('e-cancelar').onclick = () => resolverEditor?.(null);

// ── Navegación del calendario ──
function elegirDia(dia, desplazar) {
  diaElegido = dia;
  seleccion.clear();
  pintar(false);
  if (desplazar) $('detalle').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function ir(mes, dia) {
  if (!mes) return;
  mesActual = mes;
  diaElegido = dia && porDia.has(dia) ? dia : null;
  seleccion.clear();
  pintar(false);
}
function moverMes(d) {
  const nuevo = meses[meses.indexOf(mesActual) + d];
  if (nuevo) ir(nuevo);
}
$('mes-ant').onclick = () => moverMes(-1);
$('mes-sig').onclick = () => moverMes(1);
for (const b of document.querySelectorAll('.vistas button')) b.onclick = () => cambiarVista(b.dataset.vista);

// ── Visor: recorre la lista en orden; en el calendario, al acabar un día sigue con el siguiente ──
const visor = $('visor');
let listaVisor = [], posVisor = 0;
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
  const i = listaVisor[posVisor];
  const f = FOTOS[i];
  const medio = $('v-medio');
  medio.replaceChildren();
  medio.classList.toggle('borrar', esBorrar(i));
  if (f[4]) {
    const v = document.createElement('video');
    v.src = f[2]; v.controls = true; v.autoplay = true;
    v.onerror = () => { medio.innerHTML = '<p>El navegador no puede reproducir este vídeo. Usa «Abrir el original».</p>'; };
    medio.append(v);
  } else {
    const img = document.createElement('img');
    img.src = f[2]; img.alt = '';
    medio.append(img);
    const sig = FOTOS[listaVisor[posVisor + 1]];
    if (sig && !sig[4]) new Image().src = sig[2];
  }
  giroDe(i);
  const delDia = DIA[i] && porDia.get(DIA[i]);
  $('v-fecha').textContent = (corregida(i) ? '📅 ' : '') + (DIA[i] ? fechaLarga(DIA[i]) + (HORA[i] ? ' · ' + HORA[i] : '') : f[5]);
  $('v-fecha').title = corregida(i) ? 'Fecha corregida a mano (la de los ficheros: ' + fechaOriginal(i) + ')' : '';
  $('v-pos').textContent = delDia && listaVisor === fechadas
    ? (delDia.indexOf(i) + 1) + ' de ' + delDia.length + ' del día'
    : (posVisor + 1) + ' de ' + listaVisor.length;
  $('v-texto').textContent = estado.desc[ruta(i)] || '';
  $('v-fav').textContent = esFav(i) ? '★ Favorita' : '☆ Favorita';
  $('v-fav').classList.toggle('si', esFav(i));
  $('v-borrar').textContent = esFav(i) ? '🗑 Protegida' : esBorrar(i) ? '🗑 Marcada para borrar' : '🗑 Borrar';
  $('v-borrar').classList.toggle('si', esBorrar(i));
  $('v-borrar').disabled = esFav(i);
  $('v-abrir').href = f[2];
  $('v-abrir').title = ruta(i);
  $('v-ant').disabled = posVisor === 0;
  $('v-sig').disabled = posVisor === listaVisor.length - 1;
}
function abrirVisor(lista, i) {
  // En el calendario se recorre todo en orden, no solo el día.
  listaVisor = porDia.has(DIA[i]) && lista !== aparte && vista !== 'grupos' ? fechadas : lista;
  posVisor = listaVisor.indexOf(i);
  visor.classList.add('abierto');
  document.body.style.overflow = 'hidden';
  mostrar();
}
function cerrarVisor() {
  visor.classList.remove('abierto');
  document.body.style.overflow = '';
  $('v-medio').replaceChildren(); // para el vídeo si se estaba reproduciendo
  // El calendario se queda en el día de la última foto vista.
  const dia = DIA[listaVisor[posVisor]];
  if (listaVisor === fechadas && dia !== diaElegido && porDia.has(dia)) ir(dia.slice(0, 7), dia);
}
function mover(d) {
  const nueva = posVisor + d;
  if (nueva < 0 || nueva >= listaVisor.length) return;
  posVisor = nueva;
  mostrar();
}
const actual = () => listaVisor[posVisor];
$('v-ant').onclick = () => mover(-1);
$('v-sig').onclick = () => mover(1);
$('v-cerrar').onclick = cerrarVisor;
$('v-izq').onclick = () => girar(-90);
$('v-der').onclick = () => girar(90);
$('v-fav').onclick = () => { ponerFavorita([actual()], !esFav(actual())); mostrar(); };
$('v-borrar').onclick = () => { marcarBorrar([actual()], !esBorrar(actual())); mostrar(); };
$('v-desc').onclick = async () => { await describir([actual()]); mostrar(); };
$('v-cfecha').onclick = async () => { await cambiarFecha([actual()]); if (visor.classList.contains('abierto')) mostrar(); };
visor.addEventListener('click', (e) => { if (e.target === visor || e.target.id === 'v-medio') cerrarVisor(); });

document.addEventListener('keydown', (e) => {
  if (resolverFecha) {
    if (e.key === 'Escape') resolverFecha(null);
    else if (e.key === 'Enter') $('f-aplicar').click();
    else return;
    e.preventDefault();
    return;
  }
  if (resolverEditor) {
    if (e.key === 'Escape') resolverEditor(null);
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || $('e-texto').rows === 1)) resolverEditor($('e-texto').value);
    else return;
    e.preventDefault();
    return;
  }
  if (e.altKey || e.ctrlKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox') return;
  const tecla = e.key.toLowerCase();
  const ventana = document.querySelector('#orden.abierta, #exportado.abierta');
  if (ventana) {
    if (e.key === 'Escape') ventana.classList.remove('abierta');
    return;
  }
  if (visor.classList.contains('abierto')) {
    if (e.key === 'ArrowLeft') mover(-1);
    else if (e.key === 'ArrowRight') mover(1);
    else if (e.key === 'Escape') cerrarVisor();
    else if (tecla === 'f') $('v-fav').click();
    else if (tecla === 'b') { if (!esFav(actual())) $('v-borrar').click(); else aviso('Es favorita: no se puede marcar para borrar.'); }
    else if (tecla === 'd') $('v-desc').click();
    else if (tecla === 'c') $('v-cfecha').click();
    else if (tecla === 'r') girar(e.shiftKey ? -90 : 90);
    else return;
  } else if (e.key === 'Escape' && seleccion.size) {
    seleccion.clear();
    pintarSeleccion();
  } else if (vista !== 'grupos' && e.key === 'ArrowLeft') moverMes(-1);
  else if (vista !== 'grupos' && e.key === 'ArrowRight') moverMes(1);
  else return;
  e.preventDefault();
});

// ── Borrar: orden de PowerShell que manda las marcadas a la papelera ──
let nombreOrden = '';
function orden() {
  // Las favoritas nunca, aunque algo las hubiera dejado marcadas.
  const rutas = [...estado.borrar].filter((r) => !estado.favoritas.has(r) && indicePorRuta.has(r)).map((r) => "  '" + r.replaceAll("'", "''") + "'");
  return ['Add-Type -AssemblyName Microsoft.VisualBasic', '$ficheros = @(', ...rutas, ')', '$n = 0',
    'foreach ($f in $ficheros) {',
    '  if (Test-Path -LiteralPath $f) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($f, "OnlyErrorDialogs", "SendToRecycleBin"); $n++; "A la papelera: $f" }',
    '}',
    '"Listo: $n de " + $ficheros.Count + " ficheros enviados a la papelera."'].join('\\r\\n');
}
$('generar').onclick = () => {
  // Nombre con fecha y hora: así el navegador no lo renombra a «(1)» y la línea de abajo siempre acierta.
  nombreOrden = 'mandar-a-la-papelera-' + sello() + '.ps1';
  $('cuantas').textContent = [...estado.borrar].filter((r) => !estado.favoritas.has(r)).length;
  $('nombre').textContent = nombreOrden;
  $('comando').textContent =
    // Windows sabe dónde está la carpeta de Descargas (puede estar en otra unidad, como E:).
    'powershell -NoProfile -ExecutionPolicy Bypass -File "$((New-Object -ComObject Shell.Application).NameSpace(' + "'shell:Downloads'" + ').Self.Path)\\\\' + nombreOrden + '"';
  $('orden').classList.add('abierta');
};
$('cerrar-orden').onclick = () => $('orden').classList.remove('abierta');
$('copiar').onclick = () => navigator.clipboard.writeText($('comando').textContent)
  .catch(() => { getSelection().selectAllChildren($('comando')); document.execCommand('copy'); });
$('descargar').onclick = () => descargar(nombreOrden, '\\ufeff' + orden());

// ── Copia de seguridad de lo decidido (y entrada para escribir las descripciones en los ficheros) ──
$('exportar').onclick = () => {
  const nombre = 'datos-fotos-' + sello() + '.json';
  descargar(nombre, JSON.stringify({
    tipo: 'datos-fotos', version: 1, origen: ORIGEN, exportado: new Date().toISOString(),
    favoritas: [...estado.favoritas], borrar: [...estado.borrar], grupos: estado.grupos,
    descripciones: estado.desc, descripcionesDias: estado.descDias, fechas: estado.fechas,
  }, null, 2));
  // Windows sabe dónde está la carpeta de Descargas (puede estar en otra unidad, como E:).
  const ruta = '"$((New-Object -ComObject Shell.Application).NameSpace(' + "'shell:Downloads'" + ').Self.Path)\\\\' + nombre + '"';
  $('x-nombre').textContent = nombre;
  $('x-probar').textContent = 'npm run escribir-en-fotos -- --datos ' + ruta + ' --probar';
  $('x-escribir').textContent = 'npm run escribir-en-fotos -- --datos ' + ruta;
  $('x-proponer').textContent = 'npm run proponer-albumes -- --datos ' + ruta;
  $('exportado').classList.add('abierta');
};
$('cerrar-exportado').onclick = () => $('exportado').classList.remove('abierta');
$('x-copiar').onclick = () => navigator.clipboard.writeText($('x-probar').textContent + '\\n' + $('x-escribir').textContent).catch(() => {});
$('x-copiar-albumes').onclick = () => navigator.clipboard.writeText($('x-proponer').textContent + '\\nnpm run album').catch(() => {});
$('importar').onclick = () => $('fichero').click();
$('fichero').onchange = async (e) => {
  const fichero = e.target.files[0];
  e.target.value = '';
  if (!fichero) return;
  let d;
  try { d = JSON.parse(await fichero.text()); } catch { return aviso('Ese fichero no es un .json válido.'); }
  if (d?.tipo !== 'datos-fotos' || !Array.isArray(d.favoritas) || !Array.isArray(d.grupos)) return aviso('Ese fichero no es una copia de «Exportar».');
  if (d.origen !== ORIGEN && !confirm('La copia es de otra carpeta de fotos (' + d.origen + '). ¿Importarla igualmente?')) return;
  if (!confirm('Se sustituyen las favoritas, grupos, descripciones, fechas y marcas de este navegador por las de la copia (' + (d.exportado || '') + '). ¿Seguir?')) return;
  estado.favoritas = new Set(d.favoritas);
  estado.borrar = new Set((d.borrar || []).filter((r) => indicePorRuta.has(r)));
  estado.grupos = d.grupos;
  estado.desc = d.descripciones || {};
  estado.descDias = d.descripcionesDias || {};
  estado.fechas = d.fechas || {};
  cambio();
  aviso('Copia importada.');
};

// ── Inicio ──
document.getElementById('resumen').textContent = ORIGEN_RELATIVO + ' · ' + cuantas(FOTOS.map((f, i) => i).filter((i) => FOTOS[i][0])) +
  (FOTOS.some((f) => !f[0]) ? ' · ' + FOTOS.filter((f) => !f[0]).length + ' aparte' : '') + '. Pulsa un día para ver sus fotos.';
// Al abrir: lo que diga la dirección (#2019-05-12, #favoritas/2019-05, #grupos/<id>); si no, el mes más reciente.
{
  let pedido = decodeURIComponent(location.hash.slice(1));
  if (pedido.startsWith('grupos')) { vista = 'grupos'; grupoAbierto = pedido.split('/')[1] || null; pedido = ''; }
  else if (pedido.startsWith('favoritas')) { vista = 'favoritas'; pedido = pedido.split('/')[1] || ''; }
  indexar();
  if (porDia.has(pedido)) { mesActual = pedido.slice(0, 7); diaElegido = pedido; }
  else if (porMes.has(pedido)) mesActual = pedido;
  pintar(true);
}
</script>
</body>
</html>
`;

await writeFile(destino, html);
console.log(
  `${nFechadas} con fecha · ${todas.length - nFechadas} aparte · ${hechas} miniaturas nuevas · ${sinMiniatura.size} sin miniatura (vídeos o ilegibles)`,
);
if (desaparecidas) {
  console.log(`⚠ ${desaparecidas} ya no existen y no salen: ejecuta \`npm run actualizar-fotos\` para poner al día los datos.`);
}
console.log('→ privado/calendario-fotos.html (ábrela con doble clic)');
