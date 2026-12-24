// Curated starter catalogue, separate from TMDB's movie-only collections and
// from user-authored lists. Members use the movie/TV ID namespace. Release
// dates are original release / first-air dates; a series is one title.
// Membership intentionally covers the main screen stories, not every short,
// documentary, LEGO adaptation, or unrelated reboot. Extend here as needed.
const film = (tmdb, title, releaseDate) => ({ tmdb, title, releaseDate, year: +releaseDate.slice(0,4), kind: "film", po: "" });
const tv = (tmdb, title, releaseDate) => ({ ...film(tmdb,title,releaseDate), kind: "tv" });
const universe = (slug, name, desc, items) => ({
  id: "catalogue:" + slug, catalogue: true, franchise: true, ranked: true, name, desc, u: 0,
  items: items.sort((a,b)=>a.releaseDate.localeCompare(b.releaseDate)),
});

export const franchiseCatalogue = [
  universe("monsterverse", "MonsterVerse", "Legendary’s shared Godzilla and Kong universe: five films and the connected TV series.", [
    film(124905,"Godzilla","2014-05-16"),
    film(293167,"Kong: Skull Island","2017-03-10"),
    film(373571,"Godzilla: King of the Monsters","2019-05-31"),
    film(399566,"Godzilla vs. Kong","2021-03-31"),
    tv(117678,"Skull Island","2023-06-22"),
    tv(202411,"Monarch: Legacy of Monsters","2023-11-17"),
    film(823464,"Godzilla x Kong: The New Empire","2024-03-29"),
  ]),
  universe("wizarding-world", "Wizarding World", "The Harry Potter and Fantastic Beasts films.", [
    film(671,"Harry Potter and the Philosopher's Stone","2001-11-16"),
    film(672,"Harry Potter and the Chamber of Secrets","2002-11-15"),
    film(673,"Harry Potter and the Prisoner of Azkaban","2004-06-04"),
    film(674,"Harry Potter and the Goblet of Fire","2005-11-18"),
    film(675,"Harry Potter and the Order of the Phoenix","2007-07-11"),
    film(767,"Harry Potter and the Half-Blood Prince","2009-07-15"),
    film(12444,"Harry Potter and the Deathly Hallows: Part 1","2010-11-19"),
    film(12445,"Harry Potter and the Deathly Hallows: Part 2","2011-07-15"),
    film(259316,"Fantastic Beasts and Where to Find Them","2016-11-18"),
    film(338952,"Fantastic Beasts: The Crimes of Grindelwald","2018-11-16"),
    film(338953,"Fantastic Beasts: The Secrets of Dumbledore","2022-04-15"),
  ]),
  universe("middle-earth", "Middle-earth", "The Lord of the Rings, The Hobbit and related screen adaptations. The Rings of Power is a separate adaptation.", [
    film(120,"The Lord of the Rings: The Fellowship of the Ring","2001-12-19"),
    film(121,"The Lord of the Rings: The Two Towers","2002-12-18"),
    film(122,"The Lord of the Rings: The Return of the King","2003-12-17"),
    film(49051,"The Hobbit: An Unexpected Journey","2012-12-14"),
    film(57158,"The Hobbit: The Desolation of Smaug","2013-12-13"),
    film(122917,"The Hobbit: The Battle of the Five Armies","2014-12-17"),
    tv(84773,"The Lord of the Rings: The Rings of Power","2022-09-01"),
    film(839033,"The Lord of the Rings: The War of the Rohirrim","2024-12-13"),
  ]),
  universe("alien-predator", "Alien & Predator", "Alien, Predator and their crossover films, plus Alien: Earth. Not every story shares a single continuity.", [
    film(348,"Alien","1979-05-25"),
    film(679,"Aliens","1986-07-18"),
    film(106,"Predator","1987-06-12"),
    film(169,"Predator 2","1990-11-21"),
    film(8077,"Alien³","1992-05-22"),
    film(8078,"Alien Resurrection","1997-11-26"),
    film(395,"AVP: Alien vs. Predator","2004-08-13"),
    film(440,"Aliens vs. Predator: Requiem","2007-12-25"),
    film(34851,"Predators","2010-07-09"),
    film(70981,"Prometheus","2012-06-08"),
    film(126889,"Alien: Covenant","2017-05-19"),
    film(346910,"The Predator","2018-09-14"),
    film(766507,"Prey","2022-08-05"),
    film(945961,"Alien: Romulus","2024-08-16"),
    film(1376434,"Predator: Killer of Killers","2025-06-06"),
    tv(157239,"Alien: Earth","2025-08-12"),
    film(1242898,"Predator: Badlands","2025-11-07"),
  ]),
  universe("star-wars", "Star Wars", "The theatrical saga, standalone films and main canon live-action and animated series.", [
    film(11,"Star Wars","1977-05-25"),
    film(1891,"The Empire Strikes Back","1980-05-21"),
    film(1892,"Return of the Jedi","1983-05-25"),
    film(1893,"Star Wars: Episode I – The Phantom Menace","1999-05-19"),
    film(1894,"Star Wars: Episode II – Attack of the Clones","2002-05-16"),
    film(1895,"Star Wars: Episode III – Revenge of the Sith","2005-05-19"),
    film(12180,"Star Wars: The Clone Wars","2008-08-15"),
    tv(4194,"Star Wars: The Clone Wars","2008-10-03"),
    tv(60554,"Star Wars Rebels","2014-10-03"),
    film(140607,"Star Wars: The Force Awakens","2015-12-18"),
    film(330459,"Rogue One: A Star Wars Story","2016-12-16"),
    film(181808,"Star Wars: The Last Jedi","2017-12-15"),
    film(348350,"Solo: A Star Wars Story","2018-05-25"),
    tv(79093,"Star Wars Resistance","2018-10-07"),
    tv(82856,"The Mandalorian","2019-11-12"),
    film(181812,"Star Wars: The Rise of Skywalker","2019-12-20"),
    tv(105971,"Star Wars: The Bad Batch","2021-05-04"),
    tv(115036,"The Book of Boba Fett","2021-12-29"),
    tv(92830,"Obi-Wan Kenobi","2022-05-27"),
    tv(83867,"Andor","2022-09-21"),
    tv(203085,"Star Wars: Tales of the Jedi","2022-10-26"),
    tv(114461,"Ahsoka","2023-08-22"),
    tv(251091,"Star Wars: Tales of the Empire","2024-05-04"),
    tv(114479,"The Acolyte","2024-06-04"),
    tv(202879,"Star Wars: Skeleton Crew","2024-12-02"),
    tv(288055,"Star Wars: Tales of the Underworld","2025-05-04"),
    tv(289219,"Star Wars: Maul – Shadow Lord","2026-04-06"),
    film(1228710,"The Mandalorian and Grogu","2026-05-22"),
  ]),
  universe("mcu", "Marvel Cinematic Universe", "Marvel Studios' theatrical MCU films, main Disney+ series and specials, plus the Defenders saga. Standalone legacy film adaptations and tie-in documentaries are excluded.", [
    film(1726,"Iron Man","2008-05-02"),
    film(1724,"The Incredible Hulk","2008-06-13"),
    film(10138,"Iron Man 2","2010-05-07"),
    film(10195,"Thor","2011-05-06"),
    film(1771,"Captain America: The First Avenger","2011-07-22"),
    film(24428,"The Avengers","2012-05-04"),
    film(68721,"Iron Man 3","2013-05-03"),
    film(76338,"Thor: The Dark World","2013-11-08"),
    film(100402,"Captain America: The Winter Soldier","2014-04-04"),
    film(118340,"Guardians of the Galaxy","2014-08-01"),
    tv(61889,"Marvel’s Daredevil","2015-04-10"),
    film(99861,"Avengers: Age of Ultron","2015-05-01"),
    film(102899,"Ant-Man","2015-07-17"),
    tv(38472,"Marvel’s Jessica Jones","2015-11-20"),
    film(271110,"Captain America: Civil War","2016-05-06"),
    tv(62126,"Marvel’s Luke Cage","2016-09-30"),
    film(284052,"Doctor Strange","2016-11-04"),
    tv(62127,"Marvel’s Iron Fist","2017-03-17"),
    film(283995,"Guardians of the Galaxy Vol. 2","2017-05-05"),
    film(315635,"Spider-Man: Homecoming","2017-07-07"),
    tv(62285,"Marvel’s The Defenders","2017-08-18"),
    film(284053,"Thor: Ragnarok","2017-11-03"),
    tv(67178,"Marvel’s The Punisher","2017-11-17"),
    film(284054,"Black Panther","2018-02-16"),
    film(299536,"Avengers: Infinity War","2018-04-27"),
    film(363088,"Ant-Man and the Wasp","2018-07-06"),
    film(299537,"Captain Marvel","2019-03-08"),
    film(299534,"Avengers: Endgame","2019-04-26"),
    film(429617,"Spider-Man: Far From Home","2019-07-02"),
    tv(85271,"WandaVision","2021-01-15"),
    tv(88396,"The Falcon and the Winter Soldier","2021-03-19"),
    tv(84958,"Loki","2021-06-09"),
    film(497698,"Black Widow","2021-07-09"),
    tv(91363,"What If...?","2021-08-11"),
    film(566525,"Shang-Chi and the Legend of the Ten Rings","2021-09-03"),
    film(524434,"Eternals","2021-11-05"),
    tv(88329,"Hawkeye","2021-11-24"),
    film(634649,"Spider-Man: No Way Home","2021-12-17"),
    tv(92749,"Moon Knight","2022-03-30"),
    film(453395,"Doctor Strange in the Multiverse of Madness","2022-05-06"),
    tv(92782,"Ms. Marvel","2022-06-08"),
    film(616037,"Thor: Love and Thunder","2022-07-08"),
    tv(108571,"She-Hulk: Attorney at Law","2022-08-18"),
    film(894205,"Werewolf by Night","2022-10-07"),
    film(505642,"Black Panther: Wakanda Forever","2022-11-11"),
    film(774752,"The Guardians of the Galaxy Holiday Special","2022-11-25"),
    film(640146,"Ant-Man and the Wasp: Quantumania","2023-02-17"),
    film(447365,"Guardians of the Galaxy Vol. 3","2023-05-05"),
    tv(114472,"Secret Invasion","2023-06-21"),
    film(609681,"The Marvels","2023-11-10"),
    tv(122226,"Echo","2024-01-09"),
    film(533535,"Deadpool & Wolverine","2024-07-26"),
    tv(138501,"Agatha All Along","2024-09-18"),
    film(822119,"Captain America: Brave New World","2025-02-14"),
    tv(202555,"Daredevil: Born Again","2025-03-04"),
    film(986056,"Thunderbolts*","2025-05-02"),
    tv(114475,"Ironheart","2025-06-24"),
    film(617126,"The Fantastic Four: First Steps","2025-07-25"),
    tv(241388,"Eyes of Wakanda","2025-08-01"),
    tv(138505,"Marvel Zombies","2025-09-24"),
    tv(198178,"Wonder Man","2026-01-27"),
    film(969681,"Spider-Man: Brand New Day","2026-07-31"),
    tv(213375,"VisionQuest","2026-10-14"),
    film(1003596,"Avengers: Doomsday","2026-12-16"),
  ]),
];

