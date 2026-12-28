// Editor de álbumes (privado/album.html). Lo mete en la página scripts/album.ts, junto con
// DATOS (álbumes, fotos y productos) y las funciones «(página)» de src/lib/album-maqueta.ts:
// marcos, maquetarPagina, encuadre, pppEfectivos y avisosElemento.
//
// Todo se mide en mm (ver album-maqueta.ts). En pantalla, k píxeles por mm.
// El proyecto de cada álbum se guarda en el navegador (localStorage); «Exportar» lo descarga.
'use strict';

const D = DATOS;
const $ = (id) => document.getElementById(id);
const PT = 0.3528; // mm por punto tipográfico
const FUENTES = { sans: "'Segoe UI', system-ui, sans-serif", serif: "Georgia, 'Times New Roman', serif", manuscrita: "'Segoe Print', 'Segoe Script', 'Comic Sans MS', cursive" };
const IMAN = 2; // mm: distancia a la que un borde se pega a una guía
const copia = (o) => JSON.parse(JSON.stringify(o));
const clave = (id) => 'album:' + D.origen + ':' + id;
const CLAVE_ULTIMO = 'album:' + D.origen + ':ultimo';

let P = null; // proyecto del álbum abierto
// Etiquetas y grupos de las fotos: los mismos que en el calendario y revisar-fotos (etiquetas-pagina.js).
const ET = crearEtiquetas(D.origen, () => pintarPanel());
let historial = [];
let porRehacer = [];
let edicionAbierta = false; // para que una edición con el teclado sea un solo paso de deshacer
let pliego = 0;
let paginaActiva = 0;
let sel = null; // id del elemento seleccionado
let recorte = null; // id de la foto en modo encuadre
let vistaImpresion = false;
let k = 1;
let arrastre = null;

// ── Utilidades ───────────────────────────────────────────────────────────────

const producto = () => D.productos.find((p) => p.id === P.producto) || D.productos[0];
const px = (mm) => mm * k + 'px';
function el(etiqueta, clase, texto) {
  const n = document.createElement(etiqueta);
  if (clase) n.className = clase;
  if (texto !== undefined) n.textContent = texto;
  return n;
}
function boton(texto, titulo, alPulsar, clase) {
  const b = el('button', clase, texto);
  if (titulo) b.title = titulo;
  b.onclick = alPulsar;
  return b;
}
function situar(n, r, b) {
  Object.assign(n.style, { left: px(r.x + b), top: px(r.y + b), width: px(r.ancho), height: px(r.alto) });
}
let temporizadorAviso;
function aviso(texto) {
  const t = $('aviso');
  t.textContent = texto;
  t.classList.add('visible');
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(() => t.classList.remove('visible'), 4000);
}
const sello = () => new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
function descargar(nombre, texto) {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: 'application/json' }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function buscar(id) {
  for (let i = 0; i < P.paginas.length; i++) {
    const j = P.paginas[i].elementos.findIndex((e) => e.id === id);
    if (j >= 0) return { i, pg: P.paginas[i], e: P.paginas[i].elementos[j] };
  }
  return null;
}
/** Pie de foto enlazado a una foto (puede estar en cualquier página). */
function pieDe(foto) {
  for (const pg of P.paginas) for (const e of pg.elementos) if (e.tipo === 'texto' && e.deFoto === foto.id) return e;
  return null;
}
function generadorIds() {
  let n = 0;
  for (const pg of P.paginas) for (const e of pg.elementos) n = Math.max(n, Number((/^e(\d+)$/.exec(e.id) || [])[1] || 0));
  return () => 'e' + ++n;
}
function nuevoIdPagina() {
  let n = 0;
  for (const pg of P.paginas) n = Math.max(n, Number((/^p(\d+)$/.exec(pg.id) || [])[1] || 0));
  return 'p' + (n + 1);
}
const pliegos = () => {
  const r = [[0]];
  for (let i = 1; i < P.paginas.length; i += 2) r.push(i + 1 < P.paginas.length ? [i, i + 1] : [i]);
  return r;
};
const pliegoDe = (i) => (i === 0 ? 0 : Math.ceil(i / 2));
const fotosDe = (pg) => pg.elementos.filter((e) => e.tipo === 'foto').sort((a, b) => a.y - b.y || a.x - b.x);
const dimensiones = (ruta) => {
  const f = D.fotos[ruta];
  return f && f.w ? { ancho: f.w, alto: f.h } : undefined;
};

// ── Guardar, deshacer y rehacer ──────────────────────────────────────────────

function guardar() {
  try {
    localStorage.setItem(clave(P.albumId), JSON.stringify(P));
  } catch (e) {
    aviso('No se ha podido guardar en el navegador: ' + e.message + '. Exporta una copia.');
  }
}
function instantanea() {
  historial.push(JSON.stringify(P));
  if (historial.length > 200) historial.shift();
  porRehacer = [];
}
/** Un cambio que se puede deshacer: guarda cómo estaba, lo aplica, guarda y vuelve a pintar. */
function cambiar(fn) {
  instantanea();
  fn();
  guardar();
  pintarTodo();
}
/** Cambio desde un campo del panel: un solo paso de deshacer por edición, sin repintar el panel (no pierde el foco). */
function editar(fn) {
  if (!edicionAbierta) {
    instantanea();
    edicionAbierta = true;
  }
  fn();
  guardar();
  pintarPliego();
  pintarMiniaturas();
  pintarCabecera();
}
function deshacer() {
  if (!historial.length) return aviso('No hay nada que deshacer.');
  porRehacer.push(JSON.stringify(P));
  P = JSON.parse(historial.pop());
  trasHistoria();
}
function rehacer() {
  if (!porRehacer.length) return aviso('No hay nada que rehacer.');
  historial.push(JSON.stringify(P));
  P = JSON.parse(porRehacer.pop());
  trasHistoria();
}
function trasHistoria() {
  if (sel && !buscar(sel)) sel = null;
  recorte = null;
  paginaActiva = Math.min(paginaActiva, P.paginas.length - 1);
  guardar();
  pintarTodo();
}

// ── Abrir un álbum ───────────────────────────────────────────────────────────

