// One title whose review was changed on both sides.
export function conflictFor(merge) {
  const at = (review, u) => ({ entries: [{ id: "a", title: "A", kind: "film", review, u }], lists: [], tomb: {} });
  return merge(at("mine", 7), at("theirs", 8), at("old", 6)).conflicts[0];
}
