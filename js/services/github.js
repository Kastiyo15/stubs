import { diaryJSON, readDiary } from "../core/diary-file.js";
import { appState, syncState } from "../core/state.js";
import { TRANSFER, net } from "./network.js";

const b64 = (s) => {
  const b = new TextEncoder().encode(s);
  let x = "";
  for (let i = 0; i < b.length; i += 0x8000)
    x += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(x);
};

const ghUrl = () =>
  "https://api.github.com/repos/" +
  appState.config.repo.trim() +
  "/contents/" +
  appState.config.path.trim().split("/").map(encodeURIComponent).join("/");

const ghHead = () => ({
  Authorization: "Bearer " + appState.config.token.trim(),
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
});

async function ghPull() {
  const url = ghUrl(),
    repo = appState.config.repo.trim(),
    headers = ghHead();
  const r = await net(
    url + "?t=" + Date.now(),
    { headers: { ...headers, Accept: "application/vnd.github.object+json" }, cache: "no-store" },
    "GitHub",
    TRANSFER,
  );
  if (r.status === 404) {
    syncState.remoteBytes = null;
    return { sha: null, data: { entries: [], lists: [], tomb: {} } };
  }
  if (r.status === 401 || r.status === 403)
    throw new Error("GitHub refused access. Check your token and repo permissions.");
  if (!r.ok) throw new Error("GitHub error " + r.status + ".");
  const j = await r.json();
  if (j.type !== "file" || !j.sha || !Number.isSafeInteger(j.size) || j.size <= 0)
    throw new Error("Expected a non-empty diary file on GitHub. Check the file path.");
  syncState.remoteBytes = j.size;
  let txt;
  if (j.encoding === "none" || !j.content) {
    // Fetch the exact revision described above, even if the branch changes mid-read.
    const raw = await net(
      "https://api.github.com/repos/" + repo + "/git/blobs/" + encodeURIComponent(j.sha),
      {
        headers: { ...headers, Accept: "application/vnd.github.raw+json" },
        cache: "no-store",
      },
      "GitHub",
      TRANSFER,
    );
    if (!raw.ok) throw new Error("Couldn’t fetch the full GitHub diary (HTTP " + raw.status + ").");
    const bytes = await raw.arrayBuffer();
    if (bytes.byteLength !== j.size) throw new Error("Incomplete diary download. Try syncing again.");
    txt = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } else {
    if (j.encoding !== "base64") throw new Error("Unexpected GitHub file encoding.");
    const bytes = Uint8Array.from(atob(j.content.replace(/\s/g, "")), (c) => c.charCodeAt(0));
    if (bytes.length !== j.size) throw new Error("Incomplete diary download. Try syncing again.");
    txt = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  }
  return { sha: j.sha, data: readDiary(txt) };
}

async function ghPush(data, sha) {
  const text = diaryJSON(data);
  const body = {
    message: "Stubs sync " + new Date().toISOString().slice(0, 16).replace("T", " "),
    content: b64(text),
  };
  if (sha) body.sha = sha;
  const r = await net(
    ghUrl(),
    {
      method: "PUT",
      headers: Object.assign({ "Content-Type": "application/json" }, ghHead()),
      body: JSON.stringify(body),
    },
    "GitHub",
    TRANSFER,
  );
  if (r.status === 409 || r.status === 422) return "conflict";
  if (r.status === 401 || r.status === 403)
    throw new Error(
      "GitHub refused the token. It needs Contents read and write access to the data repo.",
    );
  if (r.status === 404)
    throw new Error("GitHub can’t find that repo. Check the name and that the token covers it.");
  if (!r.ok) throw new Error("GitHub error " + r.status + ".");
  return new Blob([text]).size;
}

export { ghPull, ghPush };

// The whole diary is one file, versioned by its Git blob SHA.
export const githubProvider = Object.freeze({
  id: "github",
  label: "GitHub",
  configured: () => !!(appState.config.token.trim() && appState.config.repo.trim()),
  baselineKey: () => JSON.stringify([appState.config.repo.trim().toLowerCase(), appState.config.path.trim()]),
  async pull() {
    const { sha, data } = await ghPull();
    return { data, version: sha, bytes: syncState.remoteBytes };
  },
  async push(data, pulled) {
    const result = await ghPush(data, pulled.version);
    return result === "conflict" ? { conflict: true } : { conflict: false, version: null, bytes: result };
  },
});