function abrir(id) {
  const album = D.albumes.find((a) => a.id === id) || D.albumes[0];
  let guardado = null;
  try {
    guardado = JSON.parse(localStorage.getItem(clave(album.id)) || 'null');
  } catch {}
  P = guardado && guardado.tipo === 'proyecto-album' && guardado.albumId === album.id ? guardado : copia(album.inicial);
  historial = [];
  porRehacer = [];
  pliego = 0;
  paginaActiva = 0;
  sel = null;
  recorte = null;
  localStorage.setItem(CLAVE_ULTIMO, album.id);
  history.replaceState(null, '', '#' + encodeURIComponent(album.id));
  pintarSelectorAlbumes();
  pintarTodo();
}

function pintarSelectorAlbumes() {
  const s = $('album');
  s.innerHTML = '';
  for (const a of D.albumes) {
    const o = el('option', '', (localStorage.getItem(clave(a.id)) ? '✎ ' : '') + a.titulo + ' (' + a.n + ' fotos)');
    o.value = a.id;
    o.selected = a.id === P.albumId;
    s.append(o);
  }
  const p = $('producto');
  p.innerHTML = '';
  for (const pr of D.productos) {
    const o = el('option', '', pr.nombre);
    o.value = pr.id;
    o.selected = pr.id === P.producto;
    p.append(o);
  }
}

// ── Pintar ───────────────────────────────────────────────────────────────────

function pintarTodo() {
  pintarCabecera();
  pintarPliego();
  pintarMiniaturas();
  pintarPanel();
}

function todosLosAvisos() {
  const pr = producto();
  const lista = [];
  P.paginas.forEach((pg, i) => {
    for (const e of pg.elementos) for (const a of avisosElemento(e, pr, e.tipo === 'foto' ? dimensiones(e.ruta) : undefined)) lista.push({ ...a, i, id: e.id });
  });
  return lista;
}

function pintarCabecera() {
  const pr = producto();
  const interiores = P.paginas.length - 1;
  const avisos = todosLosAvisos();
  const rojos = avisos.filter((a) => a.nivel === 'rojo').length;
  const ambar = avisos.length - rojos;
  let t = 'Portada y ' + interiores + ' páginas';
  if (interiores < pr.paginasMin) t += ' · ⚠ menos del mínimo (' + pr.paginasMin + ')';
  if (interiores > pr.paginasMax) t += ' · ⚠ más del máximo (' + pr.paginasMax + ')';
  $('resumen').textContent = t + ' · ' + P.bandeja.length + ' fotos sin usar';
  const b = $('ir-aviso');
  b.hidden = !avisos.length;
  b.textContent = (rojos ? '🔴 ' + rojos + ' ' : '') + (ambar ? '🟠 ' + ambar + ' ' : '') + 'avisos: ir al siguiente';
  $('deshacer').disabled = !historial.length;
  $('rehacer').disabled = !porRehacer.length;
}

function pintarPliego() {
  const pr = producto();
  const b = pr.sangradoMm;
  const ps = pliegos();
  pliego = Math.max(0, Math.min(pliego, ps.length - 1));
  const idx = ps[pliego];
  const zona = $('centro');
  const ancho = zona.clientWidth - 60;
  const alto = zona.clientHeight - 80;
  k = Math.max(0.4, Math.min(ancho / (idx.length * (pr.anchoMm + 2 * b) + 8), alto / (pr.altoMm + 2 * b)));
  const cont = $('pliego');
  cont.innerHTML = '';
  cont.classList.toggle('impresion', vistaImpresion);
  for (const i of idx) cont.append(pintarPagina(i, pr));
  $('rotulo-pliego').textContent = idx[0] === 0 ? 'Portada' : idx.length === 2 ? 'Páginas ' + idx[0] + ' y ' + idx[1] : 'Página ' + idx[0];
  $('anterior').disabled = pliego === 0;
  $('siguiente').disabled = pliego === ps.length - 1;
}

function pintarPagina(i, pr) {
  const b = pr.sangradoMm;
  const m = pr.margenMm;
  const div = el('div', 'pagina' + (i === paginaActiva ? ' activa' : ''));
  div.dataset.pagina = i;
  Object.assign(div.style, { width: px(pr.anchoMm + 2 * b), height: px(pr.altoMm + 2 * b) });
  if (vistaImpresion) div.style.clipPath = 'inset(' + px(b) + ')';
  for (const e of P.paginas[i].elementos) div.append(pintarElemento(e, pr));
  if (!vistaImpresion) {
    const corte = el('div', 'guia corte');
    situar(corte, { x: 0, y: 0, ancho: pr.anchoMm, alto: pr.altoMm }, b);
    const margen = el('div', 'guia margen');
    situar(margen, { x: m, y: m, ancho: pr.anchoMm - 2 * m, alto: pr.altoMm - 2 * m }, b);
    div.append(corte, margen);
    if (i > 0) {
      // Lomo: a la derecha en las páginas de la izquierda (impares) y al revés.
      const lomo = el('div', 'guia lomo');
      situar(lomo, { x: i % 2 === 1 ? pr.anchoMm - 4 : 0, y: 0, ancho: 4, alto: pr.altoMm }, b);
      lomo.classList.add(i % 2 === 1 ? 'derecha' : 'izquierda');
      div.append(lomo);
    }
  }
  return div;
}

function pintarElemento(e, pr) {
  const n = el('div', 'el ' + e.tipo);
  n.dataset.id = e.id;
  situar(n, e, pr.sangradoMm);
  const dim = e.tipo === 'foto' ? dimensiones(e.ruta) : undefined;
  const avisos = avisosElemento(e, pr, dim);
  if (!vistaImpresion && avisos.length) n.classList.add(avisos.some((a) => a.nivel === 'rojo') ? 'rojo' : 'ambar');
  if (e.tipo === 'foto') {
    if (dim) {
      const img = el('img');
      img.src = D.fotos[e.ruta].u;
      img.alt = '';
      img.draggable = false;
      colocarImagen(img, e, dim);
      img.onerror = () => {
        n.classList.add('sin-foto');
        caja.textContent = 'No se encuentra la foto';
      };
      // La caja recorta la foto al marco; las esquinas para cambiar el tamaño quedan fuera de ella.
      const caja = el('div', 'caja');
      caja.append(img);
      n.append(caja);
    } else {
      n.classList.add('sin-foto');
      n.textContent = 'Foto sin medidas';
    }
  } else {
    n.textContent = e.texto;
    Object.assign(n.style, {
      fontSize: px(e.tamaño * PT),
      fontFamily: FUENTES[e.fuente] || FUENTES.sans,
      color: e.color,
      textAlign: e.alineacion,
      fontWeight: e.negrita ? 'bold' : 'normal',
      fontStyle: e.cursiva ? 'italic' : 'normal',
    });
    if (!e.texto.trim()) n.classList.add('vacio');
  }
  if (e.id === sel && !vistaImpresion) {
    n.classList.add('sel');
    if (recorte === e.id) n.classList.add('recorte');
    for (const esquina of ['nw', 'ne', 'sw', 'se']) {
      const asa = el('div', 'asa ' + esquina);
      asa.dataset.asa = esquina;
      n.append(asa);
    }
  }
  return n;
}

