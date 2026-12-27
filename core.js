/* PMS Rentabilité - noyau de calcul (aucune donnée privée dans ce fichier) */
(function (root) {
  'use strict';

  /* ---------- Évaluateur de formules sécurisé (sans eval) ---------- */
  function tokeniser(src) {
    var out = [], i = 0, s = String(src), m;
    while (i < s.length) {
      var c = s[i];
      if (/\s/.test(c)) { i++; continue; }
      var reste = s.slice(i);
      if ((m = /^(\d+(\.\d+)?|\.\d+)/.exec(reste))) { out.push({ t: 'n', v: parseFloat(m[0]) }); i += m[0].length; continue; }
      if ((m = /^[A-Za-z_\u00C0-\u017F][A-Za-z0-9_\u00C0-\u017F]*/.exec(reste))) { out.push({ t: 'i', v: m[0] }); i += m[0].length; continue; }
      if ((m = /^(<=|>=|==|!=)/.exec(reste))) { out.push({ t: 'o', v: m[0] }); i += 2; continue; }
      if ('+-*/^(),<>'.indexOf(c) >= 0) { out.push({ t: 'o', v: c }); i++; continue; }
      if (c === ',') throw new Error('Utilisez le point comme séparateur décimal.');
      throw new Error('Caractère inattendu « ' + c + ' »');
    }
    return out;
  }

  function analyser(src) {
    var tk = tokeniser(src), p = 0;
    function peek() { return tk[p]; }
    function est(v) { return tk[p] && tk[p].t === 'o' && tk[p].v === v; }
    function attend(v) { if (!est(v)) throw new Error('« ' + v + ' » attendu'); p++; }
    function expr() {
      var a = additif();
      var t = peek();
      if (t && t.t === 'o' && ['<', '>', '<=', '>=', '==', '!='].indexOf(t.v) >= 0) { p++; a = { k: 'b', op: t.v, a: a, b: additif() }; }
      return a;
    }
    function additif() {
      var a = terme();
      while (est('+') || est('-')) { var op = tk[p++].v; a = { k: 'b', op: op, a: a, b: terme() }; }
      return a;
    }
    function terme() {
      var a = unaire();
      while (est('*') || est('/')) { var op = tk[p++].v; a = { k: 'b', op: op, a: a, b: unaire() }; }
      return a;
    }
    function unaire() {
      if (est('-')) { p++; return { k: 'u', a: unaire() }; }
      if (est('+')) { p++; return unaire(); }
      return puissance();
    }
    function puissance() {
      var a = primaire();
      if (est('^')) { p++; a = { k: 'b', op: '^', a: a, b: unaire() }; }
      return a;
    }
    function primaire() {
      var t = tk[p++];
      if (!t) throw new Error('Formule incomplète');
      if (t.t === 'n') return { k: 'n', v: t.v };
      if (t.t === 'i') {
        if (est('(')) {
          p++; var args = [];
          if (!est(')')) { args.push(expr()); while (est(',')) { p++; args.push(expr()); } }
          attend(')');
          return { k: 'f', name: t.v, args: args };
        }
        return { k: 'v', name: t.v };
      }
      if (t.t === 'o' && t.v === '(') { var e = expr(); attend(')'); return e; }
      throw new Error('Élément inattendu « ' + t.v + ' »');
    }
    var arbre = expr();
    if (p < tk.length) {
      if (tk[p].v === ',') throw new Error('Virgule inattendue : utilisez le point comme séparateur décimal (0.5 et non 0,5).');
      throw new Error('Élément inattendu « ' + tk[p].v + ' »');
    }
    return arbre;
  }

  var FONCTIONS = {
    max: Math.max, min: Math.min, abs: Math.abs, ceil: Math.ceil, floor: Math.floor, sqrt: Math.sqrt,
    round: function (x, n) { var f = Math.pow(10, n || 0); return Math.round(x * f) / f; },
    si: function (c, a, b) { return c ? a : b; },
    et: function () { for (var i = 0; i < arguments.length; i++) if (!arguments[i]) return 0; return 1; },
    ou: function () { for (var i = 0; i < arguments.length; i++) if (arguments[i]) return 1; return 0; },
    non: function (x) { return x ? 0 : 1; }
  };

  function evaluer(n, vars) {
    switch (n.k) {
      case 'n': return n.v;
      case 'v':
        if (!Object.prototype.hasOwnProperty.call(vars, n.name)) throw new Error('Variable inconnue : ' + n.name);
        return vars[n.name];
      case 'u': return -evaluer(n.a, vars);
      case 'b':
        var a = evaluer(n.a, vars), b = evaluer(n.b, vars);
        switch (n.op) {
          case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': return a / b;
          case '^': return Math.pow(a, b);
          case '<': return a < b ? 1 : 0; case '>': return a > b ? 1 : 0;
          case '<=': return a <= b ? 1 : 0; case '>=': return a >= b ? 1 : 0;
          case '==': return a === b ? 1 : 0; case '!=': return a !== b ? 1 : 0;
        }
        break;
      case 'f':
        if (!Object.prototype.hasOwnProperty.call(FONCTIONS, n.name)) throw new Error('Fonction inconnue : ' + n.name);
        return FONCTIONS[n.name].apply(null, n.args.map(function (x) { return evaluer(x, vars); }));
    }
    throw new Error('Formule invalide');
  }

  var cache = {};
  function compiler(f) { return cache[f] || (cache[f] = analyser(f)); }

  /* ---------- Les étapes du calcul (formules d'origine) ---------- */
  var ETAPES = [
    { id: 'coef_tva', libelle: 'Coefficient de TVA', fmt: 'nb', formule: '1 + tva / 100',
      explication: "Sert à passer d'un montant TTC à un montant HT : on divise par ce coefficient. Avec 20 % de TVA, il vaut 1,20." },
    { id: 'cout_pochette', libelle: "Coût d'une pochette (HT)", fmt: 'eur', formule: 'planches * c_planche + anti_scan * c_anti_scan + si(perso, c_perso, c_cartonnage) + portecle * c_portecle',
      explication: "Coût matière d'une pochette : nombre de photos × coût d'une planche, plus l'anti-scan si coché, plus la pochette personnalisée OU cartonnée (jamais les deux), plus le porte-clé si inclus." },
    { id: 'invendues', libelle: 'Pochettes invendues', fmt: 'int', formule: 'max(fabriquees - vendues, 0)',
      explication: "Pochettes fabriquées moins pochettes vendues. Information seulement : leur coût est déjà compté dans la fabrication." },
    { id: 'cout_matiere', libelle: 'Fabrication des pochettes', fmt: 'eur', formule: 'fabriquees * cout_pochette',
      explication: "On paie toutes les pochettes fabriquées, vendues ou non : nombre fabriqué × coût d'une pochette." },
    { id: 'ca_ttc', libelle: "Chiffre d'affaires TTC", fmt: 'eur', formule: 'vendues * prix_ttc + recommandes',
      explication: "Ventes encaissées : pochettes vendues × prix TTC, plus les recommandes (déjà saisies en TTC)." },
    { id: 'ca_ht', libelle: "Chiffre d'affaires HT", fmt: 'eur', formule: 'ca_ttc / coef_tva',
      explication: "Le CA TTC ramené hors taxes. C'est sur ce montant que sont calculées les commissions et le bénéfice." },
    { id: 'com_ecole', libelle: "Commission versée à l'école", fmt: 'eur', formule: 'ca_ht * commission / 100',
      explication: "Pourcentage du CA HT reversé à l'école. Choix retenu : calcul sur le HT, comme dans le tableur Excel (l'ancien script le prenait sur le TTC, ce qui mélangeait HT et TTC)." },
    { id: 'com_web', libelle: 'Commission vente en ligne', fmt: 'eur', formule: 'web * ca_ht * commission_web / 100',
      explication: "Appliquée uniquement si la case « vente en ligne » est cochée : pourcentage du CA HT retenu par la plateforme." },
    { id: 'net_commissions', libelle: 'CA HT après commissions', fmt: 'eur', formule: 'ca_ht - com_ecole - com_web',
      explication: "Ce qui reste du chiffre d'affaires HT une fois les commissions retirées, avant vos propres coûts." },
    { id: 'h_photo', libelle: 'Temps de prise de vue', fmt: 'h', formule: 'si(heures_manuelles > 0, heures_manuelles, (eleves * sec_par_eleve + classes * sec_par_classe) / 3600)',
      explication: "Si vous saisissez des heures de prise de vue, elles sont utilisées telles quelles. Sinon : élèves × temps par élève + classes × temps par classe, converti en heures." },
    { id: 'h_trait', libelle: 'Temps de traitement des photos', fmt: 'h', formule: 'h_photo * coef_traitement',
      explication: "Le traitement (retouches, tri) est estimé en multipliant le temps de prise de vue par un coefficient réglable dans l'onglet Tarifs." },
    { id: 'h_poch', libelle: 'Temps de mise en pochettes', fmt: 'h', formule: 'eleves * sec_pochette / 3600',
      explication: "Nombre d'élèves × temps de mise en pochette par élève, converti en heures." },
    { id: 'h_route', libelle: 'Temps de trajet', fmt: 'h', formule: 'si(vitesse_kmh > 0, trajet * distance / max(vitesse_kmh, 0.0001), 0)',
      explication: "Distance aller-retour ÷ vitesse moyenne, seulement si la case « compter le temps de trajet » est cochée." },
    { id: 'h_total', libelle: 'Temps total', fmt: 'h', formule: 'h_photo + h_trait + h_poch + h_route',
      explication: "Somme des quatre temps de travail." },
    { id: 'cout_personnel', libelle: 'Coût du personnel', fmt: 'eur', formule: 'si(photographe, forfait_photographe, h_total * taux_horaire)',
      explication: "Temps total × taux horaire. Si « photographe extérieur » est coché, le forfait remplace tout le coût de personnel (règle de l'ancien script, conservée)." },
    { id: 'cout_deplacement', libelle: 'Coût de déplacement', fmt: 'eur', formule: 'distance * prix_km',
      explication: "Distance aller-retour × coût au kilomètre." },
    { id: 'cout_livraison', libelle: 'Coût de livraison', fmt: 'eur', formule: 'livraison * forfait_livraison',
      explication: "Forfait de livraison (HT), seulement si la case est cochée." },
    { id: 'cout_total', libelle: 'Total des coûts (HT)', fmt: 'eur', formule: 'cout_matiere + cout_personnel + cout_deplacement + cout_livraison',
      explication: "Fabrication + personnel + déplacement + livraison." },
    { id: 'benefice', libelle: 'Bénéfice HT', fmt: 'eur', formule: 'ca_ht - com_ecole - com_web - cout_total',
      explication: "Résultat final : CA HT, moins les commissions, moins tous les coûts." },
    { id: 'marge', libelle: 'Marge', fmt: 'pct', formule: 'si(ca_ht > 0, benefice / ca_ht * 100, 0)',
      explication: "Part du CA HT qui reste en bénéfice (bénéfice ÷ CA HT)." },
    { id: 'benef_eleve', libelle: 'Bénéfice par élève', fmt: 'eur', formule: 'si(eleves > 0, benefice / eleves, 0)',
      explication: "Bénéfice divisé par le nombre d'élèves de l'école : pratique pour comparer des écoles de tailles différentes." },
    { id: 'benef_vendue', libelle: 'Bénéfice par pochette vendue', fmt: 'eur', formule: 'si(vendues > 0, benefice / vendues, 0)',
      explication: "Bénéfice divisé par le nombre de pochettes vendues." },
    { id: 'taux_vente', libelle: 'Taux de vente', fmt: 'pct', formule: 'si(eleves > 0, vendues / eleves * 100, 0)',
      explication: "Pochettes vendues ÷ nombre d'élèves : la part des familles qui achètent." },
    { id: 'taux_net', libelle: 'Part conservée après commissions', fmt: 'nb', formule: '1 - (commission + web * commission_web) / 100',
      explication: "Intermédiaire du seuil de rentabilité : la fraction d'un euro de CA HT qui vous reste après les commissions." },
    { id: 'marge_unitaire', libelle: "Marge d'une pochette vendue", fmt: 'eur', formule: 'prix_ttc / coef_tva * taux_net',
      explication: "Intermédiaire du seuil : prix HT d'une pochette × part conservée après commissions." },
    { id: 'recommandes_net', libelle: 'Recommandes nettes', fmt: 'eur', formule: 'recommandes / coef_tva * taux_net',
      explication: "Intermédiaire du seuil : les recommandes ramenées en HT, après commissions." },
    { id: 'seuil', libelle: 'Seuil de rentabilité (pochettes)', fmt: 'seuil', formule: 'si(marge_unitaire > 0, max(0, (cout_total - recommandes_net) / max(marge_unitaire, 0.0000001)), -1)',
      explication: "Nombre de pochettes à vendre pour couvrir tous les coûts (fabrication, personnel, déplacement, livraison). Vaut -1 si les prix ne permettent jamais d'y arriver." },
    { id: 'seuil_pct', libelle: 'Seuil en % des élèves', fmt: 'pct', formule: 'si(eleves > 0, seuil / eleves * 100, 0)',
      explication: "Le seuil de rentabilité exprimé en pourcentage du nombre d'élèves." }
  ];

  var SPEC_TARIFS = [
    { titre: 'Paramètres généraux', section: 'generaux', champs: [
      { cle: 'tva', libelle: 'TVA sur les ventes', unite: '%', aide: "Taux de TVA appliqué aux ventes. Sert à convertir le TTC en HT." },
      { cle: 'taux_horaire', libelle: 'Taux horaire (personnel)', unite: '€/h', aide: "Coût d'une heure de travail, utilisé pour valoriser le temps passé (prise de vue, traitement, mise en pochettes, trajet)." },
      { cle: 'prix_km', libelle: 'Coût au kilomètre', unite: '€/km', aide: "Coût d'un kilomètre parcouru (véhicule), appliqué à la distance aller-retour." },
      { cle: 'forfait_photographe', libelle: 'Forfait photographe extérieur', unite: '€', aide: "Montant payé à un photographe extérieur. Remplace alors tout le coût de personnel." },
      { cle: 'forfait_livraison', libelle: 'Forfait livraison (HT)', unite: '€', aide: "Coût fixe de livraison, ajouté si la case « livraison » est cochée." },
      { cle: 'commission_web', libelle: 'Commission vente en ligne (sur CA HT)', unite: '%', aide: "Pourcentage retenu sur le CA HT quand une partie des ventes passe par la plateforme en ligne." }
    ] },
    { titre: 'Temps de travail', section: 'temps', champs: [
      { cle: 'sec_par_eleve', libelle: 'Prise de vue : temps par élève', unite: 'sec', aide: "Temps moyen de prise de vue pour un élève, en secondes." },
      { cle: 'sec_par_classe', libelle: 'Prise de vue : temps par classe', unite: 'sec', aide: "Temps supplémentaire par classe (photo de groupe, installation), en secondes." },
      { cle: 'coef_traitement', libelle: 'Traitement : coefficient × temps de prise de vue', unite: '×', aide: "Le temps de traitement des photos vaut ce coefficient × le temps de prise de vue." },
      { cle: 'sec_pochette', libelle: 'Mise en pochette : temps par élève', unite: 'sec', aide: "Temps pour préparer la pochette d'un élève, en secondes." },
      { cle: 'vitesse_kmh', libelle: 'Vitesse moyenne de trajet', unite: 'km/h', aide: "Sert à convertir la distance aller-retour en temps de trajet." }
    ] },
    { titre: 'Coûts matière (HT)', section: 'matiere', champs: [
      { cle: 'planche', libelle: "Coût d'une planche / photo", unite: '€', aide: "Coût d'une photo ou planche imprimée (papier, encre, chimie)." },
      { cle: 'cartonnage', libelle: 'Pochette cartonnée', unite: '€', aide: "Coût d'une pochette cartonnée standard (utilisée quand « personnalisée » n'est pas cochée)." },
      { cle: 'anti_scan', libelle: 'Pochette anti-scan', unite: '€', aide: "Surcoût de la protection anti-scan, si cochée." },
      { cle: 'perso', libelle: 'Pochette personnalisée', unite: '€', aide: "Coût d'une pochette personnalisée (remplace la cartonnée)." },
      { cle: 'portecle', libelle: 'Porte-clé', unite: '€', aide: "Coût d'un porte-clé, si inclus dans la pochette." }
    ] }
  ];

  var DETAILS = [
    { titre: 'Pochettes', lignes: ['cout_pochette', 'invendues', 'taux_vente'] },
    { titre: "Chiffre d'affaires", lignes: ['ca_ttc', 'ca_ht', 'com_ecole', 'com_web', 'net_commissions'] },
    { titre: 'Coûts (HT)', lignes: ['cout_matiere', 'cout_personnel', 'cout_deplacement', 'cout_livraison', 'cout_total'] },
    { titre: 'Temps de travail', lignes: ['h_photo', 'h_trait', 'h_poch', 'h_route', 'h_total'] },
    { titre: 'Rentabilité', lignes: ['benefice', 'benef_eleve', 'benef_vendue', 'marge'] }
  ];

  var GUIDES = [
    { id: 'g_fonctionnement', titre: 'Comment fonctionne le programme', tags: 'guide', texte:
      "Le programme calcule le bénéfice d'une opération photo scolaire.\n\n1. Onglet Tarifs : ce qui change rarement (coûts, temps de travail, formules de pochette).\n2. Onglet Simulation : ce qui change d'une école à l'autre (élèves, ventes, distance). Le résultat se met à jour à chaque frappe.\n3. Bouton « Enregistrer cette école » : garde la simulation dans l'onglet Écoles pour comparer.\n4. Onglet Aide : explique chaque calcul. Onglet Formules : permet de corriger un calcul. Onglet Réglages : transfert des données, IA, sauvegarde." },
    { id: 'g_donnees', titre: 'Où sont mes données ? Qui peut les voir ?', tags: 'guide données confidentialité', texte:
      "Vos tarifs, vos écoles et vos formules modifiées sont enregistrés uniquement dans le navigateur de l'appareil que vous utilisez. Ils ne sont jamais envoyés à GitHub ni à un serveur. Le code de l'application est public, mais il ne contient aucune de vos valeurs. Pour retrouver vos données sur un autre appareil, utilisez l'export/import (Réglages)." },
    { id: 'g_transfert', titre: 'Transférer les données entre téléphone et PC', tags: 'guide transfert export import', texte:
      "Réglages > Exporter : crée un fichier (ou un code à copier-coller). Sur l'autre appareil : Réglages > Importer. Vous pouvez protéger le fichier par un mot de passe : il est alors chiffré dans l'appareil avant d'être partagé. Les clés d'IA ne sont jamais exportées. Conseil : exportez après chaque journée d'école et rangez le fichier dans OneDrive." },
    { id: 'g_install', titre: "Installer sur l'écran d'accueil et travailler hors connexion", tags: 'guide installation hors connexion téléphone', texte:
      "Ouvrez le lien une première fois avec du réseau. Android (Chrome) : menu > Installer l'application. iPhone : Partager > Sur l'écran d'accueil. Ensuite l'application marche sans Internet. Sur iPhone, installer sur l'écran d'accueil protège aussi vos données (Safari peut effacer les données d'un site non installé après 7 jours sans visite)." },
    { id: 'g_jeux', titre: 'Jeux de tarifs', tags: 'guide tarifs jeux', texte:
      "Un jeu de tarifs est un ensemble complet de valeurs (coûts, temps, formules de pochette). Vous pouvez en avoir plusieurs (par exemple une année ou un scénario différent) et choisir celui qui sert aux calculs dans l'onglet Tarifs. « Dupliquer » permet de tester des variantes sans perdre l'original." },
    { id: 'g_formules', titre: 'Corriger un calcul', tags: 'guide formules modifier historique', texte:
      "Onglet Formules : chaque calcul est une formule modifiable (par exemple ca_ht = ca_ttc / coef_tva). Modifiez-la, cliquez Tester pour voir le résultat avant/après sur la simulation en cours, puis Appliquer. Chaque changement est inscrit dans l'historique avec la date, l'ancienne formule et un motif, et peut être annulé. Séparateur décimal : le point. Fonctions : max, min, round, ceil, floor, abs, sqrt, si(condition, a, b), et, ou, non. Les cases à cocher valent 1 (cochée) ou 0." },
    { id: 'g_ia', titre: "L'IA : options gratuites et limites", tags: 'guide ia intelligence artificielle', texte:
      "L'IA est facultative : l'application fonctionne sans. Elle ne modifie jamais un calcul toute seule : elle propose, vous testez, vous acceptez. Options : IA dans le navigateur (gratuite, sans installation, mais téléchargement lourd au premier usage et lente sur un téléphone ancien), clé gratuite Google AI Studio (Gemini, soumise à des limites de requêtes), Ollama sur PC (nécessite d'autoriser l'adresse du site), ou tout service compatible OpenAI avec votre clé. Les formules (pas vos écoles) sont envoyées au service choisi." },
    { id: 'g_seuil', titre: 'Seuil de rentabilité', tags: 'guide seuil', texte:
      "C'est le nombre de pochettes à vendre pour que le bénéfice soit nul : tous les coûts divisés par la marge d'une pochette vendue (prix HT après commissions). En dessous, l'opération perd de l'argent. Voir les fiches « marge_unitaire » et « seuil »." },
    { id: 'n_ht', titre: 'Décision : commission calculée sur le HT', tags: 'note décision commission', texte:
      "L'ancien script calculait la commission sur le CA TTC puis la retirait d'un CA HT. La version actuelle la calcule sur le CA HT, comme dans le tableur Excel. Si le contrat avec l'école prévoit un autre mode de calcul, modifiez la formule com_ecole dans l'onglet Formules." },
    { id: 'n_photographe', titre: 'Décision : le photographe extérieur remplace tout le personnel', tags: 'note décision photographe', texte:
      "Avec « photographe extérieur », le forfait remplace le coût de personnel complet (prise de vue, traitement, mise en pochettes, trajet), comme dans l'ancien script. Le déplacement reste compté. Modifiable dans la formule cout_personnel." }
  ];

  /* ---------- Variables, calcul, alertes ---------- */
  function variablesDe(e, jeu) {
    var v = {}, k;
    for (k in jeu.generaux) v[k] = Number(jeu.generaux[k]) || 0;
    for (k in jeu.temps) v[k] = Number(jeu.temps[k]) || 0;
    for (k in jeu.matiere) v['c_' + k] = Number(jeu.matiere[k]) || 0;
    for (k in e) v[k] = (typeof e[k] === 'boolean') ? (e[k] ? 1 : 0) : (Number(e[k]) || 0);
    return v;
  }

  function alertes(e, r) {
    var a = [];
    if (e.vendues > e.fabriquees) a.push('Plus de pochettes vendues que fabriquées.');
    if (e.eleves > 0 && e.vendues > e.eleves) a.push("Plus de pochettes vendues que d'élèves.");
    if (e.commission > 100) a.push('Commission école supérieure à 100 %.');
    return a;
  }

  function calculer(entrees, jeu, perso) {
    var vars = variablesDe(entrees, jeu), res = {};
    ETAPES.forEach(function (et) {
      var f = (perso && perso[et.id]) || et.formule;
      try {
        var val = evaluer(compiler(f), vars);
        if (!isFinite(val)) throw new Error('résultat non défini (division par zéro ?)');
        vars[et.id] = val; res[et.id] = val;
      } catch (err) {
        var x = new Error(err.message); x.etape = et; throw x;
      }
    });
    res.alertes = alertes(entrees, res);
    return res;
  }

  /* ---------- Formats ---------- */
  function eur(x, d) {
    d = (d === undefined) ? 2 : d;
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
  }
  function entier(x) { return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(x); }
  function nb(x) { return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 4 }).format(x); }
  function pct(x) { return new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x) + ' %'; }
  function heures(x) {
    var h = Math.floor(x), m = Math.round((x - h) * 60);
    if (m === 60) { h++; m = 0; }
    return h + ' h ' + (m < 10 ? '0' : '') + m;
  }
  function seuil(x) { return x < 0 ? 'impossible' : entier(Math.ceil(x - 1e-9)) + ' pochettes'; }
  var FORMATS = { eur: eur, int: entier, nb: nb, pct: pct, h: heures, seuil: seuil };
  function formater(fmt, x) { return (FORMATS[fmt] || nb)(x); }

  function lireNombre(texte, libelle) {
    var t = String(texte == null ? '' : texte).trim().replace(/\s/g, '').replace(',', '.').replace('€', '');
    if (t === '') return 0;
    var v = Number(t);
    if (!isFinite(v)) throw new Error('« ' + libelle + ' » : valeur invalide');
    if (v < 0) throw new Error('« ' + libelle + ' » ne peut pas être négatif');
    return v;
  }

  /* ---------- Aide : articles et recherche ---------- */
  function normaliser(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }

  function construireArticles(jeu, perso, res, notes) {
    var arts = [];
    GUIDES.forEach(function (g) { arts.push({ id: g.id, type: g.id.charAt(0) === 'n' ? 'note' : 'guide', titre: g.titre, texte: g.texte, cles: g.tags }); });
    (notes || []).forEach(function (n, i) { arts.push({ id: 'np' + i, type: 'note', titre: n.titre, texte: n.texte, cles: 'note décision ' + (n.cles || '') }); });
    ETAPES.forEach(function (e) {
      var f = (perso && perso[e.id]) || e.formule;
      var val = res && res[e.id] !== undefined ? formater(e.fmt, res[e.id]) : '';
      arts.push({ id: 'e_' + e.id, type: 'calcul', titre: e.libelle, etape: e, formule: f, modifiee: !!(perso && perso[e.id]), valeur: val,
        texte: e.explication + ' Formule : ' + e.id + ' = ' + f, cles: e.id + ' calcul formule' });
    });
    SPEC_TARIFS.forEach(function (s) {
      s.champs.forEach(function (c) {
        var v = jeu && jeu[s.section] ? jeu[s.section][c.cle] : '';
        arts.push({ id: 't_' + c.cle, type: 'tarif', titre: c.libelle, valeur: (v === '' || v === undefined) ? '' : nb(v) + ' ' + c.unite,
          texte: c.aide, cles: c.cle + ' tarif paramètre ' + s.titre });
      });
    });
    return arts;
  }

  function chercher(arts, q) {
    var mots = normaliser(q).split(/\s+/).filter(Boolean);
    if (!mots.length) return arts;
    var sortie = [];
    arts.forEach(function (a) {
      var titre = normaliser(a.titre), corps = normaliser(a.texte + ' ' + (a.cles || '')), score = 0, ok = true;
      mots.forEach(function (m) {
        var inT = titre.indexOf(m) >= 0, inC = corps.indexOf(m) >= 0;
        if (!inT && !inC) ok = false;
        score += (inT ? 3 : 0) + (inC ? 1 : 0);
      });
      if (ok) sortie.push({ a: a, s: score });
    });
    sortie.sort(function (x, y) { return y.s - x.s; });
    return sortie.map(function (x) { return x.a; });
  }

  function jeuNeutre() {
    return {
      generaux: { tva: 20, taux_horaire: 0, prix_km: 0, forfait_photographe: 0, forfait_livraison: 0, commission_web: 0 },
      temps: { sec_par_eleve: 0, sec_par_classe: 0, coef_traitement: 1, sec_pochette: 0, vitesse_kmh: 80 },
      matiere: { planche: 0, cartonnage: 0, anti_scan: 0, perso: 0, portecle: 0 },
      formules: [{ nom: 'Formule 1', prix_ttc: 0, planches: 0 }]
    };
  }

  var api = {
    ETAPES: ETAPES, SPEC_TARIFS: SPEC_TARIFS, DETAILS: DETAILS, GUIDES: GUIDES,
    calculer: calculer, analyser: analyser, evaluer: evaluer, compiler: compiler,
    formater: formater, eur: eur, entier: entier, nb: nb, pct: pct, heures: heures, lireNombre: lireNombre,
    construireArticles: construireArticles, chercher: chercher, normaliser: normaliser, jeuNeutre: jeuNeutre
  };
  root.PMS = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
