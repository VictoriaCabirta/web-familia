import type { TipoReto } from './respuesta.ts';

/** Contenido de un fichero retos/AAAA-MM-DD.json. */
export interface Reto {
  tipo: TipoReto;
  titulo: string;
  enunciado: string;
  /** Solo para el tipo «opciones». */
  opciones?: string[];
  pistas?: string[];
  /** Huellas de las respuestas válidas (npm run huella). */
  respuestas: string[];
}