function colocarImagen(img, e, dim) {
  const r = encuadre(dim, e, e.zoom, e.cx, e.cy);
  Object.assign(img.style, { left: px(r.x), top: px(r.y), width: px(r.ancho), height: px(r.alto) });
}

/** Durante un arrastre: mueve solo los nodos que cambian (más rápido que repintar todo). */
function actualizarNodo(e) {
  const n = document.querySelector('.el[data-id="' + e.id + '"]');
  if (!n) return;
  situar(n, e, producto().sangradoMm);
  const img = n.querySelector('img');
  if (img && e.tipo === 'foto') colocarImagen(img, e, dimensiones(e.ruta));
}

function pintarMiniaturas() {
  const pr = producto();
  const lista = $('lista-paginas');
  lista.innerHTML = '';
  const kk = 64 / pr.anchoMm; // px por mm en las miniaturas
  pliegos().forEach((idx, s) => {
    const fila = el('div', 'mini-pliego' + (s === pliego ? ' actual' : ''));
    fila.onclick = () => {
      pliego = s;
      paginaActiva = idx[0];
      sel = null;
      recorte = null;
      pintarTodo();
    };
    for (const i of idx) {
      const p = el('div', 'mini-pagina');
      Object.assign(p.style, { width: pr.anchoMm * kk + 'px', height: pr.altoMm * kk + 'px' });
      for (const e of P.paginas[i].elementos) {
        const n = el('div', e.tipo === 'foto' ? 'mini-foto' : 'mini-texto');
        Object.assign(n.style, { left: e.x * kk + 'px', top: e.y * kk + 'px', width: e.ancho * kk + 'px', height: e.alto * kk + 'px' });
        const f = e.tipo === 'foto' && D.fotos[e.ruta];
        if (f && f.m) n.style.backgroundImage = 'url("cache-fotos/miniaturas/' + f.m + '")';
        p.append(n);
      }
      fila.append(p);
    }
    fila.append(el('small', '', idx[0] === 0 ? 'portada' : idx.join('-')));
    lista.append(fila);
  });
  const actual = lista.querySelector('.actual');
  if (actual) actual.scrollIntoView({ block: 'nearest' });
}

// ── Panel de la derecha ──────────────────────────────────────────────────────

function seccion(titulo) {
  const s = el('section');
  if (titulo) s.append(el('h3', '', titulo));
  $('panel').append(s);
  return s;
}
function fila(...hijos) {
  const f = el('div', 'fila');
  f.append(...hijos);
  return f;
}
function campo(etiqueta, control) {
  const l = el('label', 'campo');
  l.append(el('span', '', etiqueta), control);
  return l;
}
function entrada(tipo, valor, alCambiar, extra = {}) {
  const i = el('input');
  i.type = tipo;
  if (tipo === 'checkbox') i.checked = valor;
  else i.value = valor;
  Object.assign(i, extra);
  i.addEventListener('input', () => alCambiar(tipo === 'checkbox' ? i.checked : tipo === 'number' || tipo === 'range' ? Number(i.value) : i.value));
  i.addEventListener('change', () => (edicionAbierta = false));
  return i;
}

