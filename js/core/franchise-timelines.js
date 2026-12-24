// Title-level narrative viewing orders for the built-in catalogue. A TV
// series is kept together; flashbacks, concurrent seasons and branches
// cannot be interleaved without changing Stubs' title-based progress model.
// The keys reference exact TMDB media IDs, never a title or release year.
const movies = (...ids) => ids.map(id => "film:" + id);
const shows = (...ids) => ids.map(id => "tv:" + id);

export const franchiseTimelines = {
  // https://www.whattowatch.com/features/how-to-watch-the-monsterverse-movies-and-shows-in-order-godzilla-kong-more
  "catalogue:monsterverse": {
    note: "Follows the main story chronology; Monarch includes flashbacks and later seasons may overlap other titles.",
    keys: [...movies(293167), ...shows(117678), ...movies(124905), ...shows(202411), ...movies(373571,399566,823464)],
  },
  // https://www.harrypotter.com/discover/films/fantastic-beasts-and-where-to-find-them
  "catalogue:wizarding-world": {
    note: "Fantastic Beasts takes place before Harry Potter.",
    keys: movies(259316,338952,338953,671,672,673,674,675,767,12444,12445),
  },
  // https://www.aboutamazon.com/news/entertainment/where-to-watch-lord-of-the-rings
  "catalogue:middle-earth": {
    note: "Ordered by the story era. The Rings of Power is a separate screen adaptation.",
    keys: [...shows(84773), ...movies(839033,49051,57158,122917,120,121,122)],
  },
  // https://www.hulu.com/guides/alien-movies-in-order
  // https://www.space.com/predator-movies-in-order
  "catalogue:alien-predator": {
    note: "An approximate combined chronology, not a single canon. The anthology and crossover films span or mix continuities.",
    keys: [...movies(766507,1376434,106,169,395,440,34851,346910,70981,126889), ...shows(157239), ...movies(348,945961,679,8077,8078,1242898)],
  },
  // https://www.starwars.com/news/star-wars-movies-and-series-guide
  "catalogue:star-wars": {
    note: "A title-level chronology. Anthologies, overlapping stories and multi-season shows are kept together.",
    keys: [...shows(114479), ...movies(1893,1894,12180), ...shows(4194,203085), ...movies(1895),
      ...shows(251091,288055,105971,289219), ...movies(348350), ...shows(92830,83867,60554),
      ...movies(330459,11,1891,1892), ...shows(82856,115036,114461,202879),
      ...movies(1228710), ...shows(79093), ...movies(140607,181808,181812)],
  },
  // Based on the Disney+ title-level chronology, with the 2026 theatrical
  // releases added in narrative context; series remain together.
  // https://thedirect.com/article/disney-plus-mcu-timeline-visionquest-season-1
  // https://www.digitalspy.com/movies/a825774/marvel-cinematic-universe-in-chronological-order/
  "catalogue:mcu": {
    note: "Curated chronology: shows stay together, and multiverse stories are placed in viewing context rather than by their alternate universe's calendar.",
    keys: [
      ...shows(241388), ...movies(1771,299537,1726,10138,1724,10195,24428,76338,68721,100402,118340,283995),
      ...shows(61889,38472), ...movies(99861,102899), ...shows(62126,62127,62285),
      ...movies(271110,497698,284054), ...shows(67178), ...movies(315635,284052,284053,363088,299536,299534),
      ...shows(84958,91363,138505,85271), ...movies(566525), ...shows(88396), ...movies(429617,524434,634649,453395),
      ...shows(88329,92749), ...movies(505642), ...shows(122226,108571,92782), ...movies(616037),
      ...shows(114475), ...movies(894205,774752,640146,447365), ...shows(114472), ...movies(609681,533535),
      ...shows(138501,202555), ...movies(822119,986056,617126), ...shows(198178), ...movies(969681), ...shows(213375), ...movies(1003596),
    ],
  },
};
