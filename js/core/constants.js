import { scopedKey } from "./library-scope.js";

const GENRES = [
  "Action",
  "Adventure",
  "Animation",
  "Comedy",
  "Crime",
  "Documentary",
  "Drama",
  "Family",
  "Fantasy",
  "History",
  "Horror",
  "Music",
  "Mystery",
  "Reality",
  "Romance",
  "Sci-Fi",
  "Thriller",
  "War",
  "Western",
];

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const TAGS = {
  cast: { label: "Cast", ph: "Add an actor" },
  directors: { label: "Directors or creators", ph: "Add a director" },
  countries: { label: "Countries", ph: "Add a country" },
  languages: { label: "Languages", ph: "Add a language" },
};

const LS = scopedKey("v2"),
  CFG = scopedKey("cfg"),
  EPS = "stubs:eps:";

const IMG = "https://image.tmdb.org/t/p/",
  TM = "https://api.themoviedb.org/3";

const PROMPTS = [
  ["theme", "What was the central theme?"],
  ["character", "Which character stood out, and why?"],
  ["ending", "What did the ending mean to you?"],
  ["feel", "How did it make you feel?"],
  ["scene", "Which scene was most memorable?"],
  ["again", "Would you watch it again?"],
];

const BLANKCFG = {
  token: "",
  repo: "",
  path: "diary.json",
  tmdb: "",
  omdb: "",
  region: "GB",
  home: false,
};

const GMAP = {
  "Science Fiction": ["Sci-Fi"],
  "Action & Adventure": ["Action", "Adventure"],
  "Sci-Fi & Fantasy": ["Sci-Fi", "Fantasy"],
  "War & Politics": ["War"],
  Kids: ["Family"],
  "TV Movie": [],
};

export { BLANKCFG, CFG, EPS, GENRES, GMAP, IMG, LS, MONTHS, PROMPTS, TAGS, TM };
