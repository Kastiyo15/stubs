// A weak signal can leave a request waiting for ever, so every request has a limit.
// It covers the answer's contents too, which arrive after fetch() itself returns.
const LOOKUP = 30000, TRANSFER = 120000;

function limited(url, opt, ms, message) {
  const stop = new AbortController(), given = opt?.signal;
  const timer = setTimeout(() => stop.abort(new Error(message)), ms);
  timer.unref?.();
  if (given?.aborted) stop.abort(given.reason);
  else given?.addEventListener("abort", () => stop.abort(given.reason), { once: true });
  return fetch(url, { ...opt, signal: stop.signal }).catch((e) => {
    clearTimeout(timer);
    throw stop.signal.aborted ? stop.signal.reason : e;
  });
}

/* ---------- TMDB search ---------- */
async function net(url, opt, name, ms = LOOKUP) {
  const slow = name[0].toUpperCase() + name.slice(1) + " took too long to answer. Check your connection and try again.";
  try {
    return await limited(url, opt, ms, slow);
  } catch (e) {
    throw new Error(
      navigator.onLine === false
        ? "You’re offline."
        : e.message === slow
          ? slow
          : "Couldn’t reach " + name + ". Check your connection.",
    );
  }
}

// For the Supabase client, which treats a rejected request as a lost connection.
const accountFetch = (url, opt) => limited(url, opt, TRANSFER, "The connection took too long.");

export { TRANSFER, accountFetch, net };
