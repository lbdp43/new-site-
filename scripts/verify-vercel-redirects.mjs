/**
 * Garde-fou des redirections **telles que Vercel les applique**.
 *
 * Pourquoi ce fichier existe : `verify-cloudflare-config.mjs` vérifiait que la
 * traduction vers Cloudflare était fidèle, et `verify-htaccess.mjs` la même
 * chose pour Apache. **Personne ne vérifiait la plateforme sur laquelle le
 * site tourne réellement.** Les deux contrôles étaient verts, et les 44
 * redirections tombaient en 404 sur Vercel.
 *
 * ## Le bug qu'il attrape (constaté en production le 18/12/2026)
 *
 * **Vercel compare la source à la lettre.** Une règle écrite `/shop/x` ne
 * matche PAS `/shop/x/` :
 *
 * ```
 *   /shop/la-fleche-ardente    → 308 → /boutique/fleche-ardente   ✅
 *   /shop/la-fleche-ardente/   → 404                               ❌
 * ```
 *
 * Et c'est la forme **à slash final** que WordPress publie, donc celle que
 * Google a indexée : les 32 URL de `docs/wordpress-urls.txt` se terminent
 * toutes par `/`. Le jour de la bascule, la quasi-totalité du référencement
 * serait tombée en 404.
 *
 * 🔑 **L'indice qui traînait depuis le début** : `/shop` était la seule source
 * écrite DEUX fois dans `vercel.json`, avec et sans slash. C'était pris pour
 * une maladresse — c'était en fait le seul endroit où le problème avait été
 * contourné, sans que personne sache pourquoi. C'est aussi la seule règle qui
 * survivait au slash final.
 *
 * ## Pourquoi on duplique plutôt que de régler `trailingSlash`
 *
 * `"trailingSlash": false` paraissait être le correctif en une ligne. Il a été
 * essayé puis **écarté** : Astro est en `build.format: 'directory'`, donc le
 * `<link rel="canonical">` qu'il émet porte le slash final
 * (`/boutique/fleche-ardente/`). Mettre `trailingSlash: false` ferait
 * rediriger Vercel **loin de l'URL que le canonical déclare** — on
 * remplacerait un bug par un défaut SEO plus sournois.
 *
 * Et `trailingSlash: true` casserait la forme SANS slash, qui marche
 * aujourd'hui : l'ordre d'évaluation entre normalisation et redirections n'est
 * pas documenté, donc pas une base sur laquelle parier.
 *
 * La duplication, elle, ne dépend d'aucun comportement implicite.
 *
 * Usage : node scripts/verify-vercel-redirects.mjs
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf-8'));
const redirects = vercel.redirects ?? [];

const failures = [];
const sources = new Set(redirects.map((r) => r.source));

// --- 1. Chaque source doit avoir sa jumelle à slash final -----------------
for (const r of redirects) {
  const src = r.source;
  if (src === '/' || src.endsWith('/')) continue;
  const m = src.match(/^(.*?)\/:path\*$/);
  const twin = m ? `${m[1]}/` : `${src}/`;
  if (!sources.has(twin)) {
    failures.push(
      `${src} n'a pas sa jumelle « ${twin} » — la forme à slash final tomberait en 404 sur Vercel`,
    );
  }
}

// --- 2. Une jumelle doit viser la même destination que son aînée ----------
const bySource = new Map(redirects.map((r) => [r.source, r]));
for (const r of redirects) {
  if (!r.source.endsWith('/') || r.source === '/') continue;
  const bare = r.source.slice(0, -1);
  const origin = bySource.get(bare) ?? bySource.get(`${bare}/:path*`);
  if (origin && origin.destination !== r.destination) {
    failures.push(
      `${r.source} → ${r.destination} diverge de ${origin.source} → ${origin.destination}`,
    );
  }
}

// --- 3. Les URL réelles du WordPress doivent TOUTES être couvertes --------
// Sémantique Vercel, reproduite à la lettre : une source exacte ne matche que
// son chemin ; `/x/:path*` matche `/x` et `/x/<quelque chose>`, mais PAS `/x/`.
function resolve(url) {
  for (const r of redirects) {
    const m = r.source.match(/^(.*?)\/:path\*$/);
    if (m) {
      const base = m[1];
      if (url === base) return r;
      if (url.startsWith(`${base}/`) && url !== `${base}/`) return r;
    } else if (r.source === url) {
      return r;
    }
  }
  return null;
}

const wpUrls = readFileSync(join(root, 'docs/wordpress-urls.txt'), 'utf-8')
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'));

// Pages qu'Astro sert à la même adresse : aucune redirection attendue.
const servedByAstro = new Set(['/', '/notre-histoire/', '/mentions-legales/']);

let wpChecked = 0;
for (const url of wpUrls) {
  if (servedByAstro.has(url)) continue;
  wpChecked++;
  if (!resolve(url)) {
    failures.push(`🔴 ${url} → 404 sur Vercel (URL réellement publiée par le WordPress)`);
  }
}

// --- 4. Limite de la plateforme -------------------------------------------
if (redirects.length > 1024) {
  failures.push(`${redirects.length} redirections — limite Vercel : 1024`);
}

console.log(
  `[vercel] ${redirects.length} redirections · ${wpChecked} URL WordPress contrôlées ` +
    `en sémantique Vercel (source comparée à la lettre)`,
);

if (failures.length) {
  console.error(`\n[vercel] ❌ ${failures.length} problème(s) :\n`);
  for (const f of failures) console.error(`  ${f}`);
  console.error(
    '\nAjouter la jumelle à slash final de chaque source dans vercel.json.\n' +
      'Ne PAS « régler » ça avec trailingSlash — voir l\'en-tête de ce script.\n',
  );
  process.exit(1);
}

console.log('[vercel] ✅ chaque source a sa jumelle à slash final, aucune URL WordPress en 404.');
