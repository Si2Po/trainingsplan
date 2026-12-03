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
  await new Promise((r) => setTimeout(r, 150));
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
};
