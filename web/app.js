// Web-App: Anmelden, Navigation (#heute, #uebungen, #einstellungen; der Verlauf steckt im Kalender auf „Heute“) und Uhr verbinden.
import { api, db, dropCache, msg } from "./lib.js";
import { flushQueue } from "./run.js";
import { VERSION } from "./version.js";
import { einstellungen } from "./views/einstellungen.js";
import { heute } from "./views/heute.js";
import { uebungen } from "./views/uebungen.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
// Aufruf aus der Pebble-App (Einstellungen): ?pebble=1, im Emulator zusätzlich return_to
const fromPebble = params.has("pebble") || params.has("return_to");

const VIEWS = {
  heute: [null, heute],
  uebungen: ["Übungen", uebungen],
  einstellungen: ["Plan & Einstellungen", einstellungen],
};

let user = null;

async function route() {
  if (!user || fromPebble) return;
  const name = location.hash.slice(1) in VIEWS ? location.hash.slice(1) : "heute";
  const [title, render] = VIEWS[name];
  $("title").textContent = title ?? "";
  $("title").hidden = !title;
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("on", a.hash === `#${name}`));
  const view = $("view");
  view.replaceChildren();
  $("hero").replaceChildren(); // dunkles Kopfband: nur „Heute“ und Training füllen es
  try {
    await render(view, $("hero"));
  } catch (e) {
    view.replaceChildren();
    view.append(Object.assign(document.createElement("p"), { className: "msg err", textContent: e.message }));
  }
}

async function show() {
  const { data } = await db.auth.getSession();
  const changed = (data.session?.user?.id ?? null) !== (user?.id ?? null);
  user = data.session?.user ?? null;
  $("login").hidden = !!user;
  $("pebble").hidden = !(user && fromPebble);
  $("top").hidden = $("view").hidden = $("foot").hidden = !user || fromPebble;
  if (!user || fromPebble) {
    $("title").hidden = true;
    $("hero").replaceChildren();
  }
  if (user) {
    $("who").textContent = $("foot-who").textContent = user.email;
    if (!fromPebble && changed) {
      flushQueue().catch(() => {}); // offline beendete Einheiten nachreichen
      route();
    }
  }
}

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  msg($("login-msg"), "Melde an …");
  const { error } = await db.auth.signInWithPassword({ email: $("email").value, password: $("password").value });
  if (error) {
    return msg($("login-msg"), error.message === "Invalid login credentials" ? "E-Mail oder Passwort falsch" : error.message, true);
  }
  msg($("login-msg"), "");
});

$("signup").addEventListener("click", async () => {
  if (!$("login-form").reportValidity()) return;
  msg($("login-msg"), "Lege Konto an …");
  const { data, error } = await db.auth.signUp({
    email: $("email").value,
    password: $("password").value,
    options: { emailRedirectTo: location.origin + location.pathname },
  });
  if (error) return msg($("login-msg"), error.message, true);
  if (!data.session) msg($("login-msg"), "Fast fertig: Bitte den Link in der Bestätigungs-Mail öffnen, dann hier anmelden.");
});

$("connect").addEventListener("click", async () => {
  $("connect").disabled = true;
  msg($("pebble-msg"), "Erzeuge Schlüssel …");
  try {
    const { token } = await api("token", { method: "POST", body: { kind: "watch", name: "Pebble" } });
    const back = params.get("return_to") ?? "pebblejs://close#";
    location.href = back + encodeURIComponent(JSON.stringify({ token }));
  } catch (e) {
    msg($("pebble-msg"), e.message, true);
    $("connect").disabled = false;
  }
});

const logout = async (e) => {
  e?.preventDefault();
  dropCache(); // Daten des alten Kontos nicht auf dem Gerät lassen
  await db.auth.signOut();
};
$("logout").addEventListener("click", logout);
$("pebble-logout").addEventListener("click", logout);

window.addEventListener("hashchange", route);
db.auth.onAuthStateChange(() => setTimeout(show));
show();

// App auf dem Gerät ablegen (offline starten, Home-Bildschirm)
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
document.getElementById("ver").textContent = `Version ${VERSION}`;

// Höhe der unteren Navigation messen (je nach iPhone/Safari/App anders) – Speicher- und Pausenleiste sitzen direkt darauf
const nav = document.getElementById("top");
const setNavH = () => {
  const fixed = getComputedStyle(nav).position === "fixed" && !nav.hidden;
  document.documentElement.style.setProperty("--navh", `${fixed ? nav.offsetHeight : 0}px`);
};
new ResizeObserver(setNavH).observe(nav);
addEventListener("resize", setNavH);
setNavH();
