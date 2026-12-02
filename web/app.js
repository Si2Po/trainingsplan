import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { API, SUPABASE_KEY, SUPABASE_URL } from "./config.js";

const db = createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
// Aufruf aus der Pebble-App (Einstellungen): ?pebble=1, im Emulator zusätzlich return_to
const fromPebble = params.has("pebble") || params.has("return_to");

function msg(el, text, err = false) {
  el.textContent = text;
  el.classList.toggle("err", err);
}

async function api(path, body) {
  const { data } = await db.auth.getSession();
  const r = await fetch(API + path, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${data.session?.access_token}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Fehler ${r.status}`);
  return j;
}

async function show() {
  const { data } = await db.auth.getSession();
  const user = data.session?.user;
  $("login").hidden = !!user;
  $("home").hidden = !user;
  if (user) {
    $("who").textContent = user.email;
    $("pebble").hidden = !fromPebble;
    $("not-pebble").hidden = fromPebble;
  }
}

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  msg($("login-msg"), "Melde an …");
  const { error } = await db.auth.signInWithPassword({ email: $("email").value, password: $("password").value });
  if (error) return msg($("login-msg"), error.message === "Invalid login credentials" ? "E-Mail oder Passwort falsch" : error.message, true);
  msg($("login-msg"), "");
  show();
});

$("signup").addEventListener("click", async () => {
  const form = $("login-form");
  if (!form.reportValidity()) return;
  msg($("login-msg"), "Lege Konto an …");
  const { data, error } = await db.auth.signUp({
    email: $("email").value,
    password: $("password").value,
    options: { emailRedirectTo: location.origin + location.pathname },
  });
  if (error) return msg($("login-msg"), error.message, true);
  if (data.session) return show();
  msg($("login-msg"), "Fast fertig: Bitte den Link in der Bestätigungs-Mail öffnen, dann hier anmelden.");
});

$("connect").addEventListener("click", async () => {
  $("connect").disabled = true;
  msg($("home-msg"), "Erzeuge Schlüssel …");
  try {
    const { token } = await api("token", { kind: "watch", name: "Pebble" });
    const back = params.get("return_to") ?? "pebblejs://close#";
    location.href = back + encodeURIComponent(JSON.stringify({ token }));
  } catch (e) {
    msg($("home-msg"), e.message, true);
    $("connect").disabled = false;
  }
});

$("logout").addEventListener("click", async () => {
  await db.auth.signOut();
  show();
});

db.auth.onAuthStateChange(() => show());
show();
