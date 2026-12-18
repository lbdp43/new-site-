/**
 * Traduit `vercel.json` en `public/.htaccess`, pour un hébergement Apache
 * (IONOS, Hostinger, n'importe quel mutualisé).
 *
 * Astro recopie `public/` dans `dist/` au build, donc le fichier se retrouve à
 * la racine du site publié. Vercel et Cloudflare l'ignorent : les trois cibles
 * peuvent cohabiter sans branche ni build séparé, exactement comme pour
 * `_redirects` / `_headers` (cf. `generate-cloudflare-config.mjs`).
 *
 * Pourquoi un script plutôt qu'une écriture à la main : les 45 redirections
 * sont le filet de sécurité SEO du jour de la bascule. Une seule oubliée en
 * recopiant = une page qui tombe en 404 et un positionnement perdu. En
 * dérivant du fichier source, la traduction est vérifiable
 * (`verify-cloudflare-config.mjs` la relit) et se rejoue si `vercel.json`
 * change.
 *
 * Usage : node scripts/generate-htaccess.mjs
 *
 * ✅ Avantage d'Apache sur Cloudflare Pages : `.htaccess` SAIT conditionner
 * par nom d'hôte. La règle `X-Robots-Tag` réservée à `test.` est donc
 * traduite ici, alors qu'elle devait être recréée à la main dans le tableau
 * de bord côté Cloudflare.
 *
 * ⚠️ Tout passe par mod_rewrite, y compris les redirections. Mélanger
 * mod_alias (`RedirectMatch`) et mod_rewrite dans le même fichier rend
 * l'ordre d'évaluation dépendant de l'ordre des modules, pas de l'ordre des
 * lignes. Une seule mécanique = un comportement lisible.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf-8'));

/** Échappe les métacaractères regex d'un segment littéral de chemin. */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Échappe un guillemet double pour un argument Apache entre guillemets. */
const escapeArg = (s) => String(s).replace(/"/g, '\\"');

// ------------------------------------------------------------- redirections

/**
 * Vercel : `/shop/x/:path*` matche `/shop/x`, `/shop/x/` ET `/shop/x/a/b`
 * (le modificateur `*` accepte zéro segment, et le `/` qui précède est
 * optionnel). On reproduit les trois formes en une seule regex.
 *
 * Pour une source exacte, on accepte le slash final optionnel : WordPress
 * publie ses permaliens AVEC slash (`/boutique/x/`), donc c'est cette
 * forme-là que Google a indexée et qui arrivera le jour de la bascule.
 *
 * 🔑 **Le slash initial est retiré.** Dans un `.htaccess` (contexte
 * « par répertoire »), mod_rewrite compare le chemin **relatif au dossier**,
 * donc sans son `/` de tête : un motif écrit `^/shop/?$` ne matche JAMAIS.
 * C'est le piège classique du passage de Vercel à Apache, et il est
 * silencieux — les redirections ne partent simplement pas. La destination,
 * elle, garde son `/` : elle est interprétée comme un chemin absolu.
 */
function toPattern(source) {
  const wildcard = source.match(/^(.*?)\/:path\*$/);
  if (wildcard) {
    const base = escapeRe((wildcard[1] || '').replace(/^\//, ''));
    return base ? `^${base}(/.*)?$` : '^.*$';
  }
  if (source === '/') return '^$';
  const bare = source.replace(/\/$/, '').replace(/^\//, '');
  return `^${escapeRe(bare)}/?$`;
}

const exact = [];
const wildcard = [];
const seen = new Set();
const duplicates = [];

for (const r of vercel.redirects ?? []) {
  const code = r.permanent === false ? 302 : 301;
  const pattern = toPattern(r.source);
  // `/shop` et `/shop/` donnent le même motif : la seconde ne serait jamais
  // atteinte ([L] arrête à la première). On l'écarte plutôt que de laisser
  // une ligne morte dans le fichier.
  if (seen.has(pattern)) {
    duplicates.push(r.source);
    continue;
  }
  seen.add(pattern);
  const line = `  RewriteRule "${pattern}" "${escapeArg(r.destination)}" [R=${code},L]`;
  (r.source.includes(':path*') ? wildcard : exact).push(line);
}

// ------------------------------------------------------------------ en-têtes

const globalHeaders = [];
const scopedHeaders = [];
const hostHeaders = [];

for (const [i, h] of (vercel.headers ?? []).entries()) {
  const directives = h.headers.map(
    (k) => `  Header always set ${k.key} "${escapeArg(k.value)}"`,
  );

  if (h.has) {
    // Condition par nom d'hôte — `SetEnvIf Host` lit l'en-tête Host.
    const hosts = h.has.filter((c) => c.type === 'host').map((c) => c.value);
    if (hosts.length !== h.has.length) {
      throw new Error(
        `vercel.json headers[${i}] : condition non gérée (${h.has
          .map((c) => c.type)
          .join(', ')}). Étendre generate-htaccess.mjs avant de déployer.`,
      );
    }
    const flag = `LBDP_HOST_${i}`;
    hostHeaders.push(
      `  # ${h.source} uniquement sur ${hosts.join(', ')}`,
      ...hosts.map((host) => `  SetEnvIf Host "^${escapeRe(host)}$" ${flag}`),
      ...h.headers.map(
        (k) => `  Header always set ${k.key} "${escapeArg(k.value)}" env=${flag}`,
      ),
      '',
    );
    continue;
  }

  // `/(.*)` = toutes les pages → en-tête global, sans condition.
  if (h.source === '/(.*)') {
    globalHeaders.push(...directives, '');
    continue;
  }

  // `/images/:path*` → en-tête limité à un préfixe d'URL.
  const prefix = h.source.replace(/\/:path\*$/, '/');
  const flag = `LBDP_PATH_${i}`;
  scopedHeaders.push(
    `  # ${h.source}`,
    `  SetEnvIf Request_URI "^${escapeRe(prefix)}" ${flag}`,
    ...h.headers.map(
      (k) => `  Header always set ${k.key} "${escapeArg(k.value)}" env=${flag}`,
    ),
    '',
  );
}

// -------------------------------------------------------------------- écriture

const out = `# Généré par scripts/generate-htaccess.mjs — NE PAS ÉDITER À LA MAIN.
# Source de vérité : vercel.json. Régénéré à chaque build.
#
# Inerte sur Vercel et Cloudflare, qui ignorent ce fichier. Il n'existe que
# pour un hébergement Apache (IONOS, Hostinger, tout mutualisé).

# Pas de listing de répertoire : DirectorySlash est désactivé plus bas, et
# sans cette ligne un dossier sans index deviendrait navigable.
Options -Indexes

ErrorDocument 404 /404.html

<IfModule mod_rewrite.c>
  RewriteEngine On

  # --- ${exact.length} redirections 301 exactes -----------------------------
  # Elles passent AVANT les règles à joker : /shop/la-fleche-ardente doit
  # gagner sur un éventuel /shop/*. mod_rewrite évalue de haut en bas et [L]
  # arrête à la première qui matche.
${exact.join('\n')}

  # --- ${wildcard.length} redirections 301 à joker --------------------------
${wildcard.join('\n')}

  # --- Pages servies sans slash final ---------------------------------------
  # Astro génère /boutique/index.html. Par défaut Apache répondrait à
  # /boutique par une redirection vers /boutique/ (DirectorySlash), soit un
  # aller-retour de plus sur CHAQUE page — alors que les liens du site et les
  # URL canoniques sont sans slash. On sert donc le fichier directement.
  DirectorySlash Off
  RewriteCond %{REQUEST_FILENAME} -d
  RewriteCond %{REQUEST_FILENAME}/index.html -f
  RewriteRule "^(.*)$" "/$1/index.html" [L]
</IfModule>

<IfModule mod_headers.c>
  # --- En-têtes de sécurité, toutes pages -----------------------------------
${globalHeaders.join('\n')}
  # --- En-têtes limités à un préfixe d'URL ----------------------------------
${scopedHeaders.join('\n')}
  # --- En-têtes conditionnés par nom d'hôte ---------------------------------
${hostHeaders.join('\n')}</IfModule>
`;

writeFileSync(join(root, 'public/.htaccess'), out);

console.log(
  `[htaccess] ${exact.length} redirections exactes + ${wildcard.length} à joker` +
    (duplicates.length ? ` (${duplicates.length} doublon(s) écarté(s) : ${duplicates.join(', ')})` : ''),
);
console.log(
  `[htaccess] en-têtes : ${globalHeaders.filter((l) => l).length} globaux, ` +
    `${scopedHeaders.filter((l) => l.startsWith('  Header')).length} par préfixe, ` +
    `${hostHeaders.filter((l) => l.startsWith('  Header')).length} par hôte`,
);
