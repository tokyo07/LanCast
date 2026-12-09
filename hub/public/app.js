const state = { me: null, videos: [], screens: [] };

function currentIsDark() {
  const explicit = document.documentElement.dataset.theme;
  if (explicit) return explicit === 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}
function updateThemeToggleIcon() {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const dark = currentIsDark();
  btn.classList.toggle('is-dark', dark);
  btn.setAttribute('aria-label', dark ? 'Cambiar a modo día' : 'Cambiar a modo noche');
}
document.getElementById('theme-toggle')?.addEventListener('click', () => {
  const next = currentIsDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('theme', next);
  updateThemeToggleIcon();
});
updateThemeToggleIcon();

async function api(pathname, options = {}) {
  const res = await fetch(pathname, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (res.status === 401) {
    window.location.href = '/login';
    throw new Error('No autenticado');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Error ${res.status}`);
  return body;
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (value === undefined) return;
    if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  });
  children.forEach((child) => node.appendChild(child));
  return node;
}

/**
 * Pide confirmación antes de borrar o quitar algo, con el cuadro propio de
 * admin.html en vez de confirm() del navegador. Además de verse como el resto
 * del panel, evita una trampa real: Firefox ofrece "no volver a preguntar" en
 * los confirm(), y si alguien lo tilda, confirm() devuelve false para siempre
 * y los botones de eliminar dejan de hacer nada sin ningún aviso.
 * Resuelve true solo si se eligió el botón de confirmar; Escape, "Cancelar" o
 * un clic fuera del cuadro cuentan como cancelar.
 */
const confirmDialog = document.getElementById('confirm-dialog');
let confirmacionPendiente = null;

/**
 * La respuesta se entrega en el momento en que se elige (botón, Escape, clic
 * afuera), no en el evento close. close se despacha en una tarea aparte y
 * puede llegar tarde (con la pestaña en segundo plano se lo vio demorar más
 * de un segundo): esperarlo dejaba el borrado colgado hasta entonces, y un
 * close atrasado podía terminar decidiendo por el cuadro siguiente.
 */
function terminarConfirmacion(aceptada) {
  const resolve = confirmacionPendiente;
  confirmacionPendiente = null;
  resolve?.(aceptada);
}

function confirmar({ titulo, mensaje, accion = 'Eliminar' }) {
  if (typeof confirmDialog?.showModal !== 'function') {
    return Promise.resolve(confirm(`${titulo}\n\n${mensaje}`));
  }
  // No debería quedar ninguna pendiente; si quedara, nunca cuenta como "sí".
  terminarConfirmacion(false);
  document.getElementById('confirm-title').textContent = titulo;
  document.getElementById('confirm-message').textContent = mensaje;
  document.getElementById('confirm-ok').textContent = accion;
  confirmDialog.showModal();
  return new Promise((resolve) => { confirmacionPendiente = resolve; });
}

confirmDialog?.querySelector('form').addEventListener('submit', (e) => {
  terminarConfirmacion(e.submitter?.value === 'confirmar');
});
// Escape.
confirmDialog?.addEventListener('cancel', () => terminarConfirmacion(false));
// Red de seguridad para cualquier otra forma de cierre. El chequeo de open
// descarta un close atrasado que llega con el cuadro siguiente ya abierto.
confirmDialog?.addEventListener('close', () => {
  if (!confirmDialog.open) terminarConfirmacion(false);
});

confirmDialog?.addEventListener('click', (e) => {
  // Sin esto, el clic llega al document y cierra el panel de notificaciones
  // que quedó abierto detrás, justo cuando se está confirmando "Borrar todas".
  e.stopPropagation();
  // El <form> ocupa todo el cuadro, así que un clic con el propio <dialog>
  // como destino solo puede venir del fondo oscuro de afuera.
  if (e.target === confirmDialog) {
    terminarConfirmacion(false);
    confirmDialog.close();
  }
});

function fmtSize(bytes) {
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${(bytes / 1024).toFixed(0)} KB`;
}

function timeAgo(isoString) {
  const diffMs = Date.now() - new Date(isoString).getTime();
  const mins = Math.round(diffMs / 60000);
  if (mins < 1) return 'ahora';
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.round(hours / 24);
  return `hace ${days} d`;
}

function renderNotifications(items, unread) {
  const badge = document.getElementById('notif-badge');
  badge.hidden = unread === 0;
  badge.textContent = unread > 9 ? '9+' : String(unread);

  const list = document.getElementById('notif-list');
  list.innerHTML = '';
  if (!items.length) {
    list.appendChild(el('li', { class: 'notif-empty', text: 'Todavía no hay notificaciones.' }));
    return;
  }
  items.forEach((n) => {
    list.appendChild(
      el('li', { class: `notif-item${n.read ? '' : ' is-unread'}` }, [
        el('span', { class: 'notif-msg', text: n.message }),
        el('span', { class: 'notif-time', text: timeAgo(n.created_at) }),
        el('button', {
          class: 'row-del',
          type: 'button',
          title: 'Borrar esta notificación',
          'aria-label': 'Borrar esta notificación',
          text: '×',
          onclick: () => deleteNotification(n.id),
        }),
      ]),
    );
  });
}

async function deleteNotification(id) {
  await api(`/api/admin/notifications/${id}`, { method: 'DELETE' });
  await loadNotifications();
}

document.getElementById('notif-clear')?.addEventListener('click', async () => {
  const ok = await confirmar({
    titulo: '¿Borrar todas las notificaciones?',
    mensaje: 'Se borran todas, leídas y sin leer. No se pueden recuperar.',
    accion: 'Borrar todas',
  });
  if (!ok) return;
  await api('/api/admin/notifications', { method: 'DELETE' });
  await loadNotifications();
});

async function loadNotifications() {
  const { items, unread } = await api('/api/admin/notifications');
  renderNotifications(items, unread);
}

const notifBell = document.getElementById('notif-bell');
const notifPanel = document.getElementById('notif-panel');
notifBell?.addEventListener('click', async (e) => {
  e.stopPropagation();
  const opening = notifPanel.hidden;
  notifPanel.hidden = !opening;
  notifBell.setAttribute('aria-expanded', String(opening));
  if (opening) {
    await api('/api/admin/notifications/read', { method: 'POST' });
    await loadNotifications();
  }
});
notifPanel?.addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', () => {
  if (notifPanel && !notifPanel.hidden) notifPanel.hidden = true;
});
setInterval(() => loadNotifications().catch(() => {}), 30000);

