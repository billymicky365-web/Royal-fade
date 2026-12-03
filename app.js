import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore, doc, collection, onSnapshot, setDoc, writeBatch, Timestamp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const app = initializeApp({
  apiKey: "AIzaSyCwRxyvnpR-sLoEVCX_iRB6XvCJO4A7zdQ",
  authDomain: "royal-fade.firebaseapp.com",
  projectId: "royal-fade",
  storageBucket: "royal-fade.firebasestorage.app",
  messagingSenderId: "224947688594",
  appId: "1:224947688594:web:cb324534e13018efce824b"
});
const auth = getAuth(app), db = getFirestore(app);

const $ = i => document.getElementById(i);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const btn = (x, c, fn) => { const b = el("button", c, x); b.type = "button"; b.onclick = fn; return b; };
const say = t => { $("msg").textContent = t; };
const CUTS = ["Dégradé bas", "Dégradé haut", "Afro taillé", "Boule à zéro", "Coupe et barbe", "Coupe enfant"];
const TZ = "Africa/Bujumbura", OFFSET = 2 * 36e5, DAY = 864e5;
const fmt = (ms, o) => new Date(ms).toLocaleString("fr-FR", { timeZone: TZ, ...o });
const label = ms => fmt(ms, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

let user = null, isAdmin = false, taken = new Set(), mine = null, all = [], photos = {};
let day = null, slot = null, cut = CUTS[0], busy = false, armed = "", loaded = {}, stops = [];

// Minuit (heure du Burundi) des 12 prochains jours ouvrables
function openDays() {
  const first = Math.floor((Date.now() + OFFSET) / DAY) * DAY, list = [];
  for (let i = 0; list.length < 12; i++) {
    const d = first + i * DAY;
    if (new Date(d).getUTCDay() !== 0) list.push(d - OFFSET);
  }
  return list;
}

function render() {
  const days = openDays();
  if (!days.includes(day)) day = days[0];
  $("days").replaceChildren(...days.map(d => btn(fmt(d, { weekday: "short", day: "numeric", month: "short" }), d === day ? "on" : "", () => { day = d; slot = null; render(); })));
  $("hours").replaceChildren(...[8, 9, 10, 11, 12, 13, 14, 15, 16].map(h => {
    const t = day + h * 36e5, off = taken.has(String(t)) || t <= Date.now();
    if (off && slot === t) slot = null;
    const b = btn(String(h).padStart(2, "0") + ":00", slot === t ? "on" : "", () => { slot = t; say(""); render(); });
    b.disabled = off;
    return b;
  }));
  const active = mine && mine.at.toMillis() > Date.now();
  $("pick").hidden = $("f").hidden = !!active;
  $("mine").hidden = !active;
  $("mine").replaceChildren();
  if (active) $("mine").append(el("h2", "", "Votre rendez-vous"), el("p", "", label(mine.at.toMillis())), el("p", "", mine.service), cancelButton(mine, "Annuler mon rendez-vous"));
  const ready = loaded.slots && loaded.mine;
  $("go").disabled = !ready || busy || !slot;
  $("go").textContent = busy ? "Réservation…" : slot ? "Réserver à " + fmt(slot, { hour: "2-digit", minute: "2-digit" }) : "Choisissez une heure";
  $("admin").hidden = !isAdmin;
  const next = all.filter(a => a.at.toMillis() + 36e5 > Date.now()).sort((a, b) => a.at.toMillis() - b.at.toMillis());
  $("agenda").replaceChildren(...(next.length ? next.map(a => {
    const c = el("div", "item"), tel = el("a", "", a.phone);
    tel.href = "tel:" + a.phone.replace(/[^\d+]/g, "");
    c.append(el("strong", "", label(a.at.toMillis())), el("span", "", a.name + " · " + a.service), tel);
    if (a.at.toMillis() > Date.now()) c.append(cancelButton(a, "Annuler ce rendez-vous"));
    return c;
  }) : [el("p", "mut", "Aucun rendez-vous à venir.")]));
}

function drawCuts() {
  $("cuts").replaceChildren(...CUTS.map((n, i) => {
    const b = btn("", cut === n ? "on" : "", () => { cut = n; drawCuts(); });
    b.setAttribute("aria-pressed", cut === n);
    if (photos["c" + i]) { const m = el("img"); m.src = photos["c" + i]; m.alt = ""; b.append(m); }
    b.append(el("span", "", n));
    return b;
  }));
}

function cancelButton(b, text) {
  const k = b.uid + b.slot;
  return btn(armed === k ? "Confirmer l'annulation" : text, "", async () => {
    if (armed !== k) { armed = k; render(); return; }
    armed = "";
    try {
      const w = writeBatch(db);
      w.delete(doc(db, "slots", b.slot));
      w.delete(doc(db, "bookings", b.uid));
      await w.commit();
      say("");
    } catch (e) { say("Annulation impossible. Vérifiez votre connexion."); }
    render();
  });
}

$("f").onsubmit = async e => {
  e.preventDefault();
  if (!slot || busy) return;
  if (!navigator.onLine) return say("Connectez-vous à internet pour réserver.");
  const id = String(slot), at = Timestamp.fromMillis(slot);
  const b = { uid: user.uid, slot: id, at, name: $("name").value.trim(), phone: $("phone").value.trim(), service: cut + " · " + $("formula").value };
  if (!b.name || !b.phone) return say("Indiquez votre nom et votre téléphone.");
  busy = true; say(""); render();
  try {
    const w = writeBatch(db);
    w.set(doc(db, "slots", id), { uid: user.uid, at });
    w.set(doc(db, "bookings", user.uid), b);
    await w.commit();
    slot = null;
  } catch (x) { say("Réservation refusée. Cette heure vient peut-être d'être prise."); }
  busy = false; render();
};

// Réduit la photo pour qu'elle tienne dans la base de données
async function shrink(file) {
  const img = await createImageBitmap(file), s = Math.min(img.width, img.height), c = document.createElement("canvas");
  c.width = c.height = 480;
  c.getContext("2d").drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 480, 480);
  return c.toDataURL("image/jpeg", 0.75);
}
$("photo").onchange = async () => {
  const f = $("photo").files[0];
  if (!f) return;
  $("up").textContent = "Envoi de la photo…";
  try { await setDoc(doc(db, "photos", $("which").value), { data: await shrink(f) }); $("up").textContent = "Photo ajoutée."; }
  catch (e) { $("up").textContent = "Envoi impossible. Essayez une autre photo."; }
  $("photo").value = "";
};
$("which").append(...CUTS.map((n, i) => { const o = el("option", "", n); o.value = "c" + i; return o; }));

