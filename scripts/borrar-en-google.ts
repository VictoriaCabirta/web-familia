// Genera privado/borrar-en-google.html: qué fotos y vídeos se pueden borrar en cada cuenta de
// Google Fotos sin perder nada que se quiera conservar. Sin IA y sin conexión: no abre Google,
// solo compara lo que hay en la carpeta de Takeout con lo que había antes de la limpieza.
//
//   npm run borrar-en-google
//
// Lo que se borró en local (con el .ps1 de revisar-fotos) sigue en Google. La página lo reparte en:
//   - se puede borrar: la copia que se guarda está en otra cuenta, o se quitó al revisar;
//   - mirar antes: casi igual a una que se guarda en la misma cuenta (puede ser la misma foto de Google);
//   - no borrar: es la misma foto de Google que una que se guarda (Takeout la exportó dos veces,
//     o es la original de una editada). Borrarla allí borraría también la que se quiere conservar.
// Las fotos que se borraron en local se conocen por privado/cache-fotos/huellas.json (ordenar-fotos
// apunta ahí todo lo que ha visto), y su fecha y la de subida, por los .json de Takeout que quedan.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cuentaDe, decidir, type Decision, FIN_ALTA_CALIDAD_GRATIS, type Fichero, indexar } from '../src/lib/borrar-en-google.ts';
import { buscarJsonTakeout, fechaDeTakeout } from '../src/lib/fotos-fecha.ts';
import { existe, nombreMiniatura, VIDEOS } from './miniaturas-fotos.ts';

const ZONA = 'Europe/Madrid';
const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');
const destino = join(privado, 'borrar-en-google.html');
const carpetaMiniaturas = join(privado, 'cache-fotos', 'miniaturas');

interface Calendario {
  origen: string;
  dias: Record<string, { ruta: string; origen?: string }[]>;
  sinFecha: string[];
  fueraDeRango: { ruta: string; origen?: string }[];
}
const calendario: Calendario = await readFile(join(privado, 'calendario-fotos.json'), 'utf8')
  .then((t) => JSON.parse(t))
  .catch(() => {
    console.error('✗ Falta privado/calendario-fotos.json: ejecuta antes `npm run ordenar-fotos`.');
    process.exit(1);
  });
const origen = calendario.origen;
const huellas: Record<string, { tamaño: number; pixeles: number; dhash: string | null; sha?: string }> = await readFile(
  join(privado, 'cache-fotos', 'huellas.json'),
  'utf8',
).then(JSON.parse, () => ({}));

