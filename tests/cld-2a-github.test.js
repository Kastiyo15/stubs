// GitHub sync must behave exactly as before behind the shared provider contract.
import test from "node:test";
import assert from "node:assert/strict";
import { githubProvider } from "../js/services/github.js";
import { appState } from "../js/core/state.js";
const empty = { entries: [], lists: [], tomb: {} };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
const connect = (config) => { appState.config = { token: "t", repo: " Me/Data ", path: " diary.json ", ...config }; };
test("The last-synced copy keeps its CLD-1 key, so upgrading does not reset it", () => {
  connect();
  assert.equal(githubProvider.baselineKey(), JSON.stringify(["me/data", "diary.json"]));
  assert.equal(githubProvider.configured(), true);
  connect({ token: " " });
  assert.equal(githubProvider.configured(), false);
});
test("Pull and push keep the file format, revision check and conflict signal", async () => {
  connect();
  const calls = [];
  const file = JSON.stringify({ app: "stubs", version: 3, entries: [{ id: "a", title: "Ä" }], lists: [], tomb: { x: 1 } });
  let status = 200;
  globalThis.fetch = async (url, options = {}) => {
    calls.push([options.method || "GET", options.body && JSON.parse(options.body)]);
    if (options.method === "PUT") return reply({}, status);
    return reply({ type: "file", sha: "abc", size: Buffer.byteLength(file), encoding: "base64", content: Buffer.from(file).toString("base64") });
  };
  const pulled = await githubProvider.pull();
  assert.deepEqual(pulled.data, { entries: [{ id: "a", title: "Ä" }], lists: [], tomb: { x: 1 } });
  assert.equal(pulled.version, "abc");
  assert.equal((await githubProvider.push(pulled.data, pulled)).conflict, false);
  assert.equal(calls[1][1].sha, "abc");
  const saved = JSON.parse(Buffer.from(calls[1][1].content, "base64"));
  assert.deepEqual([saved.app, saved.version, saved.entries], ["stubs", 3, pulled.data.entries]);
  status = 409;
  assert.equal((await githubProvider.push(pulled.data, pulled)).conflict, true);
  globalThis.fetch = async () => reply({}, 404);
  assert.deepEqual(await githubProvider.pull(), { data: empty, version: null, bytes: null });
});