$("login").onclick = async () => {
  say("");
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (e) { say("Connexion impossible (" + e.code + ")."); }
};
$("logout").onclick = () => signOut(auth);

const failed = () => say("Données inaccessibles. Vérifiez votre connexion puis rouvrez l'application.");

onAuthStateChanged(auth, u => {
  stops.forEach(f => f()); stops = [];
  user = u; isAdmin = false; taken = new Set(); mine = null; all = []; loaded = {}; slot = null;
  say("");
  $("signin").hidden = !!u;
  $("app").hidden = !u;
  if (!u) return;
  $("uid").textContent = u.uid;
  $("name").value = u.displayName || "";
  let stopAll = null;
  stops.push(
    onSnapshot(collection(db, "slots"), s => { taken = new Set(s.docs.map(d => d.id)); loaded.slots = true; render(); }, failed),
    onSnapshot(doc(db, "bookings", u.uid), s => { mine = s.exists() ? s.data() : null; loaded.mine = true; render(); }, failed),
    onSnapshot(collection(db, "photos"), s => { photos = Object.fromEntries(s.docs.map(d => [d.id, d.data().data])); drawCuts(); }, failed),
    onSnapshot(doc(db, "admins", u.uid), s => {
      isAdmin = s.exists();
      if (isAdmin && !stopAll) {
        stopAll = onSnapshot(collection(db, "bookings"), q => { all = q.docs.map(d => d.data()); render(); }, failed);
        stops.push(stopAll);
      }
      render();
    }, failed)
  );
  drawCuts(); render();
});
setInterval(() => { if (user) render(); }, 60000);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
