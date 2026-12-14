# Web para la familia

Un reto nuevo cada día: acertijos, adivinanzas, problemas, preguntas trampa y retos con fotos de la familia.

**Web:** https://victoriacabirta.github.io/web-familia/ (pide la contraseña de la familia).

## Cómo funciona

- Web estática (Vite + TypeScript, sin framework), publicada en GitHub Pages en cada push a `main`.
- **Todo el contenido va cifrado.** Los retos y las fotos se escriben en `privado/`, que nunca se sube. `npm run cifrar` los cifra con la contraseña de la familia y los deja en `public/datos/`, que es lo único que se publica. En GitHub solo se ven ficheros ilegibles.
- La primera vez, cada persona escribe la contraseña y su navegador la recuerda.
- La pantalla principal es un calendario: cada mes es una pantalla con los días como puntos unidos por un camino en zigzag. Se cambia de mes deslizando el dedo, con las flechas ‹ › o con las flechas del teclado.
- Colores: azul, hecho; verde, el reto de hoy sin hacer; ámbar, pendiente de días pasados; negro, días futuros; círculo hueco, día sin reto.
- Al tocar un día se abre su reto. Los días futuros están cerrados hasta su fecha.
- Los meses que se muestran se configuran en `src/config.ts` (se amplían solos si hay retos fuera de ese rango).
- Al resolver un reto aparece una felicitación: la del propio reto (`premio`) o una genérica.
- El progreso y la racha se guardan en el navegador de cada persona. La racha cuenta los retos resueltos **el mismo día**; un día sin reto no la rompe.

## Preparación (una vez por ordenador)

1. `npm install` (requiere Node 24).
2. Crea un fichero `.env` en la raíz con la contraseña de la familia. Tiene que ser larga (3 o 4 palabras), porque los ficheros cifrados son públicos:

   ```
   CLAVE_FAMILIA=elige tres o cuatro palabras
   ```

   `.env` está en `.gitignore`: nunca se sube.

3. Copia la carpeta `privado/` desde tu copia de seguridad (ver más abajo).

## Añadir un reto

1. Crea `privado/retos/AAAA-MM-DD.json`:

   ```json
   {
     "tipo": "texto",
     "titulo": "¿Quién es?",
     "enunciado": "Este bebé hoy es el más alto de la familia.\nLos saltos de línea se respetan.",
     "foto": "fotos/bebe-misterioso.jpg",
     "pistas": ["Le encanta el fútbol", "Vive en Valencia"],
     "respuestas": ["Javier", "Javi", "el tío Javi"],
     "premio": {
       "mensaje": "¡Sí! Javi en 1990, en la playa de Cullera.",
       "foto": "fotos/javi-ahora.jpg"
     }
   }
   ```

   | Campo | Obligatorio | Qué es |
   |---|---|---|
   | `tipo` | sí | `texto` (respuesta libre), `numero` u `opciones` (botones) |
   | `titulo`, `enunciado` | sí | Lo que se ve arriba |
   | `respuestas` | sí | Todas las respuestas válidas. Se comparan sin mayúsculas, tildes, signos ni artículo inicial; en `numero`, se compara el primer número («2 kg» = «2») |
   | `opciones` | solo en `opciones` | Lista de botones; exactamente una tiene que estar en `respuestas` |
   | `foto` | no | Foto que acompaña al enunciado, ruta dentro de `privado/` |
   | `pistas` | no | Se piden de una en una |
   | `premio` | no | `mensaje` y/o `foto` que aparecen al acertar |

2. Pon las fotos en `privado/fotos/`. Valen JPG, PNG o WebP; las HEIC del iPhone no (descárgalas de Google Fotos como JPG). El script las gira, las reduce a 1600 px y les quita los metadatos, incluida la ubicación GPS.

3. Cifra y publica:

   ```sh
   npm run cifrar
   git add public/datos && git commit -m "Retos de la semana" && git push
   ```

   `npm run comprobar` revisa los retos sin cifrar nada (no necesita la contraseña).

## Copia de seguridad de `privado/`

`privado/` solo está en tu ordenador. Guárdala también en Google Drive o similar: si se pierde, la web sigue funcionando, pero no podrás editar los retos ya publicados.

## Cambiar la contraseña

Cambia `CLAVE_FAMILIA` en `.env` y ejecuta `npm run cifrar -- --nueva-clave`. Se vuelve a cifrar todo y, al publicarlo, todos tendrán que escribir la contraseña nueva.

## Calendario de fotos (en desarrollo)

Ordena por fecha las fotos y vídeos de la familia (hasta 15 años atrás) y los agrupa por contenido. Todo ocurre en tu ordenador y el resultado se queda en `privado/`: de momento no se publica nada.

1. Pon las fotos y vídeos en `privado/google-fotos/`. Puede ser una exportación de [Google Takeout](https://takeout.google.com) (solo Google Fotos) tal cual, con sus subcarpetas y sus `.json`.
2. `npm run ordenar-fotos` → `privado/calendario-fotos.json`: fotos agrupadas por día. La fecha sale del EXIF de la foto o de la cabecera del vídeo; si no la tienen, del `.json` de Takeout, y si tampoco, del nombre del fichero (`IMG_20190512_…`, `WhatsApp Image 2026-10-14 at …`). Opciones: `-- --años 10 --zona Europe/Madrid --rafaga 10`. Además separa:
   - **repetidas**: el mismo fichero dos veces (`idénticas`) u otra copia de la misma foto, reducida, recomprimida o reenviada por WhatsApp (`misma foto`). En el calendario sale una sola vez, la de más resolución, con la fecha más fiable de todas las copias. Una foto con un dibujo o un texto encima no cuenta como copia.
   - **ráfagas**: fotos distintas hechas con 10 segundos o menos entre una y otra (con `--rafaga` se cambia).
   - **parecidas**: mismo encuadre o casi, pero en otro momento.
3. `npm run analizar-fotos` → `privado/grupos-fotos.json`, con:
   - **categorías** (paisaje, playa, perro, gato, grupo de gente, retrato, comida, celebración...), definidas en `src/lib/categorias-fotos.ts`;
   - **referencias**: para encontrar algo concreto, como el perro de la familia, crea `privado/referencias/toby/` con 5-10 fotos variadas de Toby (solo él, de distintos ángulos);
   - **parecidas**: grupos automáticos de fotos casi iguales (ráfagas, mismo sitio).

`analizar-fotos` usa el modelo CLIP en local: la primera vez descarga unos cientos de MB y analizar miles de fotos tarda (se guarda en `privado/cache-fotos/` y se continúa donde se quedó). Para analizar también los vídeos hace falta `ffmpeg` (`choco install ffmpeg`); sin él, los vídeos solo se ordenan por fecha. Las HEIC del iPhone pueden quedar sin analizar: aparecen en `sinAnalizar`.

Si las referencias se quedan cortas o se pasan, ajusta `-- --umbral-referencia 0.85` (más bajo, más resultados y más errores). Hay también `--umbral-categoria` y `--umbral-grupo`.

## Desarrollo

```sh
npm run dev       # http://localhost:5173/web-familia/  (necesita haber ejecutado npm run cifrar)
npm test
npm run build
```

Para ver el diseño sin contraseña, con datos inventados: `http://localhost:5173/web-familia/?demo` (y `&hoy=2026-12-20` para simular otra fecha). El modo demo solo existe en `npm run dev`; no se publica.

Para abrir un día directamente: `#/2026-12-12` al final de la URL.