async function loadMe() {
  state.me = await api('/api/me');
  const chip = document.getElementById('who-user');
  chip.innerHTML = '';
  chip.appendChild(el('span', { text: state.me.username }));
  chip.appendChild(el('span', { class: 'role-badge', text: state.me.role }));
  if (state.me.role === 'administrador') {
    document.getElementById('users-card').hidden = false;
    await loadUsers();
  }
}

/** IP de esta computadora en la red, para escribirla en la TV si no encuentra el Hub sola. */
async function loadHubInfo() {
  try {
    const { addresses } = await api('/api/admin/hub-info');
    const box = document.getElementById('hub-ip');
    if (!addresses || addresses.length === 0) return;
    document.getElementById('hub-ip-value').textContent = addresses.join('  ·  ');
    box.hidden = false;
  } catch {
    /* no es crítico: el panel sigue funcionando sin este dato */
  }
}

async function loadVideos() {
  state.videos = await api('/api/admin/videos');
  renderVideos();
}

async function loadScreens() {
  state.screens = await api('/api/admin/screens');
  renderScreens();
}

/**
 * La sección de videos arranca plegada (ver #videos-toggle en admin.html):
 * es la lista más larga del panel y la asignación a pantallas no depende de
 * ella, así que tenerla siempre abierta solo empujaba el resto hacia abajo.
 */
document.getElementById('videos-toggle')?.addEventListener('click', (e) => {
  const boton = e.currentTarget;
  const abierta = boton.getAttribute('aria-expanded') === 'true';
  boton.setAttribute('aria-expanded', String(!abierta));
  document.getElementById('videos-list').hidden = abierta;
});

function renderVideos() {
  const container = document.getElementById('videos-list');
  container.innerHTML = '';
  // Se muestra en la cabecera para saber cuántos hay sin tener que desplegar.
  const contador = document.getElementById('videos-count');
  if (contador) contador.textContent = state.videos.length || '';
  if (!state.videos.length) {
    container.appendChild(el('p', { class: 'empty', text: 'Todavía no se subió ningún video.' }));
    return;
  }
  const list = el('ul', { class: 'entity-list' });
  state.videos.forEach((v) => {
    list.appendChild(
      el('li', {}, [
        el('div', { class: 'entity-main' }, [
          el('strong', { text: v.filename }),
          el('span', { class: 'meta', text: `${fmtSize(v.size_bytes)} · sha256 ${v.sha256.slice(0, 10)}…` }),
        ]),
        el('button', { class: 'danger-btn', onclick: () => deleteVideo(v.id), text: 'Eliminar' }),
      ]),
    );
  });
  container.appendChild(list);
}

