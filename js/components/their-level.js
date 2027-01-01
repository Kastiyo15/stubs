// Someone else's level, from the XP they share. Nothing when they don't, or when the
// reader has hidden levels.
import { hideLevels, levelFor } from "../core/levels.js";
import { levelStrip } from "./level-ring.js";

export const theirLevel = ({ xp }) => (Number.isSafeInteger(xp?.total) && xp.total >= 0 && !hideLevels() ? levelStrip(levelFor(xp.total), xp.total) : "");