// Typed IDs prevent an unrelated TV title with the same numeric movie ID,
// remakes, and unlinked imports from appearing as automatic matches.
export function catalogueKey(e) {
  const id = Number(e?.tmdb);
  return Number.isSafeInteger(id) && id > 0 && ["film","tv"].includes(e?.kind) ? e.kind + ":" + id : "";
}
export function catalogueLibraryMatches(list, rows) {
  const keys = new Set(list.items.map(catalogueKey));
  return rows.filter(e => catalogueKey(e) && keys.has(catalogueKey(e)));
}

// Only group a loaded collection when every known part belongs to one
// predefined franchise. Partial intersections are not enough.
export function catalogueParent(collection, catalogue = franchiseCatalogue) {
  if (!collection.parts || collection.parts.length < 2) return null;
  const ids = new Set(collection.parts.map(p => p.id));
  const parents = catalogue.filter(l => {
    const films = new Set(l.items.filter(e => e.kind === "film").map(e => e.tmdb));
    return [...ids].every(id => films.has(id));
  });
  return parents.length === 1 ? parents[0] : null;
}

export function catalogueState(custom, rows, followed = [], catalogue = franchiseCatalogue) {
  const follows = new Set(Array.isArray(followed) ? followed : []);
  const builtins = catalogue.map(l => {
    const matched = catalogueLibraryMatches(l,rows).length > 0;
    return { ...l, matched, followed: follows.has(l.id), tracked: matched || follows.has(l.id) };
  });
  return { all: [...custom,...builtins], tracked: [...custom,...builtins.filter(l=>l.tracked)], browse: builtins.filter(l=>!l.tracked) };
}
