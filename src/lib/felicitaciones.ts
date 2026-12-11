const FELICITACIONES = [
  '¡Eres un genio!',
  '¡Bravo! Ni Sherlock Holmes lo habría hecho mejor.',
  '¡Correcto! Hoy te has ganado el café.',
  '¡Lo has clavado!',
  '¡Así se hace! Mañana, otro.',
  '¡Enhorabuena! Esa cabeza funciona de maravilla.',
  '¡Premio! Ya puedes presumir en el grupo de la familia.',
  '¡Impecable!',
  '¡Muy bien! Ni con pistas lo habría resuelto más rápido.',
  '¡Acertaste! El orgullo de la familia.',
];

/** Felicitación genérica, siempre la misma para la misma fecha. */
export function felicitacion(fecha: string): string {
  let suma = 0;
  for (const c of fecha) suma = (suma * 31 + c.charCodeAt(0)) >>> 0;
  return FELICITACIONES[suma % FELICITACIONES.length];
}
