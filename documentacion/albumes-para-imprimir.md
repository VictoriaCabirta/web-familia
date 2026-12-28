# Álbumes para imprimir

Cómo se proponen los álbumes de fotos para imprimir, qué resultado dio la primera ejecución y qué queda por ajustar. El uso del comando está en el [README](../README.md#álbumes-para-imprimir-en-desarrollo).

- Estado: hechas la fase 2 (calidad de las fotos y propuestas por tiempo, con pies de foto), la 3 (editor), la 4 (ficheros para la tienda) la 5 (viajes, excursiones y salidas) y la 6 (álbumes por personas, falta probarla con las fotos de la familia). Pendientes: confirmar las medidas con la tienda y hacer una prueba impresa corta; después, el calendario.
- Impresión: en una tienda de fotos local, con un USB. No se sube nada a internet.

## Cómo se ven las propuestas

```
npm run proponer-albumes -- --datos "<Descargas>\datos-fotos-….json"
```

Después se abre con doble clic `privado/albumes-propuestas.html`. El comando funciona sin red y sin IA, solo escribe en `privado/` y por la consola solo saca totales: ni nombres de fichero, ni títulos, ni descripciones. La primera vez mide todas las fotos y tarda; después usa la caché (`privado/cache-fotos/calidad.json`). Al terminar saca los percentiles de nitidez y de megapíxeles, para ajustar los umbrales.

`--datos` es la copia de «Exportar» de la página del calendario. Sin ella no se conocen las favoritas, las marcas de borrar ni las descripciones que aún no se han escrito en las fotos.

## Qué fotos entran

Solo las útiles para imprimir ([src/lib/calidad-fotos.ts](../src/lib/calidad-fotos.ts)). Quedan fuera:

- los vídeos, las capturas de pantalla y los GIF;
- las fotos marcadas para borrar y las que no se pueden leer (algunas HEIC);
- las de poca resolución (menos de 0,8 MP, `--megapixeles`);
- las movidas o desenfocadas (`--nitidez`, medida con el laplaciano en la foto reducida a 512 px);
- las casi enteras en negro o quemadas.

Una favorita se queda aunque no llegue a los umbrales.

De cada ráfaga, y de cada grupo de parecidas del mismo día, entra una sola foto: la mejor, o las que sean favoritas o tengan descripción. Las demás se guardan como alternativas, para poder cambiarlas en el editor.

## Cómo se proponen los álbumes

La lógica está en [src/lib/albumes.ts](../src/lib/albumes.ts). Cada álbum tiene un mínimo y un máximo de fotos útiles (`--min 40 --max 150`).

1. **Viajes, excursiones y salidas** (ver [más abajo](#viajes-excursiones-y-salidas)). Con al menos el mínimo de fotos, son su propio álbum.
2. **Días especiales.** Un día con al menos el mínimo de fotos es su propio álbum, y la descripción del día es su título.
3. **Por años**, con las fotos que quedan:
   - Si el año cabe en el máximo, se propone un álbum del año.
   - Si no cabe, se parte en estaciones, y la estación que no cabe, en meses. Después se vuelven a juntar los trozos seguidos que caben juntos.
   - Los trozos que no llegan al mínimo se juntan en «el resto del año». Si ni así llegan, se añaden al trozo más pequeño.
4. **Años con pocas fotos.** Se juntan con los años de al lado que también tienen pocas («Álbum de 2005 a 2007»). Un año que se queda solo sale con un aviso.
5. **Grupos propios** de la página del calendario, **álbumes temáticos de Google Fotos** y **personas** (ver [más abajo](#álbumes-por-personas-reconocimiento-de-caras)), si llegan al mínimo. Estos no quitan fotos a los demás álbumes.
6. **Álbumes hechos a mano en el calendario** («📖 Crear álbum…»). Salen los primeros, como «Hecho a mano». Llevan todas sus fotos, sin mínimo ni máximo, aunque sean de la misma ráfaga o no lleguen a los umbrales (con un aviso). No quitan fotos a los demás. Los vídeos, las fotos marcadas para borrar y las que ya no existen no entran. Cómo se hacen: [Calendario de fotos](calendario-de-fotos.md), paso 4.

Fuera de los grupos propios, los temáticos y los hechos a mano, cada foto va a un solo álbum. Si un álbum pasa del máximo, entran las mejores fotos (favoritas, con descripción, más calidad) y el resto queda en reserva.

**Estaciones.** Van dentro del año natural: invierno (enero y febrero), primavera (marzo a mayo), verano (junio a agosto), otoño (septiembre a noviembre) y diciembre aparte. Se decidió así porque el invierno de verdad cruza de un año a otro y un álbum de estación no debe mezclar dos años. Si se prefieren de otra forma, se cambian en `ESTACIONES`.

**Pies de foto.** La descripción de cada foto es su pie de foto. Se busca, por este orden:

1. en la copia de `--datos`;
2. dentro del JPG (XMP y EXIF), sin contar los textos que ponen las cámaras por defecto, como «OLYMPUS DIGITAL CAMERA»;
3. en `privado/descripciones.json`, para las fotos que no son JPG.

Las descripciones de los días que entran en un álbum se proponen como títulos de página.

## Viajes, excursiones y salidas

La lógica está en [src/lib/salidas.ts](../src/lib/salidas.ts). Se buscan con tres señales, por este orden.

**1. Álbumes de Google Fotos.**
- Takeout guarda cada álbum en su carpeta y pone una copia de la foto en cada álbum donde está. Por eso se miran las carpetas de la foto y de todas sus copias.
- Un álbum que abarca hasta 21 días es una **salida**: un viaje, una excursión o una celebración. Su nombre es el título.
- Un álbum que abarca más tiempo es **temático**, como «el perro». Se propone aparte, como los grupos propios.

**2. GPS.**
- «Casa» es el lugar, en cuadrículas de unos 5 km, con más días con fotos. Hace falta GPS en al menos 5 días para saberlo.
- Un día está fuera si la mitad de sus fotos con GPS están a más de 30 km (`--km-fuera`).
- Varios días seguidos fuera son un **viaje**. Cuentan también los días sin GPS que quedan en medio.
- Un solo día fuera, con fotos repartidas en al menos 2 horas, es una **excursión**.
- No se pone nombre a ningún sitio (eso necesitaría un servicio de mapas) y las coordenadas no salen de `privado/`.

**3. Rachas.**
- Son 3 o más días seguidos con al menos el triple de fotos que un día normal (la mediana), y como mínimo 15 al día.
- Sin GPS no se sabe si fue un viaje, así que se proponen como «días seguidos con muchas fotos».

Qué se propone con ellas:
- Una salida con al menos el mínimo de fotos es su propio álbum, y le quita sus fotos a los álbumes por años.
- Los viajes y excursiones más pequeños de un año se juntan en «Viajes y excursiones de 20XX», si entre todos llegan al mínimo.
- Una salida de Google Fotos o una racha pequeña se queda en su álbum del año.
- El nombre de cada salida es el título de la página donde empieza, en el álbum donde caiga. Si el día tiene descripción, manda la descripción.

**En esta colección casi no hay GPS:** solo 9 de unas 4600 fotos lo llevan, ni dentro de la foto ni en los `.json` de Takeout (comprobado el 19-dic-2026). Por eso los viajes salen sobre todo de los álbumes de Google Fotos. El GPS servirá para las fotos nuevas de móvil.

## Editor del álbum

```
npm run album
```

Genera `privado/album.html`, que se abre con doble clic (mejor en Chrome o Edge). Enseña las fotos originales desde el disco y no carga nada de internet. Cada álbum propuesto empieza con una maqueta automática ([src/lib/album-maqueta.ts](../src/lib/album-maqueta.ts)):

- La portada lleva la foto de portada y el título del álbum. Esa foto sale también dentro del álbum.
- Lleva de 1 a 4 fotos por página, para que salgan unas 40 páginas.
- Las favoritas van solas en su página.
- Un día con descripción empieza página, con la descripción como título.
- Cada foto con descripción lleva su pie de foto debajo.

Lo que se puede hacer:

| Qué | Cómo |
|---|---|
| Mover una foto o un texto | Arrastrar. También a la otra página del pliego. Se pega al margen, al centro, al sangrado y a los bordes de lo demás (con Alt, no). Un pie de foto se mueve con su foto. Las flechas lo mueven 1 mm (con Mayús, 5). |
| Cambiar el tamaño | Las esquinas (con Mayús, sin deformar). La foto siempre llena su marco. |
| Encuadrar | Doble clic en la foto: se arrastra dentro del marco y la rueda acerca. Esc termina. También con el control de zoom. |
| Cambiar una foto por otra | «Cambiar…»: salen las de su mismo grupo (ráfaga o parecidas) y las que no se usan. Un pie que no se ha cambiado a mano pasa a ser la descripción de la nueva foto. |
| Quitar una foto | «Quitar» o Supr. Vuelve a «Sin usar» (no se borra del disco). Si tiene pie, pregunta si se quita también. |
| Textos | «＋ Texto», editar en el panel (letra, tamaño, color, alineación, negrita, cursiva), moverlos y cambiar su tamaño como las fotos. |
| Páginas | Maquetas de 1, 2, 3 o 4 fotos (coge fotos de las páginas siguientes o pasa las que sobran a una nueva), añadir, borrar y mover páginas. |
| Tamaño del álbum | El desplegable de la cabecera. Todo se estira o encoge en proporción. |
| Etiquetas y grupos | «🏷 Etiquetas y grupos…» en el panel de la foto elegida: las mismas etiquetas y grupos que en el calendario (ver [Etiquetas y grupos](calendario-de-fotos.md#etiquetas-y-grupos)). |
| Deshacer | Ctrl+Z y Ctrl+Y. |

Avisos:

- **Ámbar:** fotos que pueden verse algo pixeladas a su tamaño (menos de 200 ppp).
- **Rojo:** fotos que se verán pixeladas (menos de 120 ppp), textos fuera del margen de seguridad y cosas fuera de la página.
- El botón de avisos de la cabecera lleva al siguiente.
- Las guías marcan el corte, el sangrado, el margen de seguridad y el lomo. «Vista de impresión» las quita.

Lo editado se guarda en el navegador, por álbum (✎ en el desplegable). «Exportar» descarga `album-<álbum>-….json` y muestra la orden para hacer los ficheros. «Importar» recupera una copia. La copia tiene los textos del álbum: no se sube a ningún sitio.

## Ficheros para la tienda

```
npm run maquetar-album -- --proyecto "<Descargas>\album-….json" --probar
npm run maquetar-album -- --proyecto "<Descargas>\album-….json"
```

Con `--probar` solo comprueba:
- que existen todas las fotos;
- los avisos, con su número de página;
- el número de páginas (muchas tiendas piden un número par);
- que están las letras de Windows que usa el editor (Segoe UI, Georgia y Segoe Print).

Sin `--probar`, deja en `privado/albumes/<álbum>/`:

- `portada.jpg` y `pagina-001.jpg`, `pagina-002.jpg`…: una imagen por página, con el sangrado, a 300 ppp, en sRGB y sin metadatos de las fotos (ni fechas ni GPS).
- `<álbum>.pdf`: todas las páginas, empezando por la portada. Cada página lleva su tamaño final (TrimBox) y el del sangrado (BleedBox). Lo escribe [src/lib/pdf-imagenes.ts](../src/lib/pdf-imagenes.ts), sin librerías.
- `datos-de-impresion.txt`: las medidas, para enseñarlas en la tienda.

Cada página se dibuja como imagen con `sharp`, fotos y textos incluidos ([src/lib/album-impresion.ts](../src/lib/album-impresion.ts)). De cada foto se recorta antes el trozo que se ve, y después se ajusta al tamaño de su marco. Así una foto con zoom no se agranda entera.

### Qué preguntar en la tienda

Las medidas de los productos ([src/lib/album-maqueta.ts](../src/lib/album-maqueta.ts), `PRODUCTOS`) son provisionales hasta confirmarlas:

- Qué tamaños de álbum tienen y qué encuadernación.
- Si quieren un PDF, un JPG por página o páginas dobles.
- Cuánto sangrado piden (aquí, 3 mm) y cuánto margen de seguridad (aquí, 10 mm).
- Si la portada va aparte y qué ancho tiene el lomo según el número de páginas.
- Número mínimo y máximo de páginas, y si tiene que ser par.
- Si les vale sRGB.

Con sus respuestas se cambian las medidas en `PRODUCTOS`. Antes del primer álbum grande conviene imprimir una prueba corta.

## Álbumes por personas: reconocimiento de caras

Se decidió el 18-dic-2026 que se pueden reconocer caras para proponer álbumes por personas, solo con las condiciones de la tabla. Lo hace `buscar-personas`, que se ejecuta aparte y lo lanza la persona, nunca otro programa.

```
npm run descargar-modelo-caras
npm run buscar-personas
npm run proponer-albumes
```

1. **`descargar-modelo-caras`**, una vez, con red. Baja los dos modelos de OpenCV Zoo a `privado/modelos-caras/` y comprueba su huella SHA-256. No lee ninguna foto.
2. **Fotos de referencia.** En `privado/referencias-caras/<nombre>/` van de 3 a 5 fotos de cada persona, donde se le vea bien la cara. De cada una se usa la cara más grande. El nombre de la carpeta es el título del álbum.
3. **`buscar-personas`.** Explica qué va a hacer y comprueba cuatro cosas: que la red está bloqueada, que `privado/` está en `.gitignore`, que los modelos son los esperados y que hay fotos de referencia. Después pregunta: «¿Das permiso para reconocer las caras de las fotos?». Solo sigue con «sí». Mira las fotos de los álbumes propuestos (la mejor de cada ráfaga y la reserva) y guarda en `privado/albumes/personas.json` solo la lista de fotos de cada persona. Con unas 4200 fotos tarda entre 15 y 25 minutos (entre 0,2 y 0,4 segundos por foto).
4. **`proponer-albumes`** lee esa lista. Cada persona con al menos el mínimo de fotos útiles tiene su álbum, que no quita fotos a los demás. Si pasa del máximo, se parte en años seguidos («Ana: 2007 a 2012»), y un año que no cabe va solo, con sus mejores fotos.

| Condición | Cómo se cumple |
|---|---|
| **Pide permiso cada vez** | Antes de cargar la IA o abrir ninguna foto, explica qué va a hacer y pregunta si se da permiso para reconocer las caras. Solo sigue con «sí». Con «no», o con cualquier otra respuesta, termina sin tocar nada. El permiso no se recuerda. Sin terminal (por ejemplo, si lo lanza otro programa) no se ejecuta. |
| **IA local** | YuNet (encuentra las caras y sus ojos, nariz y boca) y SFace (convierte cada cara en 128 números), modelos ONNX de OpenCV con licencia Apache-2.0. InsightFace queda descartado porque sus modelos solo permiten investigación no comercial. |
| **No aprende** | Los modelos se usan tal cual: no se entrenan ni se ajustan. |
| **No guarda el reconocimiento** | Los números de cada cara viven solo en memoria y se pierden al terminar, sin caché en disco. Cada ejecución vuelve a mirar las fotos desde cero. |
| **No comparte nada** | Red bloqueada (`sin-red.ts` y el modo de permisos de Node, sin poder lanzar otros programas). Los modelos se ejecutan con **onnxruntime-web en WebAssembly**, que no puede llegar al sistema. No se usa onnxruntime-node porque su versión de Windows lleva la telemetría de Windows (TraceLogging, `Microsoft.ML.ONNXRuntime`) y la librería de Node no deja apagarla. La variable `ORT_DISABLE_TELEMETRY` no la lee (comprobado el 19-dic-2026). |
| **Lo ejecuta la persona** | Claude lo prepara, pero no lo ejecuta con las fotos de la familia. |

Lo único que se guarda es la lista de fotos de cada persona. Esa lista revela en qué fotos sale cada uno, y por eso se queda en `privado/`. `proponer-albumes` no saca por la consola los nombres de las personas: solo cuántas son y en cuántas fotos salen.

**Cómo funciona por dentro** ([src/lib/caras.ts](../src/lib/caras.ts) y [scripts/caras-motor.ts](../scripts/caras-motor.ts)):
- Cada foto se reduce en memoria a 1600 px, y las caras se buscan en una copia de 640 px.
- Cada cara se alinea con sus 5 puntos a 112×112 y SFace la convierte en su vector de 128 números.
- Se compara con las caras de referencia por el coseno: a partir de 0,363 es la misma persona, que es el umbral que recomienda OpenCV (`--umbral`).
- Si dos personas quedan casi igual de cerca, no se decide.
- Las caras de menos de 24 px no se comparan.

El resultado es idéntico al de OpenCV (`cv2.FaceDetectorYN` y `FaceRecognizerSF`), comprobado con imágenes públicas de prueba: las mismas cajas y puntos, y vectores con coseno 1,0000. Con esas imágenes, la misma persona da 0,91 y 0,97, y dos personas distintas, 0,13.

## Primera ejecución (18-dic-2026, sin `--datos`)

| Qué | Cuántas |
|---|---|
| Fotos y vídeos con fecha | 5040 (8 sin fecha no entran) |
| Útiles | 4264 |
| Descartadas | 346 vídeos, 302 de poca resolución, 86 capturas, 22 por la imagen (10 movidas, 5 muy oscuras, 7 quemadas), 20 que ya no existían |
| Una por ráfaga o parecidas | 3549 (715 alternativas) |
| Álbumes | 35: 7 de días especiales, 9 de un año, 1 de varios años, 11 de estaciones y 7 de meses |
| Con avisos | 4 álbumes; 337 fotos en reserva |
| Con pie de foto | 12 (sin `--datos` solo cuentan las descripciones escritas en las fotos) |

## Segunda ejecución (19-dic-2026, sin `--datos`, con viajes y salidas)

| Qué | Cuántas |
|---|---|
| Útiles | 4195 (3510 tras quedarse con una por ráfaga o parecidas) |
| Con GPS / en álbumes de Google Fotos | 8 / 1276 (de las 3510) |
| Álbumes | 39: 7 salidas de álbumes de Google Fotos, 2 temáticos de Google Fotos, 3 de días especiales, 9 de un año, 1 de varios años, 10 de estaciones y 7 de meses |
| Con avisos | 3 álbumes; 229 fotos en reserva |

## Pendiente de ajustar

- **Umbral de nitidez.** Está en 10 y apenas descarta nada: el 10 % de las fotos menos nítidas está por debajo de 96 (la mediana es 549). La sección «Descartadas por la imagen», al final de la página, enseña la nitidez de cada foto descartada. Si en los álbumes salen fotos movidas, hay que subir el umbral (por ejemplo, `--nitidez 40`) y volver a mirar.
- **Fotos que ya no existen.** Si las hay, conviene ejecutar `npm run actualizar-fotos` antes de proponer.
- **Ejecutar con `--datos`** para que cuenten las favoritas, las marcas de borrar y todas las descripciones.

## Ficheros

| Fichero | Qué hace |
|---|---|
| [src/lib/calidad-fotos.ts](../src/lib/calidad-fotos.ts) | Medidas de calidad y qué fotos sirven para imprimir. |
| [src/lib/albumes.ts](../src/lib/albumes.ts) | Elección de una foto por grupo y reglas de los álbumes. |
| [src/lib/salidas.ts](../src/lib/salidas.ts) | Viajes, excursiones, salidas de Google Fotos y rachas. |
| [src/lib/caras.ts](../src/lib/caras.ts), [scripts/caras-motor.ts](../scripts/caras-motor.ts) | Reconocimiento de caras: entradas y salidas de los modelos, alineación, comparación y motor con onnxruntime-web. |
| [scripts/descargar-modelo-caras.ts](../scripts/descargar-modelo-caras.ts), [scripts/buscar-personas.ts](../scripts/buscar-personas.ts) | Los comandos `npm run descargar-modelo-caras` y `npm run buscar-personas`. |
| [scripts/proponer-albumes.ts](../scripts/proponer-albumes.ts) | El comando `npm run proponer-albumes` y la página de propuestas. |
| [src/lib/album-maqueta.ts](../src/lib/album-maqueta.ts) | Productos, maquetas de página, encuadre y avisos (lo usan el editor y los ficheros para la tienda). |
| [scripts/album.ts](../scripts/album.ts), [scripts/album-pagina.ts](../scripts/album-pagina.ts), [scripts/album-editor.js](../scripts/album-editor.js) | El comando `npm run album`, el HTML del editor y su código. |
| [src/lib/album-impresion.ts](../src/lib/album-impresion.ts), [src/lib/pdf-imagenes.ts](../src/lib/pdf-imagenes.ts) | Recorte de las fotos, letras y PDF. |
| [scripts/maquetar-album.ts](../scripts/maquetar-album.ts) | El comando `npm run maquetar-album`. |
| `src/lib/*.test.ts` | Pruebas (calidad, álbumes, salidas, caras, maqueta, impresión y PDF). |
