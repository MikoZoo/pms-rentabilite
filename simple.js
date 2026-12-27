/* PMS Rentabilité - onglet "Calculs" : des choix simples à la place des formules (aucune donnée privée). */
(function () {
  'use strict';
  var QUESTIONS = [
    { id: 'com_ecole', titre: "Commission de l'école",
      aide: "L'école reçoit un pourcentage de vos ventes. Sur quel montant est-il calculé ?",
      options: [
        { texte: "Sur le prix hors taxe (HT) : ce qu'il reste après la TVA", formule: 'ca_ht * commission / 100' },
        { texte: 'Sur le prix TTC : ce que paient les parents', formule: 'ca_ttc * commission / 100' }] },
    { id: 'com_web', titre: 'Commission des ventes en ligne',
      aide: "Si une partie des ventes passe par le site en ligne, la plateforme garde un pourcentage. Sur quel montant ?",
      options: [
        { texte: 'Sur le prix hors taxe (HT)', formule: 'web * ca_ht * commission_web / 100' },
        { texte: 'Sur le prix TTC', formule: 'web * ca_ttc * commission_web / 100' }] },
    { id: 'cout_matiere', titre: 'Pochettes fabriquées mais invendues',
      aide: "Vous fabriquez parfois plus de pochettes que vous n'en vendez. Faut-il compter leur coût ?",
      options: [
        { texte: 'Oui, je paie toutes les pochettes fabriquées, vendues ou non', formule: 'fabriquees * cout_pochette' },
        { texte: 'Non, je ne compte que les pochettes vendues', formule: 'vendues * cout_pochette' }] },
    { id: 'cout_personnel', titre: 'Photographe extérieur',
      aide: "Quand vous cochez « photographe extérieur » dans la simulation, que devient votre propre temps de travail ?",
      options: [
        { texte: 'Son forfait remplace tout mon temps de travail', formule: 'si(photographe, forfait_photographe, h_total * taux_horaire)' },
        { texte: "Son forfait s'ajoute à mon temps de travail", formule: 'h_total * taux_horaire + photographe * forfait_photographe' }] },
    { id: 'h_trait', titre: 'Temps de traitement des photos (retouches, tri)',
      aide: 'Ce temps est estimé à partir du temps de prise de vue (le coefficient se règle dans Tarifs).',
      options: [
        { texte: 'Je compte ce temps', formule: 'h_photo * coef_traitement' },
        { texte: 'Je ne compte pas ce temps', formule: '0' }] },
    { id: 'h_poch', titre: 'Temps de mise en pochettes',
      aide: "Temps passé à préparer les pochettes élève par élève (réglé dans Tarifs).",
      options: [
        { texte: 'Je compte ce temps', formule: 'eleves * sec_pochette / 3600' },
        { texte: 'Je ne compte pas ce temps', formule: '0' }] },
    { id: 'cout_deplacement', titre: 'Frais de déplacement',
      aide: 'Distance aller-retour multipliée par le coût au kilomètre.',
      options: [
        { texte: 'Je compte les frais de déplacement', formule: 'distance * prix_km' },
        { texte: 'Je ne les compte pas', formule: '0' }] }
  ];

  function $(id) { return document.getElementById(id); }
  function h(tag, props, kids) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'checked') e.checked = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c == null) return; e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function norm(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function bouton(carte, texte) {
    var l = carte.querySelectorAll('button');
    for (var i = 0; i < l.length; i++) if (l[i].textContent === texte) return l[i];
    return null;
  }

  function formVide() {
    var l = $('tab-sim').querySelectorAll('label');
    for (var i = 0; i < l.length; i++) {
      var sp = l[i].children[0];
      if (sp && sp.textContent === "Nombre d'élèves") { var inp = l[i].querySelectorAll('input')[0]; return !inp || inp.value === '' || inp.value === '0'; }
    }
    return false;
  }

  var occupe = false;
  function carteQuestion(q) {
    var ta = $('f_' + q.id);
    if (!ta) return null;
    var carte = ta.parentNode, actuelle = norm(ta.value), idx = -1;
    q.options.forEach(function (o, i) { if (norm(o.formule) === actuelle) idx = i; });
    var zone = h('div', { class: 'apercu' });
    var radios = [], nom = 'q_' + q.id;
    var bloc = h('div', { class: 'carte' }, [h('h3', { text: q.titre }), h('p', { class: 'petit', text: q.aide })]);
    q.options.forEach(function (o, i) {
      var r = h('input', { type: 'radio', name: nom });
      r.checked = (i === idx); radios.push(r);
      r.addEventListener('change', function () {
        if (i === idx) { zone.textContent = ''; return; }
        ta.value = o.formule;
        var t = bouton(carte, 'Tester'); if (t) t.click();
        var res = ta.nextSibling ? ta.nextSibling.textContent : '';
        var m = /Bénéfice HT : (.*)$/.exec(res);
        zone.textContent = '';
        zone.appendChild(h('p', { class: res.indexOf('⚠') >= 0 ? 'test erreur' : 'test', text: m ? 'Avec ce choix, sur la simulation en cours, votre bénéfice HT passe de ' + m[1].replace(' → ', ' à ') + '.' : res }));
        zone.appendChild(h('div', { class: 'barre' }, [
          h('button', { class: 'btn petit', text: 'Valider ce choix', onclick: function () {
            var motif = document.querySelector('#tab-formules input.texte');
            if (motif) motif.value = q.titre + ' : ' + o.texte;
            var a = bouton(carte, 'Appliquer'); if (a) a.click(); } }),
          h('button', { class: 'btn gris petit', text: 'Annuler', onclick: function () {
            ta.value = actuelle; zone.textContent = ''; radios.forEach(function (x, k) { x.checked = (k === idx); }); } })]));
      });
      bloc.appendChild(h('label', { class: 'case' }, [r, h('span', { text: o.texte })]));
    });
    if (idx < 0) bloc.appendChild(h('p', { class: 'petit', text: 'Ce calcul a été personnalisé en mode expert (plus bas). Choisir une option ci-dessus le remplace.' }));
    bloc.appendChild(zone);
    return bloc;
  }

  function construire() {
    var tab = $('tab-formules');
    if (!tab || !tab.firstChild || occupe) return;
    if (tab.firstChild.className && String(tab.firstChild.className).indexOf('simple-calc') >= 0) return;
    occupe = true;
    var expert = h('details', { class: 'carte expert' }, [h('summary', { text: 'Mode expert : modifier les formules mathématiques (technique)' })]);
    while (tab.firstChild) expert.appendChild(tab.firstChild);
    var haut = h('div', { class: 'simple-calc' }, [
      h('div', { class: 'carte' }, [
        h('h3', { text: 'Comment calculer ? Choisissez, sans écrire de formule' }),
        h('p', { text: 'Chaque question ci-dessous règle un point du calcul. Quand vous choisissez une réponse, l’application vous montre l’effet sur votre simulation avant de valider. Vous pouvez revenir en arrière à tout moment : tout est gardé dans l’historique, en bas de page.' }),
        h('p', { class: 'petit', text: 'Les chiffres (prix, pourcentages, coûts, temps) se modifient dans l’onglet Tarifs, pas ici.' })])]);
    QUESTIONS.forEach(function (q) { var c = carteQuestion(q); if (c) haut.appendChild(c); });
    tab.appendChild(haut); tab.appendChild(expert);
    occupe = false;
  }

  function demarrer() {
    var style = document.createElement('style');
    style.textContent = '.expert summary{cursor:pointer;font-weight:600}.apercu .test{font-size:15px}.simple-calc .case span{flex:1}';
    document.head.appendChild(style);
    var b = $('btn-formules'); if (b) b.textContent = 'Calculs';
    var tab = $('tab-formules');
    if (tab && typeof MutationObserver !== 'undefined') new MutationObserver(function () { construire(); }).observe(tab, { childList: true });
    var ban = document.querySelector('.banniere');
    if (ban) ban.appendChild(h('div', { class: 'barre' }, [h('button', { class: 'btn petit', text: 'Importer mes chiffres', onclick: function () { var r = $('btn-reglages'); if (r) r.click(); } })]));
    var reg = $('tab-reglages');
    if (reg) reg.addEventListener('click', function (ev) {
      var t = ev.target;
      if (!t || String(t.tagName || t.tag).toLowerCase() !== 'button' || t.textContent !== 'Remplacer mes données') return;
      setTimeout(function () { if (formVide()) { var nb = bouton($('tab-sim'), 'Nouvelle école'); if (nb) nb.click(); } }, 0);
    });
    construire();
  }
  window.addEventListener('DOMContentLoaded', demarrer);
})();
