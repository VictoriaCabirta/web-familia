import { describe, expect, it } from 'vitest';
import { type Antiguo, compararTakeouts, type Nuevo } from './comprobar-google.ts';

const a = (nombre: string, estado: Antiguo['estado'], tamaño = 100, fecha: number | null = 1): Antiguo => ({ ruta: 'C/' + nombre, nombre, estado, tamaño, fecha });
const n = (nombre: string, tamaño = 100, fecha: number | null = 1): Nuevo => ({ nombre, tamaño, fecha });

describe('compararTakeouts', () => {
  it('avisa de las guardadas que ya no están en Google', () => {
    const r = compararTakeouts([a('A.jpg', 'guardada'), a('B.jpg', 'guardada')], [n('A.jpg')]);
    expect(r.faltanGuardadas.map((x) => x.nombre)).toEqual(['B.jpg']);
  });
  it('separa las que se pasaron de las bien borradas', () => {
    const r = compararTakeouts([a('X.jpg', 'borrar'), a('Y.jpg', 'borrar'), a('Z.jpg', 'mirar'), a('W.jpg', 'mirar')], [n('X.jpg'), n('Z.jpg')]);
    expect(r.siguenParaBorrar.map((x) => x.nombre)).toEqual(['X.jpg']);
    expect(r.siguenParaMirar.map((x) => x.nombre)).toEqual(['Z.jpg']);
    expect(r.borradas).toBe(2);
  });
  it('las de «no borrar» no cuentan (son la misma foto que una guardada)', () => {
    const r = compararTakeouts([a('A.jpg', 'no-borrar')], []);
    expect(r).toMatchObject({ faltanGuardadas: [], siguenParaBorrar: [], borradas: 0 });
  });
  it('el nombre solo no basta: IMG_0001.jpg de otro año es otra foto', () => {
    const r = compararTakeouts([a('IMG_0001.JPG', 'guardada', 100, 1)], [n('img_0001.jpg', 555, 999)]);
    expect(r.faltanGuardadas).toHaveLength(1);
    expect(r.nuevas).toHaveLength(1);
  });
  it('mismo nombre y misma fecha aunque cambie el tamaño: es la misma', () => {
    const r = compararTakeouts([a('A.jpg', 'guardada', 100, 7)], [n('a.JPG', 120, 7)]);
    expect(r.faltanGuardadas).toHaveLength(0);
    expect(r.nuevas).toHaveLength(0);
  });
  it('sin fecha, vale el mismo nombre y tamaño; lo que no estaba antes es nuevo', () => {
    const r = compararTakeouts([a('A.jpg', 'guardada', 100, null)], [n('A.jpg', 100, null), n('Nueva.jpg')]);
    expect(r.faltanGuardadas).toHaveLength(0);
    expect(r.nuevas.map((x) => x.nombre)).toEqual(['Nueva.jpg']);
  });
});
