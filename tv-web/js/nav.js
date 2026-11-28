/*
 * Navegación con el control remoto (D-pad): las flechas mueven el foco al
 * elemento `.focusable` más cercano en esa dirección dentro de la pantalla
 * visible, y OK lo "pulsa". No se usa el foco del navegador (en algunas TVs
 * no se ve o salta a la barra del sistema): se marca con la clase `focused`.
 */
var Nav = (function () {
  'use strict';

  var current = null;

  function visibleFocusables(root) {
    var all = root.querySelectorAll('.focusable');
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.offsetParent !== null && !el.disabled) out.push(el);
    }
    return out;
  }

  function focus(el) {
    if (current) current.classList.remove('focused');
    current = el || null;
    if (current) current.classList.add('focused');
  }

  /** Pone el foco en el botón marcado con data-default (o el primero). */
  function focusDefault(root) {
    var items = visibleFocusables(root);
    var def = root.querySelector('.focusable[data-default]');
    focus(def && def.offsetParent !== null ? def : items[0]);
  }

  function center(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

  /** Mueve el foco en la dirección dada: 'left' | 'right' | 'up' | 'down'. */
  function move(root, dir) {
    var items = visibleFocusables(root);
    if (!current || items.indexOf(current) < 0) { focusDefault(root); return; }
    var from = center(current.getBoundingClientRect());
    var best = null;
    var bestScore = Infinity;
    for (var i = 0; i < items.length; i++) {
      var el = items[i];
      if (el === current) continue;
      var c = center(el.getBoundingClientRect());
      var dx = c.x - from.x;
      var dy = c.y - from.y;
      var main, cross;
      if (dir === 'left') { main = -dx; cross = dy; }
      else if (dir === 'right') { main = dx; cross = dy; }
      else if (dir === 'up') { main = -dy; cross = dx; }
      else { main = dy; cross = dx; }
      if (main <= 1) continue;
      // Preferir lo que está en línea recta: el desvío lateral pesa más.
      var score = main + Math.abs(cross) * 2.5;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) focus(best);
  }

  function activate() {
    if (current) current.click();
  }

  return {
    focus: focus,
    focusDefault: focusDefault,
    move: move,
    activate: activate,
    current: function () { return current; }
  };
})();
