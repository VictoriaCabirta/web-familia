# Web para la familia

Un reto nuevo cada día: acertijos, adivinanzas, problemas, preguntas trampa y retos con fotos de la familia.

**Web:** https://victoriacabirta.github.io/web-familia/ (pide la contraseña de la familia).

**Documentación:** las explicaciones más largas (cómo funciona cada parte, decisiones y resultados) están en la carpeta [documentacion/](documentacion/):

- [Guía de comandos](documentacion/guia-de-comandos.md): todos los comandos, para qué sirve cada uno y en qué orden ejecutarlos después de borrar fotos, añadir descripciones, marcar favoritas o añadir fotos.
- [Calendario de fotos](documentacion/calendario-de-fotos.md): ordenar, revisar y corregir las fotos paso a paso (etiquetas, descripciones, fechas, grupos).
- [Análisis con IA local](documentacion/ia-local.md): qué hace la IA con las fotos, dónde se ejecuta y qué aprende.
- [Guía para entrenar la IA](documentacion/GUIA-IA.md): opciones para que agrupe mejor, su estado y cómo probarlas.
- [Álbumes para imprimir](documentacion/albumes-para-imprimir.md): cómo se proponen los álbumes, primera ejecución y qué queda por ajustar.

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

## Comandos

Resumen de todos los comandos. Se ejecutan desde la carpeta del proyecto con `npm run <nombre>`; las opciones van después de `--` (`npm run ordenar-fotos -- --origen "…"`). El detalle de cada uno está en su sección.

### Web y retos

