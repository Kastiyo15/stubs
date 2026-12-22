import { union } from "./format.js";

function castKey(e) {
  return e.kind + "/" + e.tmdb;
}

function needsCast(e) {
  return !!e.tmdb && e.castSource !== castKey(e);
}

function creditsFor(d, tv) {
  const standard = d.credits?.cast || [],
    aggregate = tv ? d.aggregate_credits?.cast || [] : [];
  return {
    names: union(
      [],
      standard.concat(aggregate).map((x) => x.name),
    ),
    complete: !!(tv ? aggregate.length : standard.length),
  };
}

function updateCast(e, credits) {
  if (!needsCast(e) || !credits.names.length) return false;
  const names = union(e.cast, credits.names);
  if (!credits.complete && names.length === e.cast.length) return false;
  e.cast = names;
  if (credits.complete) e.castSource = castKey(e);
  return true;
}

export { castKey, creditsFor, needsCast, updateCast };
