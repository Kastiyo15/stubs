import test from "node:test";
import assert from "node:assert/strict";
import { validateCloudConfig, readCloudConfig, saveCloudConfig, cloudSessionKey, CLOUD_CONFIG_KEY } from "../js/services/cloud-config.js";
import { preferenceProfile } from "../js/core/preference-store.js";
const url = "https://exampleproject.supabase.co", key = "sb_publishable_test-public";
const jwt = payload => "header." + Buffer.from(JSON.stringify(payload)).toString("base64url") + ".signature";
test("accepts only HTTPS managed project URLs and public keys", () => {
  assert.deepEqual(validateCloudConfig(url + "/", key), {url, key});
  assert.deepEqual(validateCloudConfig(url,jwt({role:"anon",ref:"exampleproject"})).url,url);
  for(const bad of ["http://exampleproject.supabase.co","https://exampleproject.supabase.co.evil.com","https://exampleproject.supabase.co/path","https://evil@exampleproject.supabase.co","https://exampleproject.supabase.co?x=1"]) assert.throws(()=>validateCloudConfig(bad,key));
  for(const bad of ["sb_secret_test",jwt({role:"service_role"}),jwt({role:"authenticated",sub:"abc"}),jwt({role:"anon",ref:"other"}),jwt({role:"anon",sub:"abc"})]) assert.throws(()=>validateCloudConfig(url,bad));
});
test("cloud config and auth sessions are not included in portable preferences", () => {
  const map = new Map([["stubs:v2","diary"],["stubs:layout","grid"]]);
  const storage = {get length(){return map.size},key:i=>[...map.keys()][i],getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  const config = saveCloudConfig({url,key},storage);
  storage.setItem(cloudSessionKey(config),"private-session");
  assert.deepEqual(readCloudConfig(storage),config);
  assert.equal(map.get("stubs:v2"),"diary");
  assert.equal(preferenceProfile({},storage).values.layout,"grid");
  assert.deepEqual(Object.keys(preferenceProfile({},storage).values),["layout"]);
  map.set(CLOUD_CONFIG_KEY,JSON.stringify({url,key:"sb_secret_test"}));
  assert.equal(readCloudConfig(storage),null);
});
