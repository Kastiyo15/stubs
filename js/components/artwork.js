import { IMG } from "../core/constants.js";

const imgOf = (e) => {
  const p = e.bd || e.po;
  return p ? IMG + (e.bd ? "w780" : "w500") + p : "";
};

export { imgOf };
