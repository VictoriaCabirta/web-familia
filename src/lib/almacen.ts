import type { EstadoDia, Registro } from './racha.ts';

const CLAVE = 'web-familia:registro';

export function leerRegistro(): Registro {
  try {
    const guardado: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? '{}');
    return typeof guardado === 'object' && guardado !== null ? (guardado as Registro) : {};
  } catch {
    return {};
  }
}

export function guardarDia(fecha: string, estado: EstadoDia): void {
  const registro = leerRegistro();
  registro[fecha] = estado;
  try {
    localStorage.setItem(CLAVE, JSON.stringify(registro));
  } catch {
    // Navegación privada o almacenamiento lleno: el progreso se pierde al cerrar.
  }
}
