# Álbumes para imprimir

Cómo se proponen los álbumes de fotos para imprimir, qué resultado dio la primera ejecución y qué queda por ajustar. El uso del comando está en el [README](../README.md#álbumes-para-imprimir-en-desarrollo).

- Estado: fase 2 hecha (calidad de las fotos y propuestas por tiempo, con pies de foto). Siguiente fase: el editor del álbum.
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

1. **Días especiales.** Un día con al menos el mínimo de fotos es su propio álbum, y la descripción del día es su título.
2. **Por años**, con las fotos que quedan:
   - Si el año cabe en el máximo, se propone un álbum del año.
   - Si no cabe, se parte en estaciones, y la estación que no cabe, en meses. Después se vuelven a juntar los trozos seguidos que caben juntos.
   - Los trozos que no llegan al mínimo se juntan en «el resto del año». Si ni así llegan, se añaden al trozo más pequeño.
3. **Años con pocas fotos.** Se juntan con los años de al lado que también tienen pocas («Álbum de 2005 a 2007»). Un año que se queda solo sale con un aviso.
4. **Grupos propios** de la página del calendario, si llegan al mínimo. Estos no quitan fotos a los demás álbumes.

Fuera de los grupos propios, cada foto va a un solo álbum. Si un álbum pasa del máximo, entran las mejores fotos (favoritas, con descripción, más calidad) y el resto queda en reserva.

**Estaciones.** Van dentro del año natural: invierno (enero y febrero), primavera (marzo a mayo), verano (junio a agosto), otoño (septiembre a noviembre) y diciembre aparte. Se decidió así porque el invierno de verdad cruza de un año a otro y un álbum de estación no debe mezclar dos años. Si se prefieren de otra forma, se cambian en `ESTACIONES`.

**Pies de foto.** La descripción de cada foto es su pie de foto. Se busca, por este orden:

1. en la copia de `--datos`;
2. dentro del JPG (XMP y EXIF), sin contar los textos que ponen las cámaras por defecto, como «OLYMPUS DIGITAL CAMERA»;
3. en `privado/descripciones.json`, para las fotos que no son JPG.

Las descripciones de los días que entran en un álbum se proponen como títulos de página.

## Álbumes por personas: reconocimiento de caras

Está por hacer (fase 6). Se decidió el 18-dic-2026 que se puede reconocer caras para proponer álbumes por personas, pero solo con estas condiciones:

| Condición | Cómo se cumple |
|---|---|
| **Pide permiso cada vez** | Al ejecutarlo, antes de cargar el modelo o abrir ninguna foto, el comando explica qué va a hacer y pregunta si se da permiso para reconocer las caras. Solo sigue si la respuesta es «sí». Con «no», o con cualquier otra respuesta, termina sin tocar nada. El permiso no se recuerda: se pregunta en cada ejecución. Sin terminal interactivo (por ejemplo, lanzado desde otro programa), no se ejecuta. |
| **IA local** | YuNet (detecta las caras) y SFace (las compara), modelos ONNX de OpenCV con licencia Apache-2.0. InsightFace queda descartado porque sus modelos solo permiten investigación no comercial. |
| **No aprende** | Los modelos se usan tal cual: no se entrenan ni se ajustan. |
| **No guarda el reconocimiento** | Las huellas de cada cara viven solo en memoria y se descartan al terminar, sin caché en disco. Por eso cada ejecución vuelve a analizar las fotos. |
| **No comparte nada** | El modelo se descarga antes, en un paso aparte que no toca ninguna foto. El análisis se hace con la red bloqueada y sin telemetría. |
| **Lo ejecuta la persona** | Claude lo prepara, pero no lo ejecuta. |

Para saber quién es quién, se ponen de 3 a 5 fotos de cada persona en `privado/referencias-caras/<nombre>/`. Lo único que se guarda es el resultado: la lista de fotos del álbum de cada persona, en `privado/`. Esa lista revela en qué fotos sale cada persona, y por eso no sale de `privado/`.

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

## Pendiente de ajustar

- **Umbral de nitidez.** Está en 10 y apenas descarta nada: el 10 % de las fotos menos nítidas está por debajo de 96 (la mediana es 549). La sección «Descartadas por la imagen», al final de la página, enseña la nitidez de cada foto descartada. Si en los álbumes salen fotos movidas, hay que subir el umbral (por ejemplo, `--nitidez 40`) y volver a mirar.
- **Fotos que ya no existen.** Si las hay, conviene ejecutar `npm run actualizar-fotos` antes de proponer.
- **Ejecutar con `--datos`** para que cuenten las favoritas, las marcas de borrar y todas las descripciones.

## Ficheros

| Fichero | Qué hace |
|---|---|
| [src/lib/calidad-fotos.ts](../src/lib/calidad-fotos.ts) | Medidas de calidad y qué fotos sirven para imprimir. |
| [src/lib/albumes.ts](../src/lib/albumes.ts) | Elección de una foto por grupo y reglas de los álbumes. |
| [scripts/proponer-albumes.ts](../scripts/proponer-albumes.ts) | El comando `npm run proponer-albumes` y la página de propuestas. |
| [src/lib/calidad-fotos.test.ts](../src/lib/calidad-fotos.test.ts), [src/lib/albumes.test.ts](../src/lib/albumes.test.ts) | Pruebas. |
