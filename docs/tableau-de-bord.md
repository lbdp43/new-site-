# Tableau de bord — où en est le site

> **C'est l'endroit unique.** Ce qui est fait, ce qui reste, ce qu'on peut
> faire. Mis à jour à chaque commit non-trivial, au même titre que `CLAUDE.md`.
>
> Dernière mise à jour : **18/12/2026**.

**Comment lire ce document** : chaque ligne dit **comment** la chose a été
vérifiée, pas seulement qu'elle l'a été. Une case cochée sans preuve n'a aucune
valeur — c'est la leçon de la journée du 18/12 (voir « Ce qu'on a appris »).

---

## En un coup d'œil

| | |
|---|---|
| **Le site public** | toujours le WordPress sur `www.` |
| **Le nouveau site** | `test.labrasseriedesplantes.fr`, sur Vercel |
| **Catalogue** | 16 références · 14 liqueurs · 11 dans le configurateur |
| **Paiements** | carte **et** PayPal validés par de vrais encaissements |
| **Bloquant pour la bascule** | **aucun côté technique** — il reste 7 vérifications, toutes de ton côté |

---

## ✅ Ce qui est fait, et comment on le sait

| Quoi | La preuve |
|---|---|
| **Paiement carte** | commande #26537 — `processing`, `transaction_id: pi_3UIUGa…`, 16,00 €, 3D Secure passé |
| **Paiement PayPal** | commande #26535 — `processing`, `transaction_id: 70T940984M…`, 16,00 €, le bon mode de livraison |
| **EasyBeer reçoit les commandes** | confirmé par Guillaume |
| **Remboursements** | les deux commandes de test remboursées, `_wcpay_refund_status: successful` |
| **Pas de panier partagé** | en-têtes de cache tous absents sur `/wp-json/`, `cache-control: no-store` |
| **Champs du checkout** | les deux commandes Astro acceptées et payées — un champ obligatoire manquant les aurait fait refuser |
| **Les 301 fonctionnent** | **les 33 URL du WordPress testées une par une sur le site en ligne : 33 OK, 0 échec** |
| **Vidéos hors du chemin critique** | plus aucun `autoplay`, LCP de la home 140 → 83 Ko |
| **Plan Vercel Pro** | pris le 21/09 — le plan gratuit interdit l'encaissement |

---

## 🔴 Ce qui bloque encore la bascule — 7 points, tous de ton côté

Aucun ne demande de code. Je ne peux en faire aucun à ta place.

| # | À faire | Pourquoi ça bloque |
|---|---|---|
| 1 | **Sauvegarde WordPress complète**, vers un stockage externe (Drive/Dropbox) | WPvivid est installé. C'est le filet du jour J : sans lui, pas de retour arrière. |
| 2 | **Relire les 11 listes d'ingrédients** sur les étiquettes physiques | Mention réglementaire. 5 sont recopiées du WordPress, **11 ont été dérivées** et jamais relues. |
| 3 | **Trancher la question des colorants** | La FAQ FR dit « pas de colorant », l'EN cite le charbon végétal du Gorgeon. Les deux se contredisent. |
| 4 | **Créer le produit `coffret-original`** côté WooCommerce | Le bouton affiche « bientôt disponible ». |
| 5 | **Tester le Coffret DIY** en commande réelle | Vérifier que les 3 lignes portent bien la métadonnée `_coffret_diy`. |
| 6 | **Soumettre à Search Console + Bing** | Sans ça, l'indexation du nouveau site traîne. |
| 7 | **Faire valider la preview** par au moins deux personnes, mobile et desktop | Un regard neuf voit ce qu'on ne voit plus. |

### Et une question en suspens depuis septembre

**Google Analytics envoie-t-il vers la même propriété que le WordPress ?**
Côté Astro c'est `G-DK89M6D81H`. Si WordPress utilise une autre propriété, **ton
historique de ventes repart de zéro le jour de la bascule.**

Le contrôle, sur `www.`, en console, déconnecté :

```js
[...document.querySelectorAll('script[src*="googletagmanager"]')].map(s => s.src)
```

---

## ⚠️ Ce que j'ai trouvé aujourd'hui et qui n'était pas documenté

Relevé en direct sur ton WordPress le 18/12, pas lu dans la doc.

### 🔴 Le WordPress tourne sur PHP 8.0.30

**PHP 8.0 n'est plus maintenu depuis novembre 2023** — plus aucun correctif de
sécurité. Sur un site qui encaisse des paiements, ça mérite d'être traité.

Et ça a un effet visible : **trois extensions refusent de se mettre à jour**
parce qu'elles exigent PHP 8.3 — Age Gate (la vérification d'âge, obligatoire
pour l'alcool), Contact Form 7, Flamingo.

➡️ À faire monter chez IONOS, en 8.2 ou 8.3. À faire **avant** la bascule et
avec une sauvegarde récente : un saut de version PHP peut casser une extension.

