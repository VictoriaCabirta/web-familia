// Etiquetas y grupos de fotos, compartidos por las páginas de fotos (calendario, revisar y álbum).
// Cada página lo mete en su <script> y llama a crearEtiquetas(origen, alCambiar).
//
// Se guardan en el navegador, con las mismas claves que usa el calendario:
//   fotos:<origen>:etiquetas → { ruta completa: ['playa', 'abuela', …] }
//   fotos:<origen>:grupos    → [{ id, nombre, descripcion, fotos: [rutas completas], album?, regla? }]
// Las páginas ven lo mismo si el navegador comparte los datos entre ellas (Chrome y Edge lo hacen
// con las páginas abiertas desde el disco). Si una página está abierta en otra pestaña, se entera
// del cambio (evento «storage») y se vuelve a pintar.
//
// Un grupo con «regla» se hace solo con otros grupos y etiquetas (lo crea el calendario): sus fotos
// no se tocan a mano, así que aquí no sale para añadir o quitar fotos.
'use strict';

function crearEtiquetas(origen, alCambiar) {
  const CLAVE_ET = 'fotos:' + origen + ':etiquetas';
  const CLAVE_GR = 'fotos:' + origen + ':grupos';
  const leer = (k, def) => {
    try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch { return def; }
  };
  const iguales = (a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }) === 0;
  const ordenar = (lista) => lista.sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }) || a.localeCompare(b));
  /** Una etiqueta: una línea, sin «#» delante, como mucho 40 letras. */
  const limpiar = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().replace(/^#+\s*/, '').slice(0, 40).trim();
  const avisar = () => { try { alCambiar?.(); } catch (e) { console.error(e); } };

  let datos = {};
  function cargar() {
    const d = leer(CLAVE_ET, {});
    datos = {};
    if (d && typeof d === 'object' && !Array.isArray(d)) {
      for (const [ruta, lista] of Object.entries(d)) {
        if (!Array.isArray(lista)) continue;
        const buenas = ordenar([...new Set(lista.filter((e) => typeof e === 'string').map(limpiar).filter(Boolean))]);
        if (buenas.length) datos[ruta] = buenas;
      }
    }
  }
  cargar();
  const guardar = () => localStorage.setItem(CLAVE_ET, JSON.stringify(datos));

  const de = (ruta) => datos[ruta] || [];
  /** Todas las etiquetas, por orden alfabético, con cuántas fotos tienen cada una (de entre «rutas», si se da). */
  function todas(rutas) {
    const m = new Map();
    for (const r of rutas ?? Object.keys(datos)) for (const e of de(r)) m.set(e, (m.get(e) || 0) + 1);
    return new Map(ordenar([...m.keys()]).map((e) => [e, m.get(e)]));
  }
  /** La misma etiqueta con otras mayúsculas o sin tildes es la que ya existe: se escribe como esa. */
  function canonica(t) {
    const l = limpiar(t);
    if (!l) return '';
    return [...todas().keys()].find((e) => iguales(e, l)) || l;
  }
  function poner(rutas, etiqueta) {
    const e = canonica(etiqueta);
    if (!e) return 0;
    let n = 0;
    for (const r of rutas) {
      const lista = de(r);
      if (lista.includes(e)) continue;
      datos[r] = ordenar([...lista, e]);
      n++;
    }
    guardar();
    return n;
  }
  function quitar(rutas, etiqueta) {
    let n = 0;
    for (const r of rutas) {
      const lista = de(r);
      if (!lista.includes(etiqueta)) continue;
      const resto = lista.filter((x) => x !== etiqueta);
      if (resto.length) datos[r] = resto;
      else delete datos[r];
      n++;
    }
    guardar();
    return n;
  }
  /** Cambia el nombre en todas las fotos y en los grupos hechos con etiquetas; si ya existe, las junta. */
  function renombrar(vieja, nueva) {
    const n = canonica(nueva) === vieja ? limpiar(nueva) : canonica(nueva);
    if (!n || n === vieja) return false;
    for (const [r, lista] of Object.entries(datos)) {
      if (lista.includes(vieja)) datos[r] = ordenar([...new Set(lista.map((x) => (x === vieja ? n : x)))]);
    }
    guardar();
    cambiarEnReglas((l) => [...new Set(l.map((x) => (x === vieja ? n : x)))]);
    return true;
  }
  function eliminar(etiqueta) {
    quitar(Object.keys(datos), etiqueta);
    cambiarEnReglas((l) => l.filter((x) => x !== etiqueta));
  }
  function cambiarEnReglas(fn) {
    const grupos = leer(CLAVE_GR, []);
    if (!Array.isArray(grupos)) return;
    let cambia = false;
    for (const g of grupos) {
      if (!g?.regla?.etiquetas) continue;
      const nuevas = fn(g.regla.etiquetas);
      if (nuevas.join('\u0000') !== g.regla.etiquetas.join('\u0000')) { g.regla.etiquetas = nuevas; cambia = true; }
    }
    if (cambia) localStorage.setItem(CLAVE_GR, JSON.stringify(grupos));
  }
  /** Sustituye todas las etiquetas (al importar una copia). */
  function reemplazar(obj) {
    localStorage.setItem(CLAVE_ET, JSON.stringify(obj && typeof obj === 'object' ? obj : {}));
    cargar();
    guardar();
  }

  // ── Grupos con nombre (los mismos que los del calendario) ──
  const nuevoId = () => 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const leerGrupos = () => {
    const g = leer(CLAVE_GR, []);
    return Array.isArray(g) ? g.filter((x) => x && typeof x.nombre === 'string' && Array.isArray(x.fotos)) : [];
  };
  /** Los grupos a los que se pueden añadir fotos a mano (no los hechos con una regla). */
  const grupos = () => leerGrupos().filter((g) => !g.regla);
  function enGrupo(rutas, id, si) {
    const todos = leer(CLAVE_GR, []);
    const g = Array.isArray(todos) && todos.find((x) => x?.id === id);
    if (!g || g.regla) return 0;
    const antes = g.fotos.length;
    if (si) g.fotos = [...new Set([...g.fotos, ...rutas])];
    else { const fuera = new Set(rutas); g.fotos = g.fotos.filter((r) => !fuera.has(r)); }
    localStorage.setItem(CLAVE_GR, JSON.stringify(todos));
    return Math.abs(g.fotos.length - antes);
  }
  function nuevoGrupo(nombre, rutas) {
    const n = String(nombre ?? '').replace(/\s+/g, ' ').trim();
    if (!n) return null;
    const todos = leer(CLAVE_GR, []);
    const lista = Array.isArray(todos) ? todos : [];
    const g = { id: nuevoId(), nombre: n, descripcion: '', fotos: [...new Set(rutas)] };
    lista.push(g);
    localStorage.setItem(CLAVE_GR, JSON.stringify(lista));
    return g;
  }

  // ── Etiquetas de una foto, para enseñarlas debajo de su miniatura ──
  function chips(ruta) {
    const lista = de(ruta);
    if (!lista.length) return null;
    const d = document.createElement('div');
    d.className = 'et-chips-foto';
    d.title = 'Etiquetas: ' + lista.join(', ');
    for (const e of lista) d.append(Object.assign(document.createElement('span'), { textContent: e }));
    return d;
  }

  // ── Ventana «Etiquetas y grupos» ──
  const ESTILO = `
    .et-chips-foto { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 3px; }
    .et-chips-foto span { padding: 0 6px; border-radius: 9px; background: #e3eef8; color: #24527a; font-size: 11px; line-height: 17px; white-space: nowrap; max-width: 150px; overflow: hidden; text-overflow: ellipsis; }
    .et-ventana { position: fixed; inset: 0; z-index: 50; background: #0006; display: flex; align-items: flex-start; justify-content: center; padding-top: 10vh; font: 14px/1.4 system-ui, sans-serif; color: #222; }
    .et-ventana[hidden] { display: none; }
    .et-caja { width: min(680px, 92vw); max-height: 80vh; overflow: auto; background: #fff; border-radius: 10px; padding: 18px 20px; box-shadow: 0 8px 40px #0004; }
    .et-caja h4 { margin: 14px 0 6px; font-size: 14px; }
    .et-lista { display: flex; flex-wrap: wrap; gap: 6px; }
    .et-lista button { font: inherit; padding: 3px 10px; border: 1px solid #b7c6d6; border-radius: 14px; background: #fff; color: #333; cursor: pointer; }
    .et-lista button small { color: #888; margin-left: 4px; }
    .et-lista button.todas { background: #2f5d8a; border-color: #2f5d8a; color: #fff; } .et-lista button.todas small { color: #cde; }
    .et-lista button.algunas { background: #dbe7f3; border-color: #2f5d8a; }
    .et-nueva { display: flex; gap: 6px; margin-top: 8px; }
    .et-nueva input { flex: 1; font: inherit; padding: 4px 8px; }
    .et-nueva button, .et-pie button { font: inherit; padding: 4px 12px; cursor: pointer; }
    .et-nota { color: #666; font-size: 13px; margin: 4px 0 0; }
    .et-pie { margin-top: 16px; display: flex; gap: 8px; align-items: center; justify-content: space-between; }
  `;
  let v = null, rutasVentana = [], cerrarVentana = null;
  // Las etiquetas que se han visto con la ventana abierta siguen saliendo aunque ya no las tenga
  // ninguna foto: así, si se quita por error, se vuelve a poner con otro clic.
  let vistas = new Set();
  function construir() {
    if (v) return;
    const estilo = document.createElement('style');
    estilo.textContent = ESTILO;
    document.head.append(estilo);
    v = document.createElement('div');
    v.className = 'et-ventana';
    v.hidden = true;
    v.setAttribute('role', 'dialog');
    v.innerHTML = '<div class="et-caja"><b class="et-titulo"></b>' +
      '<h4>🏷 Etiquetas</h4><div class="et-lista et-etiquetas"></div>' +
      '<div class="et-nueva"><input class="et-in-etiqueta" maxlength="40" placeholder="Nueva etiqueta: playa, abuela, Navidad…" list="et-sugerencias"><button type="button" class="et-anadir">Añadir</button></div>' +
      '<datalist id="et-sugerencias"></datalist>' +
      '<h4>Grupos</h4><div class="et-lista et-grupos"></div>' +
      '<div class="et-nueva"><input class="et-in-grupo" maxlength="80" placeholder="Nombre de un grupo nuevo con estas fotos"><button type="button" class="et-crear">Crear grupo</button></div>' +
      '<p class="et-nota">Pulsa una etiqueta o un grupo para ponérselo o quitárselo. En azul oscuro, lo tienen todas; en azul claro, solo algunas (al pulsar, se pone a todas).</p>' +
      '<div class="et-pie"><span class="et-nota">Se guarda en este navegador. Haz copia con «Exportar» en el calendario.</span><button type="button" class="et-cerrar">Listo (Esc)</button></div></div>';
    document.body.append(v);
    v.addEventListener('click', (e) => { if (e.target === v) cerrarVentana?.(); });
    v.querySelector('.et-cerrar').onclick = () => cerrarVentana?.();
    v.querySelector('.et-anadir').onclick = añadirEscrita;
    v.querySelector('.et-crear').onclick = crearEscrito;
    // Mientras está abierta, las teclas son suyas: no llegan a los atajos de la página.
    window.addEventListener('keydown', (e) => {
      if (!v || v.hidden) return;
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); cerrarVentana?.(); }
      else if (e.key === 'Enter' && e.target.classList?.contains('et-in-etiqueta')) { e.preventDefault(); añadirEscrita(); }
      else if (e.key === 'Enter' && e.target.classList?.contains('et-in-grupo')) { e.preventDefault(); crearEscrito(); }
    }, true);
  }
  function estadoDe(cuantas) {
    return cuantas === rutasVentana.length ? 'todas' : cuantas ? 'algunas' : '';
  }
  function boton(texto, n, clase, alPulsar) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = clase;
    b.append(texto);
    if (n !== null) b.append(Object.assign(document.createElement('small'), { textContent: n }));
    b.onclick = alPulsar;
    return b;
  }
  function pintarVentana() {
    if (!v || v.hidden) return;
    const n = rutasVentana.length;
    v.querySelector('.et-titulo').textContent = n === 1 ? 'Etiquetas y grupos de la foto' : 'Etiquetas y grupos de ' + n + ' fotos';
    const lista = v.querySelector('.et-etiquetas');
    const todasEt = todas();
    for (const e of todasEt.keys()) vistas.add(e);
    lista.replaceChildren(...ordenar([...vistas]).map((e) => {
      const tienen = rutasVentana.filter((r) => de(r).includes(e)).length;
      const estado = estadoDe(tienen);
      return boton(e, todasEt.get(e) || 0, estado, () => {
        if (estado === 'todas') quitar(rutasVentana, e);
        else poner(rutasVentana, e);
        pintarVentana();
        avisar();
      });
    }));
    if (!vistas.size) lista.append(Object.assign(document.createElement('span'), { className: 'et-nota', textContent: 'Aún no hay etiquetas: escribe la primera aquí debajo.' }));
    v.querySelector('#et-sugerencias').replaceChildren(...[...todasEt.keys()].map((e) => new Option(e)));
    const gl = v.querySelector('.et-grupos');
    const gs = grupos();
    gl.replaceChildren(...gs.map((g) => {
      const fotos = new Set(g.fotos);
      const estado = estadoDe(rutasVentana.filter((r) => fotos.has(r)).length);
      return boton((g.album ? '📖 ' : '') + g.nombre, g.fotos.length, estado, () => {
        enGrupo(rutasVentana, g.id, estado !== 'todas');
        pintarVentana();
        avisar();
      });
    }));
    if (!gs.length) gl.append(Object.assign(document.createElement('span'), { className: 'et-nota', textContent: 'Aún no hay grupos: crea el primero aquí debajo.' }));
  }
  function añadirEscrita() {
    const input = v.querySelector('.et-in-etiqueta');
    // Varias de una vez, separadas por comas.
    const nuevas = input.value.split(',').map(limpiar).filter(Boolean);
    if (!nuevas.length) return input.focus();
    for (const e of nuevas) poner(rutasVentana, e);
    input.value = '';
    input.focus();
    pintarVentana();
    avisar();
  }
  function crearEscrito() {
    const input = v.querySelector('.et-in-grupo');
    if (!nuevoGrupo(input.value, rutasVentana)) return input.focus();
    input.value = '';
    pintarVentana();
    avisar();
  }
  /** Abre la ventana para estas fotos (rutas completas). Se resuelve al cerrarla. */
  function ventana(rutas) {
    construir();
    rutasVentana = [...new Set(rutas)];
    if (!rutasVentana.length) return Promise.resolve();
    cargar();
    vistas = new Set();
    v.hidden = false;
    pintarVentana();
    v.querySelector('.et-in-etiqueta').focus();
    return new Promise((res) => {
      cerrarVentana = () => {
        v.hidden = true;
        cerrarVentana = null;
        res();
      };
    });
  }
  const abierta = () => Boolean(v && !v.hidden);

  // Otra pestaña cambió las etiquetas o los grupos: se recargan y la página se vuelve a pintar.
  window.addEventListener('storage', (e) => {
    if (e.key !== CLAVE_ET && e.key !== CLAVE_GR) return;
    cargar();
    pintarVentana();
    avisar();
  });

  return { de, todas, poner, quitar, renombrar, eliminar, reemplazar, datos: () => datos, limpiar, iguales, grupos, enGrupo, nuevoGrupo, chips, ventana, abierta, recargar: cargar };
}
