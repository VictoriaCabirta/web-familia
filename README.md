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

Funcionan con la red bloqueada y solo pueden escribir en `privado/`. Ver [Calendario de fotos](#calendario-de-fotos-en-desarrollo).

| Comando | Para qué sirve | Genera |
|---|---|---|
| `npm run ordenar-fotos` | Fecha cada foto y vídeo y detecta repetidas, ráfagas y parecidas. Usa la carpeta de la última vez; la primera, `-- --origen "privado/fotos/Fotos y videos"`. | `privado/calendario-fotos.json` |
| `npm run revisar-fotos` | Página para revisar repetidas, ráfagas y parecidas: borrar, guardar, separar y unir. | `privado/revisar-fotos.html` |
| `npm run ver-calendario` | Página del calendario: favoritas, borrar, grupos, descripciones y fechas. | `privado/calendario-fotos.html` |
| **`npm run actualizar-fotos`** | Los tres anteriores seguidos. Se usa después de cualquier cambio; luego F5 en la página. | Las tres cosas |
| `npm run escribir-en-fotos -- --datos "<Descargas>\datos-fotos-….json" [--probar]` | Escribe las descripciones y las fechas corregidas dentro de los JPG originales (con copia de los metadatos para deshacer). `--probar` solo cuenta lo que haría. Ver [Añadir descripciones](#añadir-descripciones-a-las-fotos) y [Corregir fechas](#corregir-fechas). | Cambios en los JPG y `privado/descripciones.json`, `privado/fechas-corregidas.json` |
| `npm run guardar-decisiones -- --datos "<Descargas>\decisiones-grupos-….json"` | Guarda los «No es del grupo» y «Unir con…» de la página de revisión; `ordenar-fotos` los respeta. Ver [Corregir los grupos](#corregir-los-grupos-separar-y-unir). | `privado/decisiones-grupos.json` |

Las páginas muestran la orden exacta, lista para copiar, al exportar. Los borrados se hacen con el `.ps1` que descarga la página.

### IA local (opcional)

Ver [Análisis con IA local](#análisis-con-ia-local-opcional). Para enseñarle a agrupar mejor, y saber qué probar y cómo medirlo: **[GUIA-IA.md](GUIA-IA.md)**.

| Comando | Para qué sirve |
|---|---|
| `npm run descargar-modelo` | Descarga el modelo CLIP una vez. Es el único paso con red y no lee ninguna foto. |
| `npm run analizar-fotos` | Agrupa las parecidas con la IA y aprende de las decisiones de separar y unir. Avisa antes de empezar, comprueba que no hay red y pide «sí». Lo aprendido se queda en `privado/ia/`. |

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

`privado/` solo está en tu ordenador. Guárdala también en Google Drive o similar: si se pierde, la web sigue funcionando, pero no podrás editar los retos ya publicados.

## Cambiar la contraseña

Cambia `CLAVE_FAMILIA` en `.env` y ejecuta `npm run cifrar -- --nueva-clave`. Se vuelve a cifrar todo y, al publicarlo, todos tendrán que escribir la contraseña nueva.

## Calendario de fotos (en desarrollo)

Ordena por fecha las fotos y vídeos de la familia (desde la más antigua, sin límite), detecta las repetidas y las agrupa por parecido. Todo ocurre en tu ordenador y el resultado se queda en `privado/`: no se publica ni se sube nada.

**Sin conexión.** `ordenar-fotos`, `revisar-fotos`, `ver-calendario`, `escribir-en-fotos` y `guardar-decisiones` se ejecutan con la red bloqueada (`scripts/sin-red.ts`) y con el modo de permisos de Node: solo pueden escribir en `privado/` y no pueden lanzar otros programas. Node avisa de que `--allow-addons` debilita los permisos: hace falta para `sharp`, que lee las imágenes y no se conecta a nada; la red sigue bloqueada.

1. Pon las fotos y vídeos en una carpeta dentro de `privado/`, por ejemplo una o varias exportaciones de [Google Takeout](https://takeout.google.com) tal cual, con sus subcarpetas y sus `.json`.
2. `npm run ordenar-fotos -- --origen "privado/fotos/Fotos y videos"` → `privado/calendario-fotos.json` (sin `--origen` usa la carpeta de la última vez; la primera, `privado/google-fotos/`). La fecha sale de la corrección hecha a mano en el calendario, si la hay (`privado/fechas-corregidas.json`); si no, del EXIF de la foto o de la cabecera del vídeo; si no la tienen, del `.json` de Takeout, y si tampoco, del nombre del fichero (`IMG_20190512_…`, `WhatsApp Image 2026-10-14 at …`). Además separa:
   - **repetidas**: el mismo fichero dos veces (`idénticas`) u otra copia de la misma foto, reducida, recomprimida o reenviada por WhatsApp (`misma foto`). En el calendario sale una sola vez, la de más resolución, con la fecha más fiable de todas las copias. Una foto con un dibujo o un texto encima no cuenta como copia.
   - **ráfagas**: fotos distintas hechas con 10 segundos o menos entre una y otra, según la hora de la cámara (la del `.json` de Takeout o la del nombre suele ser la de subida o recepción, y juntaba fotos que no tenían nada que ver). Además, la ráfaga se corta entre dos fotos seguidas que parecen tan distintas como dos fotos al azar.
   - **parecidas**: mismo encuadre o casi, pero en otro momento. Se comparan dos huellas de los píxeles, sin IA: la de luz (dHash, gris) y la de color (la foto reducida a 8×8).
   - Las **decisiones** tomadas en la página de revisar (separar una foto de su grupo, unir dos grupos; ver más abajo) mandan sobre estas reglas.

   Opciones: `--años 15` (solo hasta hace 15 años; por defecto no hay límite), `--zona Europe/Madrid`, `--rafaga 10` (segundos), `--rafaga-bits 26` y `--rafaga-color 40` (cuándo dos fotos seguidas son de otra escena), `--parecidas 10` (bits de diferencia; menos, más estricto), `--color 35` (diferencia de color máxima entre parecidas). Los valores salen de comparar, solo con totales, las fotos de la familia con parejas al azar. La primera vez, con miles de fotos, tarda unos 20 minutos; después, unos 4 (las huellas se guardan en `privado/cache-fotos/`).
3. `npm run revisar-fotos` → `privado/revisar-fotos.html`. Ábrela con doble clic: muestra las repetidas, las ráfagas y las parecidas con miniaturas. Al pulsar una, se ve en grande y se pasa a las demás del grupo con las flechas ← → o los botones ‹ ›; con la tecla B se marca para borrar, con G se guarda y con Esc se cierra. «Guardar» sirve cuando sabes qué fotos quieres mantener: la foto pasa a «Repetidas guardadas», «Ráfagas guardadas» o «Parecidas guardadas», deja de compararse con su grupo y ya no se puede marcar para borrar («Devolver al grupo» lo deshace). Las marcas y las guardadas se recuerdan en el navegador. Las copias repetidas vienen marcadas para borrar; revisa y cambia lo que quieras. «Mandar las marcadas a la papelera» descarga un fichero `.ps1` y muestra la línea de PowerShell que lo ejecuta: manda las marcadas a la papelera de reciclaje (se pueden recuperar). No pegues la lista en PowerShell: con miles de líneas, la consola se cuelga. Avisa si en algún grupo marcas todas. **Para hacerlo con varias a la vez**, marca la casilla de la esquina de cada miniatura (con Mayús se selecciona el tramo desde la anterior; «Seleccionar todas» coge un grupo entero; en el visor, la tecla S) y usa la barra de abajo: marcar para borrar o desmarcar, guardar o devolver al grupo, «✂ No son de su grupo» (salen juntas de su grupo) y «🔗 Unir sus grupos» (une los grupos de las seleccionadas, dentro de la misma sección). Esc quita la selección. Después, ejecuta `npm run actualizar-fotos` (ver más abajo). `revisar-fotos` no genera la página si alguna foto ya no existe (hay que ordenar antes), y `ordenar-fotos` rechaza las opciones mal escritas. Los `.json` de Takeout de las fotos borradas se quedan, pero no molestan.
4. `npm run ver-calendario` → `privado/calendario-fotos.html`. Ábrela con doble clic: el calendario de fotos y vídeos, un mes por pantalla con miniaturas en cada día. Se cambia de mes con ‹ ›, con las flechas del teclado o con las tiras de años y meses (solo se pasa por meses con fotos). Al pulsar un día salen todas sus fotos; al pulsar una se ve en grande y con ← → se recorren todas en orden, pasando de un día al siguiente. Las fotos sin fecha o con fecha futura salen aparte, debajo. Si el 1 de enero tiene muchísimas fotos, avisa: suele ser una cámara que perdió la hora. Desde la página:
   - **Favoritas** (☆, o la tecla F en el visor): salen en su propio calendario («★ Favoritas») sin moverse del suyo, y no se pueden marcar para borrar. `revisar-fotos` también las protege si el navegador comparte los datos entre las dos páginas (Chrome y Edge sí; se ve porque allí salen como «★ favorita»).
   - **Borrar** (🗑, o B): igual que en `revisar-fotos`, «Mandar las marcadas a la papelera» descarga un `.ps1`. Las favoritas nunca entran.
   - **Grupos**: álbumes propios. Se crean desde «Añadir a grupo → Nuevo grupo…» y se ven en la pestaña «Grupos», donde se renombran, se describen o se eliminan (eliminar un grupo no borra sus fotos).
   - **Descripciones** (✎, o D) de una foto, de un día o de un grupo.
   - **Cambiar fecha** (📅, o C en el visor): ver «Corregir fechas» más abajo.
   - **Varias a la vez**: la casilla de cada foto la selecciona (con Mayús, el tramo desde la anterior; «Seleccionar todas» para el día o el grupo). La barra de abajo aplica favoritas, borrar, grupo, descripción o fecha a todas las seleccionadas.
   - Todo se guarda en el navegador. «Exportar» descarga una copia (`datos-fotos-….json`) e «Importar» la recupera; conviene exportar de vez en cuando, porque borrar los datos del navegador lo pierde. La copia tiene tus descripciones: no la subas a ningún sitio.
   - La dirección guarda dónde estás (`#2019-05-12`, `#favoritas/2019-05`, `#grupos/…`) para volver al recargar. Si se borraron fotos después de ordenar, no salen y avisa de que conviene ejecutar `npm run actualizar-fotos`.
5. `npm run escribir-en-fotos -- --datos "<Descargas>/datos-fotos-….json" [--probar]`: escribe dentro de los **JPG originales** las descripciones (EXIF `ImageDescription`, la que lee Google Fotos, y XMP `dc:description`) y las fechas corregidas (EXIF `DateTimeOriginal`, `DateTimeDigitized` y `DateTime`; si el XMP traía otra fecha de la foto, se quita). La página muestra la orden exacta al pulsar «Exportar». Con `--probar` solo cuenta lo que haría.
   - Solo cambia la cabecera: la imagen no se vuelve a comprimir, el resto del EXIF (GPS, cámara…) no se mueve y lo que va detrás de la imagen (el vídeo de una foto en movimiento) se copia igual. Antes de sustituir cada original comprueba que la imagen decodificada es idéntica y que la descripción y la fecha se leen bien; se escribe en un temporal y se renombra, y se conserva la fecha de modificación del fichero.
   - Deja las fotos como la copia exportada: escribe lo nuevo o cambiado y, a las que ya no tienen ni descripción ni fecha corregida, les devuelve sus metadatos originales (guardados en `privado/cache-fotos/metadatos-originales/` antes del primer cambio). Cambiar algo no deja lo anterior escondido en el fichero.
   - Los vídeos, PNG y GIF no se tocan. Todas las fechas corregidas (también las suyas) van a `privado/fechas-corregidas.json`, que usa `ordenar-fotos`; las descripciones de grupos, días y fotos que no son JPG, a `privado/descripciones.json` (por ahora: los álbumes de Google Fotos no salen de los metadatos).
   - Una fecha futura o mal escrita no se escribe: queda en `privado/escribir-en-fotos-fallos.txt`.
   - Ojo al subir a Google Fotos fotos que ya estaban allí: al cambiar el fichero, Google no la reconoce como la misma y puede quedar duplicada.

**`npm run actualizar-fotos`** hace los pasos 2, 3 y 4 seguidos con la carpeta de la última vez. Úsalo después de borrar fotos, de escribir fechas o descripciones, o de añadir fotos nuevas, y recarga las páginas con F5. Las páginas son ficheros fijos: no se actualizan solas.

### Añadir descripciones a las fotos

Las descripciones se escriben en la página del calendario y después se guardan dentro de las fotos con una orden. Mientras no se haga ese segundo paso, solo están en el navegador.

1. Prepara la página, si no está hecha o si has cambiado fotos: `npm run actualizar-fotos` (la primera vez, `npm run ordenar-fotos -- --origen "privado/fotos/Fotos y videos"` y después `npm run actualizar-fotos`).

2. Abre `privado/calendario-fotos.html` con doble clic y escribe las descripciones:
   - **De una foto:** pulsa ✎ debajo de su miniatura, o ábrela en grande y pulsa D. Escribe el texto y pulsa «Guardar» (o Ctrl+Intro).
   - **De varias fotos a la vez:** marca la casilla de cada una (con Mayús marcas un tramo seguido; «Seleccionar todas» marca el día entero) y pulsa «✎ Describir» en la barra de abajo. Todas reciben el mismo texto y se sustituye el que tuvieran.
   - **De un día:** abre el día y pulsa «✎ Describir el día».
   - **De un grupo:** en la pestaña «Grupos», abre el grupo y pulsa «✎ Describir el grupo».
   - Para quitar una descripción, ábrela con ✎, borra el texto y guarda.
3. Pulsa «Exportar» (arriba a la derecha). Se descarga una copia `datos-fotos-….json` en tu carpeta de Descargas y se abre una ventana con dos órdenes ya escritas (`npm run escribir-en-fotos …`). Pulsa «Copiar las dos».
4. Abre PowerShell en la carpeta del proyecto y pega la primera orden, la que termina en `--probar`. No cambia nada: solo dice cuántas fotos cambiaría. Si los números cuadran, pega la segunda, que es la que escribe.
5. Comprueba una foto: en el Explorador de Windows, clic derecho → Propiedades → Detalles. La descripción sale en «Título» o «Asunto».

Conviene saber:

- Se escriben dentro de las fotos **JPG**. Las de vídeos, PNG y GIF, y las de días y grupos, se guardan en `privado/descripciones.json`.
- La foto no pierde calidad: solo cambia su cabecera, no la imagen.
- **Se puede deshacer:** quita la descripción en la página, vuelve a exportar y ejecuta las órdenes. La foto vuelve a quedar exactamente como era.
- Repite los pasos 3 y 4 cada vez que añadas o cambies descripciones. Las fotos que ya están al día no se tocan. La misma orden escribe también las fechas corregidas (ver abajo).
- La copia exportada contiene tus descripciones: guárdala en un sitio seguro y no la subas a ningún sitio. También sirve para recuperarlo todo con «Importar» si se borran los datos del navegador.
- Google Fotos lee la descripción al subir la foto, pero si esa foto ya estaba en Google Fotos, puede quedar duplicada. Prueba primero con una.

### Corregir fechas

Algunas fotos tienen la fecha mal, casi siempre porque la cámara no tenía la hora puesta (por ejemplo, las que salen el 1 de enero de 2007: la cámara volvía a esa fecha cada vez que se quedaba sin pilas). La fecha real no está en ningún sitio de los ficheros: hay que ponerla a mano, mirando las fotos.

1. En `privado/calendario-fotos.html`, elige las fotos:
   - **Una:** pulsa 📅 debajo de su miniatura, o ábrela en grande y pulsa C.
   - **Varias:** marca sus casillas (con Mayús, un tramo seguido; «Seleccionar todas», el día entero) y pulsa «📅 Cambiar fecha» en la barra de abajo.
2. En la ventana, elige cómo:
   - **Poner esta fecha:** todas pasan a ese día. Si dejas la hora vacía, cada foto conserva la suya y no se desordenan. Sirve para fotos sueltas o una tanda que sabes de qué día es.
   - **Mover todas lo mismo:** dices la fecha y hora reales de la primera foto y todas se mueven lo mismo, conservando el tiempo entre ellas. Sirve cuando la cámara tenía la hora o el año mal puestos. La ventana dice cuánto se moverán antes de aplicar.
   - No deja poner fechas futuras. «Volver a la fecha de los ficheros» deshace la corrección.
3. Las fotos pasan al instante a su nuevo día en el calendario y llevan 📅. Al pasar el ratón por encima sale la fecha que tenían en los ficheros.
4. Para que la fecha quede dentro de las fotos (y Google Fotos y cualquier programa la vean): «Exportar» y las dos órdenes de la ventana, igual que con las descripciones. En los vídeos, PNG y GIF no se escribe, pero el calendario la usa igual.
5. `npm run actualizar-fotos` y recarga la página con F5.

Para deshacerlo, «Volver a la fecha de los ficheros», «Exportar» y las órdenes otra vez: la foto vuelve a quedar exactamente como era.

Si solo te importa verlas bien en Google Fotos, allí también se puede cambiar la fecha (⋮ → «Editar fecha y hora», también con varias seleccionadas), sin subir nada de nuevo.

### Corregir los grupos (separar y unir)

Las reglas se equivocan a veces: juntan fotos que no tienen nada que ver o separan fotos del mismo momento. En `privado/revisar-fotos.html`, en las ráfagas y las parecidas:

- **✂ No es del grupo** (debajo de cada foto): al volver a ordenar, sale de ese grupo y no se vuelve a juntar con esas fotos.
- **🔗 Unir con…** (en el título del grupo): después pulsa «Unir aquí» en otro grupo de la misma sección. Al volver a ordenar, salen juntos.
- Las decisiones se apuntan en el navegador hasta que pulses **«Guardar las decisiones…»** (abajo): descarga un fichero y muestra dos órdenes:

  ```
  npm run guardar-decisiones -- --datos "<Descargas>\decisiones-grupos-….json"
  npm run actualizar-fotos
  ```

  La primera las añade a `privado/decisiones-grupos.json`; la segunda vuelve a ordenar con ellas. Recarga con F5.
- En «Decisiones guardadas» (al final de la página) está la lista; «Olvidar» deshace una la próxima vez que guardes.
- Si se usa la IA local (abajo), también aprende de estas decisiones.

### Análisis con IA local (opcional)

`analizar-fotos` es **la única parte que usa IA con las fotos**: todo lo demás funciona sin IA. Clasifica por contenido (paisaje, perro, grupo de gente…), busca algo concreto a partir de fotos de referencia (`privado/referencias/<nombre>/`) y agrupa las fotos del mismo «grupo» por lo que sale en ellas. Usa CLIP, un modelo de pesos abiertos de OpenAI, según la norma de los proyectos privados:

- **En local y sin conexión**: se ejecuta en este ordenador con la red bloqueada; transformers.js desactiva la telemetría de onnxruntime.
- **Avisa y pide permiso**: antes de cargar la IA o tocar una imagen explica dónde se ejecuta, cómo trabaja y qué hará con las fotos. Comprueba que la red está bloqueada, que `privado/` está ignorada por git y que el modelo ya está descargado, y solo sigue si escribes «sí». Lo ejecuta la persona, nunca otro programa.
- **Aprende solo para ella**: el modelo CLIP no cambia. Lo que aprende de tus decisiones (separar y unir) es un ajuste de 9 pesos (`src/lib/ia-grupos.ts`) que combina el parecido de contenido según CLIP, las huellas de luz y color, el tiempo entre las fotos (con la hora de la cámara), si son del mismo día, de la misma cámara o del mismo álbum, y la distancia entre los lugares (GPS). La cámara, el lugar y el álbum los lee `ordenar-fotos`, sin IA (`src/lib/senales-fotos.ts`). Mientras haya pocas decisiones, apenas se mueve de unos pesos de partida razonables. Se guarda en `privado/ia/ajuste-grupos.json`, igual que los vectores (`privado/cache-fotos/vectores.json`): nada sale de `privado/` ni sirve para enseñar a otros agentes o IA. Para borrarlo todo: `privado/cache-fotos/vectores.json`, `privado/ia/` y `privado/grupos-fotos.json`.

Pasos:

1. `npm run descargar-modelo`: una vez, con red; solo baja el modelo, no lee ninguna foto.
2. `npm run analizar-fotos` (después de `ordenar-fotos`): lee el aviso y escribe «sí». La primera vez tarda (cada foto se convierte en un vector); después usa la caché. Resultado: `privado/grupos-fotos.json`.
3. `npm run revisar-fotos`: la página enseña los grupos de la IA en «Parecidas (IA)». Corrígelos con «No es del grupo» y «Unir con…», guarda las decisiones y vuelve a ejecutar `analizar-fotos`: cada vez aprende de más ejemplos. Al terminar dice cuánto acierta con decisiones que no ha visto, con y sin las señales de cámara, lugar, álbum y día.

Qué opciones hay para entrenarla, en qué punto está cada una y cómo probarlas: **[GUIA-IA.md](GUIA-IA.md)**.

Para analizar los vídeos hace falta `ffmpeg`. Umbrales: `--umbral-referencia 0.85`, `--umbral-categoria 0.2`, `--umbral-grupo 0.5` (probabilidad mínima de ir juntas).

## Desarrollo

```sh
npm run dev       # http://localhost:5173/web-familia/  (necesita haber ejecutado npm run cifrar)
npm test
npm run build
```

Para ver el diseño sin contraseña, con datos inventados: `http://localhost:5173/web-familia/?demo` (y `&hoy=2026-12-20` para simular otra fecha). El modo demo solo existe en `npm run dev`; no se publica.

Para abrir un día directamente: `#/2026-12-12` al final de la URL.