/**
 * Qué versión de la app tiene esta pantalla y cuándo se la vio por última
 * vez. Lo reporta la TV al consultar su configuración, así que una pantalla
 * recién creada (o una TV con una versión anterior a que esto existiera) no
 * tiene nada que mostrar todavía.
 */
function describeScreenStatus(screen) {
  return {
    ultimaVez: screen.last_seen_at ? timeAgo(screen.last_seen_at) : 'Nunca',
    version: screen.app_version_name ? `v${screen.app_version_name}` : '—',
    versionDetalle: screen.app_version_name
      ? `Versión ${screen.app_version_name} (código ${screen.app_version_code})`
      : 'La TV todavía no informó su versión',
  };
}

/**
 * Estado del canal de avisos instantáneos según la propia TV (ver
 * SyncStatus.kt). El poll sigue andando aunque el WebSocket se caiga, así que
 * esto es lo único que permite ver por qué una pantalla dejó de recibir los
 * avisos sin ir hasta ella. El contador de intentos es la parte clave: si no
 * sube entre una consulta y la siguiente, el ciclo de reconexión está
 * detenido, no fallando.
 */
function describePush(screen) {
  const ws = screen.ws;
  // Sin datos: pantalla recién creada o TV con una app anterior a este reporte.
  if (!ws) {
    return screen.last_seen_at
      ? { texto: 'Sin datos', clase: 'is-unknown', detalle: 'La TV no informa el estado de su conexión' }
      : { texto: 'Esperando la TV', clase: 'is-unknown', detalle: 'La TV todavía no se conectó a este Hub' };
  }
  if (ws.conectado) {
    return { texto: 'Conectado', clase: 'is-online', detalle: `Recibe los cambios al instante · ${ws.intentos} intento(s) desde que arrancó la app` };
  }
  const partes = [];
  if (ws.intentos != null) partes.push(`${ws.intentos} intento(s)`);
  if (ws.hace_segundos != null) partes.push(`último hace ${ws.hace_segundos}s`);
  return {
    texto: 'Sin conexión',
    clase: 'is-offline',
    detalle: [partes.join(', '), ws.ultimo_error].filter(Boolean).join(' — ') || 'sin detalle',
  };
}

/** Casilla de dato (etiqueta arriba, valor abajo) de la tarjeta de pantalla. */
function infoTile(etiqueta, valor, detalle) {
  return el('div', { class: 'info-tile', title: detalle || undefined }, [
    el('span', { class: 'info-label', text: etiqueta }),
    el('span', { class: 'info-value', text: valor }),
  ]);
}

/**
 * Qué pantallas tienen desplegada su lista de videos. Vive fuera de
 * renderScreens porque esa función se vuelve a ejecutar después de cada
 * acción (asignar, reordenar, quitar): si el estado viviera en el DOM, la
 * lista se cerraría sola en cada clic de las flechas ↑/↓, que es justo
 * cuando uno la necesita abierta.
 */
const pantallasDesplegadas = new Set();

