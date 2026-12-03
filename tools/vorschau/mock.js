// Testkopie: erfundene Anmeldung + Antworten des Servers aus den Testdaten
localStorage.setItem("sb-ooobavjqffkmwpnwfhcc-auth-token", JSON.stringify({
  access_token: "test", refresh_token: "test", token_type: "bearer", expires_in: 3600, expires_at: 4102444800,
  user: { id: "u1", email: "test@example.invalid", aud: "authenticated", role: "authenticated" },
}));
const realFetch = window.fetch;
window.fetch = async (url, opt = {}) => {
  const u = String(url);
  const i = u.indexOf("/functions/v1/api/");
  if (i < 0) return realFetch(url, opt);
  const p = new URL(u);
  const path = p.pathname.split("/api/")[1];
  const m = window.MOCK;
  let body = { ok: true };
  if (path === "today") body = m.today;
  else if (path === "history") {
    const f = p.searchParams.get("from") ?? "0", t = p.searchParams.get("to") ?? "9";
    body = { sessions: m.sessions.filter((s) => s.day >= f && s.day <= t) };
  } else if (path === "profile") body = m.profile;
  else if (path === "tokens") body = m.tokens;
  else if (path === "token") body = { token: "BEISPIEL-schluessel-1234" };
  else if (path === "run") {
    // gemeinsame Einheit: Handy-Ereignisse sammeln, Uhr-Ereignisse (window.watch) zurückgeben
    const b = JSON.parse(opt.body);
    const R = (window.RUN ??= { pid: b.pid, mode: b.mode, started_at: b.started_at, web: [], watch: [], end: null });
    for (const e of b.events) if (!R.web.some((x) => x.seq === e.seq)) R.web.push(e);
    if (b.discard) R.end = { at: 0, saved: false, ups: [], discarded: true };
    if (b.events.some((e) => e.type === 8) && !R.end) R.end = { at: 0, saved: true, ups: ["Goblet Squat: 12 kg"] };
    const have = Math.min(b.have, R.watch.length);
    body = { ack: Math.max(0, ...b.events.map((e) => e.seq)), run: { pid: R.pid, mode: R.mode, started_at: R.started_at, end: R.end },
      remote: R.watch.slice(have), total: R.watch.length, watch: R.watch.length > 0 };
  }
  await new Promise((r) => setTimeout(r, 150));
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
};

// Uhr spielen: watch(2, item, set, wert) hakt einen Satz „auf der Uhr“ ab; watchEnd() beendet dort
let wseq = 0;
window.watch = (type, item, set, val, ago = 0) => {
  window.RUN.watch.push({ seq: ++wseq, type, item, set, val, t: Math.floor(Date.now() / 1000) - ago });
};
window.watchEnd = () => { window.RUN.end = { at: 0, saved: true, ups: ["Rudern: 14 kg"] }; };
