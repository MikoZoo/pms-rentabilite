/* PMS Rentabilité - import en un geste : lien privé (#pms=...) ou bouton "Coller mes chiffres". Aucune donnée privée dans ce fichier. */
(function () {
  'use strict';
  function $(id) { return document.getElementById(id); }
  function bouton(racine, texte) {
    var l = racine.querySelectorAll('button');
    for (var i = 0; i < l.length; i++) if (l[i].textContent === texte) return l[i];
    return null;
  }
  function importerCode(code) {
    var rb = $('btn-reglages'), tab = $('tab-reglages');
    if (!rb || !tab) return;
    rb.click();
    var ta = tab.querySelector('textarea');
    if (!ta) return;
    ta.value = code;
    var lire = bouton(tab, 'Lire le code collé');
    if (lire) lire.click();
    setTimeout(function () { var rem = bouton(tab, 'Remplacer mes données'); if (rem) rem.click(); }, 800);
  }
  function decoder(s) {
    if (s.indexOf('b64:') !== 0) return s;
    try { return decodeURIComponent(escape(atob(s.slice(4).replace(/-/g, '+').replace(/_/g, '/')))); } catch (e) { return ''; }
  }
  function demarrer() {
    var m = /^#pms=(.+)$/.exec(location.hash || '');
    if (m) {
      var code = decoder(decodeURIComponent(m[1]));
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
      if (code) setTimeout(function () { importerCode(code); }, 300);
    }
    var ban = document.querySelector('.banniere');
    if (ban) {
      var b = document.createElement('button');
      b.className = 'btn petit'; b.textContent = 'Coller mes chiffres';
      b.addEventListener('click', function () {
        if (!navigator.clipboard || !navigator.clipboard.readText) { alert('Copiez le bloc de chiffres, puis collez-le dans Réglages > Importer.'); return; }
        navigator.clipboard.readText().then(importerCode).catch(function () { alert('Autorisez le collage, ou utilisez Réglages > Importer.'); });
      });
      var barre = ban.querySelector('.barre');
      (barre || ban).appendChild(b);
    }
  }
  window.addEventListener('DOMContentLoaded', demarrer);
})();