function renderScreens() {
  const container = document.getElementById('screens-list');
  container.innerHTML = '';
  if (!state.screens.length) {
    container.appendChild(el('p', { class: 'empty', text: 'Todavía no hay ninguna pantalla creada.' }));
    return;
  }
  state.screens.forEach((screen) => {
    const box = el('div', { class: 'screen-box' });
    const push = describePush(screen);
    const status = describeScreenStatus(screen);
    const cantidad = screen.video_ids.length;

    // Cabecera: nombre y estado de la conexión, lo primero que se mira. El id
    // técnico no se muestra (repetía el nombre); queda en el title.
    box.appendChild(el('div', { class: 'screen-head' }, [
      el('h3', { class: 'screen-title', title: `Id: ${screen.id}` }, [
        el('span', { class: 'screen-kicker', text: 'Pantalla ' }),
        el('span', { text: screen.name }),
      ]),
      // El detalle va en el title: casi siempre alcanza con el estado, y el
      // motivo del fallo solo interesa cuando algo anda mal.
      el('span', { class: `conn-pill ${push.clase}`, title: push.detalle }, [
        el('span', { class: 'conn-dot' }),
        el('span', { text: push.texto }),
      ]),
    ]));

    box.appendChild(el('div', { class: 'info-grid' }, [
      infoTile('Videos', cantidad === 1 ? '1 asignado' : `${cantidad} asignados`),
      infoTile('Última conexión', status.ultimaVez),
      infoTile('App de la TV', status.version, status.versionDetalle),
    ]));

    const desplegada = pantallasDesplegadas.has(screen.id);
    const chevron = el('span', { class: 'toggle-chevron-txt', text: desplegada ? '▾' : '▸' });
    const toggle = el('button', {
      class: 'link-btn videos-toggle',
      type: 'button',
      'aria-expanded': String(desplegada),
      onclick: () => {
        if (pantallasDesplegadas.has(screen.id)) pantallasDesplegadas.delete(screen.id);
        else pantallasDesplegadas.add(screen.id);
        renderScreens();
      },
    }, [chevron, el('span', { text: desplegada ? 'Ocultar el orden de los videos' : 'Ver y ordenar los videos' })]);
    // La cantidad ya está en la casilla «Videos»: sin videos no hay nada que desplegar.
    if (cantidad > 0) box.appendChild(toggle);

    // Plegada, la lista directamente no se dibuja. Marcarla con [hidden] no
    // alcanzaría: .entity-list fija display:flex, y una regla de autor con
    // display le gana al [hidden] del navegador, así que se seguiría viendo.
    const assigned = el('ul', { class: 'entity-list compact' });
    screen.video_ids.forEach((id, index) => {
      const video = state.videos.find((v) => v.id === id);
      const controls = el('div', { class: 'reorder-controls' }, [
        el('button', {
          class: 'link-btn',
          text: '↑',
          disabled: index === 0 ? 'disabled' : undefined,
          onclick: () => moveVideoInScreen(screen.id, index, index - 1),
        }),
        el('button', {
          class: 'link-btn',
          text: '↓',
          disabled: index === screen.video_ids.length - 1 ? 'disabled' : undefined,
          onclick: () => moveVideoInScreen(screen.id, index, index + 1),
        }),
        el('button', { class: 'link-btn', onclick: () => unassignVideo(screen.id, id), text: 'Quitar' }),
      ]);
      assigned.appendChild(
        el('li', {}, [el('span', { text: video ? video.filename : id }), controls]),
      );
    });
    if (desplegada) box.appendChild(assigned);

    const unassigned = state.videos.filter((v) => !screen.video_ids.includes(v.id));
    if (unassigned.length) {
      const select = el('select');
      unassigned.forEach((v) => select.appendChild(el('option', { value: v.id, text: v.filename })));
      box.appendChild(
        el('div', { class: 'assign-row' }, [
          select,
          el('button', { text: 'Asignar', onclick: () => assignVideo(screen.id, select.value) }),
        ]),
      );
    }

    // Acciones poco frecuentes, al pie y separadas: no compiten con el estado.
    box.appendChild(el('div', { class: 'screen-actions' }, [
      el('button', { class: 'link-btn', onclick: () => pairExistingScreen(screen.id), text: 'Vincular TV' }),
      el('button', { class: 'danger-btn', onclick: () => deleteScreen(screen.id), text: 'Eliminar pantalla' }),
    ]));

    container.appendChild(box);
  });
}

async function assignVideo(screenId, videoId) {
  const screen = state.screens.find((s) => s.id === screenId);
  // Si estaba plegada, se abre: asignar un video sin ver dónde quedó en el
  // orden se siente como que no pasó nada.
  pantallasDesplegadas.add(screenId);
  const video_ids = [...screen.video_ids, videoId];
  await api(`/api/admin/screens/${screenId}/videos`, { method: 'PUT', body: JSON.stringify({ video_ids }) });
  await loadScreens();
}

async function unassignVideo(screenId, videoId) {
  const screen = state.screens.find((s) => s.id === screenId);
  const video = state.videos.find((v) => v.id === videoId);
  const ok = await confirmar({
    titulo: `¿Quitar "${video ? video.filename : videoId}" de ${screen.name}?`,
    mensaje: 'La TV deja de reproducirlo en cuanto sincronice. El video no se borra: podés volver a asignarlo cuando quieras.',
    accion: 'Quitar',
  });
  if (!ok) return;
  const video_ids = screen.video_ids.filter((id) => id !== videoId);
  await api(`/api/admin/screens/${screenId}/videos`, { method: 'PUT', body: JSON.stringify({ video_ids }) });
  await loadScreens();
}

