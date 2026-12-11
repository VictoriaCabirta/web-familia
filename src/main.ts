import './style.css';
import { guardarDia, leerRegistro } from './lib/almacen.ts';
import type { DatosClave } from './lib/cifrado.ts';
import {
  cargarRetos,
  claveGuardada,
  entrar,
  hayClaveGuardada,
  leerDatosClave,
  olvidarClave,
  urlFoto,
} from './lib/datos.ts';
import { FORMATO_FECHA, fechaLegible, hoyLocal } from './lib/fecha.ts';
import { felicitacion } from './lib/felicitaciones.ts';
import { calcularRacha, type EstadoDia } from './lib/racha.ts';
import { esCorrecta } from './lib/respuesta.ts';
import type { Foto, Reto, Retos } from './lib/tipos.ts';

type Hijo = Node | string | null | false | undefined;

function h<K extends keyof HTMLElementTagNameMap>(
  etiqueta: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...hijos: Hijo[]
): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(etiqueta), props);
  for (const hijo of hijos) if (hijo) el.append(hijo);
  return el;
}

const app = document.querySelector<HTMLElement>('#app')!;
let clave: CryptoKey;
let retos: Retos = {};
let diaPintado = '';

// ── Entrada con contraseña ───────────────────────────────────────────────────

function pedirContrasena(datos: DatosClave, aviso: string): Promise<CryptoKey> {
  return new Promise((resolver) => {
    const campo = h('input', {
      type: 'password',
      name: 'contrasena',
      autocomplete: 'current-password',
      placeholder: 'Contraseña',
      ariaLabel: 'Contraseña',
      required: true,
    });
    const boton = h('button', { type: 'submit' }, 'Entrar');
    const mensaje = h('p', { className: 'aviso', role: 'status' });
    const formulario = h('form', { className: 'formulario' }, campo, boton);

    formulario.addEventListener('submit', async (e) => {
      e.preventDefault();
      boton.disabled = true;
      mensaje.className = 'aviso neutro';
      mensaje.textContent = 'Comprobando…';
      const resultado = await entrar(campo.value, datos);
      if (resultado) return resolver(resultado);
      boton.disabled = false;
      mensaje.className = 'aviso';
      mensaje.textContent = 'Contraseña incorrecta.';
      campo.select();
    });

    app.replaceChildren(
      h('header', { className: 'cabecera' }, h('h1', {}, 'Reto del día')),
      h(
        'section',
        { className: 'tarjeta entrada' },
        h('p', {}, aviso),
        formulario,
        mensaje,
        h('p', { className: 'nota' }, 'Solo hay que escribirla una vez en cada dispositivo.'),
      ),
    );
    campo.focus();
  });
}

async function arrancar(): Promise<void> {
  let datos: DatosClave;
  try {
    datos = await leerDatosClave();
  } catch {
    app.replaceChildren(h('section', { className: 'tarjeta vacia' }, h('p', {}, 'Todavía no hay retos publicados.')));
    return;
  }
  const yaHabiaEntrado = hayClaveGuardada();
  clave =
    (await claveGuardada(datos)) ??
    (await pedirContrasena(
      datos,
      yaHabiaEntrado
        ? 'La contraseña ha cambiado. Pide la nueva a la familia.'
        : 'Esta web es solo para la familia. Escribe la contraseña para entrar.',
    ));
  await recargarRetos();
  window.addEventListener('hashchange', pintar);
  // Si la pestaña se queda abierta, al volver otro día carga y muestra el reto nuevo.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && hoyLocal() !== diaPintado) void recargarRetos();
  });
}

async function recargarRetos(): Promise<void> {
  try {
    retos = await cargarRetos(clave);
  } catch {
    // Probablemente se cambió la contraseña con la página abierta.
    olvidarClave();
    location.reload();
    return;
  }
  pintar();
}

// ── Reto del día ─────────────────────────────────────────────────────────────

function fechaPedida(hoy: string): string {
  const pedida = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  return FORMATO_FECHA.test(pedida) && pedida < hoy ? pedida : hoy;
}

function enlaceDia(fecha: string, hoy: string): string {
  return fecha === hoy ? '#/' : `#/${fecha}`;
}

function pintar(): void {
  const hoy = hoyLocal();
  diaPintado = hoy;
  const fecha = fechaPedida(hoy);
  const fechas = Object.keys(retos)
    .filter((f) => f <= hoy)
    .sort();
  const reto = retos[fecha];

  const registro = leerRegistro();
  const racha = calcularRacha(fechas, registro, hoy);
  const estado: EstadoDia = registro[fecha] ?? { intentos: 0, pistas: 0 };

  const anterior = fechas.filter((f) => f < fecha).at(-1);
  const siguiente = fecha < hoy ? (fechas.find((f) => f > fecha) ?? hoy) : undefined;

  const salir = h('button', { type: 'button', className: 'secundario' }, 'Salir en este dispositivo');
  salir.addEventListener('click', () => {
    olvidarClave();
    location.reload();
  });

  app.replaceChildren(
    h(
      'header',
      { className: 'cabecera' },
      h('h1', {}, 'Reto del día'),
      h(
        'p',
        { className: 'racha', title: 'Días seguidos resolviendo el reto el mismo día' },
        `🔥 ${racha.actual} ${racha.actual === 1 ? 'día' : 'días'}`,
        h('span', { className: 'record' }, ` · récord ${racha.mejor}`),
      ),
    ),
    h(
      'nav',
      { className: 'navegacion', ariaLabel: 'Días' },
      anterior
        ? h('a', { href: enlaceDia(anterior, hoy), ariaLabel: 'Reto anterior' }, '←')
        : h('span', { className: 'hueco' }),
      h('span', { className: 'fecha' }, fecha === hoy ? `Hoy, ${fechaLegible(fecha)}` : fechaLegible(fecha)),
      siguiente
        ? h('a', { href: enlaceDia(siguiente, hoy), ariaLabel: 'Reto siguiente' }, '→')
        : h('span', { className: 'hueco' }),
    ),
    reto ? tarjetaReto(fecha, hoy, reto, estado) : tarjetaVacia(fecha, hoy),
    h('footer', { className: 'pie' }, salir),
  );
}

