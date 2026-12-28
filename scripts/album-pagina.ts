// HTML del editor de álbumes (privado/album.html): estilos, estructura y el script del editor
// (scripts/album-editor.js) con las funciones de maquetado de src/lib/album-maqueta.ts.
// Aparte de scripts/album.ts para poder generar la página con datos de prueba.
import { readFile } from 'node:fs/promises';
import { avisosElemento, encuadre, maquetarPagina, marcos, pppEfectivos } from '../src/lib/album-maqueta.ts';

export interface DatosEditor {
  origen: string;
  productos: unknown[];
  albumes: { id: string; titulo: string; tipo: string; n: number; inicial: unknown }[];
  fotos: Record<string, { u: string; k?: string; m: string; w: number; h: number; dia?: string; pie?: string; fav?: boolean; alt?: string[] }>;
}

export async function paginaAlbum(datos: DatosEditor): Promise<string> {
  // JSON dentro de <script>: se escapa «<» para que ningún texto pueda cerrar la etiqueta.
  const enScript = (v: unknown) => JSON.stringify(v).replaceAll('<', '\\u003c');
  // Las funciones de maquetado se copian tal cual: Node ya les ha quitado los tipos.
  const funciones = [marcos, maquetarPagina, encuadre, pppEfectivos, avisosElemento].map((f) => f.toString()).join('\n\n');
  const editor = await readFile(new URL('./album-editor.js', import.meta.url), 'utf8');
  // Etiquetas y grupos: el mismo código en el calendario, revisar-fotos y el álbum.
  const etiquetas = await readFile(new URL('./etiquetas-pagina.js', import.meta.url), 'utf8');
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Álbum</title>
<style>
  [hidden] { display: none !important; }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body { font: 14px/1.4 system-ui, sans-serif; color: #222; background: #e9e7e2; display: grid; grid-template-rows: auto 1fr; overflow: hidden; }
  button, select, input, textarea { font: inherit; }
  button { cursor: pointer; padding: 4px 10px; border: 1px solid #bbb; border-radius: 6px; background: #fff; }
  button:disabled { opacity: .45; cursor: default; }
  button.activo { background: #2f5d8a; border-color: #2f5d8a; color: #fff; }
  header { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; padding: 8px 14px; background: #fff; border-bottom: 1px solid #ccc; }
  header h1 { font-size: 17px; margin: 0 6px 0 0; }
  header select#album { max-width: 340px; }
  #resumen { color: #666; font-size: 13px; }
  .hueco { flex: 1; }
  main { display: grid; grid-template-columns: 170px 1fr 300px; min-height: 0; }
  #lista-paginas { overflow-y: auto; padding: 10px 8px; background: #f4f3ef; border-right: 1px solid #ccc; }
  .mini-pliego { display: flex; gap: 2px; align-items: flex-end; justify-content: center; padding: 6px 4px 2px; border-radius: 6px; cursor: pointer; flex-wrap: wrap; }
  .mini-pliego small { width: 100%; text-align: center; color: #777; font-size: 11px; }
  .mini-pliego.actual { background: #d7e3f0; }
  .mini-pagina { position: relative; background: #fff; box-shadow: 0 0 0 1px #ccc; overflow: hidden; }
  .mini-foto { position: absolute; background: #bbb center / cover; }
  .mini-texto { position: absolute; background: repeating-linear-gradient(#999 0 1px, transparent 1px 3px); opacity: .6; }
  #centro { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; min-height: 0; overflow: hidden; }
  .navegar { display: flex; gap: 10px; align-items: center; margin-bottom: 10px; }
  #rotulo-pliego { min-width: 120px; text-align: center; color: #555; }
  #pliego { display: flex; gap: 0; box-shadow: 0 2px 14px rgba(0,0,0,.25); touch-action: none; user-select: none; }
  .pagina { position: relative; background: #fff; overflow: hidden; }
  .pagina.activa { outline: 2px solid #2f5d8a; outline-offset: -2px; z-index: 1; }
  .impresion .pagina.activa { outline: none; }
  .el { position: absolute; }
  .el.foto { background: #ddd; cursor: move; }
  .el.foto .caja { position: absolute; inset: 0; overflow: hidden; }
  .el.recorte .caja { overflow: visible; }
  .el.foto img { position: absolute; max-width: none; pointer-events: none; }
  .el.texto { white-space: pre-wrap; overflow-wrap: break-word; line-height: 1.2; cursor: move; }
  .el.texto.vacio { outline: 1px dashed #aaa; }
  .el.sin-foto { display: flex; align-items: center; justify-content: center; color: #a00; font-size: 12px; background: #f6e3e3; }
  /* Avisos: una capa por encima de la foto (la caja de la imagen taparía un borde del propio elemento). */
  .el.foto.ambar::after, .el.foto.rojo::after { content: ''; position: absolute; inset: 0; pointer-events: none; }
  .el.foto.ambar::after { box-shadow: inset 0 0 0 3px #e39b1f; }
  .el.foto.rojo::after { box-shadow: inset 0 0 0 3px #d23a2a; }
  .el.texto.ambar, .el.texto.rojo { outline: 2px solid #d23a2a; }
  .el.sel { outline: 2px solid #2f8ae0; z-index: 5; }
  .el.recorte { outline: 2px dashed #e0782f; cursor: grab; }
  .el.recorte img { opacity: .9; outline: 1px solid #e0782f; }
  .asa { position: absolute; width: 12px; height: 12px; background: #fff; border: 2px solid #2f8ae0; border-radius: 2px; z-index: 6; }
  .asa.nw { left: -7px; top: -7px; cursor: nwse-resize; } .asa.se { right: -7px; bottom: -7px; cursor: nwse-resize; }
  .asa.ne { right: -7px; top: -7px; cursor: nesw-resize; } .asa.sw { left: -7px; bottom: -7px; cursor: nesw-resize; }
  .guia { position: absolute; pointer-events: none; }
  .guia.corte { box-shadow: 0 0 0 9999px rgba(255,255,255,.55); outline: 1px solid rgba(210,58,42,.7); }
  .guia.margen { outline: 1px dashed rgba(47,93,138,.55); }
  .guia.lomo.derecha { background: linear-gradient(to right, transparent, rgba(0,0,0,.12)); }
  .guia.lomo.izquierda { background: linear-gradient(to left, transparent, rgba(0,0,0,.12)); }
  #panel { overflow-y: auto; background: #fff; border-left: 1px solid #ccc; padding: 4px 12px 20px; }
  #panel section { border-bottom: 1px solid #eee; padding: 8px 0 10px; }
  #panel h3 { font-size: 14px; margin: 4px 0 8px; }
  .fila { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 6px 0; }
  .campo { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: #555; }
  .campo input[type=number] { width: 70px; }
  .campo input[type=range] { width: 260px; }
  textarea { width: 100%; resize: vertical; }
  .nota { color: #666; font-size: 12px; margin: 4px 0; }
  .aviso-rojo { color: #b3261e; font-size: 12px; margin: 4px 0; }
  .aviso-ambar { color: #9a5b00; font-size: 12px; margin: 4px 0; }
  .rejilla { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
  .rejilla.grande { grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); }
  button.mini { position: relative; padding: 0; aspect-ratio: 1; overflow: hidden; border-radius: 4px; background: #eee; font-size: 10px; color: #888; }
  button.mini img { width: 100%; height: 100%; object-fit: cover; display: block; }
  button.mini .fav { position: absolute; top: 2px; right: 4px; color: #f2b01e; text-shadow: 0 0 2px #000; }
  dialog { border: none; border-radius: 10px; padding: 18px 20px; max-width: min(900px, 92vw); box-shadow: 0 6px 30px rgba(0,0,0,.3); }
  dialog::backdrop { background: rgba(0,0,0,.35); }
  dialog h2 { margin: 0 0 10px; font-size: 18px; }
  #opciones-cambiar { max-height: 65vh; overflow-y: auto; }
  code.orden { display: block; padding: 8px; background: #f3f3f3; border-radius: 6px; word-break: break-all; margin: 8px 0; }
  #aviso { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); background: #333; color: #fff; padding: 8px 16px; border-radius: 8px; opacity: 0; transition: opacity .2s; pointer-events: none; z-index: 20; }
  #aviso.visible { opacity: .95; }
</style>
</head>
<body>
<header>
  <h1>Álbum</h1>
  <select id="album" title="Álbum propuesto (✎: ya editado en este navegador)"></select>
  <select id="producto" title="Tamaño del álbum (medidas provisionales hasta confirmarlas con la tienda)"></select>
  <span id="resumen"></span>
  <button id="ir-aviso" hidden></button>
  <span class="hueco"></span>
  <button id="deshacer" title="Deshacer (Ctrl+Z)">↶ Deshacer</button>
  <button id="rehacer" title="Rehacer (Ctrl+Y)">↷ Rehacer</button>
  <button id="vista" title="Ver las páginas como quedarán impresas, sin guías">Vista de impresión</button>
  <button id="restablecer" title="Volver a la propuesta inicial">Restablecer</button>
  <button id="importar" title="Recuperar un álbum exportado">Importar</button>
  <button id="exportar" title="Descargar el álbum para hacer el PDF">Exportar</button>
  <input type="file" id="fichero" accept=".json" hidden>
</header>
<main>
  <nav id="lista-paginas"></nav>
  <div id="centro">
    <div class="navegar"><button id="anterior" title="Anterior (RePág)">‹</button><span id="rotulo-pliego"></span><button id="siguiente" title="Siguiente (AvPág)">›</button></div>
    <div id="pliego"></div>
  </div>
  <aside id="panel"></aside>
</main>
<dialog id="cambiar">
  <h2>Cambiar la foto por…</h2>
  <div id="opciones-cambiar"></div>
  <p><button data-cerrar>Cancelar</button></p>
</dialog>
<dialog id="exportado">
  <h2>Álbum exportado</h2>
  <p>Se ha descargado <b id="x-nombre"></b> en tu carpeta de Descargas. Tiene la maqueta y los textos del álbum: no lo subas a ningún sitio.</p>
  <p>Para hacer el PDF y las imágenes de cada página, abre PowerShell en la carpeta del proyecto y ejecuta:</p>
  <code class="orden" id="x-orden"></code>
  <p><button id="x-copiar">Copiar la orden</button> <button data-cerrar>Cerrar</button></p>
</dialog>
<div id="aviso"></div>
<script>
${etiquetas}
</script>
<script>
const DATOS = ${enScript(datos)};

${funciones}

${editor}
</script>
</body>
</html>
`;
}
