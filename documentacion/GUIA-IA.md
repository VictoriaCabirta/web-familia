# Guía para entrenar la IA local de las fotos

Esta guía dice qué formas hay de enseñar a la IA local a agrupar mejor las fotos, en qué punto está cada una, y qué hacer para probarla y decidir si se pasa a la siguiente. Se va probando de una en una, en orden. Las de la parte «Futuras» se preparan cuando las anteriores se queden cortas.

Cómo se ejecuta cada comando: [README.md › Comandos](../README.md#comandos). Cómo funciona la IA y qué hace con las fotos: [Análisis con IA local](ia-local.md).

## Estado

| # | Opción | Estado | Siguiente paso |
|---|---|---|---|
| 1 | Aprender de las decisiones de separar y unir | Hecha | Seguir haciendo decisiones |
| 2 | Fotos de referencia (`privado/referencias/<nombre>/`) | Hecha | Probarla si quieres buscar a alguien o algo concreto |
| 3 | Más señales: cámara, lugar (GPS), álbum y día | **Preparada, por probar** | [Probar la opción 3](#probar-la-opción-3-más-señales) |
| 4 | Referencias que aprenden de «sí es / no es» | Futura | Cuando se use la 2 y tenga fallos |
| 5 | Una «lente» propia sobre CLIP | Futura | Cuando haya unos cientos de decisiones |
| 6 | Ajustar el propio CLIP (fine-tuning o LoRA) | Futura, último recurso | Solo si la 3, la 4 y la 5 no bastan |
| – | Reconocer caras | Hecha (19-dic-2026), falta probarla con las fotos de la familia | Solo para los álbumes por personas: `npm run buscar-personas`, que pide permiso cada vez y no guarda ni aprende nada de las caras. [Condiciones y uso](albumes-para-imprimir.md#álbumes-por-personas-reconocimiento-de-caras) |

Cuando pruebes una opción, cambia su estado aquí y apunta el resultado en el [registro](#registro-de-pruebas).

## La cifra que cuenta

Al terminar, `npm run analizar-fotos` escribe estas líneas:

```
Aprendido de 120 pares de tus decisiones: acierto 70 % → 92 %
Acierto con decisiones que no ha visto (la prueba que cuenta): solo señales de antes 78 % · con cámara, lugar, álbum y día 86 %
Pares con el dato: hora de cámara 80 · cámara 95 · lugar 30 · álbum 40 · día 110 (de 120)
Lo que pesa cada señal (de partida → aprendido):
  misma cámara: 0.5 → 1.8
  ...
```

- **«acierto 70 % → 92 %»**: lo bien que encaja con las decisiones que ya ha visto. Siempre sale alto, así que **no sirve para comparar**.
- **«Acierto con decisiones que no ha visto»**: la prueba de verdad. Aparta una parte de tus decisiones, aprende con el resto y mira cuánto acierta en las que apartó. Lo repite hasta haber examinado todas. Es como un examen con preguntas que no ha estudiado. Da dos cifras: con las señales de antes y con las nuevas. **Esta es la cifra que hay que comparar.**
- **«Pares con el dato»**: en cuántos ejemplos existe cada señal. Si una señal tiene muy pocos (por ejemplo, el lugar en 3 pares de 120), no puede aprender nada de ella, y no es culpa de la señal.
- **«Lo que pesa cada señal»**: un número positivo grande quiere decir que esa señal empuja a juntar, y uno negativo grande, a separar. Si apenas se mueve del valor de partida, todavía no hay ejemplos suficientes para saberlo.

Con menos de unas 30 decisiones, las cifras bailan mucho de una vez a otra. No saques conclusiones antes.

Se guarda todo en `privado/ia/ajuste-grupos.json` (`aciertoValidado`, `paresConDato`, `pesos`).

## Probar la opción 3 (más señales)

Ahora, además de lo que se ve en la foto y la hora, la IA tiene en cuenta:

- **si las hizo la misma cámara** (del EXIF);
- **la distancia entre los lugares** (GPS del EXIF o, si no, del `.json` de Takeout);
- **si están en el mismo álbum**: la carpeta del Takeout, sin contar las automáticas «Fotos del AAAA». El mismo álbum en dos cuentas cuenta como el mismo;
- **si son del mismo día**, aunque la fecha sea la de Takeout. El tiempo exacto entre fotos ahora solo se usa con la hora de la cámara.

Esos datos los lee `ordenar-fotos`, sin IA.

### Pasos

1. **Leer las señales nuevas.** `npm run actualizar-fotos`. En lo que escribe, mira la línea `con cámara conocida: N · con lugar (GPS): N`. Apúntala en el registro: dice cuánto pueden ayudar estas señales con tus fotos.
2. **Primera pasada.** `npm run analizar-fotos` y escribe «sí». Si ya tenías decisiones guardadas, apunta las dos cifras de «decisiones que no ha visto».
3. **Revisar.** `npm run revisar-fotos`, abre la página y ve a «Parecidas (IA)». Haz **al menos 30 decisiones**, variadas:
   - «✂ No es del grupo» en fotos que no pintan nada en su grupo;
   - «🔗 Unir con…» en grupos que son el mismo momento o la misma excursión;
   - mejor de distintas épocas y cámaras, no todas del mismo mes.
4. **Guardar.** «Guardar las decisiones…» y la orden `npm run guardar-decisiones -- --datos "…"` que te enseña la página.
5. **Segunda pasada.** `npm run analizar-fotos` otra vez. Apunta las cifras.
6. **Mirarlo a ojo.** `npm run revisar-fotos` y F5. Recorre unos 20 grupos de «Parecidas (IA)» y cuenta cuántos tienen algún error. Apúntalo: es la otra mitad de la prueba, porque una cifra puede mejorar sin que los grupos se vean mejor.
7. Repite los pasos 3 a 6 cada vez que hayas revisado un buen puñado más.

### Cómo decidir

| Lo que ves | Qué quiere decir | Qué hacer |
|---|---|---|
| Con 30 o más decisiones, «con cámara, lugar…» supera a «solo señales de antes» en 5 puntos o más | Las señales ayudan | Dejarlas. Marcar la 3 como «probada, ayuda» |
| Las dos cifras parecidas (menos de 3 puntos) | Con tus fotos no aportan, o aún hay pocos datos | Mira «Pares con el dato». Si hay datos, la 3 no ayuda: pasa a la 5 |
| «con cámara, lugar…» peor que «solo señales de antes» | Alguna señal confunde | Mira qué peso se ha ido lejos y avísame: se puede quitar esa señal |
| Las cifras suben pero a ojo los grupos no mejoran | Las decisiones no representan bien los errores | Haz decisiones de los errores que más ves y repite |
| A ojo, menos de 1 grupo con errores de cada 10 | Ya está bien | No hace falta seguir |

Volver atrás es fácil: borrar `privado/ia/` devuelve los pesos de partida. Las señales nuevas no cambian nada de `ordenar-fotos` ni de las páginas; solo las usa la IA.

## Futuras

### 4. Referencias que aprenden de «sí es / no es»

- **Qué sería:** hoy, `privado/referencias/<nombre>/` busca las fotos donde sale algo concreto (por ejemplo, el perro), pero el resultado solo está en `privado/grupos-fotos.json` y no se ve en ninguna página. Haría falta:
  - una sección en la página de revisión con lo encontrado para cada referencia;
  - botones «sí es» y «no es» en cada foto;
  - que la IA aprendiera de esas respuestas un umbral propio para cada referencia, y usara los «no es» como contraejemplos.
- **Cuándo:** cuando uses las referencias y veas fallos, por ejemplo otro perro parecido.
- **Cómo probarla:** por cada referencia, revisa 30 fotos que encuentre y cuenta las que sobran (falsos positivos). Después, busca a mano 10 fotos donde salga y mira cuántas encontró (las que faltan son los fallos al revés). Comparar antes y después de dar «sí es / no es».

### 5. Una «lente» propia sobre CLIP

- **Qué sería:** aprender una transformación de los vectores de CLIP, con tus decisiones, para que lo que tú consideras «mismo grupo» quede cerca. Aprende tu idea de parecido, no solo cuánto pesa cada señal. Se haría en Node, sin instalar nada.
- **Cuándo:** con unos 200 o 300 decisiones guardadas, y si la opción 3 no ha llegado a donde quieres.
- **Cómo probarla:** la misma cifra de «decisiones que no ha visto», con y sin la lente, y la revisión a ojo de 20 grupos. Con pocas decisiones aprendería de memoria (acierto alto con lo visto y bajo con lo no visto): esa es la señal de que aún es pronto.

### 6. Ajustar el propio CLIP (fine-tuning o LoRA)

- **Qué sería:** cambiar los pesos del modelo con tus fotos. Es lo más potente, pero:
  - hace falta Python, PyTorch y casi seguro una tarjeta gráfica;
  - necesita miles de ejemplos etiquetados;
  - hay riesgo de que empeore en lo que ya hacía bien;
  - el modelo nuevo hay que exportarlo para usarlo aquí.
- **Norma:** se puede, porque todo es en local y sin red y el modelo ajustado se queda en `privado/`, pero con su propio comando que avise antes de empezar, y que ejecutas tú.
- **Cuándo:** solo si la 3, la 4 y la 5 no bastan.
- **Cómo probarla:** como la 5, y además comprobar que las categorías (paisaje, perro…) no empeoran.

## Registro de pruebas

Apunta solo números y notas generales. **Nunca nombres de fotos, de carpetas ni de personas**: este fichero se sube a GitHub.

| Fecha | Opción | Decisiones | Validado: antes | Validado: con señales | Grupos con error (de 20) | Notas |
|---|---|---|---|---|---|---|
| | 3 | | | | | |