function pintarPanel() {
  const panel = $('panel');
  panel.innerHTML = '';
  const pr = producto();
  const encontrado = sel && buscar(sel);

  // Página activa
  const sp = seccion(paginaActiva === 0 ? 'Portada' : 'Página ' + paginaActiva + ' de ' + (P.paginas.length - 1));
  const maquetas = el('div', 'fila');
  maquetas.append(el('span', 'nota', 'Maqueta:'));
  for (const n of [1, 2, 3, 4]) maquetas.append(boton(String(n), 'Colocar ' + n + (n === 1 ? ' foto' : ' fotos') + ' en esta página (coge las siguientes o pasa las que sobran a una página nueva)', () => aplicarMaqueta(n)));
  sp.append(maquetas);
  sp.append(
    fila(
      boton('＋ Texto', 'Añadir un texto en esta página', añadirTexto),
      boton('＋ Página', 'Añadir una página en blanco detrás de esta', añadirPagina),
      boton('Borrar página', 'Quitar esta página (sus fotos vuelven a «Sin usar»)', borrarPagina),
    ),
  );
  sp.append(fila(boton('← Mover', 'Mover esta página hacia delante', () => moverPagina(-1)), boton('Mover →', 'Mover esta página hacia atrás', () => moverPagina(1))));

  // Elemento seleccionado
  if (encontrado) {
    const e = encontrado.e;
    const s = seccion(e.tipo === 'foto' ? 'Foto' : e.rol === 'pie' ? 'Pie de foto' : e.rol === 'titulo' ? 'Título' : 'Texto');
    if (e.tipo === 'foto') {
      const dim = dimensiones(e.ruta);
      const f = D.fotos[e.ruta] || {};
      if (dim) s.append(el('p', 'nota', dim.ancho + ' × ' + dim.alto + ' px · ' + pppEfectivos(dim, e, e.zoom) + ' ppp a este tamaño' + (f.dia ? ' · ' + f.dia : '')));
      if (f.pie) s.append(el('p', 'nota', 'Descripción: «' + f.pie + '»'));
      if (f.k) {
        const etiquetas = ET.chips(f.k);
        if (etiquetas) s.append(etiquetas);
        s.append(fila(boton('🏷 Etiquetas y grupos…', 'Ponerle o quitarle etiquetas, y meterla en grupos (los mismos que en el calendario)', () => ET.ventana([f.k]))));
      }
      s.append(campo('Zoom', entrada('range', e.zoom, (v) => editar(() => (e.zoom = v)), { min: 1, max: 4, step: 0.05 })));
      s.append(el('p', 'nota', recorte === e.id ? 'Encuadrando: arrastra la foto dentro del marco y usa la rueda para acercar. Esc para terminar.' : 'Doble clic en la foto para encuadrarla dentro del marco.'));
      s.append(
        fila(
          boton('Cambiar…', 'Cambiar por otra del mismo grupo o de las que no se usan', () => abrirCambiar(e.id)),
          boton('Quitar', 'Quitar del álbum (vuelve a «Sin usar»)', () => quitarElemento(e.id)),
          pieDe(e) ? '' : boton('＋ Pie', 'Añadir un pie de foto', () => añadirPie(e.id)),
        ),
      );
    } else {
      const area = el('textarea');
      area.id = 'p-texto';
      area.rows = 3;
      area.value = e.texto;
      area.addEventListener('input', () => editar(() => (e.texto = area.value)));
      area.addEventListener('change', () => (edicionAbierta = false));
      s.append(area);
      const fuente = el('select');
      for (const [v, t] of [['sans', 'Sin remates'], ['serif', 'Con remates'], ['manuscrita', 'Manuscrita']]) {
        const o = el('option', '', t);
        o.value = v;
        o.selected = e.fuente === v;
        fuente.append(o);
      }
      fuente.onchange = () => cambiar(() => (e.fuente = fuente.value));
      s.append(fila(campo('Tamaño (pt)', entrada('number', e.tamaño, (v) => v > 0 && editar(() => (e.tamaño = v)), { min: 4, max: 120, step: 1 })), campo('Letra', fuente)));
      const alin = el('div', 'fila');
      for (const [v, t] of [['left', '⯇ Izquierda'], ['center', 'Centro'], ['right', 'Derecha ⯈']]) {
        alin.append(boton(t, '', () => cambiar(() => (e.alineacion = v)), e.alineacion === v ? 'activo' : ''));
      }
      s.append(alin);
      s.append(
        fila(
          campo('Color', entrada('color', e.color, (v) => editar(() => (e.color = v)))),
          campo('Negrita', entrada('checkbox', e.negrita, (v) => cambiar(() => (e.negrita = v)))),
          campo('Cursiva', entrada('checkbox', e.cursiva, (v) => cambiar(() => (e.cursiva = v)))),
        ),
      );
      if (e.deFoto) s.append(el('p', 'nota', 'Va con su foto: se mueve con ella y cambia si se cambia la foto (si no lo has editado).'));
      s.append(fila(boton('Quitar texto', '', () => quitarElemento(e.id))));
    }
    s.append(fila(boton('Al frente', 'Poner delante de lo demás', () => ordenar(e.id, 1)), boton('Al fondo', 'Poner detrás de lo demás', () => ordenar(e.id, -1))));
    const avisos = avisosElemento(e, pr, e.tipo === 'foto' ? dimensiones(e.ruta) : undefined);
    for (const a of avisos) s.append(el('p', 'aviso-' + (a.nivel === 'rojo' ? 'rojo' : 'ambar'), a.texto));
  } else {
    seccion().append(el('p', 'nota', 'Pulsa una foto o un texto para cambiarlo. Arrastra para moverlo (también a la otra página); las esquinas cambian el tamaño (con Mayús, sin deformar). Con Alt no se pega a las guías.'));
  }

  // Fotos sin usar
  const sb = seccion('Sin usar (' + P.bandeja.length + ')');
  if (!P.bandeja.length) sb.append(el('p', 'nota', 'Aquí van las fotos que no caben y las que se quitan del álbum.'));
  else sb.append(el('p', 'nota', 'Pulsa una para ponerla en la ' + (paginaActiva === 0 ? 'portada' : 'página ' + paginaActiva) + '.'));
  const rejilla = el('div', 'rejilla');
  for (const ruta of P.bandeja) rejilla.append(miniaturaFoto(ruta, () => añadirDesdeBandeja(ruta)));
  sb.append(rejilla);
}

function miniaturaFoto(ruta, alPulsar) {
  const f = D.fotos[ruta] || {};
  const b = el('button', 'mini');
  b.title = (f.dia || '') + (f.pie ? ' · ' + f.pie : '');
  if (f.m) {
    const img = el('img');
    img.src = 'cache-fotos/miniaturas/' + f.m;
    img.loading = 'lazy';
    img.alt = '';
    b.append(img);
  } else b.textContent = 'sin miniatura';
  if (f.fav) b.append(el('span', 'fav', '★'));
  b.onclick = alPulsar;
  return b;
}

// ── Acciones ─────────────────────────────────────────────────────────────────

function quitarElemento(id) {
  const r = buscar(id);
  if (!r) return;
  let quitarPie = false;
  const pie = r.e.tipo === 'foto' ? pieDe(r.e) : null;
  if (pie) quitarPie = confirm('¿Quitar también su pie de foto?\n\n«' + pie.texto + '»\n\nAceptar: se quita. Cancelar: se queda como texto suelto.');
  cambiar(() => {
    r.pg.elementos = r.pg.elementos.filter((e) => e.id !== id);
    if (r.e.tipo === 'foto' && !P.bandeja.includes(r.e.ruta)) P.bandeja.unshift(r.e.ruta);
    if (pie) {
      const p = buscar(pie.id);
      if (quitarPie) p.pg.elementos = p.pg.elementos.filter((e) => e.id !== pie.id);
      else {
        delete p.e.deFoto;
        p.e.rol = 'libre';
      }
    }
    sel = null;
    recorte = null;
  });
}

function ordenar(id, sentido) {
  cambiar(() => {
    const r = buscar(id);
    r.pg.elementos = r.pg.elementos.filter((e) => e.id !== id);
    if (sentido > 0) r.pg.elementos.push(r.e);
    else r.pg.elementos.unshift(r.e);
  });
}

