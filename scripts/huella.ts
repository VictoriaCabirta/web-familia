// Uso: npm run huella -- <fecha> <tipo> "respuesta" ["otra respuesta válida" ...]
// Imprime la lista para pegar en el campo «respuestas» del reto.
import { FORMATO_FECHA } from '../src/lib/fecha.ts';
import { huella, normalizar } from '../src/lib/respuesta.ts';
import { esTipo } from '../src/lib/validar.ts';

const [fecha, tipo, ...respuestas] = process.argv.slice(2);

if (!fecha || !FORMATO_FECHA.test(fecha) || !tipo || !esTipo(tipo) || respuestas.length === 0) {
  console.error('Uso: npm run huella -- AAAA-MM-DD texto|numero|opciones "respuesta" ["otra" ...]');
  process.exit(1);
}

const huellas: string[] = [];
for (const r of respuestas) {
  const h = await huella(fecha, tipo, r);
  if (h === null) {
    console.error(`«${r}» queda vacía al normalizarla`);
    process.exit(1);
  }
  console.error(`«${r}» se compara como «${normalizar(tipo, r)}»`);
  if (!huellas.includes(h)) huellas.push(h);
}

console.log(JSON.stringify({ respuestas: huellas }, null, 2));