| Comando | Para qué sirve |
|---|---|
| `npm run dev` | Abre la web en local mientras se edita; se recarga con cada cambio. Ver [Desarrollo](#desarrollo). |
| `npm run build` | Comprueba los tipos y genera la web final en `dist/`. |
| `npm run preview` | Muestra en local la web final, tal como se publicará. |
| `npm test` | Pasa las pruebas automáticas. |
| `npm run comprobar` | Revisa los retos y las fotos de `privado/` sin escribir nada. |
| `npm run cifrar` | Cifra los retos y las fotos de `privado/` y los deja en `public/datos/`. Con `-- --nueva-clave` cambia la contraseña. Ver [Añadir un reto](#añadir-un-reto). |

### Fotos (sin conexión y sin IA)

Funcionan con la red bloqueada y solo pueden escribir en `privado/`. Ver [Calendario de fotos](documentacion/calendario-de-fotos.md).

| Comando | Para qué sirve | Genera |
|---|---|---|
| `npm run ordenar-fotos` | Fecha cada foto y vídeo y detecta repetidas, ráfagas y parecidas. Usa la carpeta de la última vez; la primera, `-- --origen "privado/fotos/Fotos y videos"`. | `privado/calendario-fotos.json` |
| `npm run revisar-fotos` | Página para revisar repetidas, ráfagas y parecidas: borrar, guardar, separar y unir. | `privado/revisar-fotos.html` |
| `npm run ver-calendario` | Página del calendario: favoritas, borrar, grupos, etiquetas, descripciones y fechas. | `privado/calendario-fotos.html` |
| **`npm run actualizar-fotos`** | Los tres anteriores seguidos. Se usa después de cualquier cambio; luego F5 en la página. | Las tres cosas |
| `npm run escribir-en-fotos -- --datos "<Descargas>\datos-fotos-….json" [--probar]` | Escribe las descripciones, las fechas corregidas y las etiquetas dentro de los JPG originales (con copia de los metadatos para deshacer). `--probar` solo cuenta lo que haría. Ver [Añadir descripciones](documentacion/calendario-de-fotos.md#añadir-descripciones-a-las-fotos) y [Corregir fechas](documentacion/calendario-de-fotos.md#corregir-fechas). | Cambios en los JPG y `privado/descripciones.json`, `privado/fechas-corregidas.json` |
| `npm run guardar-decisiones -- --datos "<Descargas>\decisiones-grupos-….json"` | Guarda los «No es del grupo» y «Unir con…» de la página de revisión (`ordenar-fotos` los respeta) y sus fotos guardadas (dejan de salir en ella). Ver [Corregir los grupos](documentacion/calendario-de-fotos.md#corregir-los-grupos-separar-y-unir). | `privado/decisiones-grupos.json` |
| `npm run borrar-en-google` | Dice, cuenta por cuenta, qué fotos borradas en la carpeta se pueden borrar también en Google Fotos sin perder nada (y cuáles no). Ver [Limpiar también Google Fotos](documentacion/calendario-de-fotos.md#limpiar-también-google-fotos). | `privado/borrar-en-google.html` |
| `npm run comprobar-google -- --cuenta VC --takeout "privado/fotos/takeout-nuevo/VC"` | Con un Takeout nuevo de una cuenta, comprueba qué se borró de verdad en Google: lo que se pasó y, sobre todo, si falta alguna foto que guardas. Ver [Limpiar también Google Fotos](documentacion/calendario-de-fotos.md#limpiar-también-google-fotos). | `privado/comprobar-google-<cuenta>.html` |
| `npm run archivar-fotos [-- --probar]` | Copia de seguridad de las fotos y vídeos que guardas: un archivo cifrado por año (JPG en JPEG XL sin pérdida, ~20 % menos), comprobado entero. Ver [Copia de seguridad por años](documentacion/calendario-de-fotos.md#copia-de-seguridad-por-años). | `privado/archivos/<año>.7z` |
| `npm run recuperar-archivo -- --archivo privado/archivos/<año>.7z` | Recupera un año: las fotos idénticas a las originales. | `privado/recuperadas/<año>/` |
| `npm run proponer-albumes [-- --datos "<Descargas>\datos-fotos-….json"]` | Propone álbumes para imprimir con las fotos útiles, con las descripciones como pie de foto. Ver [Álbumes para imprimir](documentacion/albumes-para-imprimir.md). | `privado/albumes/propuestas.json` y `privado/albumes-propuestas.html` |
| `npm run album` | Editor del álbum: mover y cambiar el tamaño de fotos y textos, encuadrar, cambiar una foto por otra de su grupo, quitar fotos, añadir textos y páginas. Ver [Álbumes para imprimir](documentacion/albumes-para-imprimir.md#editor-del-álbum). | `privado/album.html` |
| `npm run maquetar-album -- --proyecto "<Descargas>\album-….json" [--probar]` | Hace los ficheros para la tienda: un JPG por página y un PDF, con sangrado, a 300 ppp. `--probar` solo comprueba. Ver [Ficheros para la tienda](documentacion/albumes-para-imprimir.md#ficheros-para-la-tienda). | `privado/albumes/<álbum>/` |

Las páginas muestran la orden exacta, lista para copiar, al exportar. Los borrados se hacen con el `.ps1` que descarga la página.

### IA local (opcional)

Ver [Análisis con IA local](documentacion/ia-local.md). Para enseñarle a agrupar mejor, y saber qué probar y cómo medirlo: **[GUIA-IA.md](documentacion/GUIA-IA.md)**.

| Comando | Para qué sirve |
|---|---|
| `npm run descargar-modelo` | Descarga el modelo CLIP una vez. Es el único paso con red y no lee ninguna foto. |
| `npm run analizar-fotos` | Agrupa las parecidas con la IA y aprende de las decisiones de separar y unir. Avisa antes de empezar, comprueba que no hay red y pide «sí». Lo aprendido se queda en `privado/ia/`. |
| `npm run descargar-modelo-caras` | Descarga una vez los modelos de caras (YuNet y SFace, de OpenCV). Es el único paso con red y no lee ninguna foto. |
| `npm run buscar-personas` | Busca a las personas de `privado/referencias-caras/<nombre>/` en las fotos de los álbumes, para los álbumes por personas. Pide permiso cada vez, no guarda ni aprende nada de las caras: solo la lista de fotos de cada persona. Ver [Álbumes por personas](documentacion/albumes-para-imprimir.md#álbumes-por-personas-reconocimiento-de-caras). |

### Ciclo habitual con las fotos

1. `npm run actualizar-fotos` y abrir las páginas con doble clic (mejor en Chrome o Edge).
2. Revisar: borrar, favoritas, descripciones, fechas, separar y unir grupos.
3. Aplicar: `escribir-en-fotos` (primero con `--probar`), `guardar-decisiones` y el `.ps1` de borrado.
4. `npm run actualizar-fotos` otra vez y F5.

`scripts/sin-red.ts` (bloquea la red) y `scripts/miniaturas-fotos.ts` (miniaturas) los usan los demás scripts; no se ejecutan solos.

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

`privado/` solo está en tu ordenador. Guárdala también en Google Drive o similar: si se pierde, la web sigue funcionando, pero no podrás editar los retos ya publicados. Para las fotos, `npm run archivar-fotos` hace archivos cifrados por año (ver [Copia de seguridad por años](documentacion/calendario-de-fotos.md#copia-de-seguridad-por-años)).

## Cambiar la contraseña

Cambia `CLAVE_FAMILIA` en `.env` y ejecuta `npm run cifrar -- --nueva-clave`. Se vuelve a cifrar todo y, al publicarlo, todos tendrán que escribir la contraseña nueva.

## Calendario de fotos (en desarrollo)

Ordena por fecha las fotos y vídeos de la familia (desde la más antigua, sin límite), detecta las repetidas y las agrupa por parecido. Todo ocurre en tu ordenador y el resultado se queda en `privado/`: no se publica ni se sube nada.

Se ejecuta sin conexión y sin IA. Cómo usarlo paso a paso (ordenar, revisar, el calendario, descripciones, fechas y corregir grupos): **[documentacion/calendario-de-fotos.md](documentacion/calendario-de-fotos.md)**.

### Análisis con IA local (opcional)

`analizar-fotos` y `buscar-personas` son **las únicas partes que usan IA con las fotos**: todo lo demás funciona sin IA. `analizar-fotos` usa CLIP en local, sin conexión y con aviso previo, según la norma de los proyectos privados. Cómo funciona, qué hace con las fotos y qué aprende: **[documentacion/ia-local.md](documentacion/ia-local.md)**. Qué opciones hay para entrenarla y cómo probarlas: **[documentacion/GUIA-IA.md](documentacion/GUIA-IA.md)**.

`buscar-personas` reconoce caras para los álbumes por personas, solo con las condiciones que se decidieron: pide permiso en cada ejecución, se ejecuta en local y sin conexión, no aprende y no guarda nada de las caras (solo la lista de fotos de cada persona). Usa onnxruntime-web en WebAssembly, sin telemetría. Cómo se usa y por qué así: **[documentacion/albumes-para-imprimir.md](documentacion/albumes-para-imprimir.md#álbumes-por-personas-reconocimiento-de-caras)**.

## Álbumes para imprimir (en desarrollo)

Propone álbumes de fotos para imprimir en una tienda de fotos (con un USB: no se sube nada a internet), solo con las fotos útiles y con las descripciones como pie de foto. Sin IA y sin conexión: solo escribe en `privado/`. Hay que ejecutar antes `npm run ordenar-fotos`.

```
npm run proponer-albumes -- --datos "<Descargas>\datos-fotos-….json"
```

Genera `privado/albumes-propuestas.html`, que se abre con doble clic. Después:

```
npm run album
npm run maquetar-album -- --proyecto "<Descargas>\album-….json"
```

`album` genera el editor (`privado/album.html`): cada álbum empieza con una maqueta automática que se cambia a mano, y «Exportar» lo descarga con la orden para `maquetar-album`, que deja en `privado/albumes/<álbum>/` un JPG por página y un PDF para llevar en un USB.

Qué fotos entran, cómo se proponen los álbumes, cómo se usa el editor, qué preguntar en la tienda y los resultados de la primera ejecución: **[documentacion/albumes-para-imprimir.md](documentacion/albumes-para-imprimir.md)**.

## Desarrollo

```sh
npm run dev       # http://localhost:5173/web-familia/  (necesita haber ejecutado npm run cifrar)
npm test
npm run build
```

Para ver el diseño sin contraseña, con datos inventados: `http://localhost:5173/web-familia/?demo` (y `&hoy=2026-12-20` para simular otra fecha). El modo demo solo existe en `npm run dev`; no se publica.

Para abrir un día directamente: `#/2026-12-12` al final de la URL.