const ESTILO_PIE = { tamaño: 10, fuente: 'sans', color: '#222222', alineacion: 'center', negrita: false, cursiva: true };

/** Pone un pie debajo de la foto (haciéndola un poco más baja para que quepa). */
function ponerPie(pg, foto, texto, nuevoId) {
  if (foto.alto > 30) foto.alto -= 9;
  pg.elementos.push({ id: nuevoId(), tipo: 'texto', x: foto.x, y: foto.y + foto.alto + 1, ancho: foto.ancho, alto: 8, texto, ...ESTILO_PIE, rol: 'pie', deFoto: foto.id, pieOriginal: texto });
}

function añadirPie(id) {
  cambiar(() => {
    const r = buscar(id);
    const texto = (D.fotos[r.e.ruta] || {}).pie || '';
    ponerPie(r.pg, r.e, texto, generadorIds());
    sel = r.pg.elementos.at(-1).id;
  });
  setTimeout(() => $('p-texto') && $('p-texto').focus(), 0);
}

function añadirTexto() {
  const pr = producto();
  cambiar(() => {
    const pg = P.paginas[paginaActiva];
    const e = { id: generadorIds()(), tipo: 'texto', x: pr.anchoMm / 4, y: pr.altoMm / 2 - 8, ancho: pr.anchoMm / 2, alto: 16, texto: 'Escribe aquí', tamaño: 16, fuente: 'serif', color: '#222222', alineacion: 'center', negrita: false, cursiva: false, rol: 'libre' };
    pg.elementos.push(e);
    sel = e.id;
  });
  setTimeout(() => {
    const a = $('p-texto');
    if (a) {
      a.focus();
      a.select();
    }
  }, 0);
}

function añadirDesdeBandeja(ruta) {
  const pr = producto();
  const m = pr.margenMm;
  const dim = dimensiones(ruta) || { ancho: 4, alto: 3 };
  cambiar(() => {
    const pg = P.paginas[paginaActiva];
    let ancho = (pr.anchoMm - 2 * m) / 2;
    let alto = (ancho * dim.alto) / dim.ancho;
    const maxAlto = (pr.altoMm - 2 * m) / 2;
    if (alto > maxAlto) {
      alto = maxAlto;
      ancho = (alto * dim.ancho) / dim.alto;
    }
    const ids = generadorIds();
    const foto = { id: ids(), tipo: 'foto', ruta, zoom: 1, cx: 0.5, cy: 0.5, x: (pr.anchoMm - ancho) / 2, y: (pr.altoMm - alto) / 2, ancho, alto };
    pg.elementos.push(foto);
    const pie = (D.fotos[ruta] || {}).pie;
    if (pie) ponerPie(pg, foto, pie, ids);
    P.bandeja = P.bandeja.filter((r) => r !== ruta);
    sel = foto.id;
  });
}

function moverConPie(foto, de, a) {
  const pie = pieDe(foto);
  for (const e of [foto, pie]) {
    if (!e) continue;
    const origen = buscar(e.id).pg;
    origen.elementos = origen.elementos.filter((x) => x.id !== e.id);
    a.elementos.push(e);
  }
}

/** Vuelve a colocar las fotos de una página con maquetarPagina, conservando ids, encuadres y estilos. */
function recolocar(pg, fotos) {
  const pr = producto();
  const titulo = pg.elementos.find((e) => e.tipo === 'texto' && e.rol === 'titulo');
  const pies = fotos.map((f) => pieDe(f));
  const nuevos = maquetarPagina(fotos.map((f, j) => ({ ruta: f.ruta, pie: pies[j] ? pies[j].texto : null })), titulo ? titulo.texto : null, pr, generadorIds());
  const usados = new Set([...fotos.map((f) => f.id), ...pies.filter(Boolean).map((p) => p.id), titulo && titulo.id]);
  const resto = pg.elementos.filter((e) => !usados.has(e.id));
  let j = -1;
  const colocados = nuevos.map((n) => {
    const geo = { x: n.x, y: n.y, ancho: n.ancho, alto: n.alto };
    if (n.tipo === 'foto') return Object.assign(fotos[++j], geo);
    if (n.rol === 'titulo') return Object.assign(titulo, geo);
    return Object.assign(pies[j], geo); // el pie de la última foto colocada
  });
  pg.elementos = [...colocados, ...resto];
}

function aplicarMaqueta(n) {
  cambiar(() => {
    const i = paginaActiva;
    const pg = P.paginas[i];
    let fotos = fotosDe(pg);
    // Si faltan, se cogen de las páginas siguientes (con sus pies).
    for (let j = i + 1; fotos.length < n && j < P.paginas.length; ) {
      const sig = P.paginas[j];
      const [f] = fotosDe(sig);
      if (!f) {
        j++;
        continue;
      }
      moverConPie(f, sig, pg);
      fotos.push(f);
      if (!sig.elementos.length) P.paginas.splice(j, 1);
    }
    // Si sobran, pasan a una página nueva detrás.
    if (fotos.length > n) {
      const nueva = { id: nuevoIdPagina(), elementos: [] };
      P.paginas.splice(i + 1, 0, nueva);
      for (const f of fotos.slice(n)) moverConPie(f, pg, nueva);
      fotos = fotos.slice(0, n);
      recolocar(nueva, fotosDe(nueva));
    }
    recolocar(pg, fotos);
  });
}

function añadirPagina() {
  cambiar(() => {
    const i = Math.max(paginaActiva, 0) + 1;
    P.paginas.splice(i, 0, { id: nuevoIdPagina(), elementos: [] });
    paginaActiva = i;
    pliego = pliegoDe(i);
    sel = null;
  });
}

