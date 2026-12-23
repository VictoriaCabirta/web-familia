// Lo común de archivar-fotos y recuperar-archivo: buscar 7-Zip y libjxl (cjxl, djxl), ejecutarlos
// sin enseñar nunca la contraseña, pedir la contraseña sin eco y calcular huellas SHA-256.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, readdir } from 'node:fs/promises';
import { delimiter, join } from 'node:path';

const existe = (p: string) => access(p).then(() => true, () => false);

/** Busca un programa en el PATH y en los sitios donde lo dejan sus instaladores (winget, 7-Zip). */
export async function buscarPrograma(nombre: string, indicado?: string): Promise<string | null> {
  if (indicado) return (await existe(indicado)) ? indicado : null;
  const exe = process.platform === 'win32' ? `${nombre}.exe` : nombre;
  const sitios = [
    ...(process.env.PATH ?? '').split(delimiter).filter(Boolean),
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links') : '',
    process.env.ProgramFiles ? join(process.env.ProgramFiles, '7-Zip') : '',
    process.env['ProgramFiles(x86)'] ? join(process.env['ProgramFiles(x86)']!, '7-Zip') : '',
  ].filter(Boolean);
  for (const s of sitios) if (await existe(join(s, exe))) return join(s, exe);
  // winget deja libjxl en su carpeta de paquetes y la añade al PATH, pero un terminal que ya estaba
  // abierto no se entera: se busca también ahí.
  if (process.env.LOCALAPPDATA) {
    const paquetes = join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Packages');
    for (const d of await readdir(paquetes).catch(() => [] as string[])) {
      if (!d.toLowerCase().startsWith('libjxl.')) continue;
      for (const sub of ['bin', join('x64-windows-static', 'bin'), join('x64-windows', 'bin')]) {
        const r = join(paquetes, d, sub, exe);
        if (await existe(r)) return r;
      }
    }
  }
  return null;
}

/**
 * Ejecuta un programa y espera. La salida no se enseña (los mensajes de error se devuelven sin la
 * contraseña, por si alguno la repitiera).
 */
export function ejecutar(programa: string, args: string[], { cwd, ocultar = [] }: { cwd?: string; ocultar?: string[] } = {}): Promise<{ codigo: number; error: string }> {
  return new Promise((resolver) => {
    const p = spawn(programa, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let error = '';
    p.stdout.on('data', () => {});
    p.stderr.on('data', (d: Buffer) => {
      if (error.length < 4000) error += d.toString();
    });
    p.on('error', (e) => resolver({ codigo: -1, error: e.message }));
    p.on('close', (codigo) => {
      for (const o of ocultar) if (o) error = error.split(o).join('***');
      resolver({ codigo: codigo ?? -1, error: error.trim() });
    });
  });
}

export function sha256(ruta: string): Promise<string> {
  return new Promise((resolver, fallar) => {
    const h = createHash('sha256');
    createReadStream(ruta)
      .on('data', (d) => h.update(d))
      .on('end', () => resolver(h.digest('hex')))
      .on('error', fallar);
  });
}

/**
 * Pide la contraseña por el terminal, sin que se vea al escribirla. Sin terminal interactivo no se
 * puede: se cancela (la contraseña nunca va en un fichero ni en la orden). Solo para las pruebas
 * automáticas, con ARCHIVO_FOTOS_PRUEBA=1 se lee una línea de la entrada.
 */
export function pedirContraseña(pregunta: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    if (process.env.ARCHIVO_FOTOS_PRUEBA !== '1') return Promise.reject(new Error('Hace falta un terminal interactivo para escribir la contraseña.'));
    return new Promise((resolver) => {
      let s = '';
      const leer = (d: Buffer) => {
        s += d.toString();
        const i = s.indexOf('\n');
        if (i >= 0) {
          stdin.off('data', leer);
          stdin.pause();
          resolver(s.slice(0, i).replace(/\r$/, ''));
          s = s.slice(i + 1);
          if (s) stdin.unshift(Buffer.from(s));
        }
      };
      stdin.on('data', leer);
      stdin.resume();
    });
  }
  return new Promise((resolver, fallar) => {
    process.stdout.write(pregunta);
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    let s = '';
    const fin = (valor: string | null) => {
      stdin.off('data', tecla);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write('\n');
      if (valor === null) fallar(new Error('Cancelado.'));
      else resolver(valor);
    };
    const tecla = (trozo: string) => {
      for (const c of trozo) {
        if (c === '\r' || c === '\n') return fin(s);
        if (c === '\u0003') return fin(null); // Ctrl+C
        if (c === '\u007f' || c === '\b') s = s.slice(0, -1);
        else if (c >= ' ') s += c;
      }
    };
    stdin.on('data', tecla);
  });
}
