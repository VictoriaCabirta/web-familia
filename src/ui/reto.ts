// Contenido de la ventana de un día: el reto, su premio o el aviso de que aún está cerrado.
import { guardarDia } from '../lib/almacen.ts';
import { fechaLegible, hoyLocal } from '../lib/fecha.ts';
import { felicitacion } from '../lib/felicitaciones.ts';
import type { EstadoDia } from '../lib/racha.ts';
import { esCorrecta } from '../lib/respuesta.ts';
import type { Foto, Reto } from '../lib/tipos.ts';
import { h } from './dom.ts';

export interface Contexto {
  /** Devuelve la URL de una foto ya descifrada. */
  urlFoto: (foto: Foto) => Promise<string>;
  /** Se llama al resolver el reto, para repintar el calendario y la ventana. */
  alResolver: () => void;
}

export function contenidoDia(
  fecha: string,
  hoy: string,
  reto: Reto | undefined,
  estado: EstadoDia,
  ctx: Contexto,
): HTMLElement {
  if (fecha > hoy) {
    return h(
      'div',
      { className: 'cerrado' },
      h('p', { className: 'candado', ariaHidden: 'true' }, '🔒'),
      h('p', {}, reto ? `Este reto se abre el ${fechaLegible(fecha)}.` : 'Este día todavía no tiene reto.'),
    );
  }
  if (!reto) {
    return h(
      'div',
      { className: 'cerrado' },
      h('p', {}, fecha === hoy ? 'Hoy no hay reto. ¡Vuelve mañana!' : 'Este día no hubo reto.'),
    );
  }
  return tarjetaReto(fecha, reto, estado, ctx);
}

function imagen(foto: Foto, alt: string, ctx: Contexto): HTMLElement {
  const img = h('img', { className: 'foto', alt, width: foto.ancho, height: foto.alto, decoding: 'async' });
  ctx.urlFoto(foto).then(
    (url) => (img.src = url),
    () => img.replaceWith(h('p', { className: 'nota' }, 'No se pudo cargar la foto.')),
  );
  return img;
}

function tarjetaReto(fecha: string, reto: Reto, estado: EstadoDia, ctx: Contexto): HTMLElement {
  const tarjeta = h(
    'div',
    { className: 'reto' },
    h('p', { className: 'etiqueta' }, reto.titulo),
    h('p', { className: 'enunciado' }, reto.enunciado),
    reto.foto && imagen(reto.foto, 'Foto del reto', ctx),
  );

  if (estado.resueltoEl) {
    tarjeta.append(bloqueExito(fecha, reto, estado, ctx));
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
      ctx.alResolver();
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
  }

  tarjeta.append(aviso, bloquePistas(fecha, reto, estado));
  return tarjeta;
}

function bloqueExito(fecha: string, reto: Reto, estado: EstadoDia, ctx: Contexto): HTMLElement {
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
    reto.premio?.foto && imagen(reto.premio.foto, 'Foto de premio', ctx),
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
