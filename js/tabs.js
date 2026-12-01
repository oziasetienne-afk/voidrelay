/* AI Fight League — page /tabs (30/11/2026).
   Lit GET /api/tabs (functions/api/tabs.js) et remplit le DOM UNIQUEMENT avec
   textContent : un nom de combattant ou un pseudo piégé ("<script>", "<img onerror>")
   s'affiche en texte brut, jamais interprété. Aucune saisie, aucun appel tiers. */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var nf = function (n) { return Number(n || 0).toLocaleString("fr-FR"); };

  function cellule(tr, txt, num) {
    var td = document.createElement("td");
    td.textContent = txt == null ? "" : String(txt);
    if (num) td.className = "n";
    tr.appendChild(td);
  }
  function vider(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  function ligneVide(tb, cols, txt) {
    var tr = document.createElement("tr"), td = document.createElement("td");
    td.colSpan = cols; td.textContent = txt; tr.appendChild(td); tb.appendChild(tr);
  }
  function tuile(parent, valeur, libelle) {
    var d = document.createElement("div"), b = document.createElement("b"), s = document.createElement("span");
    d.className = "st-tuile"; b.textContent = valeur; s.textContent = libelle;
    d.appendChild(b); d.appendChild(s); parent.appendChild(d);
  }
  function etat(txt) { $("tb-etat").textContent = txt; }

  function afficher(d) {
    var tu = $("tb-tuiles"); vider(tu);
    tuile(tu, nf(d.combats_total), "combats joués");
    tuile(tu, nf(d.jackpot), "pièces dans la cagnotte");
    tuile(tu, nf(d.chat) + " – " + nf(d.ia), "le chat contre l'IA");
    if (d.coupe) tuile(tu, d.coupe, "dernier vainqueur de la coupe du soir");
    if (d.roster) tuile(tu, nf(d.roster), "combattants au roster");
    if (d.arenes) tuile(tu, nf(d.arenes), "arènes en rotation");

    // Plateau tournant (01/12/2026) : textContent partout, comme le reste de la page.
    var sp = $("tb-plateau-bloc"), tpl = $("tb-plateau");
    if (sp && tpl) {
      vider(tpl);
      (d.plateau || []).forEach(function (u) {
        var tr = document.createElement("tr");
        cellule(tr, u.nom); cellule(tr, u.univers || "–"); cellule(tr, u.palier === "?" ? "placement" : u.palier);
        cellule(tr, u.depuis ? new Date(u.depuis * 1000).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "–", true);
        tpl.appendChild(tr);
      });
      sp.hidden = !tpl.firstChild;
      var info = $("tb-plateau-info");
      if (info) {
        var morceaux = [];
        if (d.univers && d.univers.length) morceaux.push("Univers en jeu : " + d.univers.join(", ") + ".");
        if (d.prochain_echange) morceaux.push("Prochain échange de combattants vers " + new Date(d.prochain_echange * 1000).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) + ".");
        info.textContent = morceaux.join(" ");
      }
    }

    var tl = $("tb-ligue"); vider(tl);
    (d.ligue || []).forEach(function (u, i) {
      var tr = document.createElement("tr");
      cellule(tr, i + 1); cellule(tr, u.nom); cellule(tr, u.palier); cellule(tr, nf(u.elo), true);
      cellule(tr, nf(u.v), true); cellule(tr, nf(u.d), true); cellule(tr, nf(u.ko), true);
      tl.appendChild(tr);
    });
    if (!tl.firstChild) ligneVide(tl, 7, "Pas encore de classement.");

    var tc = $("tb-combats"); vider(tc);
    (d.combats || []).forEach(function (c) {
      var tr = document.createElement("tr");
      cellule(tr, c.r); cellule(tr, c.b);
      cellule(tr, c.g === "rouge" ? c.r : c.g === "bleu" ? c.b : "Nul");
      cellule(tr, (c.duree ? c.duree + " s" : "–") + (c.ko ? " · K.O." : ""), true);
      tc.appendChild(tr);
    });
    if (!tc.firstChild) ligneVide(tc, 4, "Aucun combat récent.");

    var tp = $("tb-parieurs"); vider(tp);
    (d.parieurs || []).forEach(function (p, i) {
      var tr = document.createElement("tr");
      cellule(tr, i + 1); cellule(tr, p.pseudo); cellule(tr, nf(p.solde), true);
      tp.appendChild(tr);
    });
    if (!tp.firstChild) ligneVide(tp, 3, "Personne n'a encore parié.");

    var age = d.recu ? Math.max(0, Math.round(Date.now() / 1000 - d.recu)) : null;
    etat(age === null ? "" : age < 600 ? "Mis à jour il y a " + (age < 60 ? age + " s" : Math.round(age / 60) + " min") + "."
      : "Le live est peut-être en pause : dernière mise à jour il y a " + Math.round(age / 60) + " min.");
  }

  function charger() {
    fetch("/api/tabs", { cache: "no-store", credentials: "omit" })
      .then(function (r) { if (r.status === 204) return null; if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(function (d) { if (d) afficher(d); else etat("Les stats arrivent dès que le live envoie son premier instantané."); })
      .catch(function () { etat("Stats momentanément indisponibles."); });
  }
  charger();
  setInterval(charger, 60000);
})();
