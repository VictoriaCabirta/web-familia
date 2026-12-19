# Análisis con IA local (opcional)

`analizar-fotos` y `buscar-personas` (reconocimiento de caras para los [álbumes por personas](albumes-para-imprimir.md#álbumes-por-personas-reconocimiento-de-caras)) son **las únicas partes que usan IA con las fotos**: todo lo demás funciona sin IA. Este documento trata de `analizar-fotos`. Clasifica por contenido (paisaje, perro, grupo de gente…), busca algo concreto a partir de fotos de referencia (`privado/referencias/<nombre>/`) y agrupa las fotos del mismo «grupo» por lo que sale en ellas. Usa CLIP, un modelo de pesos abiertos de OpenAI, según la norma de los proyectos privados:

- **En local y sin conexión**: se ejecuta en este ordenador con la red bloqueada.
- **Sin telemetría**: CLIP se ejecuta con onnxruntime-web en WebAssembly, que no puede llegar al sistema ([scripts/ort-sin-telemetria.ts](../scripts/ort-sin-telemetria.ts)). Hasta el 19-dic-2026 se usaba onnxruntime-node (el motor que trae transformers.js para Node), confiando en que `ORT_DISABLE_TELEMETRY` apagaba su telemetría. Se comprobó que no la lee, y su versión de Windows lleva la telemetría de Windows (TraceLogging), que la librería de Node no deja apagar. Ahora un gancho de módulos de Node redirige onnxruntime-node a onnxruntime-web, y `analizar-fotos` comprueba, antes de mirar ninguna foto, que la DLL de onnxruntime-node no está cargada. La caché de vectores guarda con qué motor se calcularon. Al cambiar de motor se calculan de nuevo, para no mezclarlos, así que la primera vez vuelve a tardar.
- **Avisa y pide permiso**: antes de cargar la IA o tocar una imagen explica dónde se ejecuta, cómo trabaja y qué hará con las fotos. Comprueba que la red está bloqueada, que `privado/` está ignorada por git y que el modelo ya está descargado, y solo sigue si escribes «sí». Lo ejecuta la persona, nunca otro programa.
- **Aprende solo para ella**: el modelo CLIP no cambia. Lo que aprende de tus decisiones (separar y unir) es un ajuste de 9 pesos (`src/lib/ia-grupos.ts`) que combina el parecido de contenido según CLIP, las huellas de luz y color, el tiempo entre las fotos (con la hora de la cámara), si son del mismo día, de la misma cámara o del mismo álbum, y la distancia entre los lugares (GPS). La cámara, el lugar y el álbum los lee `ordenar-fotos`, sin IA (`src/lib/senales-fotos.ts`). Mientras haya pocas decisiones, apenas se mueve de unos pesos de partida razonables. Se guarda en `privado/ia/ajuste-grupos.json`, igual que los vectores (`privado/cache-fotos/vectores.json`): nada sale de `privado/` ni sirve para enseñar a otros agentes o IA. Para borrarlo todo: `privado/cache-fotos/vectores.json`, `privado/ia/` y `privado/grupos-fotos.json`.

Pasos:

1. `npm run descargar-modelo`: una vez, con red; solo baja el modelo, no lee ninguna foto.
2. `npm run analizar-fotos` (después de `ordenar-fotos`): lee el aviso y escribe «sí». La primera vez tarda (cada foto se convierte en un vector); después usa la caché. Resultado: `privado/grupos-fotos.json`.
3. `npm run revisar-fotos`: la página enseña los grupos de la IA en «Parecidas (IA)». Corrígelos con «No es del grupo» y «Unir con…», guarda las decisiones y vuelve a ejecutar `analizar-fotos`: cada vez aprende de más ejemplos. Al terminar dice cuánto acierta con decisiones que no ha visto, con y sin las señales de cámara, lugar, álbum y día.

Qué opciones hay para entrenarla, en qué punto está cada una y cómo probarlas: **[GUIA-IA.md](GUIA-IA.md)**.

Para analizar los vídeos hace falta `ffmpeg`. Umbrales: `--umbral-referencia 0.85`, `--umbral-categoria 0.2`, `--umbral-grupo 0.5` (probabilidad mínima de ir juntas).

El resumen de los comandos está en el [README](../README.md#ia-local-opcional).
