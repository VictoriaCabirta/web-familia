// Busca a las personas de privado/referencias-caras/<nombre>/ en las fotos de los álbumes
// propuestos, para proponer álbumes por personas. Usa IA de reconocimiento de caras, con las
// condiciones de los proyectos privados y las que se decidieron para las caras (18-dic-2026):
//
//   - pide permiso CADA VEZ, antes de cargar la IA o abrir ninguna foto, y solo sigue con «sí»;
//     sin terminal (si lo lanza otro programa) no se ejecuta;
//   - en local y sin conexión (red bloqueada; los modelos se bajan antes con descargar-modelo-caras);
//   - no aprende: los modelos se usan tal cual;
//   - no guarda el reconocimiento: los vectores de las caras viven en memoria y se pierden al
//     terminar; solo se guarda la lista de fotos de cada persona (privado/albumes/personas.json);
//   - no comparte nada: onnxruntime-web en WebAssembly, sin telemetría (ver scripts/caras-motor.ts).
//
//   npm run buscar-personas
//   npm run buscar-personas -- --umbral 0.4   (más alto: más seguro, pero encuentra menos)
//
// Lo ejecuta la persona, nunca otro programa (ni Claude).
import { createHash } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { isatty } from 'node:tty';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { MODELOS_CARAS, quienEs, UMBRAL_MISMA_PERSONA } from '../src/lib/caras.ts';

