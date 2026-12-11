import type { TipoReto } from './respuesta.ts';

/** Foto ya procesada y cifrada en public/datos/fotos/<id>.bin (siempre WebP). */
export interface Foto {
  id: string;
  ancho: number;
  alto: number;
}

interface RetoBase<F> {
  tipo: TipoReto;
  titulo: string;
  enunciado: string;
  /** Foto que acompaña al enunciado. */
  foto?: F;
  /** Solo para el tipo «opciones». */
  opciones?: string[];
  pistas?: string[];
  /** Respuestas válidas, en claro (todo el reto va cifrado). */
  respuestas: string[];
  /** Lo que aparece al resolverlo. Si no hay mensaje, se usa una felicitación genérica. */
  premio?: { mensaje?: string; foto?: F };
}

/** Lo que se escribe en privado/retos/AAAA-MM-DD.json: las fotos son rutas dentro de privado/. */
export type RetoFuente = RetoBase<string>;

/** Lo que recibe la web tras descifrar. */
export type Reto = RetoBase<Foto>;

export type Retos = Record<string, Reto>;
