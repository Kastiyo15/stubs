// Browsers block module imports from file URLs. Keep the hosted path build-free.
if (location.protocol === "file:") {
  const local = document.createElement("script");
  local.src = "./generated/local.js";
  document.body.append(local);
} else {
  import("./app.js");
}
