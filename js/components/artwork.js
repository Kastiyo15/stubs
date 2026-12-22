import { watchLayout } from "./pagination.js";
import { IMG } from "../core/constants.js";
import { ui } from "../core/state.js";

const imgOf = (e) => {
  const p = e.bd || e.po;
  return p ? IMG + (e.bd ? "w780" : "w500") + p : "";
};

const cardImage = (e) =>
  (e.wl ? watchLayout() : ui.layout) === "poster" && e.po ? IMG + "w342" + e.po : imgOf(e);

const cardAttr = (e) => {
  const u = cardImage(e);
  return u ? " style=\"--img:url('" + u + "')\"" : "";
};

export { cardAttr, cardImage, imgOf };
