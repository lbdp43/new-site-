/**
 * Garde-fou du fil d'Ariane — **mesuré sur le HTML rendu**, pas sur le source.
 *
 * Règle : toute page qui déclare un `BreadcrumbList` à Google doit aussi
 * l'exposer au visiteur, dans un `<nav aria-label>` qu'un lecteur d'écran sait
 * identifier comme une navigation.
 *
 * ## Pourquoi ce script existe
 *
 * Le 18/12/2026, **101 pages déclaraient un `BreadcrumbList`** et seulement 22
 * l'exposaient correctement. Les 75 autres affichaient bien un fil — dans un
 * `<div>`, invisible pour un lecteur d'écran. Quatre pages n'en avaient aucun.
 *
 * ⚠️ **Et le défaut a été sous-estimé trois fois de suite**, parce qu'il était
 * mesuré sur le source : un `grep` des fichiers contenant le texte
 * « Fil d'Ariane » rate toutes les pages qui le reçoivent d'un composant, et
 * en compte d'autres dont le markup n'a pas le rôle. **Seul le rendu dit la
 * vérité** — d'où ce script, qui lit `dist/` et pas `src/`.
 *
 * Usage : node scripts/verify-breadcrumbs.mjs   (après `astro build`)
 */

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

if (!existsSync(dist)) {
  console.error('[fil] dist/ absent — lancer `astro build` avant.');
  process.exit(1);
}

/** Tous les index.html de dist/, en profondeur. */
function pages(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...pages(p));
    else if (name === 'index.html') out.push(p);
  }
  return out;
}

const manquantes = [];
let declarent = 0;
let exposent = 0;

for (const file of pages(dist)) {
  const html = readFileSync(file, 'utf-8');
  if (!html.includes('BreadcrumbList')) continue;
  declarent++;

  // L'apostrophe de « Fil d'Ariane » sort LITTÉRALE dans le HTML d'Astro, pas
  // encodée en &#39;. Une recherche sur l'entité ne trouve rien — c'est
  // exactement l'erreur qui a faussé trois mesures de suite.
  const aUnRole =
    html.includes('aria-label="Fil d\'Ariane"') || html.includes('aria-label="Breadcrumb"');

  if (aUnRole) exposent++;
  else {
    const url = file.slice(dist.length).replace(/[/\\]index\.html$/, '') || '/';
    // Un fil visible mais sans rôle est un cas distinct de « pas de fil » :
    // on le signale pour ce qu'il est.
    const visibleSansRole = html.includes('<span class="mx-2"');
    manquantes.push({ url, visibleSansRole });
  }
}

console.log(
  `[fil] ${declarent} pages déclarent un BreadcrumbList · ${exposent} l'exposent dans un <nav aria-label>`,
);

if (manquantes.length) {
  const sansRole = manquantes.filter((m) => m.visibleSansRole);
  const sansRien = manquantes.filter((m) => !m.visibleSansRole);
  console.error(`\n[fil] ❌ ${manquantes.length} page(s) déclarent un fil sans l'exposer :\n`);
  if (sansRole.length) {
    console.error(`  — ${sansRole.length} avec un fil VISIBLE mais sans rôle accessible :`);
    for (const m of sansRole.slice(0, 10)) console.error(`      ${m.url}`);
    if (sansRole.length > 10) console.error(`      … et ${sansRole.length - 10} autres`);
  }
  if (sansRien.length) {
    console.error(`  — ${sansRien.length} avec AUCUN fil :`);
    for (const m of sansRien.slice(0, 10)) console.error(`      ${m.url}`);
    if (sansRien.length > 10) console.error(`      … et ${sansRien.length - 10} autres`);
  }
  console.error(
    '\nUtiliser src/components/Breadcrumb.astro, qui porte le markup correct.\n',
  );
  process.exit(1);
}

console.log("[fil] ✅ chaque page qui déclare un fil d'Ariane l'expose au visiteur.");