async function moveVideoInScreen(screenId, fromIndex, toIndex) {
  const screen = state.screens.find((s) => s.id === screenId);
  if (toIndex < 0 || toIndex >= screen.video_ids.length) return;
  const video_ids = [...screen.video_ids];
  const [moved] = video_ids.splice(fromIndex, 1);
  video_ids.splice(toIndex, 0, moved);
  await api(`/api/admin/screens/${screenId}/videos`, { method: 'PUT', body: JSON.stringify({ video_ids }) });
  await loadScreens();
}

/**
 * Vincula una TV nueva (o reseteada) a una pantalla que ya existe: la TV
 * muestra un código de 6 números y acá se escribe. Ver hub/src/store/pairing.js.
 */
async function pairExistingScreen(screenId) {
  const screen = state.screens.find((s) => s.id === screenId);
  const code = window.prompt(`Escribe el código de 6 números que muestra la TV para vincularla a "${screen ? screen.name : screenId}":`);
  if (code === null) return;
  try {
    await api(`/api/admin/screens/${encodeURIComponent(screenId)}/pair`, {
      method: 'POST',
      body: JSON.stringify({ pair_code: code.trim() }),
    });
    alert('Listo: la TV se va a configurar sola en unos segundos.');
  } catch (err) {
    alert(err.message);
  }
}

async function deleteScreen(screenId) {
  const screen = state.screens.find((s) => s.id === screenId);
  const ok = await confirmar({
    titulo: `¿Eliminar la pantalla ${screen ? screen.name : screenId}?`,
    mensaje: 'La TV va a dejar de recibir configuración. Los videos no se borran: siguen disponibles para las demás pantallas.',
    accion: 'Eliminar pantalla',
  });
  if (!ok) return;
  await api(`/api/admin/screens/${screenId}`, { method: 'DELETE' });
  await loadScreens();
}

async function deleteVideo(videoId) {
  const video = state.videos.find((v) => v.id === videoId);
  // Cuántas pantallas lo están usando: no es lo mismo borrar un video que no
  // está en ningún lado que uno que desaparece de golpe de varias TVs.
  const enUso = state.screens.filter((s) => s.video_ids.includes(videoId)).length;
  const alcance = enUso === 0
    ? 'No está asignado a ninguna pantalla.'
    : `Se saca de ${enUso === 1 ? 'la pantalla que lo tiene' : `las ${enUso} pantallas que lo tienen`} asignado.`;
  const ok = await confirmar({
    titulo: `¿Eliminar "${video ? video.filename : videoId}"?`,
    mensaje: `Se borra el archivo del Hub. ${alcance} No se puede deshacer.`,
  });
  if (!ok) return;
  await api(`/api/admin/videos/${videoId}`, { method: 'DELETE' });
  await Promise.all([loadVideos(), loadScreens()]);
  await loadNotifications();
}

async function loadUsers() {
  const users = await api('/api/admin/users');
  const container = document.getElementById('users-list');
  container.innerHTML = '';
  const list = el('ul', { class: 'entity-list' });
  users.forEach((u) => {
    const item = el('li', {}, [
      el('div', { class: 'entity-main' }, [el('strong', { text: u.username }), el('span', { class: 'meta', text: u.role })]),
    ]);
    if (u.username !== state.me.username) {
      item.appendChild(el('button', { class: 'danger-btn', onclick: () => deleteUser(u.username), text: 'Eliminar' }));
    }
    list.appendChild(item);
  });
  container.appendChild(list);
}

async function deleteUser(username) {
  const ok = await confirmar({
    titulo: `¿Eliminar al usuario ${username}?`,
    mensaje: 'Ya no va a poder iniciar sesión en el panel.',
  });
  if (!ok) return;
  await api(`/api/admin/users/${username}`, { method: 'DELETE' });
  await loadUsers();
}

function fmtDateTime(isoString) {
  return new Date(isoString).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
}

