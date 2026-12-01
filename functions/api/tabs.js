// VoidRelay — stats publiques de l'AI Fight League (live Twitch TABS), 30/11/2026.
//
// LE BESOIN. Le chat Twitch demande les classements et les stats ; le serveur de
// suivi du live ne tourne que sur le réseau privé de l'admin. Cette fonction sert
// un INSTANTANÉ public, en lecture seule, poussé par le Mac du live.
//
// MODÈLE DE MENACE (dépôt public, page publique) :
//  - Personne d'autre que le Mac ne peut écrire : POST signé HMAC-SHA256 avec le
//    secret Cloudflare TABS_TOKEN (jamais dans le dépôt), horodatage à ±5 min
//    (rejeu impossible au-delà), comparaison en temps constant.
//  - Même avec le secret, on ne stocke que ce que le schéma connaît : liste
//    blanche de champs, chaînes tronquées, caractères de contrôle et < > retirés,
//    nombres bornés, tableaux plafonnés. Un champ inconnu disparaît.
//  - La page /tabs n'affiche ces données qu'en textContent (jamais innerHTML) :
//    un nom piégé comme "<script>" ou "<size=500>" s'affiche en texte brut.
//  - Aucune donnée personnelle : pseudos Twitch publics et pièces virtuelles.
//
//   GET  /api/tabs  → dernier instantané (cache 30 s), 204 s'il n'y en a pas
//   POST /api/tabs  → X-Tabs-Time, X-Tabs-Sig = hex(HMAC(TABS_TOKEN, time + "." + corps))
//
// Stockage : la base D1 « BUILDS » déjà liée (une table de plus, posée au premier
// appel, comme evt.js) — aucun passage par le tableau de bord pour la base.

const MAX_CORPS = 65536;
const FENETRE_S = 300;
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS tabs_stats (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL, t INTEGER NOT NULL)`,
];

function json(obj, status = 200, cache = "no-store") {
  return new Response(obj == null ? null : JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": cache, "X-Content-Type-Options": "nosniff" },
  });
}

// --- nettoyage strict ---------------------------------------------------------
export function texte(v, max = 40) {
  if (v === null || v === undefined) return "";
  return String(v)
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, "")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, max);
}
export function entier(v, min = 0, max = 1e12) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : 0;
}
function liste(v, max) { return Array.isArray(v) ? v.slice(0, max) : []; }

export function nettoyer(brut) {
  const o = brut && typeof brut === "object" ? brut : {};
  return {
    t: entier(o.t, 0, 4102444800),
    ligue: liste(o.ligue, 60).map((u) => ({
      nom: texte(u && u.nom), palier: texte(u && u.palier, 2), elo: entier(u && u.elo, 0, 99999),
      v: entier(u && u.v, 0, 1e7), d: entier(u && u.d, 0, 1e7), ko: entier(u && u.ko, 0, 1e7),
    })),
    combats: liste(o.combats, 20).map((c) => ({
      r: texte(c && c.r), b: texte(c && c.b),
      g: ["rouge", "bleu", "nul"].includes(c && c.g) ? c.g : "nul",
      ko: !!(c && c.ko), duree: entier(c && c.duree, 0, 3600),
    })),
    parieurs: liste(o.parieurs, 10).map((p) => ({ pseudo: texte(p && p.pseudo, 25), solde: entier(p && p.solde, 0, 1e12) })),
    coupe: texte(o.coupe, 60),
    jackpot: entier(o.jackpot, 0, 1e12),
    chat: entier(o.chat, 0, 1e7),
    ia: entier(o.ia, 0, 1e7),
    combats_total: entier(o.combats_total, 0, 1e9),
    // 01/12/2026 : roster tournant. Le plateau = les combattants tirés en ce moment par la ligue ;
    // les arènes et les univers changent tout seuls côté live. Mêmes règles : liste blanche, bornes.
    roster: entier(o.roster, 0, 1e5),
    arenes: entier(o.arenes, 0, 1e4),
    prochain_echange: entier(o.prochain_echange, 0, 4102444800),
    univers: liste(o.univers, 12).map((u) => texte(u, 30)).filter(Boolean),
    plateau: liste(o.plateau, 80).map((u) => ({
      nom: texte(u && u.nom), palier: texte(u && u.palier, 2), univers: texte(u && u.univers, 30),
      depuis: entier(u && u.depuis, 0, 4102444800),
    })),
  };
}

// --- signature ----------------------------------------------------------------
async function hmacHex(cle, msg) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(cle), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg));
  return [...new Uint8Array(s)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function egalTempsConstant(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function base(env) {
  const db = env && env.BUILDS;
  if (!db) return null;
  for (const ordre of SCHEMA) await db.prepare(ordre).run();
  return db;
}

export async function onRequestGet({ env }) {
  try {
    const db = await base(env);
    if (!db) return json({ erreur: "indisponible" }, 503);
    const r = await db.prepare("SELECT data, t FROM tabs_stats WHERE id = 1").first();
    if (!r) return json(null, 204);
    return new Response(r.data, {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=30", "X-Content-Type-Options": "nosniff" },
    });
  } catch (e) {
    return json({ erreur: "indisponible" }, 503);
  }
}

export async function onRequestPost({ request, env }) {
  const secret = env && env.TABS_TOKEN;
  if (!secret || secret.length < 32) return json({ erreur: "non configure" }, 503);
  const longueur = Number(request.headers.get("Content-Length") || 0);
  if (longueur > MAX_CORPS) return json({ erreur: "trop gros" }, 413);
  const corps = await request.text();
  if (corps.length > MAX_CORPS) return json({ erreur: "trop gros" }, 413);
  const t = Number(request.headers.get("X-Tabs-Time") || 0);
  if (!Number.isFinite(t) || Math.abs(Date.now() / 1000 - t) > FENETRE_S) return json({ erreur: "horodatage" }, 401);
  const attendu = await hmacHex(secret, String(Math.trunc(t)) + "." + corps);
  if (!egalTempsConstant(attendu, String(request.headers.get("X-Tabs-Sig") || "").toLowerCase())) return json({ erreur: "signature" }, 401);
  let brut;
  try { brut = JSON.parse(corps); } catch (e) { return json({ erreur: "json" }, 400); }
  const propre = nettoyer(brut);
  propre.recu = Math.trunc(Date.now() / 1000);
  try {
    const db = await base(env);
    if (!db) return json({ erreur: "indisponible" }, 503);
    await db.prepare("INSERT INTO tabs_stats (id, data, t) VALUES (1, ?1, ?2) ON CONFLICT(id) DO UPDATE SET data = excluded.data, t = excluded.t")
      .bind(JSON.stringify(propre), propre.recu).run();
    return json({ ok: true }, 200);
  } catch (e) {
    return json({ erreur: "stockage" }, 500);
  }
}

export function onRequest() {
  return json({ erreur: "methode" }, 405);
}
