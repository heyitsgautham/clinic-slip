// The worker that lets the pad open and work with no connection, after the first load.
// It is served from here, not from public/, so it stays beside the pages it keeps.
// Files from an older release stay in the cache. Put a build id in KEEP if the site is released often.

import { SAMPLE_SOUNDS } from "@/samples/sounds";

const WORKER = `
const KEEP = "pad-v2";
const PAGES = ["/", "/new", "/visit", "/visit/print", "/samples", "/my-pad", "/tested"];
const SOUNDS = ${JSON.stringify(SAMPLE_SOUNDS)};

// Everything a page needs to draw itself: its scripts and styles, and the fonts those styles name.
async function keepPage(cache, path) {
  const page = await fetch(path, { cache: "reload" });
  if (!page.ok) return;
  await cache.put(path, page.clone());
  const parts = new Set((await page.text()).match(/\\/_next\\/static\\/[^"'\\\\\\s)<>]+/g) || []);
  await Promise.all([...parts].map(async (url) => {
    if (await cache.match(url)) return;
    const part = await fetch(url);
    if (!part.ok) return;
    await cache.put(url, part.clone());
    if (!url.includes(".css")) return;
    for (const [, ref] of (await part.text()).matchAll(/url\\(["']?([^"')]+\\.woff2)["']?\\)/g)) {
      const font = new URL(ref, new URL(url, location.origin)).href;
      if (!(await cache.match(font))) await cache.add(font);
    }
  }));
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(KEEP);
    await Promise.all(PAGES.map((p) => keepPage(cache, p).catch(() => {})));
    await cache.addAll(SOUNDS).catch(() => {});
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== KEEP) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Words, sound and photos go to /api with POST. They are never kept here.
  if (request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(KEEP);
      try {
        const page = await fetch(request);
        if (page.ok && PAGES.includes(url.pathname)) event.waitUntil(keepPage(cache, url.pathname).catch(() => {}));
        return page;
      } catch {
        return (await cache.match(url.pathname)) || (await cache.match("/")) || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || SOUNDS.includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(KEEP);
      const kept = await cache.match(request, { ignoreVary: true });
      // A saved sound is a whole file. The browser asks for parts of it, and accepts the whole.
      if (kept) return kept;
      const fresh = await fetch(request);
      if (fresh.status === 200) await cache.put(request, fresh.clone());
      return fresh;
    })());
  }
});
`;

export function GET() {
  return new Response(WORKER, {
    headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" },
  });
}
