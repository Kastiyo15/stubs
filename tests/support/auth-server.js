// A small imitation of Supabase Auth, following the behaviour of its source:
// changing a password ends every session except the one that changed it.
export function authServer() {
  const users = new Map(), sessions = new Map(), gone = new Set(), log = [];
  let next = 0, down = false, invited = null;
  const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const profile = (u) => ({ id: u.id, email: u.email, aud: "authenticated" });
  function begin(u, seconds = 3600) {
    const sid = "s" + ++next, exp = Math.floor(Date.now() / 1000) + seconds;
    sessions.set(sid, u);
    return { access_token: [part({ alg: "HS256", typ: "JWT" }), part({ sub: u.id, exp, session_id: sid }), "c2ln"].join("."), refresh_token: sid, expires_in: seconds, expires_at: exp, token_type: "bearer", user: profile(u) };
  }
  // What public.stubs_delete_account() answers through the API.
  function deleteAccount(sid, me) {
    if (!me) return refuse(401, "PGRST301");
    const u = [...users].find(([, v]) => v === me);
    users.delete(u[0]);
    for (const [k, v] of sessions) if (v === me) { sessions.delete(k); gone.add(k); }
    return { status: 204, body: null };
  }
  const refuse = (status, code) => ({ status, body: { code, message: code } });
  function answer(method, url, body, token) {
    if (down) throw new TypeError("Failed to fetch");
    const path = url.pathname.replace("/auth/v1", ""), grant = url.searchParams.get("grant_type");
    log.push({ path: method + " " + path + (grant ? " " + grant : ""), body, redirect: url.searchParams.get("redirect_to") });
    const sid = token && JSON.parse(Buffer.from(token.split(".")[1] || "", "base64url").toString() || "{}").session_id, me = sessions.get(sid);
    const find = (email) => [...users.values()].find((u) => u.email === email);
    if (path === "/rest/v1/rpc/stubs_delete_account") return deleteAccount(sid, me);
    if (path === "/token" && grant === "password") {
      const u = find(body.email);
      if (!u || u.password !== body.password) return refuse(400, "invalid_credentials");
      return u.confirmed === false ? refuse(400, "email_not_confirmed") : { status: 200, body: begin(u) };
    }
    if (path === "/token") return sessions.has(body.refresh_token) ? { status: 200, body: begin(sessions.get(body.refresh_token)) } : refuse(400, "refresh_token_not_found");
    if (path === "/recover" || path === "/resend") return { status: 200, body: {} };
    // Same shape as a refusal from the "Before User Created" hook.
    if (path === "/signup" && invited && !invited.includes(body.email)) return { status: 403, body: { code: "unknown", message: "This email address isn't on the Stubs invitation list." } };
    if (path === "/signup") return { status: 200, body: { id: "new", email: body.email, aud: "authenticated" } };
    if (path === "/user" && gone.has(sid)) return refuse(403, "user_not_found");
    if (path === "/user" && !me) return refuse(403, "session_not_found");
    if (path === "/user" && method === "PUT") {
      if (body.password === me.password) return refuse(422, "same_password");
      if (body.password.length < 8) return refuse(422, "weak_password");
      me.password = body.password;
      for (const [k, u] of sessions) if (u === me && k !== sid) sessions.delete(k);
      return { status: 200, body: profile(me) };
    }
    if (path === "/user") return { status: 200, body: profile(me) };
    if (path === "/logout") { sessions.delete(sid); return { status: 204, body: null }; }
    return { status: 200, body: [] };
  }
  return {
    users, sessions, log, begin, answer,
    add: (id, email, password, more) => (users.set(id, { id, email, password, ...more }), users.get(id)),
    // What the emailed link opens.
    link: (u, seconds) => { const s = begin(u, seconds); return "#access_token=" + s.access_token + "&expires_at=" + s.expires_at + "&expires_in=3600&refresh_token=" + s.refresh_token + "&token_type=bearer&type=recovery"; },
    offline: (v) => (down = v),
    inviteOnly: (emails) => (invited = emails),
  };
}
