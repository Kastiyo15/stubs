/* ---------- TMDB search ---------- */
async function net(url, opt, name) {
  try {
    return await fetch(url, opt);
  } catch (e) {
    throw new Error(
      navigator.onLine === false
        ? "You’re offline."
        : "Couldn’t reach " + name + ". Check your connection.",
    );
  }
}

export { net };
