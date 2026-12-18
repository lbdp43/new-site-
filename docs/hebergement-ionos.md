# Héberger la vitrine Astro sur IONOS (ou tout mutualisé Apache)

> ## État : **préparé, pas activé.**
>
> Le code est en place et vérifié à chaque build. Rien ne se déclenche tout
> seul : le workflow GitHub est en `workflow_dispatch` (bouton manuel), et
> `.htaccess` est inerte sur Vercel, qui l'ignore.
>
> La décision du 21/09/2026 reste « on reste sur Vercel ». Ce document existe
> parce que Guillaume a demandé l'option trois fois : elle est donc outillée
> plutôt que seulement discutée.

---

## Ce qui est automatisé

| Fichier | Rôle |
|---|---|
| `scripts/generate-htaccess.mjs` | Traduit les **45 redirections 301** et les **5 blocs d'en-têtes** de `vercel.json` en `public/.htaccess`. Tourne au prebuild. |
| `scripts/verify-htaccess.mjs` | **Fait échouer le build** si la traduction n'est pas fidèle, si une page vivante est capturée, ou si une URL réellement publiée par le WordPress tomberait en 404. Même jeu de test que le contrôle Cloudflare : 156 URL, 23 pages vivantes, 28 URL WordPress. |
| `.github/workflows/deploy-ionos.yml` | Construit le site et l'envoie en SFTP. Refuse de partir si un secret manque ou si le dossier distant est la racine. |

✅ **Astro recopie bien les fichiers cachés** : vérifié, `dist/.htaccess`
est présent après `npm run build`. C'était la condition qui décidait de tout.

✅ **Contrôle négatif effectué** : en remettant le slash initial dans un motif
(le piège Apache décrit plus bas), le build échoue bien. En élargissant une
règle pour qu'elle avale `/boutique`, il échoue aussi. Le garde-fou n'est pas
décoratif.

### 🔑 Le piège Apache, et pourquoi il valait un script

Dans un `.htaccess`, mod_rewrite compare le chemin **sans son slash
initial**. Un motif écrit `^/shop/?$` — c'est-à-dire la forme naturelle quand
on recopie depuis `vercel.json` — **ne matche jamais**. Et l'échec est
totalement silencieux : pas d'erreur, pas d'avertissement, juste un 404 à la
place de la redirection.

Recopiées à la main, les 45 règles seraient donc parties cassées, et on ne
l'aurait découvert qu'en voyant le trafic Google s'effondrer. C'est
exactement ce que le script et son contrôle empêchent.

### ✅ Un point où Apache fait mieux que Cloudflare

`.htaccess` **sait conditionner par nom d'hôte**. La règle
`X-Robots-Tag: noindex` réservée à `test.` est donc traduite automatiquement,
alors que côté Cloudflare elle devait être recréée à la main en Transform
Rule. Idem pour le `DirectorySlash Off` qui sert `/boutique` directement, sans
l'aller-retour de redirection qu'Apache imposerait par défaut sur chaque page.

---

## Ce qui reste à faire côté IONOS — dans cet ordre

### 1. Déplacer WordPress hors de `www.` ⚠️ **bloquant**

WordPress sert `www.` avec un `.htaccess` qui renvoie tout vers `index.php`.
Les deux ne peuvent pas cohabiter sur la même racine.

C'est **l'étape 1 de `docs/bascule-www.md`**, identique quel que soit
l'hébergeur de la vitrine : créer `wp.labrasseriedesplantes.fr`, y pointer
WordPress, régénérer son certificat. **Héberger la vitrine chez IONOS ne fait
économiser aucune étape ici.**

### 2. Obtenir un espace web distinct pour la vitrine

Deux possibilités selon le contrat IONOS :
- un **second espace web** (ou un second pack hébergement), le plus propre ;
- un **sous-dossier** du même espace, pointé par un domaine distinct.

⚠️ À vérifier dans ton contrat : tous les packs IONOS ne permettent pas
plusieurs sites. Je ne peux pas le lire d'ici.

### 3. Relever les accès SFTP

Dans l'espace client IONOS : nom d'hôte, utilisateur, mot de passe, et le
**chemin exact** du dossier à servir.

⚠️ `mirror --delete` **supprime côté serveur ce qui n'existe plus en local**.
C'est voulu — sans ça, une page dépubliée resterait en ligne. Mais pointé sur
la racine, il effacerait WordPress. Le workflow refuse `/`, `.` et `~`, mais
le chemin reste à donner correctement : c'est le seul endroit où une erreur
fait des dégâts irréversibles.