function borrarPagina() {
  if (paginaActiva === 0) return aviso('La portada no se puede borrar.');
  const pg = P.paginas[paginaActiva];
  const nFotos = pg.elementos.filter((e) => e.tipo === 'foto').length;
  if (pg.elementos.length && !confirm('¿Borrar la página ' + paginaActiva + '? ' + (nFotos ? 'Sus ' + nFotos + ' fotos vuelven a «Sin usar».' : 'Se pierden sus textos.'))) return;
  cambiar(() => {
    for (const e of pg.elementos) if (e.tipo === 'foto' && !P.bandeja.includes(e.ruta)) P.bandeja.unshift(e.ruta);
    // Los pies que estaban en otras páginas pierden su foto: quedan como texto suelto.
    for (const e of pg.elementos) if (e.tipo === 'foto') {
      const pie = pieDe(e);
      if (pie && !pg.elementos.includes(pie)) {
        delete pie.deFoto;
        pie.rol = 'libre';
      }
    }
    P.paginas.splice(paginaActiva, 1);
    paginaActiva = Math.min(paginaActiva, P.paginas.length - 1);
    pliego = pliegoDe(paginaActiva);
    sel = null;
  });
}

function moverPagina(d) {
  const i = paginaActiva;
  const j = i + d;
  if (i === 0 || j < 1 || j >= P.paginas.length) return aviso(i === 0 ? 'La portada va siempre la primera.' : 'No se puede mover más.');
  cambiar(() => {
    [P.paginas[i], P.paginas[j]] = [P.paginas[j], P.paginas[i]];
    paginaActiva = j;
    pliego = pliegoDe(j);
  });
}

function cambiarProducto(id) {
  const antes = producto();
  const despues = D.productos.find((p) => p.id === id);
  if (!despues || despues.id === antes.id) return;
  if (!confirm('Cambiar el tamaño a ' + despues.nombre + '. Todo se estira o encoge en proporción; puede que haya que retocar algunas páginas. ¿Seguir?')) return pintarSelectorAlbumes();
  cambiar(() => {
    const sx = despues.anchoMm / antes.anchoMm;
    const sy = despues.altoMm / antes.altoMm;
    for (const pg of P.paginas) for (const e of pg.elementos) {
      e.x *= sx;
      e.ancho *= sx;
      e.y *= sy;
      e.alto *= sy;
      if (e.tipo === 'texto') e.tamaño = Math.round(e.tamaño * Math.min(sx, sy) * 2) / 2;
    }
    P.producto = despues.id;
  });
}

// ── Cambiar una foto por otra ────────────────────────────────────────────────

function abrirCambiar(id) {
  const r = buscar(id);
  const del = (D.fotos[r.e.ruta] || {}).alt || [];
  const enUso = new Set(P.paginas.flatMap((pg) => pg.elementos.filter((e) => e.tipo === 'foto').map((e) => e.ruta)));
  const grupo = del.filter((x) => !enUso.has(x));
  const sinUsar = P.bandeja.filter((x) => !grupo.includes(x));
  const cont = $('opciones-cambiar');
  cont.innerHTML = '';
  const bloque = (titulo, rutas, vacio) => {
    cont.append(el('h3', '', titulo + ' (' + rutas.length + ')'));
    if (!rutas.length) return cont.append(el('p', 'nota', vacio));
    const g = el('div', 'rejilla grande');
    for (const ruta of rutas) g.append(miniaturaFoto(ruta, () => {
      $('cambiar').close();
      cambiarFoto(id, ruta);
    }));
    cont.append(g);
  };
  bloque('Del mismo grupo (ráfaga o parecidas)', grupo, 'Esta foto no tiene otras de su grupo.');
  bloque('Sin usar en el álbum', sinUsar, 'No hay fotos sin usar.');
  $('cambiar').showModal();
}

function cambiarFoto(id, nueva) {
  cambiar(() => {
    const r = buscar(id);
    const vieja = r.e.ruta;
    Object.assign(r.e, { ruta: nueva, zoom: 1, cx: 0.5, cy: 0.5 });
    P.bandeja = P.bandeja.filter((x) => x !== nueva);
    if (!P.bandeja.includes(vieja)) P.bandeja.unshift(vieja);
    const pie = pieDe(r.e);
    const nuevoPie = (D.fotos[nueva] || {}).pie || '';
    if (pie) {
      // Un pie editado a mano se respeta; si era la descripción de la foto vieja, pasa a ser la de la nueva.
      if (pie.texto === pie.pieOriginal) {
        if (nuevoPie) Object.assign(pie, { texto: nuevoPie, pieOriginal: nuevoPie });
        else {
          const p = buscar(pie.id);
          p.pg.elementos = p.pg.elementos.filter((e) => e.id !== pie.id);
        }
      }
    } else if (nuevoPie) ponerPie(r.pg, r.e, nuevoPie, generadorIds());
  });
}

// ── Ratón: seleccionar, mover, cambiar tamaño, encuadrar ─────────────────────

/** Pega un borde a las guías (margen, centro, sangrado) y a los bordes de los demás elementos. */
function imantar(e, x, y, pg) {
  const pr = producto();
  const m = pr.margenMm;
  const b = pr.sangradoMm;
  const W = pr.anchoMm;
  const H = pr.altoMm;
  const xs = [m, W - m - e.ancho, (W - e.ancho) / 2, -b, W + b - e.ancho];
  const ys = [m, H - m - e.alto, (H - e.alto) / 2, -b, H + b - e.alto];
  for (const o of pg.elementos) {
    if (o.id === e.id || (e.tipo === 'foto' && o.deFoto === e.id)) continue;
    xs.push(o.x, o.x + o.ancho - e.ancho);
    ys.push(o.y, o.y + o.alto - e.alto);
  }
  const cerca = (v, lista) => lista.reduce((mejor, c) => (Math.abs(c - v) < Math.abs(mejor - v) ? c : mejor), Infinity);
  const cx = cerca(x, xs);
  const cy = cerca(y, ys);
  return [Math.abs(cx - x) <= IMAN ? cx : x, Math.abs(cy - y) <= IMAN ? cy : y];
}

function redimensionar(e, o, asa, dx, dy, proporcional) {
  let { x, y, ancho, alto } = o;
  if (asa.includes('e')) ancho = o.ancho + dx;
  if (asa.includes('w')) {
    ancho = o.ancho - dx;
    x = o.x + dx;
  }
  if (asa.includes('s')) alto = o.alto + dy;
  if (asa.includes('n')) {
    alto = o.alto - dy;
    y = o.y + dy;
  }
  if (proporcional) {
    const razon = o.ancho / o.alto;
    if (ancho / alto > razon) {
      const nuevo = alto * razon;
      if (asa.includes('w')) x += ancho - nuevo;
      ancho = nuevo;
    } else {
      const nuevo = ancho / razon;
      if (asa.includes('n')) y += alto - nuevo;
      alto = nuevo;
    }
  }
  const MIN = 8;
  if (ancho < MIN) {
    if (asa.includes('w')) x -= MIN - ancho;
    ancho = MIN;
  }
  if (alto < MIN) {
    if (asa.includes('n')) y -= MIN - alto;
    alto = MIN;
  }
  Object.assign(e, { x, y, ancho, alto });
}