function renderConnectionHistory(items) {
  const container = document.getElementById('connection-history-list');
  container.innerHTML = '';
  const contador = document.getElementById('history-count');
  if (contador) contador.textContent = items.length || '';
  if (!items.length) {
    container.appendChild(el('p', { class: 'empty', text: 'Todavía no hay actividad de conexión registrada.' }));
    return;
  }
  const list = el('ul', { class: 'entity-list' });
  items.forEach((entry) => {
    const isOnline = entry.event === 'online';
    list.appendChild(
      el('li', {}, [
        el('div', { class: 'entity-main' }, [
          el('strong', { text: entry.screen_name }),
          el('span', {
            class: 'meta',
            text: entry.ip ? `${fmtDateTime(entry.at)} · ${entry.ip}` : fmtDateTime(entry.at),
          }),
        ]),
        el('span', {
          class: `status-badge ${isOnline ? 'is-online' : 'is-offline'}`,
          text: isOnline ? 'En línea' : 'Sin conexión',
        }),
        el('button', {
          class: 'row-del',
          type: 'button',
          title: 'Borrar este registro',
          'aria-label': 'Borrar este registro',
          text: '×',
          onclick: () => deleteHistoryEntry(entry.id),
        }),
      ]),
    );
  });
  container.appendChild(list);
}

async function deleteHistoryEntry(id) {
  await api(`/api/admin/connection-history/${id}`, { method: 'DELETE' });
  await loadConnectionHistory();
}

document.getElementById('history-clear')?.addEventListener('click', async () => {
  // Con confirmación, a diferencia del borrado de a uno: esto es lo que
  // permite contestar "¿esta TV se cayó en algún momento?", y no se recupera.
  const ok = await confirmar({
    titulo: '¿Borrar todo el historial de conexión?',
    mensaje: 'Se pierde el registro de caídas de todas las pantallas. No se puede recuperar.',
    accion: 'Borrar historial',
  });
  if (!ok) return;
  await api('/api/admin/connection-history', { method: 'DELETE' });
  await loadConnectionHistory();
});

document.getElementById('history-toggle')?.addEventListener('click', (e) => {
  const boton = e.currentTarget;
  const abierta = boton.getAttribute('aria-expanded') === 'true';
  boton.setAttribute('aria-expanded', String(!abierta));
  document.getElementById('connection-history-body').hidden = abierta;
});

async function loadConnectionHistory() {
  const { items } = await api('/api/admin/connection-history');
  renderConnectionHistory(items);
}

const videoInput = document.getElementById('video-input');
const videoFilenameEl = document.getElementById('video-filename');
const DEFAULT_FILENAME_LABEL = 'Sin archivo seleccionado';
videoInput?.addEventListener('change', () => {
  const chosen = videoInput.files[0]?.name;
  videoFilenameEl.textContent = chosen || DEFAULT_FILENAME_LABEL;
  videoFilenameEl.title = chosen || '';
});

document.getElementById('upload-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const file = form.video.files[0];
  if (!file) return;
  const submitBtn = form.querySelector('button[type="submit"]');
  const formData = new FormData();
  formData.append('video', file);
  const progress = document.getElementById('upload-progress');
  const item = el('li', { text: `Subiendo ${file.name}…` });
  progress.appendChild(item);
  submitBtn.disabled = true;
  try {
    const res = await fetch('/api/admin/videos', { method: 'POST', body: formData });
    if (res.status === 401) {
      window.location.href = '/login';
      return;
    }
    const body = await res.json();
    if (!res.ok) throw new Error(body.error || 'Error al subir');
    item.textContent = `${file.name} — listo`;
    form.reset();
    videoFilenameEl.textContent = DEFAULT_FILENAME_LABEL;
    videoFilenameEl.title = '';
    await loadVideos();
    renderScreens();
    await loadNotifications();
  } catch (err) {
    item.textContent = `${file.name} — error: ${err.message}`;
  } finally {
    submitBtn.disabled = false;
  }
});

document.getElementById('new-screen-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  try {
    const created = await api('/api/admin/screens', {
      method: 'POST',
      body: JSON.stringify({ name: form.name.value, pair_code: form.pair_code.value.trim() }),
    });
    form.reset();
    await loadScreens();
    if (created.paired) {
      alert(`Listo: "${created.name}" quedó vinculada. Ahora asígnale videos y la TV los va a descargar sola.`);
    }
  } catch (err) {
    alert(err.message);
  }
});

const newUserForm = document.getElementById('new-user-form');
if (newUserForm) {
  newUserForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    try {
      await api('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({ username: form.username.value, password: form.password.value, role: form.role.value }),
      });
      form.reset();
      await loadUsers();
    } catch (err) {
      alert(err.message);
    }
  });
}

document.getElementById('logout-btn').addEventListener('click', async () => {
  await fetch('/logout', { method: 'POST' });
  window.location.href = '/login';
});

(async function init() {
  await loadMe();
  loadHubInfo();
  await loadVideos();
  await loadScreens();
  await loadNotifications();
  await loadConnectionHistory();
})();
