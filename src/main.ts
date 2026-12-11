import './style.css';
import { PRIMER_MES, ULTIMO_MES } from './config.ts';
import { leerRegistro } from './lib/almacen.ts';
import {
  TEXTO_ESTADO,
  colorCamino,
  diasDelMes,
  disponer,
  empiezaArriba,
  estadoDia,
  mesesEntre,
  nombreMes,
} from './lib/calendario.ts';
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
import { calcularRacha, type EstadoDia, type Registro } from './lib/racha.ts';
import type { Foto, Retos } from './lib/tipos.ts';
import { h, s } from './ui/dom.ts';
import { contenidoDia } from './ui/reto.ts';

const app = document.querySelector<HTMLElement>('#app')!;
const sinMovimiento = matchMedia('(prefers-reduced-motion: reduce)');

let retos: Retos = {};
let verFoto: (foto: Foto) => Promise<string> = () => Promise.reject(new Error('Sin clave'));
let recargarDatos: () => Promise<Retos> = async () => retos;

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
      h(
        'div',
        { className: 'centrado' },
        h('h1', {}, 'Retos de la familia'),
        h(
          'section',
          { className: 'tarjeta' },
          h('p', {}, aviso),
          formulario,
          mensaje,
          h('p', { className: 'nota' }, 'Solo hay que escribirla una vez en cada dispositivo.'),
        ),
      ),
    );
    campo.focus();
  });
}

async function arrancar(): Promise<void> {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('demo')) {
    const { datosDemo } = await import('./demo.ts');
    const demo = datosDemo();
    retos = demo.retos;
    verFoto = demo.urlFoto;
    montarCalendario();
    return;
  }

  let datos: DatosClave;
  try {
    datos = await leerDatosClave();
  } catch {
    app.replaceChildren(h('div', { className: 'centrado' }, h('p', {}, 'Todavía no hay retos publicados.')));
    return;
  }
  const yaHabiaEntrado = hayClaveGuardada();
  const clave =
    (await claveGuardada(datos)) ??
    (await pedirContrasena(
      datos,
      yaHabiaEntrado
        ? 'La contraseña ha cambiado. Pide la nueva a la familia.'
        : 'Esta web es solo para la familia. Escribe la contraseña para entrar.',
    ));
  verFoto = (foto) => urlFoto(clave, foto);
  recargarDatos = () => cargarRetos(clave);
  try {
    retos = await recargarDatos();
  } catch {
    // Probablemente se cambió la contraseña con la página abierta.
    olvidarClave();
    location.reload();
    return;
  }
  montarCalendario();
}

// ── Calendario ───────────────────────────────────────────────────────────────

