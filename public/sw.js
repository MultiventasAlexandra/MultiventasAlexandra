// Guarda las pantallas para abrirlas sin internet y muestra los avisos de pedidos nuevos.
// Los datos de la tienda no pasan por aquí: están en lib/local.ts.

const FOTOS = "fotos", MAX_FOTOS = 400;
const FIJOS = ["/dibujos.svg", "/icono.svg", "/app-192.png", "/icono-192.png", "/fotos/portada.jpg"];

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const traer = async (ruta) => {
  const r = await fetch(ruta, { cache: "no-cache" });
  if (!r.ok || r.redirected) throw new Error(`${ruta}: ${r.status}`);
  return r;
};
// En el HTML los archivos salen con su ruta completa o, dentro de los datos de Next, sin «/_next/».
const archivosDe = (texto) => [...texto.matchAll(/(?:\/_next\/)?static\/(?:chunks|css|media)\/[^"'\\\s)]+/g)].map((m) => (m[0].startsWith("/") ? m[0] : `/_next/${m[0]}`));

/** Deja la versión publicada completa: primero sus archivos, después las páginas y al final borra lo viejo. Si algo falla, sigue sirviendo la anterior. */
async function guardar({ guardar: grupo, paginas, archivos }) {
  const cache = await caches.open(grupo);
  const falta = async (rutas) => (await Promise.all(rutas.map(async (r) => ((await cache.match(r)) ? "" : r)))).filter(Boolean);
  const primera = await traer(paginas[0]);
  const igual = (await (await cache.match(paginas[0]))?.text()) === (await primera.clone().text());
  if (igual && !(await falta(paginas)).length) {
    for (const r of await falta(archivos)) await cache.put(r, await traer(r));
    return;
  }
  const nuevas = await Promise.all(paginas.map(async (r, i) => [r, i ? await traer(r) : primera]));
  const suyos = new Set([...archivos, ...FIJOS]);
  for (const [, r] of nuevas) archivosDe(await r.clone().text()).forEach((a) => suyos.add(a));
  await Promise.all((await falta([...suyos])).map(async (r) => cache.put(r, await traer(r))));
  for (const a of [...suyos].filter((x) => x.endsWith(".css"))) for (const f of await falta(archivosDe(await (await cache.match(a)).text()))) { suyos.add(f); await cache.put(f, await traer(f)); }
  await Promise.all(nuevas.map(([r, resp]) => cache.put(r, resp)));
  const quedan = new Set([...suyos, ...paginas]);
  for (const k of await cache.keys()) if (!quedan.has(new URL(k.url).pathname) && !new URL(k.url).pathname.includes("/media/")) await cache.delete(k);
}
let turno = Promise.resolve();
self.addEventListener("message", (e) => {
  if (e.data?.fotos) e.waitUntil(Promise.allSettled(e.data.fotos.map((u) => abrirFoto(e, u))));
  if (e.data?.guardar) e.waitUntil((turno = turno.then(() => guardar(e.data)).catch((x) => console.warn("App sin guardar:", x))));
});

/** Con internet, siempre la última versión. Si no responde en 4 s, la guardada. */
async function abrirPagina(e) {
  const guardada = await caches.match(new URL(e.request.url).pathname);
  const red = fetch(e.request);
  if (!guardada) return red;
  const espera = new Promise((si) => setTimeout(() => si(guardada), 4000));
  return Promise.race([red.then((r) => (r.status >= 500 ? guardada : r)).catch(() => guardada), espera]);
}

async function abrirFoto(e, url) {
  const cache = await caches.open(FOTOS), hay = await cache.match(url);
  if (hay) return hay;
  const r = await fetch(url, { mode: "cors", credentials: "omit" });
  if (r.ok) e.waitUntil(cache.put(url, r.clone()).then(async () => { const k = await cache.keys(); if (k.length > MAX_FOTOS) await Promise.all(k.slice(0, k.length - MAX_FOTOS).map((x) => cache.delete(x))); }).catch(() => {}));
  return r;
}

self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const { origin, pathname } = new URL(e.request.url), mia = origin === self.location.origin;
  if (mia && e.request.mode === "navigate") e.respondWith(abrirPagina(e));
  else if (mia && (pathname.startsWith("/_next/static/") || FIJOS.includes(pathname))) e.respondWith(caches.match(pathname).then((r) => r ?? fetch(e.request)));
  // Las fotos subidas nunca cambian: cada una tiene su propio nombre.
  else if (e.request.destination === "image" && ((mia && pathname.startsWith("/fotos/")) || pathname.includes("/storage/v1/object/public/productos/"))) e.respondWith(abrirFoto(e, e.request.url));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((ventanas) => {
    const panel = ventanas.find((v) => new URL(v.url).pathname.startsWith("/dashboard"));
    return panel ? panel.focus() : self.clients.openWindow("/dashboard/pedidos");
  }));
});
