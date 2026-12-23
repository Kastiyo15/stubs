function ratingOpts(v) {
  let h = '<option value="0">Not rated</option>';
  for (let i = 1; i <= 10; i++)
    h +=
      '<option value="' + i / 2 + '"' + (v === i / 2 ? " selected" : "") + ">" + i / 2 + " ★</option>";
  return h;
}

/* ---------- helpers ---------- */
function stars(r) {
  if (!r) return "";
  const f = Math.floor(r);
  return "★".repeat(f) + (r % 1 ? "½" : "");
}

// Personal ratings use the same accessible stars everywhere; public scores remain numeric.
function personalStars(rating) {
  return rating ? '<span class="stars" aria-label="' + Number(rating) + ' out of 5">' + stars(rating) + '</span>' : "";
}

export { ratingOpts, stars, personalStars };