### 4. Poser les secrets GitHub

`Settings → Secrets and variables → Actions` :

| Secret | Contenu |
|---|---|
| `IONOS_SFTP_HOST` | hôte SFTP |
| `IONOS_SFTP_USER` | utilisateur |
| `IONOS_SFTP_PASSWORD` | mot de passe |
| `IONOS_REMOTE_DIR` | chemin du dossier à servir — **jamais la racine** |
| `PUBLIC_WC_BASE_URL` | `https://wp.labrasseriedesplantes.fr` après l'étape 1 |
| `PUBLIC_STRIPE_PUBLISHABLE_KEY` | idem Vercel |
| `PUBLIC_STRIPE_ACCOUNT_ID` | idem Vercel |
| `PUBLIC_PPCP_ENABLED` | `true` |
| `PUBLIC_PAYPAL_CLIENT_ID` | idem Vercel |
| `WC_CONSUMER_KEY` / `WC_CONSUMER_SECRET` | idem Vercel |

⚠️ **Les `PUBLIC_*` sont figées au build.** Sans elles, le site se construit
quand même mais le panier et les paiements sont muets : aucune erreur à
l'écran, juste des boutons qui ne font rien. C'est le mode de panne le plus
dangereux de cette liste.

### 5. Autoriser la nouvelle origine dans le plugin CORS

`wordpress-plugin/astro-cors/astro-cors.php` — la vitrine appelle la Store API
depuis le navigateur. L'origine est celle du site qui **affiche** les pages.

### 6. Déployer à blanc, avant tout changement DNS

Lancer le workflow à la main (onglet Actions → *Déploiement IONOS* → *Run
workflow*), sur un domaine de test, et vérifier :

```bash
# les en-têtes de sécurité et le noindex
curl -I https://<domaine-de-test>/

# une ancienne URL WordPress redirige (301, pas 404)
curl -I https://<domaine-de-test>/shop/la-fleche-ardente/

# une page vivante répond directement (200, pas 301 vers /boutique/)
curl -I https://<domaine-de-test>/boutique
```

Puis, à l'écran : une fiche produit, un ajout au panier, un checkout jusqu'à
l'affichage des moyens de paiement. **Ne pas toucher au DNS avant que ces
six points soient verts.**

---

## Ce qu'on perd par rapport à Vercel, et qu'aucun script ne rattrape

### 🔴 L'isolation — le seul point irréversible

Aujourd'hui, si WordPress plante (mise à jour ratée, conflit entre les 33
extensions actives, incident IONOS), la vitrine continue de servir : le
catalogue, l'histoire, les ateliers, le contact restent debout. Seul le panier
ne répond plus.

Avec les deux moitiés sur la même machine, **une panne WordPress ferme toute
la boutique**, y compris les vingt pages qui n'ont pas besoin de WordPress
pour s'afficher. C'est le bénéfice central de l'architecture headless, et
l'héberger chez IONOS l'annule.

Un second espace web IONOS limite le dégât sans l'éliminer : les deux restent
chez le même hébergeur, derrière la même infrastructure.

### 🟠 Le CDN

Vercel sert depuis un réseau mondial. Un mutualisé sert depuis une machine.
Avec **64 Mo de vidéos**, c'est elle qui encaisse chaque visite. Le travail
de décembre (vidéos sorties du chemin critique, posters en WebP) limite la
casse mais ne la supprime pas.

### 🟡 La publication reste automatique — mais via une pièce de plus

Le workflow rétablit le cycle « édition dans `/admin/` → en ligne tout seul ».
C'est une chaîne de plus à maintenir : si elle casse, l'équipe ne peut plus
publier sans intervention technique, là où Vercel n'a jamais rien demandé.

---

## Revenir en arrière

Rien n'est verrouillé. Le projet Vercel reste en place et reconstruit à chaque
push tant qu'il existe : il suffit de refaire pointer le DNS. Les fichiers
`public/_redirects`, `public/_headers` et `public/.htaccess` sont tous générés
à chaque build et tous ignorés par les plateformes qui ne les concernent pas —
les trois cibles (Vercel, Cloudflare Pages, Apache) restent donc atteignables
en quelques heures, sans branche ni build séparé.
