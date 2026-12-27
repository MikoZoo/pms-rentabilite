/* PMS Rentabilité - interface. Aucune donnée privée dans ce fichier : tout est stocké sur l'appareil. */
(function () {
  'use strict';
  var P = window.PMS;
  var CLE = 'pms_rentabilite_v1';

  /* ---------- Outils DOM ---------- */
  function $(id) { return document.getElementById(id); }
  function h(tag, props, kids) {
    var e = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'value') e.value = v;
      else if (k === 'checked') e.checked = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    });
    (kids || []).forEach(function (c) { if (c == null) return; e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function vider(e) { while (e.firstChild) e.removeChild(e.firstChild); }
  function toast(msg, erreur) {
    var t = $('toast'); t.textContent = msg; t.className = 'toast visible' + (erreur ? ' erreur' : '');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.className = 'toast'; }, 3200);
  }
  function aujourdhui() { return new Date().toISOString().slice(0, 10); }
  function frDate(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : (iso || ''); }
  function nombreTexte(v) { var n = Number(v); return (isFinite(n) && String(v) !== '') ? String(n).replace('.', ',') : String(v == null ? '' : v); }
  function debounce(f, ms) { var t; return function () { var a = arguments; clearTimeout(t); t = setTimeout(function () { f.apply(null, a); }, ms); }; }

  /* ---------- Données ---------- */
  var NOM_JEU_DEFAUT = 'Exemple (à remplacer)';
  function defaut() {
    var jeux = {}; jeux[NOM_JEU_DEFAUT] = P.jeuNeutre();
    return {
      version: 1, jeuActif: NOM_JEU_DEFAUT, jeux: jeux, formulesPerso: {}, historiqueFormules: [], ecoles: [], notes: [],
      saisie: null, saisieDefaut: null,
      ia: { mode: 'aucune', gemini: { cle: '', modele: 'gemini-3.8-flash' }, ollama: { url: 'http://localhost:11434', modele: '' },
            openai: { url: '', cle: '', modele: '' }, webllm: { modele: '' } },
      dernierExport: null
    };
  }
  function normaliserDonnees(d) {
    var base = defaut();
    if (!d || typeof d !== 'object') return base;
    Object.keys(base).forEach(function (k) { if (d[k] === undefined || d[k] === null) d[k] = base[k]; });
    Object.keys(base.ia).forEach(function (k) { if (d.ia[k] === undefined) d.ia[k] = base.ia[k]; });
    if (!d.jeux || !Object.keys(d.jeux).length) { d.jeux = base.jeux; d.jeuActif = NOM_JEU_DEFAUT; }
    if (!d.jeux[d.jeuActif]) d.jeuActif = Object.keys(d.jeux)[0];
    Object.keys(d.jeux).forEach(function (n) {
      var j = d.jeux[n], neutre = P.jeuNeutre();
      ['generaux', 'temps', 'matiere'].forEach(function (s) { j[s] = Object.assign({}, neutre[s], j[s] || {}); });
      if (!j.formules || !j.formules.length) j.formules = neutre.formules;
    });
    return d;
  }
  var data;
  function charger() {
    try { var t = localStorage.getItem(CLE); if (t) return normaliserDonnees(JSON.parse(t)); } catch (e) { /* données illisibles */ }
    return defaut();
  }
  function sauverMaintenant() {
    try { data.saisie = saisieBrute(); localStorage.setItem(CLE, JSON.stringify(data)); }
    catch (e) { toast("Impossible d'enregistrer sur cet appareil (stockage plein ou bloqué).", true); }
  }
  var sauver = debounce(sauverMaintenant, 400);
  function jeu() { return data.jeux[data.jeuActif]; }

  /* ---------- Saisie de la simulation ---------- */
  var SECTIONS = [
    { titre: '1. École', champs: [
      { cle: 'nom', libelle: "Nom de l'école", texte: true },
      { cle: 'eleves', libelle: "Nombre d'élèves" },
      { cle: 'classes', libelle: 'Nombre de classes' },
      { cle: 'distance', libelle: 'Distance aller-retour', unite: 'km' },
      { cle: 'commission', libelle: "Commission versée à l'école", unite: '%' }] },
    { titre: '2. Ventes', formule: true, champs: [
      { cle: 'prix_ttc', libelle: 'Prix de la pochette TTC', unite: '€' },
      { cle: 'fabriquees', libelle: 'Pochettes fabriquées' },
      { cle: 'vendues', libelle: 'Pochettes vendues' },
      { cle: 'recommandes', libelle: 'Recommandes TTC', unite: '€' }],
      cases: [{ cle: 'web', libelle: 'Une partie des ventes se fait en ligne' }] },
    { titre: '3. Contenu de la pochette', champs: [{ cle: 'planches', libelle: 'Nombre de photos (planches)' }],
      cases: [{ cle: 'anti_scan', libelle: 'Pochette anti-scan' }, { cle: 'perso', libelle: 'Pochette personnalisée (au lieu de cartonnée)' },
              { cle: 'portecle', libelle: 'Porte-clé inclus' }] },
    { titre: '4. Temps et déplacement', champs: [{ cle: 'heures_manuelles', libelle: 'Heures de prise de vue (vide = auto)', unite: 'h' }],
      cases: [{ cle: 'trajet', libelle: 'Compter le temps de trajet' }, { cle: 'photographe', libelle: 'Photographe extérieur (forfait, remplace le personnel)' },
              { cle: 'livraison', libelle: 'Ajouter le forfait de livraison' }] }
  ];
  var CASES_DEFAUT = { web: false, anti_scan: true, perso: false, portecle: false, trajet: true, photographe: false, livraison: false };
  var SAISIE_DEFAUT = { nom: '', eleves: '0', classes: '0', distance: '0', commission: '0', fabriquees: '0', vendues: '0', recommandes: '0', heures_manuelles: '' };
  var champs = {}, cases = {}, selFormule = null, libelles = {};
  var res = null, entrees = null;

  function saisieBrute() {
    var c = {}, k;
    for (k in champs) c[k] = champs[k].value;
    var b = {}; for (k in cases) b[k] = cases[k].checked;
    return { champs: c, cases: b, formule: selFormule ? selFormule.value : '' };
  }
  function appliquerSaisie(s) {
    if (!s) return;
    Object.keys(s.champs || {}).forEach(function (k) { if (champs[k]) champs[k].value = s.champs[k]; });
    Object.keys(s.cases || {}).forEach(function (k) { if (cases[k]) cases[k].checked = !!s.cases[k]; });
    majMenuFormules();
    if (s.formule && jeu().formules.some(function (f) { return f.nom === s.formule; })) selFormule.value = s.formule;
    recalcul();
  }
  function lireEntrees() {
    var e = {};
    ['eleves', 'classes', 'distance', 'commission', 'prix_ttc', 'fabriquees', 'vendues', 'recommandes', 'planches', 'heures_manuelles']
      .forEach(function (k) { e[k] = P.lireNombre(champs[k].value, libelles[k]); });
    Object.keys(cases).forEach(function (k) { e[k] = cases[k].checked; });
    return e;
  }
  function formuleCourante() {
    var nom = selFormule && selFormule.value;
    return jeu().formules.filter(function (f) { return f.nom === nom; })[0] || jeu().formules[0];
  }
  function majMenuFormules() {
    var cur = selFormule.value;
    vider(selFormule);
    jeu().formules.forEach(function (f) { selFormule.appendChild(h('option', { value: f.nom, text: f.nom })); });
    if (jeu().formules.some(function (f) { return f.nom === cur; })) selFormule.value = cur;
  }
  function choisirFormule() {
    var f = formuleCourante();
    champs.prix_ttc.value = nombreTexte(f.prix_ttc); champs.planches.value = nombreTexte(f.planches);
    recalcul();
  }
  function nouvelleEcole() {
    var d = Object.assign({}, SAISIE_DEFAUT, data.saisieDefaut || {});
    Object.keys(d).forEach(function (k) { if (champs[k]) champs[k].value = String(d[k]); });
    Object.keys(CASES_DEFAUT).forEach(function (k) { cases[k].checked = CASES_DEFAUT[k]; });
    var f = formuleCourante(); champs.prix_ttc.value = nombreTexte(f.prix_ttc); champs.planches.value = nombreTexte(f.planches);
    recalcul();
  }

  /* ---------- Résultats ---------- */
  var ui = {};
  var detailCells = {};
  function recalcul() {
    var r;
    try { entrees = lireEntrees(); r = P.calculer(entrees, jeu(), data.formulesPerso); }
    catch (err) {
      ui.statut.textContent = err.etape ? ('Erreur dans le calcul « ' + err.etape.libelle + ' » : ' + err.message + ' — corrigez-le dans l’onglet Formules.') : ('⚠ ' + err.message);
      ui.statut.className = 'statut erreur'; return;
    }
    res = r; ui.statut.textContent = ''; ui.statut.className = 'statut';
    var ok = r.benefice >= 0, cl = ok ? 'bon' : 'mauvais';
    ui.kpiCa.textContent = P.eur(r.ca_ttc, 0);
    ui.kpiCom.textContent = P.eur(r.com_ecole + r.com_web, 0);
    ui.kpiCout.textContent = P.eur(r.cout_total, 0);
    ui.kpiMarge.textContent = P.pct(r.marge); ui.kpiMarge.className = 'kpi-val ' + cl;
    ui.benefice.textContent = P.eur(r.benefice, 0); ui.benefice.className = 'benefice ' + cl;
    ui.fixe.textContent = 'Bénéfice HT  ' + P.eur(r.benefice, 0) + '  ·  ' + P.eur(r.benef_eleve) + ' / élève'; ui.fixe.className = 'barre-fixe ' + cl + (ui.fixeVisible ? ' visible' : '');
    ui.sous.textContent = P.eur(r.benef_eleve) + ' par élève  |  ' + P.eur(r.benef_vendue) + ' par pochette vendue';
    ui.seuil.textContent = r.seuil < 0 ? 'Seuil de rentabilité : impossible à atteindre avec ces prix'
      : 'Seuil de rentabilité : ' + P.formater('seuil', r.seuil) + ' vendues (' + P.pct(r.seuil_pct) + ' des élèves)';
    ui.alertes.textContent = r.alertes.map(function (a) { return '⚠ ' + a; }).join('  ');
    P.ETAPES.forEach(function (et) {
      var c = detailCells[et.id]; if (!c) return;
      c.textContent = P.formater(et.fmt, r[et.id]);
      if (et.id === 'benefice') c.className = 'val ' + cl;
    });
    sauver();
  }

  function construireSimulation(box) {
    ui.banniere = h('div', { class: 'banniere' }, [
      h('b', { text: 'Aucun tarif saisi. ' }),
      'Importez vos données (Réglages > Importer) ou remplissez l’onglet Tarifs.']);
    box.appendChild(ui.banniere);
    var layout = h('div', { class: 'sim' }); box.appendChild(layout);
    var form = h('div', { class: 'sim-form' }), droite = h('div', { class: 'sim-res' });
    layout.appendChild(form); layout.appendChild(droite);

    form.appendChild(h('div', { class: 'barre' }, [
      h('button', { class: 'btn gris', text: 'Nouvelle école', onclick: nouvelleEcole }),
      h('button', { class: 'btn', text: 'Enregistrer cette école', onclick: enregistrerEcole })]));

    SECTIONS.forEach(function (s) {
      var carte = h('div', { class: 'carte' }, [h('h3', { text: s.titre })]);
      if (s.formule) {
        selFormule = h('select', { onchange: choisirFormule });
        carte.appendChild(h('label', { class: 'ligne' }, [h('span', { text: 'Formule de pochette' }), selFormule]));
      }
      s.champs.forEach(function (c) {
        libelles[c.cle] = c.libelle;
        var inp = h('input', { type: 'text', value: '', oninput: recalcul });
        if (!c.texte) inp.setAttribute('inputmode', 'decimal'); else inp.className = 'texte';
        champs[c.cle] = inp;
        carte.appendChild(h('label', { class: 'ligne' }, [h('span', { text: c.libelle }), h('span', { class: 'champ' }, [inp, h('em', { text: c.unite || '' })])]));
      });
      (s.cases || []).forEach(function (c) {
        var cb = h('input', { type: 'checkbox', onchange: recalcul }); cb.checked = CASES_DEFAUT[c.cle]; cases[c.cle] = cb;
        carte.appendChild(h('label', { class: 'case' }, [cb, h('span', { text: c.libelle })]));
      });
      form.appendChild(carte);
    });
    majMenuFormules();

    var kpis = h('div', { class: 'kpis' });
    function kpi(titre) { var v = h('div', { class: 'kpi-val', text: '-' }); kpis.appendChild(h('div', { class: 'kpi' }, [h('div', { class: 'kpi-t', text: titre }), v])); return v; }
    ui.kpiCa = kpi('CA TTC'); ui.kpiCom = kpi('Commissions'); ui.kpiCout = kpi('Coûts totaux'); ui.kpiMarge = kpi('Marge');
    ui.benefice = h('div', { class: 'benefice', text: '0 €' });
    ui.sous = h('div', { class: 'sous' }); ui.seuil = h('div', { class: 'seuil' }); ui.alertes = h('div', { class: 'alertes' });
    ui.statut = h('div', { class: 'statut' });
    droite.appendChild(h('div', { class: 'carte principale' }, [h('div', { class: 'etiquette', text: 'BÉNÉFICE HT' }), ui.benefice, ui.sous, ui.seuil, ui.alertes, ui.statut]));
    droite.appendChild(kpis);

    var detail = h('div', { class: 'carte' }, [h('h3', { text: 'Détail du calcul' })]);
    P.DETAILS.forEach(function (g) {
      detail.appendChild(h('h4', { text: g.titre }));
      g.lignes.forEach(function (id) {
        var et = P.ETAPES.filter(function (x) { return x.id === id; })[0];
        var c = h('span', { class: 'val' }); detailCells[id] = c;
        detail.appendChild(h('div', { class: 'det' }, [h('span', { text: et.libelle }), c]));
      });
    });
    droite.appendChild(detail);
  }

  /* ---------- Écoles enregistrées ---------- */
  var tri = { cle: 'date', desc: true };
  function enregistrerEcole() {
    var nom = champs.nom.value.trim();
    if (!nom) { toast("Indiquez d'abord le nom de l'école.", true); return; }
    if (!res || ui.statut.className.indexOf('erreur') >= 0) { toast('Corrigez d’abord les erreurs de saisie.', true); return; }
    var enr = { nom: nom, date: aujourdhui(), jeu: data.jeuActif, saisie: saisieBrute(),
      resultats: { eleves: entrees.eleves, vendues: entrees.vendues, ca_ttc: res.ca_ttc, benefice: res.benefice, par_eleve: res.benef_eleve, marge: res.marge } };
    var i = -1; data.ecoles.forEach(function (e, k) { if (e.nom.trim().toLowerCase() === nom.toLowerCase()) i = k; });
    if (i >= 0) { if (!confirm('« ' + nom + ' » existe déjà. Remplacer ?')) return; data.ecoles[i] = enr; } else data.ecoles.push(enr);
    sauverMaintenant(); renderEcoles(); toast('École « ' + nom + ' » enregistrée.');
  }
  function valTri(e, cle) {
    if (cle === 'nom') return e.nom.toLowerCase();
    if (cle === 'date') return e.date || '';
    return (e.resultats || {})[cle] || 0;
  }
  function renderEcoles() {
    var box = $('tab-ecoles'); vider(box);
    var barre = h('div', { class: 'barre' });
    var sel = h('select', { onchange: function () { var p = sel.value.split(':'); tri = { cle: p[0], desc: p[1] === 'd' }; renderEcoles(); } });
    [['date:d', 'Plus récentes'], ['benefice:d', 'Bénéfice (haut → bas)'], ['par_eleve:d', '€ / élève (haut → bas)'], ['marge:d', 'Marge (haut → bas)'], ['nom:a', 'Nom (A → Z)']]
      .forEach(function (o) { sel.appendChild(h('option', { value: o[0], text: o[1] })); });
    sel.value = tri.cle + ':' + (tri.desc ? 'd' : 'a');
    barre.appendChild(h('span', { text: 'Trier par' })); barre.appendChild(sel);
    barre.appendChild(h('button', { class: 'btn gris', text: 'Exporter en CSV', onclick: exporterCSV }));
    box.appendChild(barre);
    var liste = data.ecoles.slice().sort(function (a, b) { var x = valTri(a, tri.cle), y = valTri(b, tri.cle); return (x < y ? -1 : x > y ? 1 : 0) * (tri.desc ? -1 : 1); });
    if (!liste.length) box.appendChild(h('p', { class: 'vide', text: 'Aucune école enregistrée. Utilisez « Enregistrer cette école » dans la Simulation.' }));
    var total = 0, eleves = 0;
    liste.forEach(function (e) {
      var r = e.resultats || {}; total += r.benefice || 0; eleves += r.eleves || 0;
      box.appendChild(h('div', { class: 'carte ecole' }, [
        h('div', { class: 'ecole-t' }, [h('b', { text: e.nom }), h('span', { text: frDate(e.date) })]),
        h('div', { class: 'ecole-v ' + ((r.benefice || 0) >= 0 ? 'bon' : 'mauvais'), text: P.eur(r.benefice || 0, 0) }),
        h('div', { class: 'ecole-d', text: P.entier(r.eleves || 0) + ' élèves · ' + P.entier(r.vendues || 0) + ' vendues · CA TTC ' + P.eur(r.ca_ttc || 0, 0) + ' · ' + P.eur(r.par_eleve || 0) + '/élève · marge ' + P.pct(r.marge || 0) }),
        h('div', { class: 'barre' }, [
          h('button', { class: 'btn', text: 'Ouvrir', onclick: function () { appliquerSaisie(e.saisie); ouvrirOnglet('sim'); } }),
          h('button', { class: 'btn rouge', text: 'Supprimer', onclick: function () { if (confirm('Supprimer « ' + e.nom + ' » ?')) { data.ecoles.splice(data.ecoles.indexOf(e), 1); sauverMaintenant(); renderEcoles(); } } })])]));
    });
    if (liste.length) box.appendChild(h('p', { class: 'total', text: liste.length + ' école(s) · Bénéfice total ' + P.eur(total, 0) + ' · Moyenne ' + P.eur(eleves ? total / eleves : 0) + ' par élève' }));
  }
  function telecharger(nom, texte, type) {
    var blob = new Blob([texte], { type: type || 'text/plain' }), a = h('a', { href: URL.createObjectURL(blob), download: nom });
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  }
  function exporterCSV() {
    if (!data.ecoles.length) { toast('Aucune école enregistrée.', true); return; }
    var lignes = [['École', 'Date', 'Élèves', 'Vendues', 'CA TTC', 'Bénéfice HT', '€ / élève', 'Marge %']];
    data.ecoles.forEach(function (e) { var r = e.resultats || {}; lignes.push([e.nom, e.date, r.eleves, r.vendues, (r.ca_ttc || 0).toFixed(2), (r.benefice || 0).toFixed(2), (r.par_eleve || 0).toFixed(2), (r.marge || 0).toFixed(1)]); });
    telecharger('ecoles_rentabilite.csv', '\uFEFF' + lignes.map(function (l) { return l.map(function (c) { return '"' + String(c == null ? '' : c).replace(/"/g, '""').replace(/\./g, ',') + '"'; }).join(';'); }).join('\r\n'), 'text/csv');
  }

  /* ---------- Tarifs ---------- */
  function renderTarifs() {
    var box = $('tab-tarifs'); vider(box);
    var sel = h('select', { onchange: function () { data.jeuActif = sel.value; sauverMaintenant(); majMenuFormules(); renderTarifs(); choisirFormule(); majBanniere(); } });
    Object.keys(data.jeux).forEach(function (n) { sel.appendChild(h('option', { value: n, text: n })); });
    sel.value = data.jeuActif;
    box.appendChild(h('div', { class: 'carte' }, [h('h3', { text: 'Jeu de tarifs utilisé pour les calculs' }), sel,
      h('div', { class: 'barre' }, [
        h('button', { class: 'btn gris', text: 'Dupliquer', onclick: function () {
          var n = prompt('Nom du nouveau jeu de tarifs ?', data.jeuActif + ' (copie)'); if (!n) return;
          if (data.jeux[n]) { toast('Ce nom existe déjà.', true); return; }
          data.jeux[n] = JSON.parse(JSON.stringify(jeu())); data.jeuActif = n; sauverMaintenant(); majMenuFormules(); renderTarifs(); recalcul(); } }),
        h('button', { class: 'btn gris', text: 'Renommer', onclick: function () {
          var n = prompt('Nouveau nom ?', data.jeuActif); if (!n || n === data.jeuActif) return;
          if (data.jeux[n]) { toast('Ce nom existe déjà.', true); return; }
          data.jeux[n] = data.jeux[data.jeuActif]; delete data.jeux[data.jeuActif]; data.jeuActif = n; sauverMaintenant(); renderTarifs(); } }),
        h('button', { class: 'btn rouge', text: 'Supprimer', onclick: function () {
          if (Object.keys(data.jeux).length < 2) { toast('Il faut garder au moins un jeu de tarifs.', true); return; }
          if (!confirm('Supprimer le jeu « ' + data.jeuActif + ' » ?')) return;
          delete data.jeux[data.jeuActif]; data.jeuActif = Object.keys(data.jeux)[0]; sauverMaintenant(); majMenuFormules(); renderTarifs(); choisirFormule(); majBanniere(); } })])]));

    P.SPEC_TARIFS.forEach(function (s) {
      var carte = h('div', { class: 'carte' }, [h('h3', { text: s.titre })]);
      s.champs.forEach(function (c) {
        var inp = h('input', { type: 'text', value: nombreTexte(jeu()[s.section][c.cle]), oninput: function () {
          try { jeu()[s.section][c.cle] = P.lireNombre(inp.value, c.libelle); inp.className = ''; recalcul(); majBanniere(); sauver(); } catch (e) { inp.className = 'invalide'; } } });
        inp.setAttribute('inputmode', 'decimal');
        carte.appendChild(h('label', { class: 'ligne' }, [h('span', { text: c.libelle }), h('span', { class: 'champ' }, [inp, h('em', { text: c.unite })])]));
      });
      box.appendChild(carte);
    });

    var cf = h('div', { class: 'carte' }, [h('h3', { text: 'Formules de pochette' })]);
    jeu().formules.forEach(function (f, i) {
      function maj() { f.nom = n.value.trim() || f.nom; try { f.prix_ttc = P.lireNombre(p.value, 'Prix'); f.planches = P.lireNombre(pl.value, 'Photos'); } catch (e) { return; } sauver(); }
      var n = h('input', { type: 'text', class: 'texte', value: f.nom, onchange: function () { maj(); majMenuFormules(); } });
      var p = h('input', { type: 'text', value: nombreTexte(f.prix_ttc), oninput: maj }); p.setAttribute('inputmode', 'decimal');
      var pl = h('input', { type: 'text', value: nombreTexte(f.planches), oninput: maj }); pl.setAttribute('inputmode', 'decimal');
      cf.appendChild(h('div', { class: 'formule-ligne' }, [
        h('label', {}, [h('small', { text: 'Nom' }), n]), h('label', {}, [h('small', { text: 'Prix TTC €' }), p]), h('label', {}, [h('small', { text: 'Photos' }), pl]),
        h('button', { class: 'btn rouge petit', text: '✕', title: 'Supprimer', onclick: function () {
          if (jeu().formules.length < 2) { toast('Il faut garder au moins une formule.', true); return; }
          jeu().formules.splice(i, 1); sauverMaintenant(); majMenuFormules(); renderTarifs(); } })]));
    });
    cf.appendChild(h('button', { class: 'btn', text: '+ Ajouter une formule', onclick: function () {
      jeu().formules.push({ nom: 'Nouvelle formule', prix_ttc: 0, planches: 0 }); sauverMaintenant(); majMenuFormules(); renderTarifs(); } }));
    box.appendChild(cf);
  }

  /* ---------- Aide ---------- */
  var aide = { q: '', type: 'tous' };
  function renderAide() {
    var box = $('tab-aide'); vider(box);
    var champ = h('input', { type: 'search', class: 'recherche', placeholder: 'Rechercher : commission, seuil, TVA, transfert…', value: aide.q });
    var zone = h('div', {});
    var puces = h('div', { class: 'puces' });
    [['tous', 'Tout'], ['calcul', 'Calculs'], ['tarif', 'Tarifs'], ['guide', 'Guides'], ['note', 'Notes']].forEach(function (t) {
      puces.appendChild(h('button', { class: 'puce' + (aide.type === t[0] ? ' actif' : ''), text: t[1], onclick: function () { aide.type = t[0]; renderAide(); } }));
    });
    box.appendChild(champ); box.appendChild(puces); box.appendChild(zone);
    var arts = P.construireArticles(jeu(), data.formulesPerso, res, data.notes);
    function afficher() {
      aide.q = champ.value; vider(zone);
      var l = P.chercher(arts, aide.q).filter(function (a) { return aide.type === 'tous' || a.type === aide.type; });
      if (!l.length) zone.appendChild(h('p', { class: 'vide', text: 'Aucun résultat.' }));
      l.slice(0, 60).forEach(function (a) {
        var c = h('div', { class: 'carte article' }, [h('div', { class: 'art-t' }, [h('b', { text: a.titre }), h('span', { class: 'badge ' + a.type, text: a.type })])]);
        if (a.valeur) c.appendChild(h('div', { class: 'art-v', text: (a.type === 'calcul' ? 'Valeur actuelle : ' : 'Valeur : ') + a.valeur }));
        if (a.type === 'calcul') {
          c.appendChild(h('p', { text: a.etape.explication }));
          c.appendChild(h('code', { text: a.etape.id + ' = ' + a.formule + (a.modifiee ? '   (modifiée)' : '') }));
          c.appendChild(h('div', { class: 'barre' }, [h('button', { class: 'btn gris petit', text: 'Modifier ce calcul', onclick: function () { ouvrirOnglet('formules'); var el = $('f_' + a.etape.id); if (el && el.scrollIntoView) el.scrollIntoView(); } })]));
        } else c.appendChild(h('p', { class: 'pre', text: a.texte }));
        zone.appendChild(c);
      });
      if (data.ia.mode !== 'aucune' && aide.q.trim()) {
        zone.insertBefore(h('div', { class: 'carte' }, [
          h('b', { text: 'Poser cette question à l’IA' }),
          h('p', { class: 'petit', text: 'L’IA répond à partir des fiches ci-dessous. Elle peut se tromper : vérifiez dans la formule.' }),
          h('button', { class: 'btn', text: 'Demander à l’IA', onclick: function (ev) { questionIA(aide.q, l.slice(0, 6), ev.target); } }),
          h('div', { class: 'reponse', id: 'rep-ia' })]), zone.firstChild);
      }
    }
    champ.addEventListener('input', debounce(afficher, 150));
    afficher();
  }
  function questionIA(q, fiches, btn) {
    var rep = $('rep-ia'); rep.textContent = 'Réflexion en cours…'; btn.disabled = true;
    var contexte = fiches.map(function (a) { return '## ' + a.titre + '\n' + a.texte; }).join('\n\n');
    appelIA("Tu expliques l'application « PMS Rentabilité » à son utilisateur. Réponds en français, de façon courte et claire, uniquement à partir des fiches fournies. Si l'information manque, dis-le.",
      'Question : ' + q + '\n\nFiches :\n' + contexte, function (m) { rep.textContent = m; })
      .then(function (t) { rep.textContent = t; }).catch(function (e) { rep.textContent = 'Erreur IA : ' + e.message; }).then(function () { btn.disabled = false; });
  }

  /* ---------- Formules ---------- */
  var motifChamp;
  function ajouterHistorique(et, ancien, nouveau, motif, source) {
    data.historiqueFormules.unshift({ date: new Date().toISOString(), id: et.id, libelle: et.libelle, ancien: ancien, nouveau: nouveau, motif: motif || '', source: source || 'manuel' });
    if (data.historiqueFormules.length > 300) data.historiqueFormules.length = 300;
  }
  function formuleActuelle(et) { return data.formulesPerso[et.id] || et.formule; }
  function definirFormule(et, f) { if (f === et.formule) delete data.formulesPerso[et.id]; else data.formulesPerso[et.id] = f; }
  function tester(et, f) {
    if (!entrees) throw new Error('Corrigez d’abord la simulation en cours.');
    var perso = Object.assign({}, data.formulesPerso); perso[et.id] = f;
    var avant = P.calculer(entrees, jeu(), data.formulesPerso), apres = P.calculer(entrees, jeu(), perso);
    return { avant: avant, apres: apres };
  }
  function renderFormules() {
    var box = $('tab-formules'); vider(box);
    box.appendChild(h('div', { class: 'carte' }, [
      h('p', { text: 'Chaque calcul est une formule modifiable. Testez toujours avant d’appliquer : le test montre le résultat avant/après sur la simulation en cours.' }),
      h('p', { class: 'petit', text: 'Écriture : + − * / ^ ( ), comparaisons < > <= >= == !=, point décimal, fonctions max min round ceil floor abs sqrt si(condition, a, b) et ou non. Les cases cochées valent 1, décochées 0.' }),
      h('label', { class: 'ligne' }, [h('span', { text: 'Motif du changement (facultatif)' }), (motifChamp = h('input', { type: 'text', class: 'texte', placeholder: 'ex. la commission est sur le TTC' }))]),
      h('div', { class: 'barre' }, [h('button', { class: 'btn gris', text: 'Tout rétablir (formules d’origine)', onclick: function () {
        if (!Object.keys(data.formulesPerso).length) { toast('Aucune formule modifiée.'); return; }
        if (!confirm('Rétablir toutes les formules d’origine ?')) return;
        P.ETAPES.forEach(function (et) { if (data.formulesPerso[et.id]) ajouterHistorique(et, data.formulesPerso[et.id], et.formule, 'Rétablissement général', 'manuel'); });
        data.formulesPerso = {}; sauverMaintenant(); recalcul(); renderFormules(); } })])]));

    if (data.ia.mode !== 'aucune') {
      var txt = h('textarea', { rows: '2', placeholder: 'Décrivez ce qui ne va pas, ex. « la commission école doit se calculer sur le TTC »' });
      var sortie = h('div', { class: 'reponse' });
      box.appendChild(h('div', { class: 'carte' }, [h('h3', { text: 'Proposition de l’IA' }), txt,
        h('div', { class: 'barre' }, [h('button', { class: 'btn', text: 'Demander une proposition', onclick: function (ev) { proposerIA(txt.value, sortie, ev.target); } })]), sortie]));
    }

    P.ETAPES.forEach(function (et) {
      var ta = h('textarea', { rows: '2', id: 'f_' + et.id, spellcheck: 'false' }); ta.value = formuleActuelle(et);
      var resu = h('div', { class: 'test' });
      var modifiee = !!data.formulesPerso[et.id];
      var valeur = res ? P.formater(et.fmt, res[et.id]) : '-';
      box.appendChild(h('div', { class: 'carte formule' }, [
        h('div', { class: 'art-t' }, [h('b', { text: et.libelle }), h('span', { class: 'badge ' + (modifiee ? 'note' : 'guide'), text: modifiee ? 'modifiée' : 'origine' })]),
        h('div', { class: 'petit', text: et.id + ' · valeur actuelle : ' + valeur }),
        h('div', { class: 'petit', text: et.explication }),
        ta, resu,
        h('div', { class: 'barre' }, [
          h('button', { class: 'btn gris petit', text: 'Tester', onclick: function () { afficherTest(et, ta.value, resu); } }),
          h('button', { class: 'btn petit', text: 'Appliquer', onclick: function () {
            try { tester(et, ta.value); } catch (e) { resu.className = 'test erreur'; resu.textContent = '⚠ ' + e.message; return; }
            var f = ta.value.trim(), anc = formuleActuelle(et); if (f === anc) { toast('Aucun changement.'); return; }
            ajouterHistorique(et, anc, f, motifChamp.value.trim(), 'manuel'); definirFormule(et, f); sauverMaintenant(); recalcul(); renderFormules(); toast('Formule appliquée.'); } }),
          h('button', { class: 'btn gris petit', text: 'Rétablir', onclick: function () { ta.value = et.formule; afficherTest(et, et.formule, resu); } })])]));
    });

    var hist = h('div', { class: 'carte' }, [h('h3', { text: 'Historique des modifications' })]);
    if (!data.historiqueFormules.length) hist.appendChild(h('p', { class: 'vide', text: 'Aucune modification pour le moment.' }));
    data.historiqueFormules.forEach(function (x) {
      var et = P.ETAPES.filter(function (e) { return e.id === x.id; })[0];
      hist.appendChild(h('div', { class: 'hist' }, [
        h('div', {}, [h('b', { text: x.libelle }), h('span', { class: 'petit', text: ' · ' + frDate(x.date) + ' ' + (x.date || '').slice(11, 16) + ' · ' + x.source })]),
        h('code', { text: 'avant : ' + x.ancien }), h('code', { text: 'après : ' + x.nouveau }),
        x.motif ? h('div', { class: 'petit', text: 'Motif : ' + x.motif }) : null,
        et ? h('button', { class: 'btn gris petit', text: 'Restaurer « avant »', onclick: function () {
          var anc = formuleActuelle(et); if (anc === x.ancien) { toast('Déjà en place.'); return; }
          ajouterHistorique(et, anc, x.ancien, 'Restauration du ' + frDate(x.date), 'manuel'); definirFormule(et, x.ancien); sauverMaintenant(); recalcul(); renderFormules(); toast('Formule restaurée.'); } }) : null]));
    });
    box.appendChild(hist);
  }
  function afficherTest(et, f, zone) {
    try {
      var t = tester(et, f.trim());
      zone.className = 'test'; zone.textContent = et.libelle + ' : ' + P.formater(et.fmt, t.avant[et.id]) + ' → ' + P.formater(et.fmt, t.apres[et.id]) +
        '   |   Bénéfice HT : ' + P.eur(t.avant.benefice) + ' → ' + P.eur(t.apres.benefice);
    } catch (e) { zone.className = 'test erreur'; zone.textContent = '⚠ ' + e.message; }
  }
  function proposerIA(demande, sortie, btn) {
    if (!demande.trim()) { toast('Décrivez d’abord le problème.', true); return; }
    sortie.textContent = 'Réflexion en cours…'; btn.disabled = true;
    var cat = P.ETAPES.map(function (e) { return e.id + ' (' + e.libelle + ') = ' + formuleActuelle(e); }).join('\n');
    var vars = ['eleves', 'classes', 'distance', 'commission', 'prix_ttc', 'fabriquees', 'vendues', 'recommandes', 'planches', 'heures_manuelles', 'web', 'anti_scan', 'perso', 'portecle', 'trajet', 'photographe', 'livraison']
      .concat(P.SPEC_TARIFS.reduce(function (a, s) { return a.concat(s.champs.map(function (c) { return s.section === 'matiere' ? 'c_' + c.cle : c.cle; })); }, []));
    var systeme = "Tu corriges une formule d'une application de calcul de rentabilité. Réponds UNIQUEMENT par un objet JSON {\"id\":\"identifiant_de_l_etape\",\"formule\":\"nouvelle formule\",\"motif\":\"explication courte en français\"}. " +
      "Syntaxe : + - * / ^ ( ), comparaisons < > <= >= == !=, nombres avec point décimal, fonctions max, min, round, ceil, floor, abs, sqrt, si(condition,a,b), et, ou, non. " +
      "Tu peux utiliser les variables listées et les identifiants des étapes précédentes. Ne modifie qu'une seule étape.\n\nVariables : " + vars.join(', ') + "\n\nÉtapes (dans l'ordre) :\n" + cat;
    appelIA(systeme, demande, function (m) { sortie.textContent = m; }).then(function (t) {
      var a = t.indexOf('{'), b = t.lastIndexOf('}'), o;
      try { o = JSON.parse(t.slice(a, b + 1)); } catch (e) { throw new Error('Réponse illisible : ' + t.slice(0, 200)); }
      var et = P.ETAPES.filter(function (e) { return e.id === o.id; })[0];
      if (!et) throw new Error('Étape inconnue proposée : ' + o.id);
      P.analyser(o.formule);
      vider(sortie);
      sortie.appendChild(h('div', {}, [h('b', { text: et.libelle }), h('div', { class: 'petit', text: o.motif || '' }), h('code', { text: formuleActuelle(et) }), h('code', { text: o.formule })]));
      sortie.appendChild(h('button', { class: 'btn petit', text: 'Charger dans l’éditeur', onclick: function () {
        var ta = $('f_' + et.id); ta.value = o.formule; motifChamp.value = o.motif || demande;
        afficherTest(et, o.formule, ta.nextSibling); if (ta.scrollIntoView) ta.scrollIntoView(); } }));
    }).catch(function (e) { sortie.textContent = 'Erreur IA : ' + e.message; }).then(function () { btn.disabled = false; });
  }

  /* ---------- Transfert (export / import) ---------- */
  function b64(octets) { var s = '', i; for (i = 0; i < octets.length; i += 0x8000) s += String.fromCharCode.apply(null, octets.subarray(i, i + 0x8000)); return btoa(s); }
  function deb64(t) { var s = atob(t), o = new Uint8Array(s.length), i; for (i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
  function flux(octets, transfo) { return new Response(new Blob([octets]).stream().pipeThrough(transfo)).arrayBuffer().then(function (b) { return new Uint8Array(b); }); }
  function cleDe(pass, sel) {
    return crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']).then(function (k) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sel, iterations: 150000, hash: 'SHA-256' }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }
  function chiffrer(octets, pass) {
    var sel = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    return cleDe(pass, sel).then(function (k) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, k, octets); }).then(function (c) {
      var out = new Uint8Array(28 + c.byteLength); out.set(sel, 0); out.set(iv, 16); out.set(new Uint8Array(c), 28); return out; });
  }
  function dechiffrer(octets, pass) {
    return cleDe(pass, octets.slice(0, 16)).then(function (k) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: octets.slice(16, 28) }, k, octets.slice(28)); })
      .then(function (b) { return new Uint8Array(b); }, function () { throw new Error('Mot de passe incorrect ou données abîmées.'); });
  }
  function donneesExportables() {
    var d = JSON.parse(JSON.stringify(data)); delete d.ia; d.exporteLe = new Date().toISOString(); d.saisie = saisieBrute(); return d;
  }
  function versTexte(obj, pass) {
    var octets = new TextEncoder().encode(JSON.stringify(obj)), flags = '', p = Promise.resolve(octets);
    if (typeof CompressionStream !== 'undefined') { p = p.then(function (o) { return flux(o, new CompressionStream('gzip')); }); flags += 'c'; }
    if (pass) { p = p.then(function (o) { return chiffrer(o, pass); }); flags += 'e'; }
    return p.then(function (o) { return 'PMS1:' + flags + ':' + b64(o); });
  }
  function depuisTexte(texte, pass) {
    texte = texte.trim();
    if (texte.charAt(0) === '{') return Promise.resolve(JSON.parse(texte));
    var m = /^PMS1:([ce]*):([A-Za-z0-9+/=\s]+)$/.exec(texte);
    if (!m) return Promise.reject(new Error('Ce texte n’est pas un export PMS.'));
    var p = Promise.resolve(deb64(m[2].replace(/\s/g, '')));
    if (m[1].indexOf('e') >= 0) { if (!pass) return Promise.reject(new Error('Ce fichier est protégé : saisissez le mot de passe.')); p = p.then(function (o) { return dechiffrer(o, pass); }); }
    if (m[1].indexOf('c') >= 0) p = p.then(function (o) { return flux(o, new DecompressionStream('gzip')); });
    return p.then(function (o) { return JSON.parse(new TextDecoder().decode(o)); });
  }
  function fusionner(local, imp) {
    Object.keys(imp.jeux || {}).forEach(function (n) {
      if (!local.jeux[n]) local.jeux[n] = imp.jeux[n];
      else if (JSON.stringify(local.jeux[n]) !== JSON.stringify(imp.jeux[n])) local.jeux[n + ' (importé)'] = imp.jeux[n];
    });
    (imp.ecoles || []).forEach(function (e) {
      var i = -1; local.ecoles.forEach(function (x, k) { if (x.nom.trim().toLowerCase() === e.nom.trim().toLowerCase()) i = k; });
      if (i < 0) local.ecoles.push(e); else if ((e.date || '') > (local.ecoles[i].date || '')) local.ecoles[i] = e;
    });
    var vus = {}; local.historiqueFormules.forEach(function (x) { vus[JSON.stringify(x)] = 1; });
    (imp.historiqueFormules || []).forEach(function (x) { if (!vus[JSON.stringify(x)]) local.historiqueFormules.push(x); });
    local.historiqueFormules.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    Object.assign(local.formulesPerso, imp.formulesPerso || {});
    var tn = {}; local.notes.forEach(function (n) { tn[n.titre] = 1; });
    (imp.notes || []).forEach(function (n) { if (!tn[n.titre]) local.notes.push(n); });
    if (imp.saisieDefaut && !local.saisieDefaut) local.saisieDefaut = imp.saisieDefaut;
    return local;
  }
  function appliquerImport(imp, mode) {
    if (!imp || typeof imp !== 'object' || !imp.jeux) throw new Error('Fichier non reconnu (pas de tarifs trouvés).');
    var ia = data.ia, nouveau;
    if (mode === 'remplacer') { nouveau = normaliserDonnees(imp); nouveau.ia = ia; }
    else nouveau = normaliserDonnees(fusionner(data, imp));
    data = nouveau;
    if (mode === 'remplacer' && imp.saisie) data.saisie = imp.saisie;
    sauverMaintenant(); majMenuFormules(); nouvelleSaisieDepuisData(); recalcul(); majBanniere(); renderReglages();
    toast('Données importées (' + (mode === 'remplacer' ? 'remplacement' : 'fusion') + ').');
  }
  function nouvelleSaisieDepuisData() { if (data.saisie) appliquerSaisie(data.saisie); else nouvelleEcole(); }

  /* ---------- IA ---------- */
  var webllmMod = null, moteur = null, moteurId = '';
  function appelIA(systeme, user, progres) {
    var ia = data.ia, mode = ia.mode;
    function json(r) { return r.text().then(function (t) { if (!r.ok) throw new Error('Service IA : ' + r.status + ' ' + t.slice(0, 200)); return JSON.parse(t); }); }
    if (mode === 'gemini') {
      if (!ia.gemini.cle) return Promise.reject(new Error('Saisissez la clé Gemini dans Réglages.'));
      return fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(ia.gemini.modele) + ':generateContent', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': ia.gemini.cle },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: systeme }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 0.2 } }) })
        .then(json).then(function (j) { var c = j.candidates && j.candidates[0]; if (!c) throw new Error('Réponse vide'); return c.content.parts.map(function (p) { return p.text || ''; }).join(''); });
    }
    if (mode === 'ollama') {
      return fetch(ia.ollama.url.replace(/\/$/, '') + '/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: ia.ollama.modele, stream: false, messages: [{ role: 'system', content: systeme }, { role: 'user', content: user }] }) })
        .then(json).then(function (j) { return j.message.content; });
    }
    if (mode === 'openai') {
      return fetch(ia.openai.url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ia.openai.cle },
        body: JSON.stringify({ model: ia.openai.modele, temperature: 0.2, messages: [{ role: 'system', content: systeme }, { role: 'user', content: user }] }) })
        .then(json).then(function (j) { return j.choices[0].message.content; });
    }
    if (mode === 'webllm') {
      return chargerWebLLM(progres).then(function (m) { return m.chat.completions.create({ temperature: 0.2, messages: [{ role: 'system', content: systeme }, { role: 'user', content: user }] }); })
        .then(function (j) { return j.choices[0].message.content; });
    }
    return Promise.reject(new Error('Aucune IA configurée (Réglages).'));
  }
  function importerWebLLM() {
    if (!navigator.gpu) return Promise.reject(new Error('Ce navigateur ne gère pas WebGPU : choisissez une autre option d’IA.'));
    if (webllmMod) return Promise.resolve(webllmMod);
    return import('https://esm.run/@mlc-ai/web-llm').then(function (m) { webllmMod = m; return m; });
  }
  function chargerWebLLM(progres) {
    var id = data.ia.webllm.modele;
    if (!id) return Promise.reject(new Error('Choisissez un modèle dans Réglages (bouton « Lister les modèles »).'));
    if (moteur && moteurId === id) return Promise.resolve(moteur);
    return importerWebLLM().then(function (m) { return m.CreateMLCEngine(id, { initProgressCallback: function (p) { if (progres) progres(p.text); } }); })
      .then(function (m) { moteur = m; moteurId = id; return m; });
  }

  /* ---------- Réglages ---------- */
  var demandeInstall = null;
  function renderReglages() {
    var box = $('tab-reglages'); vider(box);
    var pass = h('input', { type: 'password', class: 'texte', placeholder: 'Mot de passe (facultatif)', autocomplete: 'new-password' });
    var zoneCode = h('textarea', { rows: '3', placeholder: 'Collez ici un code de transfert PMS1:…' });
    var apercu = h('div', {});
    var fichier = h('input', { type: 'file', accept: '.pms,.txt,.json,text/plain,application/json' });
    var nomFichier = function () { return 'pms-donnees-' + aujourdhui() + (pass.value ? '.pms' : '.txt'); };

    box.appendChild(h('div', { class: 'carte' }, [h('h3', { text: 'Exporter (sauvegarde / transfert)' }),
      h('p', { class: 'petit', text: 'Le fichier contient vos tarifs, écoles, formules et notes. Il ne contient jamais les clés d’IA. Rangez-le dans un endroit privé (OneDrive), pas sur GitHub.' }),
      pass,
      h('div', { class: 'barre' }, [
        h('button', { class: 'btn', text: 'Enregistrer / partager le fichier', onclick: function () {
          versTexte(donneesExportables(), pass.value).then(function (t) {
            data.dernierExport = new Date().toISOString(); sauverMaintenant();
            var f = typeof File !== 'undefined' ? new File([t], nomFichier(), { type: 'text/plain' }) : null;
            if (f && navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f], title: 'Données PMS Rentabilité' }).catch(function () { });
            telecharger(nomFichier(), t); }).then(renderReglages).catch(function (e) { toast(e.message, true); }); } }),
        h('button', { class: 'btn gris', text: 'Copier le code de transfert', onclick: function () {
          versTexte(donneesExportables(), pass.value).then(function (t) { return navigator.clipboard.writeText(t); }).then(function () { toast('Code copié.'); }).catch(function (e) { toast(e.message, true); }); } })]),
      h('p', { class: 'petit', text: data.dernierExport ? 'Dernier export : ' + frDate(data.dernierExport) : 'Aucun export effectué sur cet appareil.' })]));

    function lireTexte(t) {
      depuisTexte(t, pass.value).then(function (imp) {
        vider(apercu);
        apercu.appendChild(h('div', { class: 'carte' }, [
          h('b', { text: 'Contenu trouvé : ' }),
          h('span', { text: Object.keys(imp.jeux || {}).length + ' jeu(x) de tarifs, ' + (imp.ecoles || []).length + ' école(s), ' + (imp.historiqueFormules || []).length + ' modification(s) de formule' }),
          h('div', { class: 'barre' }, [
            h('button', { class: 'btn', text: 'Remplacer mes données', onclick: function () { if (confirm('Remplacer toutes les données de cet appareil ?')) try { appliquerImport(imp, 'remplacer'); } catch (e) { toast(e.message, true); } } }),
            h('button', { class: 'btn gris', text: 'Fusionner', onclick: function () { try { appliquerImport(imp, 'fusionner'); } catch (e) { toast(e.message, true); } } })])]));
      }).catch(function (e) { toast(e.message, true); });
    }
    fichier.addEventListener('change', function () { var f = fichier.files && fichier.files[0]; if (f) f.text().then(lireTexte); });
    box.appendChild(h('div', { class: 'carte' }, [h('h3', { text: 'Importer' }),
      h('label', { class: 'petit' }, ['Fichier : ', fichier]), zoneCode,
      h('div', { class: 'barre' }, [h('button', { class: 'btn gris', text: 'Lire le code collé', onclick: function () { lireTexte(zoneCode.value); } })]), apercu,
      h('p', { class: 'petit', text: 'Si le fichier est protégé, saisissez d’abord le mot de passe dans le champ de l’export ci-dessus.' })]));

    var statut = h('span', { class: 'petit', text: '' });
    var carteStock = h('div', { class: 'carte' }, [h('h3', { text: 'Stockage et installation' }),
      h('p', { class: 'petit', text: 'Les données sont enregistrées dans ce navigateur. Sur iPhone, installez l’application sur l’écran d’accueil pour éviter l’effacement automatique.' }),
      h('div', { class: 'barre' }, [h('button', { class: 'btn gris', text: 'Protéger le stockage', onclick: function () {
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then(function (ok) { statut.textContent = ok ? 'Stockage protégé.' : 'Le navigateur n’a pas accordé la protection (installez l’application).'; });
        else statut.textContent = 'Non pris en charge par ce navigateur.'; } }), statut])]);
    if (demandeInstall) carteStock.appendChild(h('button', { class: 'btn', text: 'Installer l’application', onclick: function () { demandeInstall.prompt(); } }));
    box.appendChild(carteStock);

    box.appendChild(carteIA());

    box.appendChild(h('div', { class: 'carte' }, [h('h3', { text: 'Zone de danger' }),
      h('button', { class: 'btn rouge', text: 'Effacer toutes les données de cet appareil', onclick: function () {
        if (!confirm('Tout effacer (tarifs, écoles, formules) sur cet appareil ? Pensez à exporter avant.')) return;
        var ia = data.ia; data = defaut(); data.ia = ia; sauverMaintenant(); majMenuFormules(); nouvelleEcole(); majBanniere(); renderReglages(); } })]));
  }
  function carteIA() {
    var ia = data.ia, c = h('div', { class: 'carte' }, [h('h3', { text: 'Intelligence artificielle (facultative)' })]);
    var modes = [['aucune', 'Aucune'], ['webllm', 'Dans le navigateur (gratuit, sans installation)'], ['gemini', 'Google Gemini (clé gratuite AI Studio)'], ['ollama', 'Ollama sur ce PC'], ['openai', 'Service compatible OpenAI (clé personnelle)']];
    var sel = h('select', { onchange: function () { ia.mode = sel.value; sauverMaintenant(); renderReglages(); } });
    modes.forEach(function (m) { sel.appendChild(h('option', { value: m[0], text: m[1] })); }); sel.value = ia.mode;
    c.appendChild(sel);
    function champIA(libelle, obj, cle, type, ph) {
      var i = h('input', { type: type || 'text', class: 'texte', placeholder: ph || '', value: obj[cle] || '', oninput: function () { obj[cle] = i.value.trim(); sauver(); } });
      c.appendChild(h('label', { class: 'ligne' }, [h('span', { text: libelle }), i]));
    }
    if (ia.mode === 'gemini') { champIA('Clé API', ia.gemini, 'cle', 'password'); champIA('Modèle', ia.gemini, 'modele'); c.appendChild(h('p', { class: 'petit', text: 'Clé gratuite : aistudio.google.com. L’offre gratuite a des limites de requêtes par minute et par jour. La clé reste sur cet appareil.' })); }
    if (ia.mode === 'ollama') { champIA('Adresse', ia.ollama, 'url'); champIA('Modèle installé', ia.ollama, 'modele', 'text', 'ex. llama3.2'); c.appendChild(h('p', { class: 'petit', text: 'Ollama doit autoriser ce site : variable OLLAMA_ORIGINS avec l’adresse de cette page. PC uniquement.' })); }
    if (ia.mode === 'openai') { champIA('URL complète (…/chat/completions)', ia.openai, 'url'); champIA('Clé API', ia.openai, 'cle', 'password'); champIA('Modèle', ia.openai, 'modele'); c.appendChild(h('p', { class: 'petit', text: 'Le service doit accepter les appels depuis un navigateur. Une clé payante n’est pas incluse dans un abonnement grand public.' })); }
    if (ia.mode === 'webllm') {
      var etat = h('div', { class: 'petit' }), choix = h('select', { onchange: function () { ia.webllm.modele = choix.value; sauverMaintenant(); } });
      if (ia.webllm.modele) choix.appendChild(h('option', { value: ia.webllm.modele, text: ia.webllm.modele }));
      c.appendChild(h('label', { class: 'ligne' }, [h('span', { text: 'Modèle' }), choix]));
      c.appendChild(h('div', { class: 'barre' }, [
        h('button', { class: 'btn gris', text: 'Lister les modèles', onclick: function () {
          etat.textContent = 'Chargement de la liste…';
          importerWebLLM().then(function (m) {
            var l = m.prebuiltAppConfig.model_list.filter(function (x) { return x.vram_required_MB && x.vram_required_MB < 3000 && !/embed|vision|VL/i.test(x.model_id); })
              .sort(function (a, b) { return a.vram_required_MB - b.vram_required_MB; });
            vider(choix); l.forEach(function (x) { choix.appendChild(h('option', { value: x.model_id, text: x.model_id + ' (~' + Math.round(x.vram_required_MB) + ' Mo)' })); });
            if (l.length) { ia.webllm.modele = ia.webllm.modele && l.some(function (x) { return x.model_id === ia.webllm.modele; }) ? ia.webllm.modele : l[Math.min(2, l.length - 1)].model_id; choix.value = ia.webllm.modele; }
            sauverMaintenant(); etat.textContent = l.length + ' modèles légers disponibles. Les plus petits sont les plus rapides sur téléphone.';
          }).catch(function (e) { etat.textContent = e.message; }); } }),
        h('button', { class: 'btn', text: 'Télécharger / charger le modèle', onclick: function () {
          etat.textContent = 'Téléchargement… (une seule fois, plusieurs centaines de Mo)'; chargerWebLLM(function (t) { etat.textContent = t; }).then(function () { etat.textContent = 'Modèle prêt (fonctionne ensuite hors connexion).'; }).catch(function (e) { etat.textContent = e.message; }); } })]));
      c.appendChild(etat);
      c.appendChild(h('p', { class: 'petit', text: 'Nécessite WebGPU (navigateurs récents). Sur un téléphone, testez d’abord un petit modèle.' }));
    }
    if (ia.mode !== 'aucune') {
      var rep = h('div', { class: 'petit' });
      c.appendChild(h('div', { class: 'barre' }, [h('button', { class: 'btn gris', text: 'Tester la connexion', onclick: function () {
        rep.textContent = 'Test en cours…'; appelIA('Réponds uniquement : OK', 'Test', function (t) { rep.textContent = t; }).then(function (t) { rep.textContent = 'Réponse : ' + t.slice(0, 80); }).catch(function (e) { rep.textContent = 'Erreur : ' + e.message; }); } })]));
      c.appendChild(rep);
    }
    return c;
  }

  /* ---------- Navigation ---------- */
  var ONGLETS = [['sim', 'Simulation'], ['tarifs', 'Tarifs'], ['ecoles', 'Écoles'], ['aide', 'Aide'], ['formules', 'Formules'], ['reglages', 'Réglages']];
  var RENDUS = { tarifs: function () { renderTarifs(); }, ecoles: function () { renderEcoles(); }, aide: function () { renderAide(); }, formules: function () { renderFormules(); }, reglages: function () { renderReglages(); } };
  function ouvrirOnglet(id) {
    ONGLETS.forEach(function (o) {
      $('tab-' + o[0]).className = 'onglet' + (o[0] === id ? ' actif' : '');
      $('btn-' + o[0]).className = 'nav' + (o[0] === id ? ' actif' : '');
    });
    ui.fixeVisible = (id === 'sim'); if (ui.fixe) ui.fixe.className = ui.fixe.className.replace(' visible', '') + (ui.fixeVisible ? ' visible' : '');
    if (RENDUS[id]) RENDUS[id]();
    window.scrollTo(0, 0);
  }
  function majBanniere() {
    var j = jeu(), vide = true;
    ['generaux', 'temps', 'matiere'].forEach(function (s) { Object.keys(j[s]).forEach(function (k) { if (k !== 'tva' && k !== 'vitesse_kmh' && k !== 'coef_traitement' && Number(j[s][k])) vide = false; }); });
    ui.banniere.style.display = vide ? 'block' : 'none';
  }

  function demarrer() {
    data = charger();
    var racine = $('racine'); vider(racine);
    racine.appendChild(h('header', {}, [h('h1', { text: 'PMS Rentabilité' }), h('span', { class: 'version', text: 'scolaire' })]));
    var nav = h('nav', {}); racine.appendChild(nav);
    var main = h('main', {}); racine.appendChild(main);
    ONGLETS.forEach(function (o) {
      nav.appendChild(h('button', { class: 'nav', id: 'btn-' + o[0], text: o[1], onclick: function () { ouvrirOnglet(o[0]); } }));
      main.appendChild(h('section', { class: 'onglet', id: 'tab-' + o[0] }));
    });
    racine.appendChild(h('div', { class: 'toast', id: 'toast' }));
    ui.fixe = h('div', { class: 'barre-fixe' }); racine.appendChild(ui.fixe);
    construireSimulation($('tab-sim'));
    if (data.saisie) appliquerSaisie(data.saisie); else nouvelleEcole();
    majBanniere(); recalcul(); ouvrirOnglet('sim');
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    window.addEventListener('beforeunload', sauverMaintenant);
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); demandeInstall = e; });
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('./sw.js').catch(function () { });
  }
  window.addEventListener('DOMContentLoaded', demarrer);
})();
