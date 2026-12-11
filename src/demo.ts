// Datos inventados para ver el diseño en local sin contraseña: http://localhost:5173/web-familia/?demo
// Opcional: &hoy=2026-12-20 para simular otra fecha. Solo existe con «npm run dev»: no se publica.
import { leerRegistro, guardarDia } from './lib/almacen.ts';
import { mesesEntre, diasDelMes } from './lib/calendario.ts';
import { fijarHoy, FORMATO_FECHA, hoyLocal } from './lib/fecha.ts';
import type { Foto, Retos } from './lib/tipos.ts';

export function datosDemo(): { retos: Retos; urlFoto: (foto: Foto) => Promise<string> } {
  const hoyPedido = new URLSearchParams(location.search).get('hoy');
  if (hoyPedido && FORMATO_FECHA.test(hoyPedido)) fijarHoy(hoyPedido);
  const hoy = hoyLocal();

  const retos: Retos = {};
  const foto: Foto = { id: 'demo', ancho: 1200, alto: 800 };
  for (const mes of mesesEntre('2026-12', '2027-01')) {
    for (const fecha of diasDelMes(mes)) {
      const dia = Number(fecha.slice(8));
      if (dia % 9 === 4) continue; // Algunos días sin reto.
      retos[fecha] = {
        tipo: 'texto',
        titulo: `Reto de demostración`,
        enunciado: `Escribe «hola» para completar el día ${dia}.`,
        respuestas: ['hola'],
        pistas: ['Es un saludo.'],
        premio: dia % 2 === 0 ? { mensaje: '¡Bien! Aquí iría una foto de la familia.', foto } : undefined,
      };
    }
  }

  // Si no hay progreso guardado, marca como hechos unos cuantos días pasados.
  if (Object.keys(leerRegistro()).length === 0) {
    for (const fecha of Object.keys(retos)) {
      if (fecha < hoy && Number(fecha.slice(8)) % 3 !== 0) {
        guardarDia(fecha, { intentos: 1, pistas: 0, resueltoEl: fecha });
      }
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6c28b"/><stop offset="1" stop-color="#5b8cff"/></linearGradient></defs><rect width="1200" height="800" fill="url(#g)"/><circle cx="900" cy="250" r="110" fill="#fff8" /><path d="M0 650 Q300 450 600 620 T1200 560 V800 H0Z" fill="#2f7d4f88"/></svg>`;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  return { retos, urlFoto: async () => url };
}