### 🟠 Neuf extensions ont une mise à jour en attente

Dont **PayPal** (2.0.31 → 2.0.33) et **WP Fastest Cache**. À faire après la
sauvegarde, pas avant.

### ℹ️ Le mode maintenance est actif comme extension

L'extension *Maintenance 4.33* est active. Ça ne veut pas dire que le mode est
enclenché — mais ça mérite un coup d'œil.

### ✏️ Deux erreurs de la doc, corrigées

- `CLAUDE.md` affirmait `astro-cors` **1.1.0 installé / 1.3.0 dans le dépôt**.
  Faux : **1.4.0 des deux côtés**, ils sont alignés.
- « 33 extensions actives » → il y en a **32**, et la liste a changé (SumUp a
  disparu, huit autres sont apparues).

---

✅ **Fait le 18/12/2026 — fil d'Ariane.** Annoncé ici comme « 25 pages » : le
vrai chiffre était **79**, et le défaut n'était pas celui que je décrivais. 75
pages affichaient bien un fil, mais dans un `<div>` qu'un lecteur d'écran ne
peut pas identifier ; 4 n'en avaient aucun. Désormais **101 / 101**, avec un
garde-fou qui lit le HTML rendu. Détail dans `CLAUDE.md`.

## 🟠 Ce qu'on peut faire — rien ne bloque, tout améliore

### Je peux le faire seul

| Quoi | Gain |
|---|---|
| **Rendre automatique l'ajout de produit** | Une tâche programmée qui renvoie la fiche vers GitHub. Aujourd'hui il faut me le demander. |
| **Renforcer les liens vers les pages SEO** | `/aperitif-artisanal` n'a que **2 liens entrants**. Google la traite donc comme secondaire. |
| **Vraie image de partage** 1200×630 | Aujourd'hui c'est le logo qui sert de repli sur les réseaux. |
| **Étoffer `/composer-mon-coffret`** | ~3 phrases hors configurateur : Google y voit une page pauvre. |

### Il me faut ton arbitrage

| Quoi | La question |
|---|---|
| **Deux pages se disputent la même requête** | `/liqueur-digestive` et `/digestif-naturel` visent la même intention. Google en choisira une, et elles se partagent l'autorité. Fusionner, ou en restreindre une ? |
| **Rouvrir l'Actualité** | 33 articles prêts, masqués en attendant ta relecture. C'est le plus gros levier SEO inexploité. Avant d'ouvrir : 24 titres trop longs, 29 descriptions hors normes, 4 articles sans aucun lien entrant. |
| **Alléger `lbdp-pro.mp4`** | 8,3 Mo. Hors du chemin critique, mais un ré-encodage en 720p le mettrait sous 2 Mo. **Je n'ai pas d'outil vidéo** — il me faut le fichier compressé. |

### Chantiers plus longs

- **Traduire en anglais** : blog, FAQ, presse, professionnels, pages légales
- **Espagnol et italien** : seules les pages d'accueil existent
- **Article pilier** « Qu'est-ce qu'une liqueur artisanale ? »

---

## 📋 Après la bascule

La liste complète est dans **`docs/bascule-www.md`**, section « À faire APRÈS ».
Les trois premiers, dans l'ordre :

1. **Mettre à jour `site.url`** dans le code — sinon tous les canonicals pointent à côté
2. **Activer `INDEXNOW_ENABLED`** — à ne surtout pas faire avant
3. **Retirer le `noindex`** de `test.`

---

## 🎓 Ce qu'on a appris, et qui change la méthode

### Un contrôle au build ne vaut que pour ce qu'il mesure

Le 18/12, **44 des 45 redirections tombaient en 404** dès qu'on ajoutait le
slash final — c'est-à-dire sur la forme exacte que WordPress publie et que
Google a indexée. Trois chaînes de vérification étaient vertes, et elles
avaient raison de l'être : elles validaient la traduction vers Cloudflare et
vers Apache. **Aucune n'interrogeait Vercel.**

➡️ Désormais : `verify-vercel-redirects.mjs` teste la bonne plateforme, **et**
on vérifie sur le vrai site après chaque changement.

### Ce que la documentation affirme n'est pas une preuve

Trois fois cette année, `CLAUDE.md` a décrit quelque chose de faux : le flux
d'ajout de produit (impossible par construction), la version d'`astro-cors`,
le nombre d'extensions. À chaque fois, un relevé en direct a tranché.

### Le compte marchand, pas les registres

Pour savoir si un paiement a eu lieu, c'est le **compte marchand** qui répond —
ni la page de confirmation, ni un relevé bancaire personnel, ni WooCommerce,
qui ne voit que ce qu'il a lui-même déclenché.

---

## Comment ce document reste à jour

Même convention que `CLAUDE.md` : **toute modification non-triviale le met à
jour dans le même commit.** Si tu le lis et qu'il te paraît en retard sur la
réalité, dis-le — c'est un défaut à corriger, pas une fatalité.