const cuentas = (await readdir(origen, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const rutas = Object.keys(huellas).filter((r) => cuentas.includes(cuentaDe(r)));
const vivas = new Set<string>();
for (const r of rutas) if (await existe(join(origen, r))) vivas.add(r);

// ¿Por qué ya no está en la carpeta? Si es que se borró, sigue en Google.
const guardados: Fichero[] = [...vivas].map((ruta) => ({ ruta, sha: huellas[ruta].sha, dhash: huellas[ruta].dhash, tamaño: huellas[ruta].tamaño }));
const indice = indexar(guardados);

const jsonsDe = new Map<string, string[]>();
async function datosTakeout(ruta: string) {
  const carpeta = dirname(join(origen, ruta));
  if (!jsonsDe.has(carpeta)) {
    jsonsDe.set(carpeta, await readdir(carpeta).then((n) => n.filter((x) => x.endsWith('.json')), () => []));
  }
  const json = buscarJsonTakeout(basename(ruta), jsonsDe.get(carpeta)!);
  if (!json) return null;
  try {
    return JSON.parse(await readFile(join(carpeta, json), 'utf8'));
  } catch {
    return null;
  }
}

// [cuenta, ruta, tipo, motivo, gemela, bytes, vídeo, día en Google, hora, subida (ms) o 0, miniatura]
type Elemento = [string, string, Decision['tipo'], Decision['motivo'], string, number, 0 | 1, string, string, number, string];
const elementos: Elemento[] = [];
const miniatura = async (ruta: string) => ((await existe(join(carpetaMiniaturas, nombreMiniatura(ruta)))) ? nombreMiniatura(ruta) : '');
for (const ruta of rutas) {
  if (vivas.has(ruta)) continue;
  const d = decidir({ ruta, sha: huellas[ruta].sha, dhash: huellas[ruta].dhash, tamaño: huellas[ruta].tamaño }, indice);
  const json = await datosTakeout(ruta);
  const fecha = fechaDeTakeout(json, ZONA);
  const subida = Number(json?.creationTime?.timestamp) * 1000;
  elementos.push([
    cuentaDe(ruta),
    ruta,
    d.tipo,
    d.motivo,
    d.gemela ?? '',
    huellas[ruta].tamaño,
    VIDEOS.test(ruta) ? 1 : 0,
    fecha?.dia ?? '',
    fecha?.hora ?? '',
    Number.isFinite(subida) && subida > 0 ? subida : 0,
    await miniatura(ruta),
  ]);
}
// Miniaturas de las gemelas, para comparar en «mirar antes».
const miniaturasGemelas: Record<string, string> = {};
for (const e of elementos) if (e[4] && !(e[4] in miniaturasGemelas)) miniaturasGemelas[e[4]] = await miniatura(e[4]);

// Lo que se guarda: ¿perdería la fecha si se borrara en Google y se volviera a subir?
const origenFecha = new Map<string, string>();
for (const fotos of Object.values(calendario.dias)) for (const f of fotos) origenFecha.set(f.ruta, f.origen ?? '');
for (const f of calendario.fueraDeRango) origenFecha.set(f.ruta, f.origen ?? '');
const guardadas: Record<string, { n: number; bytes: number; sinFechaPropia: number }> = {};
for (const r of vivas) {
  const g = (guardadas[cuentaDe(r)] ??= { n: 0, bytes: 0, sinFechaPropia: 0 });
  g.n++;
  g.bytes += huellas[r].tamaño;
  if (!['exif', 'video'].includes(origenFecha.get(r) ?? '')) g.sinFechaPropia++;
}

const datos = { origen, cuentas, elementos, miniaturasGemelas, guardadas, finGratis: FIN_ALTA_CALIDAD_GRATIS };

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Borrar en Google Fotos</title>
<style>
  body { font: 14px/1.45 system-ui, sans-serif; margin: 0 0 60px; color: #222; background: #f6f5f2; }
  header { padding: 16px 24px; background: #fff; border-bottom: 1px solid #ddd; }
  h1 { margin: 0 0 6px; font-size: 20px; } h2 { font-size: 17px; margin: 0; } h3 { font-size: 14px; margin: 14px 0 6px; color: #555; }
  header p { margin: 4px 0; max-width: 980px; }
  main { padding: 0 24px; }
  .pestanas { display: flex; gap: 8px; margin: 16px 0; flex-wrap: wrap; }
  .pestanas button { font: inherit; padding: 8px 16px; border: 1px solid #ccc; border-radius: 8px; background: #fff; cursor: pointer; }
  .pestanas button.activa { background: #2f5d8a; border-color: #2f5d8a; color: #fff; }
  .resumen { background: #fff; border: 1px solid #ddd; border-radius: 10px; padding: 12px 16px; max-width: 980px; }
  .resumen ul { margin: 6px 0; padding-left: 20px; }
  .progreso { font-weight: 600; color: #2e7d32; }
  details { margin: 16px 0; } summary { cursor: pointer; padding: 10px 14px; background: #fff; border: 1px solid #ddd; border-radius: 10px; }
  summary p { margin: 4px 0 0; color: #555; font-weight: normal; }
  details.borrar > summary { border-left: 5px solid #2e7d32; }
  details.mirar > summary { border-left: 5px solid #d39e00; }
  details.no-borrar > summary { border-left: 5px solid #c0392b; }
  .fila { display: flex; flex-wrap: wrap; gap: 8px; }
  figure { margin: 0; width: 200px; background: #fff; border: 2px solid #e2e0da; border-radius: 8px; overflow: hidden; }
  figure.hecha { opacity: .45; border-color: #2e7d32; }
  .ocultar-hechas figure.hecha { display: none; }
  figure img, .sin { display: block; width: 200px; height: 140px; object-fit: cover; background: #ddd; }
  .sin { display: grid; place-items: center; color: #666; }
  .par { display: grid; grid-template-columns: 1fr 1fr; } .par img, .par .sin { width: 100px; height: 80px; }
  figcaption { padding: 6px 8px; display: grid; gap: 3px; font-size: 12px; }
  .nombre { display: flex; gap: 4px; align-items: center; } .nombre code { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
  .nombre button { font-size: 11px; padding: 0 5px; }
  .motivo { color: #444; } .gratis { color: #8a5a00; } .datos { color: #777; }
  label.hecho { font-weight: 600; color: #2e7d32; cursor: pointer; }
  .aviso { background: #fff8e1; border: 1px solid #f0d58a; border-radius: 8px; padding: 10px 14px; max-width: 980px; }
</style>
</head>
<body>
<header>
  <h1>Qué se puede borrar en Google Fotos</h1>
  <p>Las fotos y vídeos que <b>borraste en tu carpeta</b> al revisar siguen en Google. Esta página dice, cuenta por cuenta, cuáles puedes borrar también allí sin perder ninguna foto que quieras conservar, ni su fecha ni su calidad. Lo que guardas en la carpeta no hace falta tocarlo en Google: allí ya está con su calidad, su fecha y sus álbumes.</p>
  <p><b>Cómo encontrarlas en Google Fotos:</b> pulsa «Copiar» junto al nombre y pégalo en el buscador de photos.google.com, o ve al día que se indica (es la fecha con la que Google la muestra). Al borrarla, marca «Ya borrada en Google» para llevar la cuenta (se recuerda en este navegador).</p>
  <p><b>Espacio:</b> lo que mandas a la papelera de Google se puede recuperar durante 60 días; el espacio puede no liberarse del todo hasta vaciarla. Lo subido antes de junio de 2021 en «Alta calidad» no ocupa espacio: borrarlo no libera nada (salen marcadas).</p>
</header>
<main>
  <div class="pestanas" id="pestanas"></div>
  <div id="cuenta"></div>
</main>
<script>
const D = ${JSON.stringify(datos).replaceAll('<', '\\u003c')};
const CLAVE = 'borrar-en-google:' + D.origen;
const hechas = new Set(JSON.parse(localStorage.getItem(CLAVE) || '[]'));
const guardarHechas = () => localStorage.setItem(CLAVE, JSON.stringify([...hechas]));
const $ = (id) => document.getElementById(id);
const mb = (b) => (b / 1048576 >= 1024 ? (b / 1073741824).toFixed(1).replace('.', ',') + ' GB' : Math.round(b / 1048576) + ' MB');
const n = (x, uno, varios) => x.toLocaleString('es') + ' ' + (x === 1 ? uno : varios);
const nombre = (ruta) => ruta.split('/').pop();
const MOTIVO = {
  'copia-otra-cuenta': (g) => 'Copia exacta de una que guardas en la cuenta ' + g.split('/')[0] + '.',
  'parecida-otra-cuenta': (g) => 'Casi igual a una que guardas en la cuenta ' + g.split('/')[0] + '.',
  'sin-copia': () => 'La quitaste al revisar y no hay otra copia: en Google desaparece del todo.',
  'parecida-misma-cuenta': () => 'Casi igual a una que guardas en esta cuenta (a la derecha). Si en Google salen las dos, borra la de la izquierda; si sale una sola, es la misma foto: no la borres.',
  'misma-foto-de-google': () => 'Takeout exportó dos veces la misma foto (en la carpeta del año y en la del álbum). En Google es una sola: es la que guardas.',
  'version-editada': () => 'Es la original o la editada de una que guardas. En Google son una sola foto.',
};
const SECCIONES = [
  ['borrar', 'Puedes borrarlas en Google', 'No pierdes nada que quieras conservar: o la guardas en otra cuenta, o la quitaste tú al revisar.'],
  ['mirar', 'Míralas antes en Google', 'Puede que sean la misma foto de Google que una que guardas. Compara antes de borrar.'],
  ['no-borrar', 'No las borres en Google', 'En Google son la misma foto que una que guardas: borrarlas allí borraría la que quieres conservar.'],
];
let actual = D.cuentas.includes(decodeURIComponent(location.hash.slice(1))) ? decodeURIComponent(location.hash.slice(1)) : D.cuentas[0];
function pestanas() {
  $('pestanas').replaceChildren(...D.cuentas.map((c) => {
    const b = document.createElement('button');
    const puede = D.elementos.filter((e) => e[0] === c && e[2] === 'borrar');
    b.textContent = c + ' · ' + n(puede.length, 'para borrar', 'para borrar') + ' (' + mb(puede.reduce((s, e) => s + e[5], 0)) + ')';
    b.className = c === actual ? 'activa' : '';
    b.onclick = () => { actual = c; location.replace('#' + encodeURIComponent(c)); pintar(); };
    return b;
  }));
}
function tarjeta(e) {
  const [cuenta, ruta, tipo, motivo, gemela, bytes, video, dia, hora, subida, mini] = e;
  const f = document.createElement('figure');
  f.classList.toggle('hecha', hechas.has(ruta));
  const img = (m, v) => m ? Object.assign(document.createElement('img'), { src: 'cache-fotos/miniaturas/' + m, alt: '', loading: 'lazy' })
    : Object.assign(document.createElement('div'), { className: 'sin', textContent: v ? 'vídeo' : 'sin miniatura' });
  if (tipo === 'borrar') f.append(img(mini, video));
  else {
    const par = document.createElement('div');
    par.className = 'par';
    par.append(img(mini, video), img(D.miniaturasGemelas[gemela], /\\.(mp4|mov|m4v|3gp|avi)$/i.test(gemela)));
    f.append(par);
  }
  const cap = document.createElement('figcaption');
  const nom = document.createElement('div');
  nom.className = 'nombre';
  const code = Object.assign(document.createElement('code'), { textContent: nombre(ruta), title: ruta });
  const copiar = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Copiar', title: 'Copiar el nombre para buscarlo en Google Fotos' });
  copiar.onclick = () => navigator.clipboard.writeText(nombre(ruta)).then(() => { copiar.textContent = '✓'; setTimeout(() => (copiar.textContent = 'Copiar'), 1500); }, () => {});
  nom.append(code, copiar);
  cap.append(nom);
  cap.append(Object.assign(document.createElement('span'), { className: 'datos', textContent: (dia ? dia + (hora ? ' ' + hora.slice(0, 5) : '') : 'fecha desconocida') + ' · ' + mb(bytes) }));
  cap.append(Object.assign(document.createElement('span'), { className: 'motivo', textContent: MOTIVO[motivo](gemela) }));
  if (tipo !== 'no-borrar' && subida && subida < D.finGratis)
    cap.append(Object.assign(document.createElement('span'), { className: 'gratis', textContent: 'Subida antes de junio de 2021: si fue en «Alta calidad», no ocupa espacio.' }));
  if (gemela && tipo !== 'borrar') cap.append(Object.assign(document.createElement('small'), { className: 'datos', textContent: 'La que guardas: ' + nombre(gemela) }));
  if (tipo !== 'no-borrar') {
    const l = document.createElement('label');
    l.className = 'hecho';
    const c = Object.assign(document.createElement('input'), { type: 'checkbox', checked: hechas.has(ruta) });
    c.onchange = () => { c.checked ? hechas.add(ruta) : hechas.delete(ruta); guardarHechas(); f.classList.toggle('hecha', c.checked); resumen(); pestanas(); };
    l.append(c, ' Ya borrada en Google');
    cap.append(l);
  }
  f.append(cap);
  return f;
}
function resumen() {
  const de = D.elementos.filter((e) => e[0] === actual);
  const puede = de.filter((e) => e[2] === 'borrar');
  const total = (l) => l.reduce((s, e) => s + e[5], 0);
  const despues = puede.filter((e) => e[9] && e[9] >= D.finGratis);
  const antes = puede.filter((e) => e[9] && e[9] < D.finGratis);
  const sinDato = puede.filter((e) => !e[9]);
  const hechasAqui = de.filter((e) => hechas.has(e[1]));
  const g = D.guardadas[actual] || { n: 0, bytes: 0, sinFechaPropia: 0 };
  const r = $('resumen');
  r.innerHTML = '';
  const titulo = document.createElement('h2');
  titulo.textContent = 'Cuenta ' + actual;
  const ul = document.createElement('ul');
  const li = (t) => ul.append(Object.assign(document.createElement('li'), { textContent: t }));
  li('Puedes borrar en Google ' + n(puede.length, 'foto o vídeo', 'fotos y vídeos') + ' (' + mb(total(puede)) + '):');
  const sub = document.createElement('ul');
  const sli = (t) => sub.append(Object.assign(document.createElement('li'), { textContent: t }));
  sli(n(despues.length, 'subida', 'subidas') + ' desde junio de 2021: seguro que ocupan espacio (' + mb(total(despues)) + ').');
  sli(n(antes.length, 'subida', 'subidas') + ' antes: solo liberan espacio si se subieron en calidad original (' + mb(total(antes)) + ').');
  if (sinDato.length) sli(n(sinDato.length, 'sin', 'sin') + ' fecha de subida en Takeout (' + mb(total(sinDato)) + ').');
  ul.lastChild.append(sub);
  li(n(de.filter((e) => e[2] === 'mirar').length, 'para mirar antes', 'para mirar antes') + ' · ' + n(de.filter((e) => e[2] === 'no-borrar').length, 'que no debes borrar', 'que no debes borrar') + ' en Google.');
  li('Guardas ' + n(g.n, 'foto o vídeo', 'fotos y vídeos') + ' de esta cuenta (' + mb(g.bytes) + '). No hace falta tocarlas en Google. Si las borraras y las volvieras a subir, ' + n(g.sinFechaPropia, 'perdería', 'perderían') + ' la fecha (no la llevan dentro del fichero) y se perderían los álbumes.');
  const p = Object.assign(document.createElement('p'), { className: 'progreso', textContent: 'Llevas ' + n(hechasAqui.length, 'borrada', 'borradas') + ' en Google (' + mb(total(hechasAqui)) + ').' });
  const ocultar = document.createElement('label');
  const oc = Object.assign(document.createElement('input'), { type: 'checkbox', checked: document.body.classList.contains('ocultar-hechas') });
  oc.onchange = () => document.body.classList.toggle('ocultar-hechas', oc.checked);
  ocultar.append(oc, ' Ocultar las ya borradas');
  r.append(titulo, ul, p, ocultar);
}
function pintar() {
  pestanas();
  const cont = $('cuenta');
  cont.replaceChildren();
  const r = Object.assign(document.createElement('div'), { id: 'resumen', className: 'resumen' });
  cont.append(r);
  resumen();
  const de = D.elementos.filter((e) => e[0] === actual);
  for (const [tipo, titulo, texto] of SECCIONES) {
    const lista = de.filter((e) => e[2] === tipo).sort((a, b) => (b[7] || '0').localeCompare(a[7] || '0') || (b[8] || '').localeCompare(a[8] || ''));
    if (!lista.length) continue;
    const d = document.createElement('details');
    d.className = tipo;
    d.open = tipo !== 'no-borrar';
    d.innerHTML = '<summary><h2></h2><p></p></summary>';
    d.querySelector('h2').textContent = titulo + ' (' + lista.length + ' · ' + mb(lista.reduce((s, e) => s + e[5], 0)) + ')';
    d.querySelector('p').textContent = texto;
    // Por día, como las muestra Google Fotos (de la más nueva a la más antigua).
    let dia = null, fila = null;
    for (const e of lista) {
      if (e[7] !== dia || !fila) {
        dia = e[7];
        d.append(Object.assign(document.createElement('h3'), { textContent: dia || 'Sin fecha en Takeout (búscala por el nombre)' }));
        fila = document.createElement('div');
        fila.className = 'fila';
        d.append(fila);
      }
      fila.append(tarjeta(e));
    }
    cont.append(d);
  }
}
pintar();
</script>
</body>
</html>
`;

await writeFile(destino, html);
const mbs = (b: number) => `${(b / 1073741824).toFixed(1)} GB`;
console.log(`${vivas.size} ficheros guardados · ${elementos.length} borrados en local que siguen en Google`);
for (const c of cuentas) {
  const de = elementos.filter((e) => e[0] === c);
  const t = (tipo: string) => de.filter((e) => e[2] === tipo);
  const tam = (l: Elemento[]) => mbs(l.reduce((s, e) => s + e[5], 0));
  console.log(`  ${c}: se pueden borrar ${t('borrar').length} (${tam(t('borrar'))}) · mirar antes ${t('mirar').length} (${tam(t('mirar'))}) · no borrar ${t('no-borrar').length} (${tam(t('no-borrar'))})`);
}
console.log('→ privado/borrar-en-google.html (ábrela con doble clic)');
