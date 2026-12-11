import './style.css';
import { leerRegistro, guardarDia } from './lib/almacen.ts';
import { FORMATO_FECHA, fechaLegible, hoyLocal } from './lib/fecha.ts';
import { calcularRacha, type EstadoDia } from './lib/racha.ts';
import { esCorrecta } from './lib/respuesta.ts';
import { cargarReto, fechasConReto } from './lib/retos.ts';
import type { Reto } from './lib/tipos.ts';

type Hijo = Node | string | null | false;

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
let pintado = 0;
let diaPintado = '';

function fechaPedida(hoy: string): string {
  const pedida = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  return FORMATO_FECHA.test(pedida) && pedida < hoy ? pedida : hoy;
}

function enlaceDia(fecha: string, hoy: string): string {
  return fecha === hoy ? '#/' : `#/${fecha}`;
}

async function pintar(): Promise<void> {
  const turno = ++pintado;
  const hoy = hoyLocal();
  diaPintado = hoy;
  const fecha = fechaPedida(hoy);
  const fechas = fechasConReto(hoy);
  const reto = await cargarReto(fecha);
  if (turno !== pintado) return; // Otra navegación llegó antes.

  const registro = leerRegistro();
  const racha = calcularRacha(fechas, registro, hoy);
  const estado: EstadoDia = registro[fecha] ?? { intentos: 0, pistas: 0 };

  const anterior = fechas.filter((f) => f < fecha).at(-1);
  const siguiente = fecha < hoy ? (fechas.find((f) => f > fecha) ?? hoy) : undefined;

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
  );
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
  );

  if (estado.resueltoEl) {
    const intentos = `${estado.intentos} ${estado.intentos === 1 ? 'intento' : 'intentos'}`;
    const pistas = estado.pistas > 0 ? ` y ${estado.pistas} ${estado.pistas === 1 ? 'pista' : 'pistas'}` : '';
    tarjeta.append(
      h(
        'div',
        { className: 'exito' },
        h('strong', {}, '¡Resuelto!'),
        h('span', {}, ` En ${intentos}${pistas}.`),
        estado.resueltoEl !== fecha && h('p', { className: 'nota' }, 'Resuelto otro día: no suma a la racha.'),
      ),
    );
    return tarjeta;
  }

  const aviso = h('p', { className: 'aviso', role: 'status' });
  let comprobando = false;

  async function comprobar(valor: string, origen: HTMLElement): Promise<void> {
    if (comprobando || valor.trim() === '') return;
    comprobando = true;
    estado.intentos++;
    const acierto = await esCorrecta(fecha, reto.tipo, reto.respuestas, valor);
    if (acierto) estado.resueltoEl = hoyLocal();
    guardarDia(fecha, estado);
    comprobando = false;
    if (acierto) {
      void pintar();
      return;
    }
    aviso.textContent = 'No es correcto. ¡Prueba otra vez!';
    tarjeta.classList.remove('fallo');
    void tarjeta.offsetWidth; // Reinicia la animación.
    tarjeta.classList.add('fallo');
    if (origen instanceof HTMLButtonElement && reto.tipo === 'opciones') origen.disabled = true;
  }

  if (reto.tipo === 'opciones') {
    tarjeta.append(
      h(
        'div',
        { className: 'opciones' },
        ...(reto.opciones ?? []).map((opcion) => {
          const boton = h('button', { type: 'button', className: 'opcion' }, opcion);
          boton.addEventListener('click', () => void comprobar(opcion, boton));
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
      void comprobar(campo.value, campo).then(() => campo.select());
    });
    tarjeta.append(formulario);
    if (fecha === hoy) queueMicrotask(() => campo.focus());
  }

  tarjeta.append(aviso, bloquePistas(fecha, reto, estado));
  return tarjeta;
}

function bloquePistas(fecha: string, reto: Reto, estado: EstadoDia): HTMLElement {
  const pistas = reto.pistas ?? [];
  const bloque = h('div', { className: 'pistas' });
  if (pistas.length === 0) return bloque;

  const lista = h('ol', {});
  const boton = h('button', { type: 'button', className: 'secundario' });

  function actualizar(): void {
    lista.replaceChildren(...pistas.slice(0, estado.pistas).map((p) => h('li', {}, p)));
    const quedan = estado.pistas < pistas.length;
    boton.hidden = !quedan;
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

window.addEventListener('hashchange', () => void pintar());
// Si la pestaña se queda abierta, al volver otro día muestra el reto nuevo.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && hoyLocal() !== diaPintado) void pintar();
});
void pintar();
