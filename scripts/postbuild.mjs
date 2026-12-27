// postbuild.mjs — rulează DUPĂ build-pages.mjs (playbook SEO pașii 6 + 10):
//  1) lastmod REAL în sitemap.xml: data se schimbă doar când conținutul paginii s-a schimbat (hash în scripts/lastmod.json)
//  2) llms.txt regenerat din sitemap + titlurile/descrierile paginilor + scripts/llms-header.md
//  3) scrie în scripts/.changed.txt URL-urile noi sau modificate (pentru IndexNow / GSC)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const S = (p) => join(ROOT, "scripts", p);
const smPath = join(ROOT, "sitemap.xml");
const sm = readFileSync(smPath, "utf8");
const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const SITE = new URL(locs[0]).origin;
const today = new Date().toISOString().slice(0, 10);
const dbPath = S("lastmod.json");
const db = existsSync(dbPath) ? JSON.parse(readFileSync(dbPath, "utf8")) : {};
const fileOf = (u) => {
  const p = new URL(u).pathname.replace(/^\/|\/$/g, "");
  for (const f of [p ? `${p}.html` : "index.html", `${p}/index.html`]) if (existsSync(join(ROOT, f))) return join(ROOT, f);
  return null;
};
const dec = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
const pages = [], changed = [];
const seeded = Object.keys(db).length > 0; // la prima rulare (fără istoric) nu marcăm nimic ca nou
for (const u of locs) {
  const f = fileOf(u);
  const html = f ? readFileSync(f, "utf8") : "";
  // hash fără elemente volatile (anul din footer, data build-ului)
  const h = createHash("sha1").update(html.replace(/<lastmod>.*?<\/lastmod>/g, "")).digest("hex").slice(0, 16);
  const prev = db[u];
  let lastmod = prev?.lastmod || (sm.match(new RegExp(`<loc>${u.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</loc>\\s*<lastmod>([^<]+)`)) || [])[1] || today;
  if (!prev || prev.hash !== h) {
    if (prev) { lastmod = today; changed.push(u); }
    else if (seeded) { lastmod = today; changed.push(u); }
  }
  db[u] = { hash: h, lastmod };
  const t = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || u;
  const d = (html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)/i) || [])[1] || "";
  pages.push({ u, lastmod, title: dec(t), desc: dec(d) });
}
// păstrează lastmod din sitemap existent la prima rulare; altfel data reală
writeFileSync(smPath, sm.replace(/<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>[^<]*<\/lastmod>/g, (m, u) => `<url>\n    <loc>${u}</loc>\n    <lastmod>${db[u]?.lastmod || today}</lastmod>`));
writeFileSync(dbPath, JSON.stringify(db, null, 1));

// llms.txt
const header = readFileSync(S("llms-header.md"), "utf8").trim();
const grp = (u) => (u.includes("/blog/") ? "Ghiduri și articole" : u.endsWith("/blog") ? "Ghiduri și articole" : new URL(u).pathname === "/" ? "Pagina principală" : "Servicii, rute și zone");
const order = ["Pagina principală", "Servicii, rute și zone", "Ghiduri și articole"];
let out = header + "\n";
for (const g of order) {
  const ps = pages.filter((p) => grp(p.u) === g);
  if (!ps.length) continue;
  out += `\n## ${g}\n` + ps.map((p) => `- [${p.title.replace(/\s*\|.*$/, "")}](${p.u}): ${p.desc}`).join("\n") + "\n";
}
out += `\n_Actualizat: ${today}. ${pages.length} pagini indexabile. Sitemap: ${SITE}/sitemap.xml_\n`;
writeFileSync(join(ROOT, "llms.txt"), out);
writeFileSync(S(".changed.txt"), changed.join("\n"));
console.log(`postbuild: ${pages.length} URL, ${changed.length} noi/modificate → scripts/.changed.txt, llms.txt rescris`);