// Todo va dentro de una función que devuelve el código de salida, en vez de cortar con
// process.exit: en Windows, salir de golpe nada más empezar a veces rompe libuv.
async function principal(): Promise<number> {
  const raiz = fileURLToPath(new URL('../', import.meta.url));
  const privado = join(raiz, 'privado');
  const carpetaReferencias = join(privado, 'referencias-caras');
  const carpetaModelos = join(privado, 'modelos-caras');
  const ficheroPropuestas = join(privado, 'albumes', 'propuestas.json');
  const destino = join(privado, 'albumes', 'personas.json');
  const IMAGEN = /\.(jpe?g|png|webp)$/i;

  let opciones;
  try {
    opciones = parseArgs({ options: { umbral: { type: 'string', default: String(UMBRAL_MISMA_PERSONA) }, deteccion: { type: 'string', default: '0.9' } }, strict: true }).values;
  } catch (e) {
    console.error(`✗ ${(e as Error).message}`);
    console.error('  Uso: npm run buscar-personas -- [--umbral 0.363] [--deteccion 0.9]');
    return 1;
  }
  const umbral = Number(opciones.umbral);
  const umbralDeteccion = Number(opciones.deteccion);
  if (!(umbral > 0 && umbral < 1) || !(umbralDeteccion > 0 && umbralDeteccion < 1)) {
    console.error('✗ --umbral y --deteccion tienen que estar entre 0 y 1.');
    return 1;
  }

  // ── 1. Sin terminal no se ejecuta: hace falta alguien que responda ───────────

  // isatty y no process.stdin.isTTY: así no se abre la entrada (en Windows, abrirla y salir enseguida rompe libuv).
  if (!isatty(0) || !isatty(1)) {
    console.error('✗ buscar-personas solo se ejecuta en un terminal, porque pide permiso antes de empezar. No se ha tocado ninguna imagen.');
    return 1;
  }

  // ── 2. Aviso y comprobaciones: antes de tocar ninguna imagen ─────────────────

  console.log(`
  ══════ AVISO: este comando usa INTELIGENCIA ARTIFICIAL para reconocer CARAS en tus fotos ══════

  DÓNDE SE EJECUTA
    En este ordenador. La red está bloqueada para este proceso (se comprueba abajo): no puede
    enviar nada a internet, ni a quien hizo los modelos ni a nadie.

  QUÉ IA
    Dos modelos públicos de OpenCV (licencia Apache-2.0), descargados antes con
    «npm run descargar-modelo-caras» (ese paso no toca ninguna foto):
    - YuNet encuentra las caras y sus ojos, nariz y boca;
    - SFace convierte cada cara en 128 números, para compararla con las de referencia.
    Funcionan con onnxruntime-web en WebAssembly, que no tiene telemetría ni puede llegar al
    sistema. Los modelos se usan tal cual: NO APRENDEN NADA.

  CÓMO TRABAJA
    1. Lee las fotos de privado/referencias-caras/<nombre>/ (de 3 a 5 por persona) y saca la
       cara más grande de cada una.
    2. Lee cada foto de los álbumes propuestos, la reduce en memoria y compara sus caras con las
       de referencia. Una cara es de una persona si se parece lo bastante (umbral ${umbral}).

  QUÉ GUARDA
    Solo la lista de fotos en las que sale cada persona: privado/albumes/personas.json.
    Esa lista dice en qué fotos sale cada uno, por eso se queda en privado/.
    Los números de cada cara viven en memoria y SE PIERDEN AL TERMINAR: no se guardan en
    ningún sitio, no se suben y no sirven para enseñar a otros agentes o IA. Cada vez que se
    ejecuta, vuelve a mirar las fotos desde cero.
  `);

  const fallos: string[] = [];
  const redBloqueada = (() => {
    try {
      fetch('about:invalid').catch(() => {});
      return false;
    } catch (e) {
      return /Red bloqueada/.test(String(e));
    }
  })();
  console.log(`  ${redBloqueada ? '✓' : '✗'} Red bloqueada para este proceso`);
  if (!redBloqueada) fallos.push('la red no está bloqueada: ejecútalo con «npm run buscar-personas», que carga scripts/sin-red.ts');

  // privado/ ignorada por git: se mira en .gitignore (este proceso no puede lanzar otros programas).
  const gitignore = await readFile(join(raiz, '.gitignore'), 'utf8').catch(() => '');
  const ignorada = gitignore.split(/\r?\n/).some((l) => /^\/?privado\/?$/.test(l.trim()));
  console.log(`  ${ignorada ? '✓' : '✗'} privado/ está ignorada por git (la lista de personas no se sube)`);
  if (!ignorada) fallos.push('privado/ no está en .gitignore');

  let modelosBien = true;
  for (const m of MODELOS_CARAS) {
    const b = await readFile(join(carpetaModelos, m.fichero)).catch(() => null);
    if (!b || createHash('sha256').update(b).digest('hex') !== m.sha256) modelosBien = false;
  }
  console.log(`  ${modelosBien ? '✓' : '✗'} Los modelos están descargados y son los esperados`);
  if (!modelosBien) fallos.push('faltan los modelos (o no son los esperados): ejecuta antes «npm run descargar-modelo-caras»');

  const personas = await readdir(carpetaReferencias, { withFileTypes: true })
    .then((es) => es.filter((e) => e.isDirectory()).map((e) => e.name).sort())
    .catch(() => [] as string[]);
  const fotosReferencia = new Map<string, string[]>();
  for (const p of personas) {
    const fs = (await readdir(join(carpetaReferencias, p))).filter((f) => IMAGEN.test(f)).map((f) => join(carpetaReferencias, p, f));
    if (fs.length) fotosReferencia.set(p, fs);
  }
  console.log(`  ${fotosReferencia.size ? '✓' : '✗'} Fotos de referencia de ${fotosReferencia.size} personas en privado/referencias-caras/`);
  if (!fotosReferencia.size) fallos.push('no hay fotos de referencia: crea privado/referencias-caras/<nombre>/ con 3 a 5 fotos de cada persona, donde se le vea bien la cara');

  interface Propuestas {
    tipo: string;
    origen: string;
    albumes: { fotos: { ruta: string }[]; reserva: { ruta: string }[] }[];
  }
  const propuestas: Propuestas | null = await readFile(ficheroPropuestas, 'utf8').then((t) => JSON.parse(t), () => null);
  const rutas = propuestas ? [...new Set(propuestas.albumes.flatMap((a) => [...a.fotos, ...a.reserva].map((f) => f.ruta)))] : [];
  console.log(`  ${rutas.length ? '✓' : '✗'} ${rutas.length} fotos en los álbumes propuestos`);
  if (!rutas.length) fallos.push('no hay álbumes propuestos: ejecuta antes «npm run proponer-albumes»');

  if (fallos.length) {
    for (const f of fallos) console.error(`✗ No se puede seguir: ${f}.`);
    console.error('No se ha tocado ninguna imagen.');
    return 1;
  }

  // ── 3. Permiso, cada vez ─────────────────────────────────────────────────────

  /** Pregunta y espera la respuesta; si se cierra la entrada sin responder, cuenta como «no». */
  function preguntar(texto: string): Promise<string> {
    return new Promise((resolver) => {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      let respondida = false;
      rl.question(texto, (r) => {
        respondida = true;
        rl.close();
        resolver(r);
      });
      rl.on('close', () => {
        if (!respondida) resolver('');
      });
    });
  }
  const respuesta = (await preguntar('\n¿Das permiso para reconocer las caras de las fotos? Escribe «sí» para darlo (cualquier otra cosa lo niega): ')).trim().toLowerCase();
  if (respuesta !== 'sí' && respuesta !== 'si') {
    console.log('Sin permiso: no se ha cargado la IA ni se ha tocado ninguna imagen.');
    return 0;
  }

  // ── 4. Reconocer (la IA no se carga hasta tener permiso) ─────────────────────

  const { cargarMotor } = await import('./caras-motor.ts');
  const motor = await cargarMotor(carpetaModelos, umbralDeteccion);

  // Referencias: la cara más grande de cada foto. Los vectores, solo en memoria.
  const referencias = new Map<string, Float32Array[]>();
  for (const [persona, fs] of fotosReferencia) {
    const vectores: Float32Array[] = [];
    let sinCara = 0;
    for (const f of fs) {
      const caras = await motor.caras(f).catch(() => []);
      if (!caras.length) {
        sinCara++;
        continue;
      }
      vectores.push(caras.reduce((a, b) => (b.cara.ancho * b.cara.alto > a.cara.ancho * a.cara.alto ? b : a)).vector);
    }
    if (vectores.length) referencias.set(persona, vectores);
    console.log(`  ${persona}: ${vectores.length} caras de referencia${sinCara ? ` (${sinCara} fotos sin cara clara: mejor otras)` : ''}`);
  }
  if (!referencias.size) {
    console.error('✗ No se ha encontrado ninguna cara en las fotos de referencia. No se ha guardado nada.');
    return 1;
  }

  const fotosDe = new Map<string, string[]>([...referencias.keys()].map((p) => [p, []]));
  let conCaras = 0;
  let noSeLeen = 0;
  const inicio = Date.now();
  for (const [n, ruta] of rutas.entries()) {
    if (n && n % 200 === 0) {
      const min = ((Date.now() - inicio) / 60000) * ((rutas.length - n) / n);
      console.log(`  ${n}/${rutas.length} fotos... (quedan unos ${Math.ceil(min)} min)`);
    }
    const completa = join(propuestas!.origen, ruta);
    if (!(await stat(completa).catch(() => null))) continue;
    const caras = await motor.caras(completa).catch(() => null);
    if (!caras) {
      noSeLeen++;
      continue;
    }
    if (caras.length) conCaras++;
    const quienes = new Set(caras.map((c) => quienEs(c.vector, referencias, umbral)).filter((p): p is string => Boolean(p)));
    for (const p of quienes) fotosDe.get(p)!.push(ruta);
  }

  // ── 5. Guardar solo las listas de fotos ──────────────────────────────────────

  await writeFile(
    destino,
    JSON.stringify(
      {
        tipo: 'personas',
        version: 1,
        origen: propuestas!.origen,
        generado: new Date().toISOString(),
        umbral,
        personas: [...fotosDe].map(([nombre, fotos]) => ({ nombre, fotos })),
      },
      null,
      2,
    ),
  );
  console.log(`\n${rutas.length} fotos miradas · ${conCaras} con caras${noSeLeen ? ` · ${noSeLeen} no se han podido leer` : ''}`);
  for (const [p, fs] of fotosDe) console.log(`  ${p}: sale en ${fs.length} fotos`);
  console.log('→ privado/albumes/personas.json (solo las listas de fotos; los números de las caras ya no existen)');
  console.log('Para ver los álbumes por personas: npm run proponer-albumes y npm run album');
  return 0;
}

process.exitCode = await principal();
