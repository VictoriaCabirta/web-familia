# Web para la familia

Un reto nuevo cada día: acertijos, adivinanzas, problemas y preguntas trampa.

**Web:** https://victoriacabirta.github.io/web-familia/

## Cómo funciona

- Es una web estática (Vite + TypeScript, sin framework), publicada en GitHub Pages en cada push a `main`.
- Cada reto es un fichero `retos/AAAA-MM-DD.json`. La web muestra el del día según la fecha del dispositivo; no hace falta volver a publicar cada día.
- Se pueden jugar los retos de días anteriores, pero no los futuros.
- El progreso y la racha se guardan en el navegador de cada persona (`localStorage`). No hay cuentas ni servidor.
- La racha cuenta los retos resueltos **el mismo día**. Un día sin reto no la rompe.

## Añadir un reto

1. Genera las huellas de las respuestas válidas (la fecha tiene que ser la del reto):

   ```sh
   npm run huella -- 2026-12-18 texto "peine" "un peine"
   ```

   Las respuestas se comparan sin mayúsculas, tildes, signos ni artículo inicial, así que «¡El Peine!» y «peine» valen igual. En el tipo `numero` se compara el primer número escrito («2 kg» = «2»).

2. Crea `retos/2026-12-18.json`:

   ```json
   {
     "tipo": "texto",
     "titulo": "Adivinanza",
     "enunciado": "Texto del reto.\nLos saltos de línea se respetan.",
     "pistas": ["Primera pista", "Segunda pista"],
     "respuestas": ["…huella que imprimió npm run huella…"]
   }
   ```

   | Tipo | Cómo se responde |
   |---|---|
   | `texto` | Campo de texto libre |
   | `numero` | Campo numérico |
   | `opciones` | Botones; añade `"opciones": [...]` y genera la huella de la opción correcta |

   `pistas` es opcional.

3. Comprueba y sube:

   ```sh
   npm run validar
   git add retos && git commit -m "Reto del 18-dic" && git push
   ```

Las soluciones van como huella SHA-256 para que no se lean a simple vista, pero el repo es público: quien tenga interés puede leer los enunciados de días futuros.

## Desarrollo

Requiere Node 24.

```sh
npm install
npm run dev       # http://localhost:5173/web-familia/
npm test
npm run build
```

Para probar otro día en local: `http://localhost:5173/web-familia/#/2026-12-12` (solo días pasados).