const zonaPliego = $('pliego');

zonaPliego.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return;
  const pagina = ev.target.closest('.pagina');
  if (!pagina) return;
  const antes = sel + '|' + paginaActiva;
  paginaActiva = Number(pagina.dataset.pagina);
  edicionAbierta = false;
  const nodo = ev.target.closest('.el');
  if (!nodo) {
    sel = null;
    recorte = null;
    pintarTodo();
    return;
  }
  const r = buscar(nodo.dataset.id);
  if (sel !== r.e.id) recorte = null;
  sel = r.e.id;
  const cambioSeleccion = antes !== sel + '|' + paginaActiva;
  ev.preventDefault();
  const asa = ev.target.dataset.asa;
  const pie = r.e.tipo === 'foto' ? pieDe(r.e) : null;
  arrastre = {
    modo: asa ? 'asa' : recorte === r.e.id ? 'encuadre' : 'mover',
    asa,
    id: r.e.id,
    x0: ev.clientX,
    y0: ev.clientY,
    antes: JSON.stringify(P),
    orig: copia(r.e),
    pie: pie ? copia(pie) : null,
    movido: false,
  };
  // Si ya estaba seleccionado no se repinta: así el doble clic llega al mismo elemento.
  if (cambioSeleccion) pintarTodo();
});

zonaPliego.addEventListener('pointermove', (ev) => {
  const a = arrastre;
  if (!a) return;
  if (!ev.buttons) {
    arrastre = null; // se soltó fuera sin llegar a arrastrar
    return;
  }
  const dx = (ev.clientX - a.x0) / k;
  const dy = (ev.clientY - a.y0) / k;
  if (!a.movido && Math.hypot(ev.clientX - a.x0, ev.clientY - a.y0) < 3) return;
  // El puntero se captura solo al empezar a arrastrar: si se captura al pulsar, el doble clic
  // ya no llega a la foto, sino al contenedor.
  if (!a.movido) zonaPliego.setPointerCapture(ev.pointerId);
  a.movido = true;
  const r = buscar(a.id);
  const e = r.e;
  const o = a.orig;
  const pie = a.pie && pieDe(e);
  if (a.modo === 'mover') {
    let [x, y] = [o.x + dx, o.y + dy];
    if (!ev.altKey) [x, y] = imantar(e, x, y, r.pg);
    Object.assign(e, { x, y });
    if (pie) Object.assign(pie, { x: a.pie.x + x - o.x, y: a.pie.y + y - o.y });
  } else if (a.modo === 'asa') {
    redimensionar(e, o, a.asa, dx, dy, ev.shiftKey);
    // Un pie que estaba justo debajo de la foto sigue debajo, con su mismo ancho.
    if (pie && Math.abs(a.pie.y - (o.y + o.alto)) < 4 && Math.abs(a.pie.x - o.x) < 1) Object.assign(pie, { x: e.x, ancho: e.ancho, y: e.y + e.alto + (a.pie.y - (o.y + o.alto)) });
  } else {
    const dim = dimensiones(e.ruta);
    if (!dim) return;
    const enc = encuadre(dim, o, o.zoom, o.cx, o.cy);
    e.cx = Math.min(1, Math.max(0, o.cx - dx / enc.ancho));
    e.cy = Math.min(1, Math.max(0, o.cy - dy / enc.alto));
  }
  actualizarNodo(e);
  if (pie) actualizarNodo(pie);
});

function soltar(ev) {
  const a = arrastre;
  arrastre = null;
  if (!a || !a.movido) return;
  // ¿Se ha soltado sobre la otra página del pliego? Entonces pasa a esa página.
  if (a.modo === 'mover') {
    const r = buscar(a.id);
    const destino = document.elementsFromPoint(ev.clientX, ev.clientY).find((n) => n.classList && n.classList.contains('pagina'));
    const j = destino ? Number(destino.dataset.pagina) : r.i;
    if (j !== r.i) {
      const origen = zonaPliego.querySelector('.pagina[data-pagina="' + r.i + '"]').getBoundingClientRect();
      const llegada = destino.getBoundingClientRect();
      const dx = (origen.left - llegada.left) / k;
      const dy = (origen.top - llegada.top) / k;
      const pie = r.e.tipo === 'foto' ? pieDe(r.e) : null;
      for (const e of [r.e, pie]) {
        if (!e) continue;
        e.x += dx;
        e.y += dy;
      }
      moverConPie(r.e, r.pg, P.paginas[j]); // un texto suelto no tiene pie: se mueve solo él
      paginaActiva = j;
    }
  }
  historial.push(a.antes);
  if (historial.length > 200) historial.shift();
  porRehacer = [];
  guardar();
  pintarTodo();
}
zonaPliego.addEventListener('pointerup', soltar);
zonaPliego.addEventListener('pointercancel', soltar);

zonaPliego.addEventListener('dblclick', (ev) => {
  const nodo = ev.target.closest('.el');
  if (!nodo) return;
  const r = buscar(nodo.dataset.id);
  if (r.e.tipo === 'foto') {
    recorte = recorte === r.e.id ? null : r.e.id;
    pintarTodo();
  } else {
    const a = $('p-texto');
    if (a) {
      a.focus();
      a.select();
    }
  }
});

let ultimaRueda = 0;
zonaPliego.addEventListener(
  'wheel',
  (ev) => {
    if (!recorte) return;
    const nodo = ev.target.closest('.el');
    if (!nodo || nodo.dataset.id !== recorte) return;
    ev.preventDefault();
    const r = buscar(recorte);
    if (Date.now() - ultimaRueda > 800) instantanea();
    ultimaRueda = Date.now();
    r.e.zoom = Math.min(4, Math.max(1, r.e.zoom * (ev.deltaY < 0 ? 1.06 : 1 / 1.06)));
    guardar();
    actualizarNodo(r.e);
  },
  { passive: false },
);