function montarCalendario(): void {
  let hoy = hoyLocal();
  let meses: string[] = [];
  let indice = 0;
  let diaAbierto: string | null = null;
  let abiertoDesdeCalendario = false;

  const racha = h('p', { className: 'racha', title: 'Días seguidos resolviendo el reto el mismo día' });
  const titulo = h('h2', { className: 'titulo-mes', ariaLive: 'polite' });
  const anterior = h('button', { type: 'button', className: 'flecha', ariaLabel: 'Mes anterior' }, '‹');
  const siguiente = h('button', { type: 'button', className: 'flecha', ariaLabel: 'Mes siguiente' }, '›');
  const carril = h('div', { className: 'meses' });
  const contenidoDialogo = h('div', { className: 'dia-contenido' });
  const dialogo = h('dialog', { className: 'dia' }, contenidoDialogo);
  const salir = h('button', { type: 'button', className: 'secundario salir' }, 'Salir');

  const muestra = (clase: string, texto: string) =>
    h('span', {}, h('i', { className: `muestra ${clase}`, ariaHidden: 'true' }), texto);

  app.replaceChildren(
    h(
      'div',
      { className: 'pantalla' },
      h('header', { className: 'barra' }, h('h1', {}, 'Retos de la familia'), racha),
      h('nav', { className: 'selector-mes', ariaLabel: 'Meses' }, anterior, titulo, siguiente),
      carril,
      h(
        'footer',
        { className: 'leyenda' },
        muestra('hecho', 'Hecho'),
        muestra('hoy', 'Hoy'),
        muestra('pendiente', 'Pendiente'),
        muestra('futuro', 'Próximo'),
        muestra('sin-reto', 'Sin reto'),
        salir,
      ),
    ),
    dialogo,
  );

  // Meses: el rango configurado, ampliado con el mes actual y los meses que tengan retos.
  function calcularMeses(): string[] {
    const fechas = Object.keys(retos).sort();
    const candidatos = [PRIMER_MES, ULTIMO_MES, hoy.slice(0, 7)];
    if (fechas.length > 0) candidatos.push(fechas[0].slice(0, 7), fechas.at(-1)!.slice(0, 7));
    candidatos.sort();
    return mesesEntre(candidatos[0], candidatos.at(-1)!);
  }

  function crearPantallasDeMes(): void {
    meses = calcularMeses();
    carril.replaceChildren(
      ...meses.map((mes) => h('section', { className: 'mes', ariaLabel: nombreMes(mes) })),
    );
  }

  function dibujar(): void {
    const registro = leerRegistro();
    const { actual, mejor } = calcularRacha(
      Object.keys(retos).filter((f) => f <= hoy),
      registro,
      hoy,
    );
    racha.replaceChildren(`🔥 ${actual}`, h('span', { className: 'record' }, ` · récord ${mejor}`));
    racha.ariaLabel = `Racha: ${actual} ${actual === 1 ? 'día' : 'días'}. Récord: ${mejor}.`;

    const pantallas = carril.children;
    meses.forEach((mes, i) => {
      const pantalla = pantallas[i] as HTMLElement;
      pantalla.replaceChildren(mapaDelMes(mes, pantalla.clientWidth, pantalla.clientHeight, registro));
    });
  }

  function mapaDelMes(mes: string, ancho: number, alto: number, registro: Registro): SVGElement {
    // El dibujo ocupa todo el alto y como mucho 1100 px de ancho, centrado.
    const w = Math.max(100, Math.min(ancho - 24, 1100));
    const a = Math.max(100, alto);
    const ox = (ancho - w) / 2;
    const dias = diasDelMes(mes);
    const { puntos, radio, tramos } = disponer(w, a, dias.length, empiezaArriba(mes));
    const n = dias.length;

    const mapa = s('svg', { class: 'mapa', viewBox: `${-ox} 0 ${ancho} ${a}`, width: ancho, height: a });
    const degradados = s('defs');
    const camino = s('g', { class: 'camino', 'stroke-width': Math.max(4, radio * 0.28) });
    mapa.append(degradados, camino);

    // Cada tramo lleva un degradado del color de su día de inicio al de su día final, así el color
    // avanza a lo largo de la línea (y no solo de arriba abajo).
    function tramo(d: string, desde: { x: number; y: number }, hasta: { x: number; y: number }, t0: number, t1: number): void {
      const id = `tramo-${mes}-${camino.childElementCount}`;
      degradados.append(
        s(
          'linearGradient',
          { id, gradientUnits: 'userSpaceOnUse', x1: desde.x, y1: desde.y, x2: hasta.x, y2: hasta.y },
          s('stop', { offset: 0, 'stop-color': colorCamino(mes, t0) }),
          s('stop', { offset: 1, 'stop-color': colorCamino(mes, t1) }),
        ),
      );
      camino.append(s('path', { d, stroke: `url(#${id})` }));
    }

    // El camino entra por el borde izquierdo desde el mes anterior y sale por el derecho hacia el
    // siguiente, a la misma altura, para que al deslizar se vea una sola línea continua. En el
    // borde derecho ya tiene el color con el que empieza el mes siguiente.
    const primero = puntos[0];
    const ultimo = puntos.at(-1)!;
    const i = meses.indexOf(mes);
    if (i > 0) {
      const borde = { x: -ox, y: primero.y };
      tramo(`M${borde.x} ${borde.y} L${primero.x} ${primero.y}`, borde, primero, 0, 0);
    }
    tramos.forEach((d, k) => tramo(d, puntos[k], puntos[k + 1], k / n, (k + 1) / n));
    if (i < meses.length - 1) {
      const borde = { x: w + ox, y: ultimo.y };
      tramo(`M${ultimo.x} ${ultimo.y} L${borde.x} ${borde.y}`, ultimo, borde, (n - 1) / n, 1);
    }

    dias.forEach((fecha, i) => {
      const { x, y } = puntos[i];
      const estado = estadoDia(fecha, hoy, fecha in retos, Boolean(registro[fecha]?.resueltoEl));
      const r = estado === 'sin-reto' ? radio * 0.55 : radio;
      const esHoy = fecha === hoy;
      mapa.append(
        s(
          'a',
          {
            href: `#/${fecha}`,
            class: `dia ${estado}${esHoy ? ' es-hoy' : ''}`,
            'aria-label': `${fechaLegible(fecha)}: ${esHoy ? 'hoy, ' : ''}${TEXTO_ESTADO[estado]}`,
          },
          estado === 'hoy' && s('circle', { class: 'pulso', cx: x, cy: y, r }),
          s('circle', { class: 'punto', cx: x, cy: y, r }),
          s(
            'text',
            {
              class: 'numero',
              x,
              y,
              'font-size': redondear(r * (estado === 'sin-reto' ? 1.05 : 0.85)),
              'text-anchor': 'middle',
              'dominant-baseline': 'central',
            },
            String(i + 1),
          ),
        ),
      );
    });
    return mapa;
  }

  function actualizarCabecera(): void {
    titulo.textContent = nombreMes(meses[indice]);
    anterior.disabled = indice === 0;
    siguiente.disabled = indice === meses.length - 1;
  }

  function irAMes(i: number, suave = true): void {
    indice = Math.max(0, Math.min(meses.length - 1, i));
    carril.scrollTo({ left: indice * carril.clientWidth, behavior: suave && !sinMovimiento.matches ? 'smooth' : 'auto' });
    actualizarCabecera();
  }

  // ── Ventana de un día ──

  function pintarDia(): void {
    if (!diaAbierto) return;
    const fecha = diaAbierto;
    const registro = leerRegistro();
    const estado: EstadoDia = registro[fecha] ?? { intentos: 0, pistas: 0 };
    const cerrar = h('button', { type: 'button', className: 'cerrar', ariaLabel: 'Cerrar' }, '×');
    cerrar.addEventListener('click', () => dialogo.close());
    contenidoDialogo.replaceChildren(
      h(
        'header',
        { className: 'dia-cabecera' },
        h('p', { className: 'dia-fecha' }, fecha === hoy ? `Hoy, ${fechaLegible(fecha)}` : fechaLegible(fecha)),
        cerrar,
      ),
      contenidoDia(fecha, hoy, retos[fecha], estado, {
        urlFoto: verFoto,
        alResolver: () => {
          dibujar();
          pintarDia();
        },
      }),
    );
  }

  function abrirDia(fecha: string): void {
    diaAbierto = fecha;
    const i = meses.indexOf(fecha.slice(0, 7));
    if (i >= 0 && i !== indice) irAMes(i, false);
    pintarDia();
    if (!dialogo.open) dialogo.showModal();
    contenidoDialogo.querySelector<HTMLInputElement>('input')?.focus();
  }

  function fechaDeLaRuta(): string | null {
    const ruta = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    return FORMATO_FECHA.test(ruta) ? ruta : null;
  }

  function seguirRuta(): void {
    const fecha = fechaDeLaRuta();
    if (fecha) {
      abrirDia(fecha);
    } else if (dialogo.open) {
      diaAbierto = null;
      dialogo.close();
    }
  }

  dialogo.addEventListener('close', () => {
    if (!diaAbierto) return; // Ya cerrado por la ruta (botón atrás).
    diaAbierto = null;
    if (abiertoDesdeCalendario) history.back();
    else history.replaceState(null, '', location.pathname + location.search);
    abiertoDesdeCalendario = false;
  });
  // Clic fuera de la ventana: la cierra.
  dialogo.addEventListener('click', (e) => {
    if (e.target === dialogo) dialogo.close();
  });
  carril.addEventListener('click', (e) => {
    if ((e.target as Element).closest('a.dia')) abiertoDesdeCalendario = true;
  });
  window.addEventListener('hashchange', seguirRuta);

  // ── Navegación entre meses: deslizar, flechas de pantalla y teclado ──

  anterior.addEventListener('click', () => irAMes(indice - 1));
  siguiente.addEventListener('click', () => irAMes(indice + 1));
  carril.addEventListener(
    'scroll',
    () => {
      const i = Math.round(carril.scrollLeft / carril.clientWidth);
      if (i !== indice && i >= 0 && i < meses.length) {
        indice = i;
        actualizarCabecera();
      }
    },
    { passive: true },
  );
  document.addEventListener('keydown', (e) => {
    if (dialogo.open || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft') irAMes(indice - 1);
    if (e.key === 'ArrowRight') irAMes(indice + 1);
  });

  new ResizeObserver(() => {
    dibujar();
    carril.scrollLeft = indice * carril.clientWidth;
  }).observe(carril);

  salir.addEventListener('click', () => {
    olvidarClave();
    location.reload();
  });

  // Si la pestaña se queda abierta, al volver otro día recarga los retos y se mueve al mes actual.
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || hoyLocal() === hoy) return;
    try {
      retos = await recargarDatos();
    } catch {
      olvidarClave();
      location.reload();
      return;
    }
    hoy = hoyLocal();
    crearPantallasDeMes();
    dibujar();
    irAMes(meses.indexOf(hoy.slice(0, 7)), false);
  });

  crearPantallasDeMes();
  dibujar();
  irAMes(meses.indexOf(hoy.slice(0, 7)), false);
  seguirRuta();
}

function redondear(n: number): number {
  return Math.round(n * 10) / 10;
}

void arrancar();
