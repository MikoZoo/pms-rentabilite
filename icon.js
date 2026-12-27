/* PMS Rentabilité - fabrique l'icône iPhone (PNG 180x180) à partir de icon.svg. Aucune donnée privée. */
(function () {
  'use strict';
  function faire() {
    var img = new Image();
    img.onload = function () {
      try {
        var c = document.createElement('canvas');
        c.width = 180; c.height = 180;
        c.getContext('2d').drawImage(img, 0, 0, 180, 180);
        var url = c.toDataURL('image/png');
        var l = document.querySelector('link[rel="apple-touch-icon"]');
        if (!l) { l = document.createElement('link'); l.setAttribute('rel', 'apple-touch-icon'); document.head.appendChild(l); }
        l.setAttribute('sizes', '180x180');
        l.setAttribute('href', url);
      } catch (e) { /* l'icône reste celle du fichier */ }
    };
    img.src = 'icon.svg';
  }
  window.addEventListener('DOMContentLoaded', faire);
})();
