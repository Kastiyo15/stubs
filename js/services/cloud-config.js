import { cloudProject } from "../config/cloud-project.js";

export const CLOUD_CONFIG_KEY = "stubs:cloud:connection";
export function validateCloudConfig(url, key) {
  let project;
  try { project = new URL(String(url).trim()); } catch {}
  if (!project || project.protocol !== "https:" || project.username || project.password ||
      project.port || project.pathname !== "/" || project.search || project.hash ||
      !/^[a-z0-9]+\.supabase\.co$/.test(project.hostname))
    throw new Error("Enter the HTTPS project URL ending in .supabase.co.");
  key = String(key).trim();
  let publicKey = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
  // Legacy anon JWTs are also public. Never accept service_role or access tokens.
  if (!publicKey && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(key)) {
    try {
      const payload = JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      publicKey = payload.role === "anon" && !payload.sub &&
        (!payload.ref || payload.ref === project.hostname.split(".")[0]);
    } catch {}
  }
  if (!publicKey) throw new Error("Use a publishable or legacy anon key, never a secret or service_role key.");
  return { url: project.origin, key };
}
export function readCloudConfig(storage) {
  try {
    storage ??= globalThis.localStorage;
    const saved = JSON.parse(storage.getItem(CLOUD_CONFIG_KEY) || "null");
    const config = saved || cloudProject;
    if (!config.url && !config.key) return null;
    return validateCloudConfig(config.url, config.key);
  } catch { return null; }
}
export function saveCloudConfig(config, storage = globalThis.localStorage) {
  const validated = validateCloudConfig(config.url, config.key);
  storage.setItem(CLOUD_CONFIG_KEY, JSON.stringify(validated));
  return validated;
}
export function cloudSessionKey(config) {
  return "stubs:cloud:auth:" + cloudProjectRef(config);
}
export const cloudProjectRef = (config) => new URL(config.url).hostname.split(".")[0];
export function isDefaultProject(config) {
  try { return validateCloudConfig(cloudProject.url, cloudProject.key).url === config.url; } catch { return false; }
}
// Who this device is signed in as, without the network. The SDK keeps the saved
// session while refreshes merely fail, and removes it when the server ends it.
export function rememberedAccount(config, storage = globalThis.localStorage) {
  try {
    const { user, refresh_token } = JSON.parse(storage.getItem(cloudSessionKey(config)));
    return user?.id && refresh_token ? { id: user.id, email: user.email || "" } : null;
  } catch { return null; }
}
export function forgetSession(config, storage = globalThis.localStorage) {
  for (const suffix of ["", "-code-verifier", "-user"]) storage.removeItem(cloudSessionKey(config) + suffix);
}