// ── Teclado ──────────────────────────────────────────────────────────────────

document.addEventListener('keydown', (ev) => {
  // En un campo de texto, Ctrl+Z es el del propio campo; en un desplegable o una casilla, el del álbum.
  const a = document.activeElement;
  const escribiendo = a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|number|search)$/.test(a.type));
  const ctrl = ev.ctrlKey || ev.metaKey;
  if (ctrl && ev.key.toLowerCase() === 'z' && !escribiendo) {
    ev.preventDefault();
    return ev.shiftKey ? rehacer() : deshacer();
  }
  if (ctrl && ev.key.toLowerCase() === 'y' && !escribiendo) {
    ev.preventDefault();
    return rehacer();
  }
  if (escribiendo || document.querySelector('dialog[open]')) return;
  if (ev.key === 'Escape') {
    if (recorte) recorte = null;
    else sel = null;
    return pintarTodo();
  }
  if ((ev.key === 'Delete' || ev.key === 'Backspace') && sel) {
    ev.preventDefault();
    return quitarElemento(sel);
  }
  const flechas = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (flechas[ev.key] && sel) {
    ev.preventDefault();
    const paso = ev.shiftKey ? 5 : 1;
    const [dx, dy] = flechas[ev.key];
    return cambiar(() => {
      const r = buscar(sel);
      const pie = r.e.tipo === 'foto' ? pieDe(r.e) : null;
      for (const e of [r.e, pie]) if (e) {
        e.x += dx * paso;
        e.y += dy * paso;
      }
    });
  }
  if (ev.key === 'PageDown' || (ev.key === 'ArrowRight' && !sel)) irAPliego(pliego + 1);
  if (ev.key === 'PageUp' || (ev.key === 'ArrowLeft' && !sel)) irAPliego(pliego - 1);
});

function irAPliego(s) {
  const ps = pliegos();
  if (s < 0 || s >= ps.length) return;
  pliego = s;
  paginaActiva = ps[s][0];
  sel = null;
  recorte = null;
  pintarTodo();
}

// ── Cabecera: álbum, tamaño, exportar e importar ─────────────────────────────

$('album').onchange = (ev) => abrir(ev.target.value);
$('producto').onchange = (ev) => cambiarProducto(ev.target.value);
$('deshacer').onclick = deshacer;
$('rehacer').onclick = rehacer;
$('anterior').onclick = () => irAPliego(pliego - 1);
$('siguiente').onclick = () => irAPliego(pliego + 1);
$('vista').onclick = () => {
  vistaImpresion = !vistaImpresion;
  $('vista').classList.toggle('activo', vistaImpresion);
  pintarTodo();
};
let siguienteAviso = 0;
$('ir-aviso').onclick = () => {
  const avisos = todosLosAvisos();
  if (!avisos.length) return;
  const a = avisos[siguienteAviso++ % avisos.length];
  paginaActiva = a.i;
  pliego = pliegoDe(a.i);
  sel = a.id;
  recorte = null;
  pintarTodo();
};
$('restablecer').onclick = () => {
  if (!confirm('¿Volver a la propuesta inicial de este álbum? Se pierden los cambios (se puede deshacer mientras no cierres la página).')) return;
  cambiar(() => {
    P = copia(D.albumes.find((a) => a.id === P.albumId).inicial);
    sel = null;
    recorte = null;
    pliego = 0;
    paginaActiva = 0;
  });
  pintarSelectorAlbumes();
};

$('exportar').onclick = () => {
  const nombre = 'album-' + P.albumId + '-' + sello() + '.json';
  descargar(nombre, JSON.stringify({ ...P, exportado: new Date().toISOString() }, null, 2));
  // Windows sabe dónde está la carpeta de Descargas (puede estar en otra unidad).
  const ruta = '"$((New-Object -ComObject Shell.Application).NameSpace(\'shell:Downloads\').Self.Path)\\' + nombre + '"';
  $('x-nombre').textContent = nombre;
  $('x-orden').textContent = 'npm run maquetar-album -- --proyecto ' + ruta;
  $('exportado').showModal();
};
$('x-copiar').onclick = () => navigator.clipboard.writeText($('x-orden').textContent).then(() => aviso('Copiada.'), () => {});
$('importar').onclick = () => $('fichero').click();
$('fichero').onchange = async (ev) => {
  const fichero = ev.target.files[0];
  ev.target.value = '';
  if (!fichero) return;
  let p;
  try {
    p = JSON.parse(await fichero.text());
  } catch {
    return aviso('Ese fichero no se puede leer.');
  }
  if (!p || p.tipo !== 'proyecto-album' || !Array.isArray(p.paginas)) return aviso('Ese fichero no es un álbum exportado desde esta página.');
  if (p.origen !== D.origen) return aviso('Ese álbum es de otra carpeta de fotos.');
  if (!D.albumes.some((a) => a.id === p.albumId)) return aviso('Ese álbum ya no está entre las propuestas (vuelve a ejecutar proponer-albumes y album).');
  if (localStorage.getItem(clave(p.albumId)) && !confirm('Se sustituye lo que hay en este navegador para «' + p.titulo + '» por la copia (' + (p.exportado || '') + '). ¿Seguir?')) return;
  delete p.exportado;
  localStorage.setItem(clave(p.albumId), JSON.stringify(p));
  abrir(p.albumId);
  aviso('Álbum recuperado.');
};
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (ev) => ev.target === d && d.close());
for (const b of document.querySelectorAll('[data-cerrar]')) b.onclick = () => b.closest('dialog').close();

window.addEventListener('resize', () => pintarPliego());

// ── Al abrir ─────────────────────────────────────────────────────────────────

if (!D.albumes.length) {
  document.body.innerHTML = '<p style="padding:24px">No hay álbumes propuestos: ejecuta <code>npm run proponer-albumes</code> y después <code>npm run album</code>.</p>';
} else {
  const pedido = decodeURIComponent(location.hash.slice(1));
  abrir(D.albumes.some((a) => a.id === pedido) ? pedido : localStorage.getItem(CLAVE_ULTIMO) || D.albumes[0].id);
}