function imagen(foto: Foto, alt: string): HTMLElement {
  const img = h('img', { className: 'foto', alt, width: foto.ancho, height: foto.alto, decoding: 'async' });
  urlFoto(clave, foto).then(
    (url) => (img.src = url),
    () => img.replaceWith(h('p', { className: 'nota' }, 'No se pudo cargar la foto.')),
  );
  return img;
}

function tarjetaVacia(fecha: string, hoy: string): HTMLElement {
  return h(
    'section',
    { className: 'tarjeta vacia' },
    h('p', {}, fecha === hoy ? 'Hoy no hay reto. ¡Vuelve mañana!' : 'Este día no hubo reto.'),
  );
}

function tarjetaReto(fecha: string, hoy: string, reto: Reto, estado: EstadoDia): HTMLElement {
  const tarjeta = h(
    'section',
    { className: 'tarjeta' },
    h('p', { className: 'etiqueta' }, reto.titulo),
    h('p', { className: 'enunciado' }, reto.enunciado),
    reto.foto && imagen(reto.foto, 'Foto del reto'),
  );

  if (estado.resueltoEl) {
    tarjeta.append(bloqueExito(fecha, reto, estado));
    return tarjeta;
  }

  const aviso = h('p', { className: 'aviso', role: 'status' });

  function comprobar(valor: string, origen: HTMLElement): void {
    if (valor.trim() === '') return;
    estado.intentos++;
    const acierto = esCorrecta(reto.tipo, reto.respuestas, valor);
    if (acierto) estado.resueltoEl = hoyLocal();
    guardarDia(fecha, estado);
    if (acierto) {
      pintar();
      return;
    }
    aviso.textContent = 'No es correcto. ¡Prueba otra vez!';
    tarjeta.classList.remove('fallo');
    void tarjeta.offsetWidth; // Reinicia la animación.
    tarjeta.classList.add('fallo');
    if (origen instanceof HTMLButtonElement) origen.disabled = true;
  }

  if (reto.tipo === 'opciones') {
    tarjeta.append(
      h(
        'div',
        { className: 'opciones' },
        ...(reto.opciones ?? []).map((opcion) => {
          const boton = h('button', { type: 'button', className: 'opcion' }, opcion);
          boton.addEventListener('click', () => comprobar(opcion, boton));
          return boton;
        }),
      ),
    );
  } else {
    const campo = h('input', {
      type: 'text',
      name: 'respuesta',
      autocomplete: 'off',
      placeholder: reto.tipo === 'numero' ? 'Escribe un número' : 'Tu respuesta',
      inputMode: reto.tipo === 'numero' ? 'decimal' : 'text',
      ariaLabel: 'Respuesta',
    });
    const formulario = h('form', { className: 'formulario' }, campo, h('button', { type: 'submit' }, 'Comprobar'));
    formulario.addEventListener('submit', (e) => {
      e.preventDefault();
      comprobar(campo.value, campo);
      campo.select();
    });
    tarjeta.append(formulario);
    if (fecha === hoy && !reto.foto) queueMicrotask(() => campo.focus());
  }

  tarjeta.append(aviso, bloquePistas(fecha, reto, estado));
  return tarjeta;
}

function bloqueExito(fecha: string, reto: Reto, estado: EstadoDia): HTMLElement {
  const intentos = `${estado.intentos} ${estado.intentos === 1 ? 'intento' : 'intentos'}`;
  const pistas = estado.pistas > 0 ? ` y ${estado.pistas} ${estado.pistas === 1 ? 'pista' : 'pistas'}` : '';
  const respuesta =
    reto.tipo === 'opciones'
      ? reto.opciones?.find((o) => esCorrecta('opciones', reto.respuestas, o))
      : reto.respuestas[0];
  return h(
    'div',
    { className: 'exito' },
    h('p', { className: 'felicitacion' }, reto.premio?.mensaje ?? felicitacion(fecha)),
    reto.premio?.foto && imagen(reto.premio.foto, 'Foto de premio'),
    h(
      'p',
      { className: 'detalle' },
      respuesta && `Respuesta: ${respuesta}. `,
      `Resuelto en ${intentos}${pistas}.`,
      estado.resueltoEl !== fecha && ' Resuelto otro día: no suma a la racha.',
    ),
  );
}

function bloquePistas(fecha: string, reto: Reto, estado: EstadoDia): HTMLElement {
  const pistas = reto.pistas ?? [];
  const bloque = h('div', { className: 'pistas' });
  if (pistas.length === 0) return bloque;

  const lista = h('ol', {});
  const boton = h('button', { type: 'button', className: 'secundario' });

  function actualizar(): void {
    lista.replaceChildren(...pistas.slice(0, estado.pistas).map((p) => h('li', {}, p)));
    boton.hidden = estado.pistas >= pistas.length;
    boton.textContent = `Pedir pista (${estado.pistas + 1} de ${pistas.length})`;
  }

  boton.addEventListener('click', () => {
    estado.pistas = Math.min(estado.pistas + 1, pistas.length);
    guardarDia(fecha, estado);
    actualizar();
  });

  actualizar();
  bloque.append(lista, boton);
  return bloque;
}

void arrancar();
