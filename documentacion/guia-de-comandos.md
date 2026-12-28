# Guía de comandos

Todos los comandos del proyecto, para qué sirve cada uno y en qué orden se ejecutan después de cambiar las fotos. El [README](../README.md#comandos) tiene un resumen en tablas; aquí está el detalle de cada comando y los pasos para cada caso.

- Última revisión: 19-dic-2026

## Cómo se ejecutan

- Desde la carpeta del proyecto, en PowerShell: `npm run <nombre>`.
- Las opciones van después de `--`: `npm run ordenar-fotos -- --origen "privado/fotos/Fotos y videos"`.
- Muchos comandos leen un fichero que se descarga desde una página (botón «Exportar»). Esa página enseña la orden exacta, lista para copiar, con la ruta de la carpeta de Descargas ya escrita.
- Para escribir esa ruta a mano en PowerShell:

  ```
  "$((New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path)\datos-fotos-20261219-120000.json"
  ```

- Las páginas (`privado/*.html`) se abren con doble clic, mejor en Chrome o Edge. Son ficheros fijos: después de volver a generarlas hay que recargarlas con F5.

## Qué cambia con cada tipo de cambio

Antes de los pasos, conviene saber dónde se guarda cada cosa:

| Cambio | Dónde se guarda | Qué hay que hacer para que lo vean los demás comandos |
|---|---|---|
| Favoritas | En el navegador (página del calendario) | «Exportar» y pasar la copia con `--datos` a `proponer-albumes`. El calendario las enseña sin hacer nada más. |
| Descripciones y fechas corregidas | En el navegador, hasta escribirlas en las fotos | «Exportar», `escribir-en-fotos` y después `actualizar-fotos`. |
| Fotos marcadas para borrar | En el navegador, hasta ejecutar el `.ps1` | «Mandar las marcadas a la papelera», ejecutar el `.ps1` y después `actualizar-fotos`. |
| Grupos y álbumes hechos a mano (📖) | En el navegador | «Exportar» y `--datos` en `proponer-albumes` (o `escribir-en-fotos`, que los guarda en `privado/descripciones.json`). |
| Etiquetas, y grupos o álbumes hechos con etiquetas | En el navegador (las ven el calendario, la revisión y el álbum) | Nada para verlas en las páginas. Para guardarlas dentro de los JPG: «Exportar» y `escribir-en-fotos`. Para imprimir un álbum hecho con etiquetas, como los demás: «Exportar» y `--datos` en `proponer-albumes`. |
| Separar, unir y «Guardar» en la revisión | En el navegador, hasta guardarlas | «Exportar decisiones y guardadas…», `guardar-decisiones` y `actualizar-fotos`. |
| Fotos nuevas en la carpeta | En la carpeta de fotos | `actualizar-fotos`. |

## Actualizar todas las páginas después de cambiar las fotos

### La secuencia completa

Esta secuencia vale para cualquier cambio. Deja al día el calendario, la página de revisión, las propuestas de álbumes y el editor:

```
npm run actualizar-fotos
npm run proponer-albumes -- --datos "<Descargas>\datos-fotos-….json"
npm run album
```

Después se recargan con F5 las páginas que estén abiertas.

- **`actualizar-fotos`** hace `ordenar-fotos`, `revisar-fotos` y `ver-calendario` seguidos, con la carpeta de la última vez. Rehace `calendario-fotos.html` y `revisar-fotos.html`.
- **`proponer-albumes`** con `--datos` usa la copia más reciente de «Exportar» del calendario (favoritas, marcas de borrar, grupos, álbumes hechos a mano y descripciones aún no escritas). Rehace `albumes-propuestas.html`.
- **`album`** rehace el editor (`album.html`). Los álbumes ya editados conservan lo editado (está guardado en el navegador). Si alguna de sus fotos se ha borrado, sale como «No se encuentra la foto»: se cambia en el editor, o con «Restablecer» se vuelve a la propuesta nueva.

Si se usa la IA local, `analizar-fotos` va entre ordenar y revisar, porque la página de revisión enseña sus grupos:

```
npm run ordenar-fotos
npm run analizar-fotos
npm run revisar-fotos
npm run ver-calendario
```

Si hay álbumes por personas, `buscar-personas` va después de `proponer-albumes`, porque mira las fotos de las propuestas. Después se vuelve a proponer:

```
npm run buscar-personas
npm run proponer-albumes -- --datos "<Descargas>\datos-fotos-….json"
npm run album
```

### Ejemplo 1: después de borrar fotos

1. En `calendario-fotos.html` o en `revisar-fotos.html`, marca las fotos (🗑 o la tecla B) y pulsa «Mandar las marcadas a la papelera».
2. La página descarga un `.ps1` y enseña la línea de PowerShell que lo ejecuta. Pégala en PowerShell: manda las fotos a la papelera de reciclaje (se pueden recuperar). No pegues la lista de fotos en PowerShell: con miles de líneas, la consola se cuelga.
3. Actualiza todo:

   ```
   npm run actualizar-fotos
   npm run proponer-albumes -- --datos "<Descargas>\datos-fotos-….json"
   npm run album
   ```

4. Recarga las páginas con F5.
5. Opcional: `npm run borrar-en-google` dice cuáles de esas fotos se pueden borrar también en Google Fotos sin perder nada. Cuando termines de borrar en una cuenta, `npm run comprobar-google` lo comprueba con un Takeout nuevo. Ver [Limpiar también Google Fotos](calendario-de-fotos.md#limpiar-también-google-fotos).

### Ejemplo 2: después de añadir descripciones (o corregir fechas)

1. En `calendario-fotos.html`, escribe las descripciones (✎ o la tecla D) o cambia las fechas (📅 o la tecla C).
2. Pulsa «Exportar». Se descarga `datos-fotos-….json` y se abre una ventana con dos órdenes.
3. Ejecuta primero la que termina en `--probar`, que solo cuenta lo que haría. Si los números cuadran, ejecuta la otra, que escribe dentro de los JPG:

   ```
   npm run escribir-en-fotos -- --datos "<Descargas>\datos-fotos-….json" --probar
   npm run escribir-en-fotos -- --datos "<Descargas>\datos-fotos-….json"
   ```

4. Actualiza todo, con la misma copia:

   ```
   npm run actualizar-fotos
   npm run proponer-albumes -- --datos "<Descargas>\datos-fotos-….json"
   npm run album
   ```

5. Recarga las páginas con F5.

Las descripciones se convierten en pies de foto en las propuestas de álbumes. Un álbum que ya se había editado conserva sus pies: «Restablecer» lo rehace con los nuevos. El detalle está en [Añadir descripciones a las fotos](calendario-de-fotos.md#añadir-descripciones-a-las-fotos) y [Corregir fechas](calendario-de-fotos.md#corregir-fechas).

### Ejemplo 3: después de marcar fotos como favoritas

1. En `calendario-fotos.html`, marca las favoritas (☆ o la tecla F). Salen al momento en «★ Favoritas»: el calendario no necesita nada más.
2. Pulsa «Exportar» (no hace falta ejecutar las órdenes de `escribir-en-fotos` si solo has cambiado favoritas).
3. Actualiza los álbumes con esa copia:

   ```
   npm run proponer-albumes -- --datos "<Descargas>\datos-fotos-….json"
   npm run album
   ```

4. Recarga con F5 `albumes-propuestas.html` y `album.html`.

Las favoritas tienen prioridad en los álbumes: entran aunque no lleguen a los umbrales de calidad, son la portada si pueden y van solas en su página. `actualizar-fotos` no hace falta, porque las fotos no han cambiado.

### Ejemplo 4: después de añadir fotos nuevas

1. Copia las fotos nuevas dentro de la carpeta de fotos, por ejemplo otra exportación de Google Takeout en `privado/fotos/Fotos y videos`.
2. Actualiza todo:

   ```
   npm run actualizar-fotos
   npm run proponer-albumes -- --datos "<Descargas>\datos-fotos-….json"
   npm run album
   ```

3. Recarga las páginas con F5 y revisa las repetidas, ráfagas y parecidas nuevas en `revisar-fotos.html`.

La primera vez que se mide una foto tarda; después, `ordenar-fotos` y `proponer-albumes` usan su caché (`privado/cache-fotos/`) y solo miden las nuevas.

## Todos los comandos

### Web y retos

| Comando | Qué hace | Cuándo |
|---|---|---|
| `npm run dev` | Abre la web en local (`http://localhost:5173/web-familia/`) y la recarga con cada cambio. Con `?demo` enseña datos inventados. | Al cambiar el diseño o el código de la web. |
| `npm run build` | Comprueba los tipos y genera la web final en `dist/`. | Antes de publicar, para ver que todo compila. |
| `npm run preview` | Enseña en local la web final, tal como se publicará. | Después de `build`. |
| `npm test` | Pasa las pruebas automáticas. | Después de cambiar código. |
| `npm run comprobar` | Revisa los retos y las fotos de `privado/retos/` sin escribir nada (no necesita la contraseña). | Antes de cifrar. |
| `npm run cifrar` | Cifra los retos y las fotos y los deja en `public/datos/`, lo único que se publica. Con `-- --nueva-clave`, cambia la contraseña. | Al añadir o cambiar retos. Después: commit y push a `main`. Ver [Añadir un reto](../README.md#añadir-un-reto). |

### Fotos (sin conexión y sin IA)

Se ejecutan con la red bloqueada y solo pueden escribir en `privado/`. El detalle está en [Calendario de fotos](calendario-de-fotos.md).

| Comando | Qué hace | Genera |
|---|---|---|
| `npm run ordenar-fotos` | Fecha cada foto y vídeo y detecta repetidas, ráfagas y parecidas. Usa la carpeta de la última vez; la primera, `-- --origen "privado/fotos/Fotos y videos"`. Otras opciones: `--zona`, `--rafaga`, `--parecidas`, `--color`, `--años`. | `privado/calendario-fotos.json` |
| `npm run revisar-fotos` | Página para revisar repetidas, ráfagas y parecidas: borrar, guardar, separar y unir. | `privado/revisar-fotos.html` |
| `npm run ver-calendario` | Página del calendario: favoritas, borrar, grupos, álbumes hechos a mano, descripciones y fechas. | `privado/calendario-fotos.html` |
| `npm run actualizar-fotos` | `ordenar-fotos`, `revisar-fotos` y `ver-calendario` seguidos. | Las tres cosas |
| `npm run escribir-en-fotos -- --datos "…" [--probar]` | Escribe las descripciones, las fechas corregidas y las etiquetas dentro de los JPG originales, con copia de los metadatos para deshacer. `--probar` solo cuenta lo que haría. | Cambios en los JPG, `privado/descripciones.json` y `privado/fechas-corregidas.json` |
| `npm run guardar-decisiones -- --datos "…"` | Guarda las decisiones de la página de revisión (separar, unir) y sus fotos guardadas. `ordenar-fotos` las respeta. | `privado/decisiones-grupos.json` |
| `npm run borrar-en-google` | Dice, cuenta por cuenta, qué fotos borradas en la carpeta se pueden borrar también en Google Fotos sin perder nada, y cuáles no. | `privado/borrar-en-google.html` |
| `npm run comprobar-google -- --cuenta VC --takeout "…"` | Con un Takeout nuevo de una cuenta, comprueba qué se borró de verdad en Google y avisa si falta alguna foto que guardas. | `privado/comprobar-google-<cuenta>.html` |
| `npm run archivar-fotos [-- --probar]` | Copia de seguridad de las fotos y vídeos que guardas: un archivo cifrado por año (JPG en JPEG XL sin pérdida, ~20 % menos), comprobado entero. Ver [Copia de seguridad por años](calendario-de-fotos.md#copia-de-seguridad-por-años). | `privado/archivos/<año>.7z` |
| `npm run recuperar-archivo -- --archivo privado/archivos/<año>.7z` | Recupera un año: las fotos idénticas a las originales. | `privado/recuperadas/<año>/` |

### Álbumes para imprimir (sin conexión y sin IA)

El detalle está en [Álbumes para imprimir](albumes-para-imprimir.md).

| Comando | Qué hace | Genera |
|---|---|---|
| `npm run proponer-albumes [-- --datos "…"]` | Propone álbumes con las fotos útiles: viajes y salidas, días especiales, años, estaciones, meses, grupos, temáticos de Google Fotos, personas y hechos a mano. Las descripciones son los pies de foto. Opciones: `--min 40`, `--max 150`, `--megapixeles`, `--nitidez`, `--km-fuera`. | `privado/albumes/propuestas.json` y `privado/albumes-propuestas.html` |
| `npm run album [-- --producto a4-vertical]` | Editor de los álbumes: mover y cambiar el tamaño de fotos y textos, encuadrar, cambiar una foto por otra de su grupo, quitar fotos, textos y páginas. «Exportar» descarga el álbum. | `privado/album.html` |
| `npm run maquetar-album -- --proyecto "…" [--probar]` | Hace los ficheros para la tienda de fotos: un JPG por página y un PDF, con sangrado, a 300 ppp. `--probar` solo comprueba (fotos que faltan, avisos, número de páginas). | `privado/albumes/<álbum>/` |

Los pasos para hacer un álbum son: `proponer-albumes`, `album`, editar el álbum y pulsar «Exportar», y `maquetar-album` (primero con `--probar`). Después se copia la carpeta `privado/albumes/<álbum>/` en un USB.

### IA local (opcional)

Son los únicos comandos que usan IA con las fotos. Funcionan en este ordenador, sin conexión y sin telemetría, y antes de empezar avisan y piden «sí». Las descargas son el único paso con red y no leen ninguna foto.

| Comando | Qué hace | Genera |
|---|---|---|
| `npm run descargar-modelo` | Descarga una vez el modelo CLIP. | Modelo en `node_modules/@huggingface/transformers/.cache/` |
| `npm run analizar-fotos` | Clasifica y agrupa las fotos parecidas con CLIP y aprende de las decisiones de separar y unir. Ver [Análisis con IA local](ia-local.md) y [Guía para entrenar la IA](GUIA-IA.md). | `privado/grupos-fotos.json`, `privado/ia/` y `privado/cache-fotos/vectores.json` |
| `npm run descargar-modelo-caras` | Descarga una vez los modelos de caras (YuNet y SFace, de OpenCV) y comprueba su huella. | `privado/modelos-caras/` |
| `npm run buscar-personas` | Busca a las personas de `privado/referencias-caras/<nombre>/` en las fotos de los álbumes. Pide permiso para reconocer caras cada vez y solo se ejecuta en un terminal. No guarda ni aprende nada de las caras. Ver [Álbumes por personas](albumes-para-imprimir.md#álbumes-por-personas-reconocimiento-de-caras). | `privado/albumes/personas.json` (solo la lista de fotos de cada persona) |

### Scripts que no se ejecutan solos

Los usan los demás comandos:

- `scripts/sin-red.ts` bloquea la red.
- `scripts/miniaturas-fotos.ts` hace las miniaturas.
- `scripts/ort-sin-telemetria.ts` hace que la IA use onnxruntime-web.
- `scripts/caras-motor.ts` es el motor del reconocimiento de caras.
- `scripts/album-pagina.ts` y `scripts/album-editor.js` son el HTML y el código del editor.
