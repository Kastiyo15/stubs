const prefix="stubs-shell-"+self.registration.scope+"-",version=prefix+"v2";
const files=["index.html","assets/banner.jpg","assets/bg.jpg","assets/icon-192.png","assets/icon-512.png","manifest.webmanifest"].map(p=>new URL(p,self.registration.scope).href);
self.addEventListener("install",e=>e.waitUntil(caches.open(version).then(c=>c.addAll(files)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith(prefix)&&k!==version)await caches.delete(k);
 await self.clients.claim();
})()));
self.addEventListener("fetch",e=>{
 const r=e.request,u=new URL(r.url);
 if(r.method!=="GET"||u.origin!==location.origin||r.headers.has("Authorization"))return;
 const page=r.mode==="navigate"&&(u.origin+u.pathname===self.registration.scope||u.origin+u.pathname===files[0]);
 if(!page&&!files.includes(u.href))return;
 e.respondWith((async()=>{
 const cache=await caches.open(version),key=page?files[0]:u.href;
 try{
 const res=await fetch(r);
 if(res.ok&&!res.redirected)await cache.put(key,res.clone()).catch(()=>{});
 if(res.status<500)return res;
 return await cache.match(key)||res;
 }catch{return await cache.match(key)||Response.error()}
 })());
});
