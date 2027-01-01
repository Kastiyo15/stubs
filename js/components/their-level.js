// Someone else's picture and level for the top of their page, from the XP they share. Only
// the picture when they don't, or when the reader has hidden levels.
import { hideLevels, levelFor } from "../core/levels.js";
import { levelHead } from "./level-ring.js";

export const theirLevel = ({ xp }, face) => (Number.isSafeInteger(xp?.total) && xp.total >= 0 && !hideLevels() ? levelHead(levelFor(xp.total), face, xp.total) : { face });
