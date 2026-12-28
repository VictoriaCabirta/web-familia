# Calendario de fotos

Ordena por fecha las fotos y vídeos de la familia (desde la más antigua, sin límite), detecta las repetidas y las agrupa por parecido. Todo ocurre en tu ordenador y el resultado se queda en `privado/`: no se publica ni se sube nada.

Este documento explica cómo usarlo paso a paso: ordenar, revisar repetidas y ráfagas, el calendario, las etiquetas, las descripciones, las fechas y la corrección de grupos. El resumen de los comandos está en el [README](../README.md#comandos).

**Sin conexión.** `ordenar-fotos`, `revisar-fotos`, `ver-calendario`, `escribir-en-fotos`, `guardar-decisiones`, `borrar-en-google`, `comprobar-google`, `archivar-fotos` y `recuperar-archivo` se ejecutan con la red bloqueada (`scripts/sin-red.ts`) y con el modo de permisos de Node: solo pueden escribir en `privado/` y no pueden lanzar otros programas, salvo `archivar-fotos` y `recuperar-archivo`, que lanzan 7-Zip, cjxl y djxl (programas sin conexión). Node avisa de que `--allow-addons` debilita los permisos: hace falta para `sharp`, que lee las imágenes y no se conecta a nada; la red sigue bloqueada.

## Pasos

1. Pon las fotos y vídeos en una carpeta dentro de `privado/`, por ejemplo una o varias exportaciones de [Google Takeout](https://takeout.google.com) tal cual, con sus subcarpetas y sus `.json`.
2. `npm run ordenar-fotos -- --origen "privado/fotos/Fotos y videos"` → `privado/calendario-fotos.json` (sin `--origen` usa la carpeta de la última vez; la primera, `privado/google-fotos/`). La fecha sale de la corrección hecha a mano en el calendario, si la hay (`privado/fechas-corregidas.json`); si no, del EXIF de la foto o de la cabecera del vídeo; si no la tienen, del `.json` de Takeout, y si tampoco, del nombre del fichero (`IMG_20190512_…`, `WhatsApp Image 2026-10-14 at …`). Además separa:
   - **repetidas**: el mismo fichero dos veces (`idénticas`) u otra copia de la misma foto, reducida, recomprimida o reenviada por WhatsApp (`misma foto`). En el calendario sale una sola vez, la de más resolución, con la fecha más fiable de todas las copias. Una foto con un dibujo o un texto encima no cuenta como copia.
   - **ráfagas**: fotos distintas hechas con 10 segundos o menos entre una y otra, según la hora de la cámara (la del `.json` de Takeout o la del nombre suele ser la de subida o recepción, y juntaba fotos que no tenían nada que ver). Además, la ráfaga se corta entre dos fotos seguidas que parecen tan distintas como dos fotos al azar.
   - **parecidas**: mismo encuadre o casi, pero en otro momento. Se comparan dos huellas de los píxeles, sin IA: la de luz (dHash, gris) y la de color (la foto reducida a 8×8).
   - Las **decisiones** tomadas en la página de revisar (separar una foto de su grupo, unir dos grupos; ver más abajo) mandan sobre estas reglas.

   Opciones: `--años 15` (solo hasta hace 15 años; por defecto no hay límite), `--zona Europe/Madrid`, `--rafaga 10` (segundos), `--rafaga-bits 26` y `--rafaga-color 40` (cuándo dos fotos seguidas son de otra escena), `--parecidas 10` (bits de diferencia; menos, más estricto), `--color 35` (diferencia de color máxima entre parecidas). Los valores salen de comparar, solo con totales, las fotos de la familia con parejas al azar. La primera vez, con miles de fotos, tarda unos 20 minutos; después, unos 4 (las huellas se guardan en `privado/cache-fotos/`).
3. `npm run revisar-fotos` → `privado/revisar-fotos.html`. Ábrela con doble clic: muestra las repetidas, las ráfagas y las parecidas con miniaturas. Al pulsar una, se ve en grande y se pasa a las demás del grupo con las flechas ← → o los botones ‹ ›; con la tecla B se marca para borrar, con G se guarda, con R se gira (↺ ↻; ver más abajo) y con Esc se cierra. «Guardar» sirve cuando sabes qué fotos quieres mantener: la foto pasa a «Repetidas guardadas», «Ráfagas guardadas» o «Parecidas guardadas», deja de compararse con su grupo y ya no se puede marcar para borrar («Devolver al grupo» lo deshace). Las marcas y las guardadas se recuerdan en el navegador. Para que las guardadas **dejen de salir** al rehacer la página, se exportan con «Exportar decisiones y guardadas…» (abajo) y `npm run guardar-decisiones`, como las decisiones (ver «Corregir los grupos»); después salen solo en «Guardadas que ya no salen», al final, donde «Volver a revisar» las devuelve a su grupo la próxima vez que se exporte. Las copias repetidas vienen marcadas para borrar; revisa y cambia lo que quieras. «Mandar las marcadas a la papelera» descarga un fichero `.ps1` y muestra la línea de PowerShell que lo ejecuta: manda las marcadas a la papelera de reciclaje (se pueden recuperar). No pegues la lista en PowerShell: con miles de líneas, la consola se cuelga. Avisa si en algún grupo marcas todas. **Para hacerlo con varias a la vez**, marca la casilla de la esquina de cada miniatura (con Mayús se selecciona el tramo desde la anterior; «Seleccionar todas» coge un grupo entero; en el visor, la tecla S) y usa la barra de abajo: marcar para borrar o desmarcar, guardar o devolver al grupo, «✂ No son de su grupo» (salen juntas de su grupo) y «🔗 Unir sus grupos» (une los grupos de las seleccionadas, dentro de la misma sección). Esc quita la selección. Después, ejecuta `npm run actualizar-fotos` (ver más abajo). `revisar-fotos` no genera la página si alguna foto ya no existe (hay que ordenar antes), y `ordenar-fotos` rechaza las opciones mal escritas. Los `.json` de Takeout de las fotos borradas se quedan, pero no molestan.
4. `npm run ver-calendario` → `privado/calendario-fotos.html`. Ábrela con doble clic: el calendario de fotos y vídeos, un mes por pantalla con miniaturas en cada día. Se cambia de mes con ‹ ›, con las flechas del teclado o con las tiras de años y meses (solo se pasa por meses con fotos). Al pulsar un día salen todas sus fotos; al pulsar una se ve en grande y con ← → se recorren todas en orden, pasando de un día al siguiente. Las fotos sin fecha o con fecha futura salen aparte, debajo. Si el 1 de enero tiene muchísimas fotos, avisa: suele ser una cámara que perdió la hora. Desde la página:
   - **Favoritas** (☆, o la tecla F en el visor): salen en su propio calendario («★ Favoritas») sin moverse del suyo, y no se pueden marcar para borrar. `revisar-fotos` también las protege si el navegador comparte los datos entre las dos páginas (Chrome y Edge sí; se ve porque allí salen como «★ favorita»).
   - **Borrar** (🗑, o B): igual que en `revisar-fotos`, «Mandar las marcadas a la papelera» descarga un `.ps1`. Las favoritas nunca entran.
   - **Girar** (↺ ↻ en el visor, o R; con Mayús, a la izquierda): solo para ver mejor una foto tumbada. No cambia el fichero ni se guarda: al pasar a otra foto vuelve derecha. Igual en `revisar-fotos`.
   - **Grupos**: se crean desde «Añadir a grupo o álbum → Nuevo grupo…» y se ven en la pestaña «Grupos», donde se renombran, se describen o se eliminan (eliminar un grupo no borra sus fotos).
   - **Álbumes para imprimir**: selecciona fotos y pulsa «📖 Crear álbum…» (propone un nombre con las fechas). Es un grupo marcado con 📖: se ve en «Grupos», se le añaden fotos con «Añadir a grupo o álbum…» y se le quitan con «Quitar del grupo»; «📖 Hacer álbum» o «Ya no es un álbum» cambia cualquier grupo. Para maquetarlo, «Exportar» enseña las dos órdenes: `npm run proponer-albumes -- --datos "<Descargas>\datos-fotos-….json"` y `npm run album` (el editor, ver [Álbumes para imprimir](albumes-para-imprimir.md#editor-del-álbum)). En las propuestas sale el primero, como «Hecho a mano»: con todas sus fotos (aunque sean de la misma ráfaga o no lleguen a los umbrales de calidad, con un aviso), sin mínimo ni máximo, y con la descripción del grupo. Los vídeos, las marcadas para borrar y las que ya no existen no entran (también lo avisa).
   - **Etiquetas y grupos desde cualquier página** (calendario, revisar y álbum): «🏷 Etiquetas y grupos…» en la barra de selección, o la tecla E con una foto en grande. Ver [Etiquetas y grupos](#etiquetas-y-grupos).
   - **Descripciones** (✎, o D) de una foto, de un día o de un grupo.
   - **Cambiar fecha** (📅, o C en el visor): ver «Corregir fechas» más abajo.
   - **Varias a la vez**: la casilla de cada foto la selecciona (con Mayús, el tramo desde la anterior; «Seleccionar todas» para el día o el grupo). La barra de abajo aplica favoritas, borrar, grupo o álbum, descripción o fecha a todas las seleccionadas.
   - Todo se guarda en el navegador. «Exportar» descarga una copia (`datos-fotos-….json`) e «Importar» la recupera; conviene exportar de vez en cuando, porque borrar los datos del navegador lo pierde. La copia tiene tus descripciones: no la subas a ningún sitio.
   - La dirección guarda dónde estás (`#2019-05-12`, `#favoritas/2019-05`, `#grupos/…`, `#etiquetas/…`) para volver al recargar. Si se borraron fotos después de ordenar, no salen y avisa de que conviene ejecutar `npm run actualizar-fotos`.
5. `npm run escribir-en-fotos -- --datos "<Descargas>/datos-fotos-….json" [--probar]`: escribe dentro de los **JPG originales** las descripciones (EXIF `ImageDescription`, la que lee Google Fotos, y XMP `dc:description`) y las fechas corregidas (EXIF `DateTimeOriginal`, `DateTimeDigitized` y `DateTime`; si el XMP traía otra fecha de la foto, se quita) y las etiquetas (XMP `dc:subject` y EXIF `XPKeywords`, las «Etiquetas» de Propiedades en Windows; las palabras clave que ya traía la foto se conservan). La página muestra la orden exacta al pulsar «Exportar». Con `--probar` solo cuenta lo que haría.
   - Solo cambia la cabecera: la imagen no se vuelve a comprimir, el resto del EXIF (GPS, cámara…) no se mueve y lo que va detrás de la imagen (el vídeo de una foto en movimiento) se copia igual. Antes de sustituir cada original comprueba que la imagen decodificada es idéntica y que la descripción, la fecha y las etiquetas se leen bien; se escribe en un temporal y se renombra, y se conserva la fecha de modificación del fichero.
   - Deja las fotos como la copia exportada: escribe lo nuevo o cambiado y, a las que ya no tienen ni descripción ni fecha corregida, les devuelve sus metadatos originales (guardados en `privado/cache-fotos/metadatos-originales/` antes del primer cambio). Cambiar algo no deja lo anterior escondido en el fichero.
   - Los vídeos, PNG y GIF no se tocan. Todas las fechas corregidas (también las suyas) van a `privado/fechas-corregidas.json`, que usa `ordenar-fotos`; las descripciones de grupos, días y fotos que no son JPG, a `privado/descripciones.json` (por ahora: los álbumes de Google Fotos no salen de los metadatos).
   - Una fecha futura o mal escrita no se escribe: queda en `privado/escribir-en-fotos-fallos.txt`.
   - Ojo al subir a Google Fotos fotos que ya estaban allí: al cambiar el fichero, Google no la reconoce como la misma y puede quedar duplicada.

**`npm run actualizar-fotos`** hace los pasos 2, 3 y 4 seguidos con la carpeta de la última vez. Úsalo después de borrar fotos, de escribir fechas o descripciones, o de añadir fotos nuevas, y recarga las páginas con F5. Las páginas son ficheros fijos: no se actualizan solas.

## Etiquetas y grupos

Las etiquetas (playa, abuela, Navidad…) sirven para encontrar fotos de cualquier fecha y hacer con ellas grupos o álbumes. Una foto puede tener varias.

- **Dónde se ponen.** En el calendario, en revisar-fotos y en el editor del álbum:
  - con varias fotos seleccionadas, «🏷 Etiquetas y grupos…» en la barra de abajo;
  - con una foto en grande, el botón «🏷 Etiquetas» o la tecla E;
  - en el álbum, en el panel de la foto elegida.
- **La ventana.** Se escribe una etiqueta nueva y se pulsa Intro; varias a la vez, separadas por comas. Las que ya existen salen como botones: un clic se la pone a todas las fotos elegidas y otro se la quita. En azul oscuro, la tienen todas; en azul claro, solo algunas. «Abuela» y «abuela» son la misma etiqueta. En la misma ventana se meten las fotos en un grupo o se crea uno nuevo.
- **Pestaña «🏷 Etiquetas» del calendario.** Al pulsar una o varias etiquetas salen sus fotos: con varias, se elige si tienen que tenerlas todas a la vez o cualquiera. Desde ahí se renombra una etiqueta (si ya existe otra con ese nombre, se juntan) o se quita de todas sus fotos (las fotos no se borran).
- **Grupos y álbumes que se actualizan solos.** «📖 Hacer un álbum con estas» (en la pestaña de etiquetas) o «＋ Grupo o álbum con grupos y etiquetas…» (en «Grupos») juntan varios grupos y etiquetas: las fotos que estén en cualquiera de ellos, o en todos a la vez. Si después se le pone la etiqueta a otra foto, entra sola. Se distinguen por «🏷 Se actualiza solo» y no se les añaden ni quitan fotos a mano: «🏷 Cambiar grupos y etiquetas» cambia la regla, y «Fijar las fotos» lo convierte en un grupo normal con las fotos que tiene en ese momento.
- **Para imprimir**, un álbum hecho con etiquetas funciona como los demás: «Exportar» guarda sus fotos de ese momento y `npm run proponer-albumes -- --datos …` lo recoge como «Hecho a mano».
- **Dónde se guardan.** En el navegador, como las favoritas y los grupos; «Exportar» del calendario las incluye en la copia e «Importar» las recupera (una copia de antes de las etiquetas no borra las que hay). Las tres páginas ven las mismas si el navegador comparte los datos entre ellas (Chrome y Edge lo hacen); si una está abierta en otra pestaña, se actualiza sola.
- **Dentro de las fotos.** «Exportar» y `npm run escribir-en-fotos` (primero con `--probar`) las guardan en los JPG como palabras clave: las ven Windows (columna y Propiedades → «Etiquetas»), Lightroom, digiKam y otros programas. Si se quitan todas las etiquetas, la descripción y la fecha corregida de una foto, vuelve a sus metadatos originales. Las de vídeos, PNG y GIF van a `privado/descripciones.json`.

## Añadir descripciones a las fotos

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

## Corregir fechas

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

## Corregir los grupos (separar y unir)

Las reglas se equivocan a veces: juntan fotos que no tienen nada que ver o separan fotos del mismo momento. En `privado/revisar-fotos.html`, en las ráfagas y las parecidas:

- **✂ No es del grupo** (debajo de cada foto): al volver a ordenar, sale de ese grupo y no se vuelve a juntar con esas fotos.
- **🔗 Unir con…** (en el título del grupo): después pulsa «Unir aquí» en otro grupo de la misma sección. Al volver a ordenar, salen juntos.
- Las decisiones (y las fotos «Guardadas») se apuntan en el navegador hasta que pulses **«Exportar decisiones y guardadas…»** (abajo): descarga un fichero y muestra dos órdenes:

  ```
  npm run guardar-decisiones -- --datos "<Descargas>\decisiones-grupos-….json"
  npm run actualizar-fotos
  ```

  La primera las añade a `privado/decisiones-grupos.json` (las guardadas, en su lista `guardadas`); la segunda vuelve a ordenar con ellas y rehace la página, ya sin las guardadas. Recarga con F5.
- En «Decisiones guardadas» (al final de la página) está la lista; «Olvidar» deshace una la próxima vez que guardes.
- Si una foto de una decisión pasa después a ser copia repetida de otra (por ejemplo, porque llega otra copia mejor), la decisión cuenta para la principal, que es la misma foto. Lo que deja de tener sentido (separar una foto de sí misma, unir menos de dos fotos distintas) no se aplica, y `ordenar-fotos` y `analizar-fotos` dicen cuántas. El fichero de decisiones no cambia: se traduce cada vez. Con las fotos guardadas igual: si la guardada pasa a ser copia, su principal tampoco sale en ráfagas, parecidas ni IA.
- Si se usa la [IA local](ia-local.md), también aprende de estas decisiones.

## Copia de seguridad por años

Copia de las fotos y vídeos que se guardan (los del calendario, sin las copias repetidas) en un archivo por año, cifrado, para guardarla fuera de casa: Google Drive, un disco externo… Sin conexión y sin IA. Hacen falta dos programas libres: `winget install 7zip.7zip libjxl.libjxl`.

```
npm run archivar-fotos -- --probar     # qué iría en cada año y cuánto ocupa (no pide nada)
npm run archivar-fotos                 # hace los años que faltan o han cambiado
npm run archivar-fotos -- --años 2019  # solo ese año · --rehacer: aunque no haya cambiado
```

- **Menos espacio sin perder calidad.** Las JPG van en JPEG XL sin pérdida (unos 20 % menos), y al recuperarlas sale la JPG idéntica, byte a byte. Antes de meter cada una se comprueba; si no saliera idéntica, va la JPG original. Los vídeos, HEIC y PNG van tal cual: ya van comprimidos, y comprimirlos otra vez no ahorra nada (un zip tampoco).
- **Cifrado.** Cada año es `privado/archivos/<año>.7z`, con AES-256 (7-Zip), y los nombres de los ficheros también cifrados: Google u otro sitio donde se guarde no puede ver ni analizar las fotos. La contraseña se pide al empezar, sin que se vea al escribirla, y no se guarda en ningún sitio. **Si se pierde, los archivos no se pueden abrir**: guárdala en un gestor de contraseñas.
- **Comprobado.** Al terminar cada año se extrae el archivo entero, se reconstruyen las JPG y cada fichero tiene que dar la misma huella SHA-256 que el original. Si algo no cuadra, ese archivo no se guarda.
- **Fechas.** Dentro de cada archivo va un índice con la fecha de cada foto, también de las que no la llevan dentro (WhatsApp, capturas…).
- **Solo lo que cambia.** Al volver a ejecutarlo, solo rehace los años en los que hay fotos nuevas, borradas o cambiadas. `privado/archivos/resumen.json` tiene, por año, cuántas fotos hay, cuánto ocupa y la huella del archivo, para comprobar que una copia (en Drive, por ejemplo) está entera.
- Mientras se ejecuta, la contraseña va en la orden que se le da a 7-Zip: solo la ve quien esté usando este ordenador en ese momento.

Para recuperar un año (por ejemplo, en un ordenador nuevo, con el proyecto y los dos programas):

```
npm run recuperar-archivo -- --archivo privado/archivos/2019.7z
```

Deja las fotos en `privado/recuperadas/2019/`, con sus carpetas, idénticas a las originales (lo comprueba con la huella de cada una). Sin el proyecto también se puede: 7-Zip abre el archivo con la contraseña, y `djxl foto.jpg.jxl foto.jpg` devuelve cada JPG.

Conviene probar a recuperar un año antes de borrar nada en otro sitio.

## Limpiar también Google Fotos

Lo que se borra en la carpeta (con el `.ps1` de la página de revisión) sigue en Google Fotos. `npm run borrar-en-google` genera `privado/borrar-en-google.html`, que dice, cuenta por cuenta (una pestaña por cada carpeta de primer nivel, una por cuenta de Google), qué se puede borrar también en Google. No se conecta a Google ni borra nada: solo compara lo que queda en la carpeta con lo que había (`privado/cache-fotos/huellas.json`) y lee los `.json` de Takeout que quedan.

| Sección | Qué es | Qué hacer en Google |
|---|---|---|
| Puedes borrarlas | La copia que se guarda está en otra cuenta, o se quitó al revisar y no hay otra | Borrarla |
| Míralas antes | Casi igual a una que se guarda en la misma cuenta, con otro nombre | Si en Google salen las dos, borrar la de la izquierda; si sale una, no tocarla |
| No las borres | Es la misma foto de Google que una que se guarda: Takeout la exportó dos veces (año y álbum) o es la original de una editada | Nada: borrarla allí borraría la que se guarda |

- Para encontrarla: «Copiar» el nombre y pegarlo en el buscador de photos.google.com, o ir al día que indica (la fecha con la que Google la muestra).
- «Ya borrada en Google» lleva la cuenta en el navegador.
- **Espacio.** Lo subido antes del 1 de junio de 2021 en «Alta calidad» no ocupa espacio: borrarlo no libera nada. La página separa lo subido antes y después de esa fecha (dato de los `.json` de Takeout).
- **Comprobarlo después.** Google ya no deja que un programa lea toda la biblioteca de Google Fotos (desde el 31-mar-2025 la API solo ve lo que ese programa subió), así que la comprobación se hace con un Takeout nuevo. Cuando termines de borrar en una cuenta, pide otro Takeout de Google Fotos de esa cuenta, descomprímelo aparte dentro de `privado/` (por ejemplo, `privado/fotos/takeout-nuevo/VC/`, nunca dentro de la carpeta de fotos de siempre) y ejecuta:

  ```
  npm run comprobar-google -- --cuenta VC --takeout "privado/fotos/takeout-nuevo/VC"
  ```

  Genera `privado/comprobar-google-VC.html`, que compara los dos Takeout por nombre, tamaño y fecha (sin abrir ninguna foto) con las mismas decisiones que «Borrar en Google»:
  - **⚠ Fotos que guardas y ya no están en Google**: lo importante. Si se borró por error una de «No las borres» (que en Google era la misma foto), se recupera desde la papelera de Google Fotos durante 60 días.
  - Las de «Puedes borrarlas» que siguen en Google (se pasaron) y las de «Míralas antes» que siguen.
  - Las nuevas: subidas después del primer Takeout. No se tocan.

  Cuando todo esté bien, el Takeout nuevo se puede borrar.
- **No hace falta borrar todo y volver a subirlo.** Lo que se guarda ya está en Google con la misma calidad, su fecha y sus álbumes. Si se borrara y se volviera a subir, los álbumes se perderían, y las fotos que no llevan la fecha dentro (WhatsApp, capturas, muchas de Takeout) tomarían la fecha de subida. La página dice cuántas son en cada cuenta.
