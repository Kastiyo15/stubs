// A badge as a ticket: a picture, a paper stub with the number and a metal edge.
// The pictures themselves are in js/data/badge-pictures.js.
// Backgrounds and the number's ink: dark, then middle.
const TONES = { film: ["#3d2c8f", "#7f6cf0"], tv: ["#0b5a5c", "#22a899"], pink: ["#7c1f4c", "#e0558a"], gold: ["#7d4c08", "#dc9222"], night: ["#1b1747", "#4c43a8"], red: ["#6d1a1f", "#d44a3c"], sea: ["#12355e", "#3b8ed0"], leaf: ["#1d4a2c", "#4ba565"], plum: ["#4a1a66", "#a75bd0"] };
// Copper, silver, gold and holographic edges, light to dark and back.
const METALS = { copper: ["#ffe6d2", "#f0b48d", "#c0714a", "#6b2f1a", "#c0714a", "#f0b48d", "#c0714a"], silver: ["#ffffff", "#e3e8f6", "#a3abc7", "#4d5370", "#a3abc7", "#e3e8f6", "#a3abc7"], gold: ["#fff6d2", "#ffdc7c", "#e0a02c", "#7d4c08", "#e0a02c", "#ffdc7c", "#e0a02c"], holo: ["#8f7bff", "#66dccb", "#fff3b0", "#ff9fc4", "#8f7bff"] };
// Which picture and background each badge has, by milestone or by its own id.
const LOOKS = {
  films: ["reel", "film"], shows: ["tv", "tv"], episodes: ["episodes", "tv"], hours: ["glass", "film"], streak: ["flame", "red"], reviews: ["pen", "gold"], countries: ["globe", "gold"],
  decades: ["clock", "gold"], director: ["chair", "gold"], triple: ["three", "film"], long: ["popcorn", "sea"], again: ["again", "gold"], months: ["cal", "pink"], franchise: ["crown", "night"],
  "genre-Action": ["blast", "red"], "genre-Adventure": ["compass", "leaf"], "genre-Animation": ["palette", "plum"], "genre-Comedy": ["laugh", "gold"], "genre-Crime": ["prints", "red"], "genre-Documentary": ["camera", "sea"], "genre-Drama": ["tears", "sea"], "genre-Family": ["home", "leaf"], "genre-Fantasy": ["castle", "plum"], "genre-History": ["temple", "gold"], "genre-Horror": ["ghost", "pink"], "genre-Music": ["vinyl", "pink"], "genre-Mystery": ["keyhole", "night"], "genre-Reality": ["mic", "pink"], "genre-Romance": ["hearts", "pink"], "genre-Sci-Fi": ["rocket", "night"], "genre-Thriller": ["eye", "tv"], "genre-War": ["medal", "leaf"], "genre-Western": ["cactus", "gold"],
};
// A badge can come from someone else's account, so anything unknown gets a plain one.
export function lookOf(b) {
  const key = b.family || (b.id.startsWith("franchise-") ? "franchise" : b.id), [picture, tone] = Object.hasOwn(LOOKS, key) ? LOOKS[key] : ["three", "film"];
  return { picture, tone, ink: TONES[tone][0] };
}
const SHAPE = "M6 2H114a4 4 0 0 1 4 4V99a7 7 0 0 0 0 14V154a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V113a7 7 0 0 0 0-14V6a4 4 0 0 1 4-4Z";
const fade = (id, colours, to) => '<linearGradient id="bdg-' + id + '" x1="0" y1="0" ' + to + ">" + colours.map((c, i) => '<stop offset="' + (i / (colours.length - 1)).toFixed(3) + '" stop-color="' + c + '"/>').join("") + "</linearGradient>";
const down = 'x2="0" y2="1"', across = 'x2="1" y2="1"';
// What every ticket is made from, in the page once. The pictures are added to it.
export const badgeArt = () => '<svg id="bdg-art" width="0" height="0" aria-hidden="true" focusable="false"><defs><path id="bdg-shape" d="' + SHAPE + '"/><clipPath id="bdg-clip"><path d="' + SHAPE + '"/></clipPath><clipPath id="bdg-top"><path d="M0 0h120v106H0z"/></clipPath>' +
  Object.entries(METALS).map(([k, c]) => fade("m-" + k, c, across)).join("") + Object.entries(TONES).map(([k, [dark, mid]]) => fade("t-" + k, [mid, dark], down)).join("") +
  fade("cream", ["#fffaf0", "#e7d9c4"], down) + fade("steel", ["#f4f2ff", "#a9a3cf", "#5f5891"], across) + fade("fire", ["#ef4b2b", "#ffb02e", "#fff2a8"], down) +
  '<linearGradient id="bdg-shine"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".65"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>' +
  '<g id="bdg-rays" fill="#fff" opacity=".1">' + [-80, -45, -10, 25, 60].map((a) => '<path d="M60 52L48-50h24z" transform="rotate(' + a + ' 60 52)"/>').join("") + "</g></defs></svg>";
const use = (id) => '<use href="#bdg-' + id + '"/>';
// n: HTML, `long` its length. off: not earned yet.
export function drawTicket(b, n, long, metal) {
  const { picture, tone, ink } = lookOf(b);
  return '<svg viewBox="0 0 120 164" role="img" aria-label="' + n + '"><use href="#bdg-shape" y="5" fill="#000" opacity=".45"/><g clip-path="url(#bdg-clip)"><path fill="url(#bdg-t-' + tone + ')" d="M0 0h120v108H0z"/>' + use("rays") +
    '<g clip-path="url(#bdg-top)"><g transform="translate(6 9) scale(.9)">' + use("p-" + picture) + '</g></g><path fill="url(#bdg-cream)" d="M0 106h120v54H0z"/><path d="M0 106h120v5H0z" opacity=".1"/><path d="M12 106h96" stroke="#57456f" stroke-width="2" stroke-dasharray="5 4"/>' +
    '<text x="60" y="' + (long > 4 ? 145 : 147) + '" font-size="' + (long > 4 ? 35 : long > 3 ? 36 : 40) + '" fill="' + ink + '">' + n + '</text><path class="bdg-shine" d="M40-40h40v240H40z" fill="url(#bdg-shine)"/></g><use href="#bdg-shape" fill="none" stroke="url(#bdg-m-' + metal + ')" stroke-width="4"/></svg>';
}
