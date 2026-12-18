/**
 * Filet de sécurité du plan de 301 pour un hébergement **Apache**.
 *
 * Pendant de `verify-cloudflare-config.mjs`, même méthode, même jeu de test,
 * mais appliqué à `public/.htaccess` avec la sémantique d'Apache — qui n'est
 * pas celle de Cloudflare, d'où un fichier séparé plutôt qu'un paramètre.
 *
 * Trois contrôles, qui **font échouer le build** :
 *   1. les 45 redirections de `vercel.json` sont fidèlement traduites,
 *      testées avec ET sans slash final, et avec un sous-chemin ;
 *   2. aucune page vivante du site Astro n'est capturée par une règle ;
 *   3. aucune URL réellement publiée par le WordPress ne tombe en 404
 *      (lues dans `docs/wordpress-urls.txt`).
 *
 * 🔑 Le piège que ce script existe pour attraper : dans un `.htaccess`,
 * mod_rewrite compare le chemin **sans son slash initial**. Un motif écrit
 * `^/shop/?$` ne matche jamais, et l'échec est totalement silencieux — le
 * visiteur reçoit un 404 au lieu d'une redirection. Le résolveur ci-dessous
 * reproduit ce comportement exactement, pour que le contrôle échoue ici
 * plutôt que le jour de la bascule.
 *
 * Usage : node scripts/verify-htaccess.mjs
 */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf-8'));
const htaccessPath = join(root, 'public/.htaccess');

if (!existsSync(htaccessPath)) {
  console.error('[htaccess] public/.htaccess absent — lancer generate-htaccess.mjs avant.');
  process.exit(1);
}

// Ne garder que les RewriteRule qui redirigent ([R=xxx]). La règle finale qui
// sert /chemin/index.html n'a pas de drapeau R : elle réécrit en interne et ne
// doit donc pas entrer dans la résolution.
const rules = [];
for (const line of readFileSync(htaccessPath, 'utf-8').split('\n')) {
  const m = line.match(/^\s*RewriteRule\s+"([^"]+)"\s+"([^"]+)"\s+\[R=(\d+),L\]/);
  if (m) rules.push({ pattern: m[1], to: m[2], code: Number(m[3]), re: new RegExp(m[1]) });
}

/**
 * Résout une URL contre les règles, sémantique Apache en contexte
 * « par répertoire » : le slash initial est retiré, puis la première règle
 * qui matche gagne (drapeau [L]).
 */
function resolve(url) {
  const path = url.replace(/^\//, '');
  for (const r of rules) if (r.re.test(path)) return r;
  return null;
}

/** Les URL qu'un visiteur peut réellement demander pour une règle Vercel. */
function testUrls(source) {
  const m = source.match(/^(.*?)\/:path\*$/);
  if (m) {
    const base = m[1] || '';
    return [base || '/', `${base}/`, `${base}/quelque-chose`, `${base}/a/b`];
  }
  const bare = source.length > 1 ? source.replace(/\/$/, '') : source;
  return [bare, `${bare}/`];
}

let checked = 0;
const failures = [];

// --- 1. La traduction est-elle fidèle à vercel.json ? ----------------------
for (const r of vercel.redirects ?? []) {
  const expected = r.destination;
  const expectedCode = r.permanent === false ? 302 : 301;
  for (const url of testUrls(r.source)) {
    checked++;
    const hit = resolve(url);
    if (!hit) {
      failures.push(`${url} → AUCUNE règle (attendu ${expected})`);
    } else if (hit.to !== expected) {
      failures.push(`${url} → ${hit.to} (attendu ${expected}, motif « ${hit.pattern} »)`);
    } else if (hit.code !== expectedCode) {
      failures.push(`${url} → code ${hit.code} (attendu ${expectedCode})`);
    }
  }
}

// --- 2. Aucune page vivante ne doit être capturée -------------------------
const mustNotRedirect = [
  '/', '/boutique', '/boutique/alchimie-vegetale', '/notre-histoire',
  '/nos-plantes', '/cocktails', '/contact', '/faq', '/ateliers',
  '/professionnels', '/presse', '/cgv', '/mentions-legales',
  '/politique-cookies', '/composer-mon-coffret', '/panier', '/commande',
  '/en/', '/en/shop', '/en/shop/alchimie-vegetale', '/en/our-story',
  '/blog', '/blog/trois-amis-une-brasserie',
];
for (const url of mustNotRedirect) {
  const hit = resolve(url);
  if (hit) failures.push(`⚠️ PAGE VIVANTE capturée : ${url} → ${hit.to} (motif « ${hit.pattern} »)`);
}

// --- 3. Les URL réellement publiées par le WordPress ----------------------
// Le contrôle 1 vérifie la fidélité de la traduction. Il ne dit rien de ce
// qui MANQUE dans `vercel.json`. Celui-ci confronte les règles aux URL que le
// WordPress publie vraiment (relevées depuis son sitemap SEOPress).
const wpFile = join(root, 'docs/wordpress-urls.txt');
let wpChecked = 0;
if (existsSync(wpFile)) {
  const servedByAstro = new Set(mustNotRedirect);
  for (const raw of readFileSync(wpFile, 'utf-8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    // Le fichier contient des CHEMINS (`/cart/`), pas des URL complètes. On
    // accepte quand même une URL absolue, au cas où quelqu'un en colle une.
    let path;
    if (line.startsWith('/')) {
      path = line;
    } else if (/^https?:\/\//.test(line)) {
      path = new URL(line).pathname;
    } else {
      failures.push(`docs/wordpress-urls.txt : ligne ininterprétable « ${line} »`);
      continue;
    }
    const bare = path.length > 1 ? path.replace(/\/$/, '') : path;
    if (servedByAstro.has(bare)) continue;
    wpChecked++;
    if (!resolve(path)) {
      failures.push(`🔴 URL WordPress NON COUVERTE : ${path} → tomberait en 404`);
    }
  }
}

// --------------------------------------------------------------- résultat

console.log(
  `[htaccess] ${rules.length} règles lues — ${checked} URL testées, ` +
    `${mustNotRedirect.length} pages vivantes, ${wpChecked} URL WordPress`,
);

if (failures.length) {
  console.error(`\n[htaccess] ❌ ${failures.length} problème(s) :\n`);
  for (const f of failures) console.error(`  ${f}`);
  console.error('\nCorriger vercel.json ou generate-htaccess.mjs, puis régénérer.\n');
  process.exit(1);
}

console.log('[htaccess] ✅ traduction Apache fidèle, aucune page vivante capturée.');
