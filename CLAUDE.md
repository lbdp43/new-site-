# La Brasserie des Plantes — site Astro headless WooCommerce

> **🔄 À TOI, FUTURE SESSION CLAUDE** : ce fichier est la mémoire partagée du
> projet. À chaque fois que tu fais une modification non-triviale (nouvelle
> feature, nouvelle dépendance, nouvelle variable d'environnement, changement
> d'architecture, nouveau gotcha découvert, tâche du backlog terminée…),
> **mets ce fichier à jour** dans le même commit. L'utilisateur compte dessus
> pour que chaque session reprenne efficacement le fil, sans avoir à lui
> réexpliquer le contexte à chaque fois. Garde-le concis mais à jour.



## 📊 Où en est le site — `docs/tableau-de-bord.md`

**L'endroit unique** pour savoir ce qui est fait, ce qui reste et ce qu'on peut
faire : ce qui bloque la bascule, ce qui attend un arbitrage de Guillaume, et
ce que Claude peut faire seul. Créé le 18/12/2026, parce que l'information
était éparpillée entre ce fichier, `docs/bascule-www.md`, cinq rapports
d'audit et des bouts de conversation.

⚠️ **Le tenir à jour dans le même commit** que toute modification
non-triviale, au même titre que ce fichier. Un tableau de bord en retard sur
la réalité est pire que pas de tableau de bord.

---

Site vitrine + e-commerce pour une marque de liqueurs artisanales (Haute-Loire).
Front-end Astro statique sur Vercel, branché à un WordPress existant via la
WooCommerce Store API. Objectif : le front-end est entièrement custom mais les
commandes/paiements/emails/livraison passent par le WordPress existant, sans
dupliquer la logique e-commerce.

## Stack

- **Astro 6** (SSG, sortie statique) — config i18n native FR (défaut) + EN (préfixe `/en/`)
- **React 19** pour les îles interactives (panier, checkout, hero blog, etc.)
- **Tailwind CSS v4** via `@tailwindcss/vite`
- **Framer Motion** pour les animations
- **Stripe Elements** (`@stripe/stripe-js`, `@stripe/react-stripe-js`)
- Hébergement : **Vercel** (auto-deploy depuis GitHub `main`). Arbitrage
  Guillaume du 21/09/2026 : **on reste sur Vercel**, après avoir envisagé
  Cloudflare Pages, Railway et l'hébergement IONOS.

  ✅ **Compte passé en plan Pro le 21/09/2026** (confirmé par Guillaume).
  Le plan gratuit (Hobby) était bloquant : il réserve l'usage à un cadre
  **personnel et non commercial** et interdit explicitement le traitement de
  paiement et les transactions e-commerce, avec désactivation possible
  « avec ou sans préavis ». Le sujet est clos — ne pas le rouvrir, et ne pas
  redescendre en Hobby tant que le site encaisse des paiements.

  ℹ️ Non vérifiable depuis ici : le MCP Vercel est limité à la portée projet
  et `get_team` renvoie 403. L'information vient de Guillaume, pas de l'API.

  Le travail de migration vers Cloudflare Pages reste en place comme **plan de
  repli** (`docs/cloudflare-pages.md`) : `public/_redirects` et
  `public/_headers` sont générés au build et Vercel les ignore, donc ils ne
  coûtent rien et permettent de basculer en quelques heures si besoin.

## Internationalisation (i18n)

Le site est bilingue FR / EN depuis avril 2026.

- **FR** = langue par défaut, sans préfixe (`/notre-histoire`, `/boutique`…)
- **EN** = préfixe `/en/` avec **slugs traduits** (`/en/our-story`, `/en/shop`…)
- Mapping FR↔EN défini dans `src/i18n/routes.ts` (`routeMap` + helpers
  `localizedPath` / `alternateLangPath`)
- Traductions UI centralisées dans `src/i18n/ui.ts` (navigation, footer, CTAs,
  panier, étiquettes produit)
- Helpers dans `src/i18n/utils.ts` (`getLangFromUrl`, `t`, `useTranslations`,
  `getHreflangLinks`)
- `Layout.astro` détecte la langue automatiquement via l'URL (ou via la prop
  `lang`) et génère hreflang + `<html lang>` + `og:locale` corrects
- Language switcher dans le Header (desktop + mobile)
- Pages EN traduites à ce jour : home, contact, workshops, our-plants,
  cocktails, our-story, shop (index). **À traduire dans une session future** :
  fiches produit (`/en/shop/[slug]`), blog, lumiere-obscure, professionnels,
  faq, presse, pages légales, 404.
- Fichiers de données i18n : `src/data/plants.en.ts`, `src/data/cocktails.en.ts`

## Environnements

| Environnement | URL | Rôle |
|---|---|---|
| Production WP actuelle | `https://www.labrasseriedesplantes.fr` | Site WordPress + WooCommerce live (ne pas toucher) |
| Test Astro | `https://test.labrasseriedesplantes.fr` | Nouvelle vitrine Astro, en construction |
| GitHub | `https://github.com/lbdp43/new-site-` | Repo Vercel auto-deploy |

À terme, `www.` basculera sur Astro ; le WordPress continuera de tourner en
back-end (admin, commandes, produits, paiements) mais ne servira plus de
front-end public.

## Architecture headless

```
Navigateur ─(browser)─▶ Astro SSG (Vercel CDN)
         │
         └─(fetch Store API)─▶ WordPress (WooCommerce + WooPayments)
                                 └─ Stripe (via WooPayments)
                                 └─ Emails, EasyBeer, factures, stock, TVA...
```

Le front Astro ne dédouble **aucune** logique e-commerce : tout (panier, stock,
prix, TVA, livraison, codes promo, emails de confirmation, intégration
logiciel de gestion EasyBeerr) reste géré par WooCommerce côté serveur.

### Flux panier

1. `src/components/cart/AddToCartButton.tsx` (île React sur fiche produit)
2. → `wc.addItem({id: product.wcId, variation: [{attribute, value}]})` 
3. → `POST /wp-json/wc/store/v1/cart/add-item` sur labrasseriedesplantes.fr
4. WooCommerce renvoie un `Cart-Token` (JWT) stocké dans `localStorage`
5. Les requêtes suivantes envoient le token dans l'en-tête `Cart-Token`

### Flux checkout (WooPayments)

1. `src/components/cart/CheckoutPage.tsx` charge Stripe.js avec
   `loadStripe(pk, { stripeAccount: accountId })`
2. `PaymentElement` collecte la carte (filtré à `paymentMethodTypes: ["card"]`
   pour exclure Klarna / Multibanco, garder les wallets Apple Pay / Google Pay)
3. Sur submit : `stripe.createPaymentMethod()` → on récupère `pm_xxx`
4. `POST /wp-json/wc/store/v1/checkout` avec :
   ```json
   {
     "payment_method": "woocommerce_payments",
     "payment_data": [
       { "key": "payment_method", "value": "woocommerce_payments" },
       { "key": "wcpay-payment-method", "value": "pm_xxx" },
       { "key": "wcpay-payment-method-type", "value": "card" },
       { "key": "wc-woocommerce_payments-new-payment-method", "value": "false" }
     ]
   }
   ```
   ⚠️ **`payment_method` est DUPLIQUÉ** (top-level + dans payment_data) —
   sans le doublon, WooPayments 10.7 plante avec une `TypeError` fatale
   dans `get_payment_method_types()` (return null sur un type déclaré
   `array`). Cause exacte : `WooCommerce/StoreApi/Legacy.php` fait
   `$_POST = $payment_data;` (REMPLACE), donc le `payment_method`
   top-level du JSON n'atterrit pas dans `$_POST['payment_method']`,
   que la fonction WooPayments lit côté PHP. Diagnostiqué le 25 avril
   2026 — voir `fatal-errors-2026-04-25.log` côté WP.
5. **3D Secure / SCA** — la réponse contient un hash de confirmation
   `#wcpay-confirm-pi:{order_id}:{client_secret}:{nonce}` que le front
   doit extraire pour appeler `stripe.confirmCardPayment(clientSecret)`.
   ⚠️ Ce hash n'arrive PAS dans `payment_result.redirect_url` (qui est
   strippé par `esc_url_raw()` dans `WC StoreApi\Payments\PaymentResult`),
   il arrive dans `payment_result.payment_details[].redirect`. CheckoutPage
   gère les 2 sources par sécurité. Sans ça, le PaymentIntent reste en
   `requires_action`, la carte n'est pas débitée et la commande WC
   reste en "En attente de paiement" indéfiniment. Diagnostiqué le 26
   avril 2026.
6. WooPayments crée la commande, débite la carte (après 3DS), envoie les
   emails, synchronise EasyBeerr. Redirection vers `/commande/confirmation?order=XXX&key=YYY`.

## 🔴 PayPal — chantier bloquant pour la bascule

**Guillaume, 22/09/2026 : « les clients utilisent PayPal souvent ».** La
question est tranchée : PayPal doit exister sur le checkout Astro avant la
bascule `www.`.

Constat (relevé le 21/09/2026 sur `/wp-json/wc/store/v1/cart`) : WooCommerce
déclare `"payment_methods": ["woocommerce_payments", "ppcp"]`, et la réponse
contient un bloc `extensions.wc_ppcp`. Or le checkout Astro envoie
`payment_method: "woocommerce_payments"` en dur. **Sans ce chantier, la
bascule fait perdre des commandes sans afficher la moindre erreur.**

✅ **Bonne nouvelle** : la présence de `extensions.wc_ppcp` prouve que
l'extension (`pymntpl-paypal-woocommerce`) s'est enregistrée auprès de la
Store API. Elle sait donc parler au même endpoint que le site Astro —
l'intégration headless est réaliste, pas un contournement.

⚠️ Attendre une surprise dans le format de `payment_data`, comme pour
WooPayments (où il a fallu dupliquer `payment_method`).

**Cadrage, étapes et statut : `docs/paypal-checkout.md`.**

### État au 22/09/2026

Deux vraies commandes PayPal ont été lues via le MCP WooCommerce (#26042,
#25926). Ce qu'elles établissent :

- passerelle `ppcp`, **seule des quatre passerelles PayPal à être active**
  (`ppcp_card`, `ppcp_googlepay`, `ppcp_applepay` sont désactivées) ;
- `transaction_id` = ID de **capture** PayPal, meta `_ppcp_paypal_order_id`
  = ID de **commande** PayPal, plus `_ppcp_environment`, `_paypal_fee`,
  `_paypal_net` ;
- donc **le front fait approuver une commande PayPal et transmet son ID ;
  c'est WooCommerce qui capture côté serveur.** La dernière étape reste un
  `POST /wc/store/v1/checkout`, comme pour la carte.

**Livré côté Astro** : `src/lib/payment-methods.ts` (source unique du choix de
passerelle + hypothèses PPCP regroupées), types `extensions.wc_ppcp` dans
`woocommerce.ts`, et un sélecteur de moyen de paiement dans `CheckoutPage.tsx`
— affiché seulement s'il y a un vrai choix, donc **tunnel carte inchangé**.

✅ **Tunnel écrit et livré le 22/09/2026** — `PPCP_FLOW_IMPLEMENTED` est passé
à `true`, et les **deux variables d'environnement sont posées sur Vercel**
(Production + Preview, le 22/09/2026 à 9h33–9h38 UTC). PayPal s'affiche donc
sur le checkout de `test.`

⚠️ Aucun risque client : `test.` est le déploiement de production de ce projet
Vercel, mais la boutique publique reste le WordPress sur `www.` jusqu'à la
bascule DNS.

### Flux PayPal implémenté — le client reste sur le site Astro

**Arbitrage Guillaume du 22/09/2026 : « je veux rester sur
test.labrasseriedesplantes ».** Le repli par redirection vers la page de
paiement WordPress a été construit, montré, puis **écarté** : il fonctionnait
(commande #26521 créée et page affichée correctement) mais sortait le client
du site. Ne pas le rétablir sans nouvel arbitrage.

✅ **PREMIER PAIEMENT RÉUSSI DE BOUT EN BOUT — commande #26530, 22/09/2026.**
Les trois preuves, enfin réunies :

| Preuve | Valeur |
|---|---|
| Statut WooCommerce | **processing** (« En cours ») |
| `transaction_id` | **`3PU60583A60848358`** (non vide) |
| `date_paid` | 2026-09-22 12:40:54 |
| meta `_ppcp_paypal_order_id` | `1E06925614160531M` |
| `_paypal_fee` / `_paypal_net` | 0,81 € / 15,19 € |
| Livraison | **Retrait à la Brasserie, 0,00 €** — le correctif tient |
| E-mail marchand PayPal | « Vous avez reçu un paiement de 16,00 € » |
| E-mail WooCommerce | « Nouvelle commande : #26530 » |

**Le tunnel headless fonctionne.** Le client n'a jamais quitté `test.`

**L'ordre des opérations :**

1. `wc.createPaypalOrder()` → `POST /wc-ppcp/v1/cart/order` → commande PayPal.
   **Rien n'est débité** : avec `intent=capture`, l'argent ne bouge qu'à
   l'encaissement.
2. Le client approuve dans la fenêtre PayPal (popup).
3. `POST /wc/store/v1/checkout` → **la commande WooCommerce est créée, ET
   encaissée**. Voir ci-dessous : c'est la surprise de #26530.
4. `wc.payExistingOrder()` → `POST /lbdp-astro/v1/pay-order` — **filet**,
   appelé seulement si l'étape 3 a laissé la commande en attente.
5. On n'affiche la confirmation que sur un **statut de commande payé**
   (`processing`, `completed`, `on-hold`), lu chez WooCommerce.

### 🔑 `/wc/store/v1/checkout` ENCAISSE — quand la session porte l'approbation

**Découvert sur #26530.** La console montrait un `409 Conflict` sur
`/lbdp-astro/v1/pay-order`, alors que la commande était payée. Explication :
l'étape 3 avait **déjà encaissé**, donc le verrou anti-double-encaissement de
la route maison a fait son travail en refusant.

**Pourquoi ça marche maintenant alors que #26518 était restée fantôme** : le
plugin PPCP retrouve l'ID de la commande PayPal **dans la session WooCommerce**,
celle que le pont d'`astro-cors` ≥ 1.3.0 rattache au `Cart-Token`. Le
`payment_data` de la Store API n'y est pour rien — on n'y met que
`payment_method`.

⚠️ **Ne pas en conclure que `pay-order` est inutile.** Rien ne garantit que la
session porte toujours l'approbation ; la route reste le filet, et c'est elle
qui rendait le tunnel possible avant qu'on comprenne ça.

### 🚨 Un 409 sur `pay-order` est un SUCCÈS, pas un échec

**Le bug que #26530 a révélé** : le paiement a réussi, mais le client est
resté sur un écran **« Panier vide »**, sans confirmation ni numéro de
commande. De quoi le pousser à payer une deuxième fois.

Enchaînement : `/wc/store/v1/checkout` encaisse et **vide le panier** →
`pay-order` renvoie 409 → le front partait dans sa branche d'erreur → mais
`CheckoutPage` affichait déjà « Panier vide », qui masque le message.

**Corrigé le 22/09/2026** :
- `WcHttpError` (nouveau) conserve le **code HTTP et le corps** de la réponse —
  un `Error` nu les perdait, et le 409 porte justement `data.order_status` ;
- `payExistingOrder()` traite un 409 dont le statut est payé comme un succès ;
- `PayPalCheckoutButton` n'appelle plus `pay-order` du tout quand l'étape 3
  a déjà renvoyé un statut payé ;
- la confirmation ne dépend plus d'un `transaction_id` côté front : un statut
  payé venu de WooCommerce fait foi. Le 409 ne renvoie pas le
  `transaction_id`, et **on ne l'invente pas**.

⚠️ **Règle** : `PAID_ORDER_STATUSES` (`woocommerce.ts`) est la liste de
référence — `processing`, `completed`, `on-hold`. **`refunded` n'en fait pas
partie** et ne doit jamais y entrer.

🔒 **Pourquoi la commande est créée AVANT l'encaissement.** Ainsi tout débit
est nécessairement rattaché à une commande : visible en back-office,
remboursable depuis WooCommerce, et le client reçoit son numéro même en cas
d'échec partiel. L'inverse — encaisser puis créer — laisse la porte ouverte à
un débit sans trace côté boutique.

⚠️ **Ne JAMAIS inverser les étapes 3 et 4**, et ne jamais revenir à
`/wc-ppcp/v1/cart/checkout` : elle ne finalise rien, elle renvoie vers la page
de relecture du plugin (flux express).

⚠️ **En cas d'échec à l'étape 4**, le composant affiche le numéro de commande
et invite à nous contacter. Il ne redirige **plus** vers `payUrl` — voir la
section dédiée plus bas, cette redirection était dangereuse.

⚠️ Ce tunnel exige **`astro-cors` ≥ 1.4.0** côté WordPress. Sans lui,
l'étape 4 renvoie une 404 et la commande reste en attente (donc aucun débit,
échec propre).

### 🚚 Le mode de livraison DOIT être rétabli après `update-customer`

Piège coûteux, trouvé sur la commande **#26523** du 22/09/2026 : à l'écran,
« Retrait à la Brasserie » (offert) était coché ; la commande est partie en
« **Forfait** » à 12,50 €. PayPal avait approuvé **16 €**, WooCommerce
attendait **31 €** — l'encaissement ne pouvait pas aboutir.

**Cause** : `POST /wc/store/v1/cart/update-customer` fait recalculer les
tarifs à WooCommerce pour la nouvelle adresse, et **re-sélectionne le sien
par défaut**. L'appel de resynchronisation ajouté dans `createOrder` écrasait
donc le choix du client, juste avant de créer la commande PayPal.

ℹ️ Le garde-fou `autoPickup: false` de `cart-store` ne protège pas de ça : il
empêche *notre* code de re-basculer sur le retrait, pas WooCommerce de
réinitialiser sa sélection côté serveur.

### ⚠️ Rétablir le tarif UNE fois ne suffit pas — #26534

**Premier correctif (PR #36)** : rétablir le tarif choisi juste avant de créer
la commande PayPal. #26530 est passée derrière, et on a cru le sujet clos.

**Faux.** Commande **#26534** du 22/09/2026 : « Mariage Aurore & Damien »
(offerte) coché à l'écran, commande partie en « **Forfait** » à 31 € pour
16 € approuvés chez PayPal. Statut `pending`, `transaction_id` vide, aucune
note — rien encaissé.

**Pourquoi #26530 était passée** : par coïncidence. Avec « Retrait à la
Brasserie », le choix du client et le défaut de WooCommerce tombaient pareil.
Un test qui réussit pour la mauvaise raison ne valide rien.

**Cause réelle** : WooCommerce recalcule les frais de port à **chaque** fois
qu'on lui pousse une adresse — `update-customer` **et** la création de la
commande — et re-sélectionne le sien par défaut.

**Correctif (PR #38), en deux temps** :

1. `restoreShippingRate()` est appelé après **chaque** opération qui pousse
   une adresse, plus une seule fois ;
2. 🔒 **le montant approuvé fait loi** : le total TTC est mémorisé quand le
   client approuve chez PayPal, puis **comparé** avant de créer la commande.
   S'il a bougé, on **refuse de créer la commande** — rien d'enregistré, rien
   de débité, panier intact.

⚠️ **Garder la vérification même si le rétablissement semble fiable.** Un
rétablissement peut échouer en silence ; une comparaison, non. C'est elle le
vrai filet — et c'est elle qui a attrapé la faute décrite juste en dessous.

### 🔑 La cause racine : le « choix du client » était lu dans le panier

**Le vrai coupable de #26534**, trouvé le 22/09/2026 grâce au garde-fou, qui
a enfin fourni des chiffres au lieu d'une hypothèse :

```
approuvéChezPayPal: "1600"   livraison: "Forfait"   totalMaintenant: "3100"
```

`CheckoutPage` calculait le tarif « choisi » ainsi :

```js
const selectedRate = shippingRates.find((r) => r.selected)?.rate_id ?? …
```

**C'est-à-dire dans le panier — donc dans l'état du serveur.** Quand
WooCommerce bascule sur « Forfait », cette valeur bascule avec lui, et le
rétablissement bâti dessus remet donc « Forfait ». Un **no-op par
construction** : la cible était lue dans la chose même qu'il fallait corriger.

**Correctif** : `chosenRate` (`useState`), **écrit uniquement par un clic du
client**. C'est lui la cible du rétablissement et la référence de la
vérification. `selectedRate` retombe sur le serveur seulement si le tarif
choisi n'est plus proposé (changement d'adresse).

⚠️ **Ne jamais redériver `chosenRate` du panier**, quelle que soit la bonne
raison apparente. C'est exactement la faute ci-dessus.

🔒 **La même protection a été posée sur le tunnel CARTE** : `wc.checkout`
pousse lui aussi les adresses, donc le client pouvait voir 16 € et être
débité 31 €. Il rétablit désormais le tarif choisi puis **vérifie que le
total n'a pas bougé** avant de débiter.

**Règle générale qui sort de tout ça** : *ne jamais faire payer un montant
que le client n'a pas vu à l'écran.*

### ✅ VALIDÉ DE BOUT EN BOUT — commande #26535, 22/09/2026

Le premier test qui réunit **tous** les critères, et pour la bonne raison :

| Critère | Valeur |
|---|---|
| Statut | **processing** |
| `transaction_id` | **`70T940984M4093806`** |
| **Total** | **16,00 €** — celui que le client a vu et approuvé |
| **Livraison** | **« Retrait à la Brasserie », `local_pickup`, 0,00 €** — le choix du client a tenu |
| meta `_ppcp_paypal_order_id` | `59267861CM888731T` |
| Notes de commande | « Commande PayPal créée. ID de capture… » + « Paiement via PayPal » |
| E-mails | les deux partis (boutique + client) |
| Écran client | **page de confirmation** |

**Le tunnel PayPal headless est opérationnel** : le client ne quitte pas le
site Astro, la commande porte le bon montant, le bon mode de livraison, et
WooCommerce fait le reste (e-mails, stock, TVA).

✅ **EasyBeer a bien reçu la commande** (confirmé par Guillaume le
22/09/2026). Les commandes de test ont été remboursées et la fantôme #26534
supprimée.

### ✅ Le tunnel CARTE aussi — commande #26537, 22/09/2026

Rejoué après la protection de montant de la PR #39 :

| Critère | Valeur |
|---|---|
| Statut | **processing** |
| `payment_method` | **`woocommerce_payments`** (« Carte ») |
| `transaction_id` | **`pi_3UIUGaFkUaBLmhte1VIXFc9V`** |
| `_intention_status` | **succeeded** |
| `_charge_id` | `ch_3UIUGaFkUaBLmhte1V8zNg2E` |
| `_wcpay_mode` | **prod** (vrai paiement) |
| **Total** | **16,00 €** — le montant affiché |
| **Livraison** | **« Retrait à la Brasserie », 0,00 €** |
| Frais | 0,49 € (net 15,51 €) |

**Les 28 s entre `date_created` et `date_paid` sont la signature du 3D
Secure** : la commande est créée, le client valide la SCA, puis WooPayments
confirme. Le tunnel SCA documenté plus haut fonctionne donc toujours.

🔒 **La vérification de montant ne s'est pas déclenchée à tort** sur un
paiement légitime — c'était le risque de faux positif de ce nouveau contrôle.

**Les deux moyens de paiement du checkout Astro sont désormais validés de
bout en bout, avec un vrai paiement chacun.**

### 💶 Remboursements : deux pièges, dans les deux sens

**1. Le remboursement « manuel » ne rend pas l'argent.** WooCommerce écrit
« Remboursée » dans ses livres **sans rien demander à PayPal**. Sur une vraie
commande, le client reste débité en croyant être remboursé. Toujours choisir
**« Rembourser via PayPal »**, jamais « manuellement ». Un vrai remboursement
passerelle porte `refunded_payment: true` et une meta `_paypal_refund`
(exemple sur #26535 : `59Y03386NJ649042L`).

**2. À l'inverse, un remboursement fait DIRECTEMENT dans PayPal n'apparaît
pas dans WooCommerce** — c'est PayPal qui l'initie, WooCommerce n'en sait
rien. `refunded_payment: false` ne prouve donc **pas** que l'argent est resté.
C'est le cas de #26530 : remboursée à la main dans PayPal, invisible ici.

🔑 **Même leçon que pour l'encaissement, mais dans l'autre sens** : pour
savoir où est l'argent, c'est le **compte marchand** qu'il faut regarder, pas
les registres WooCommerce — qui ne voient que ce qu'ils ont eux-mêmes
déclenché.

### 🚨 Pas de redirection automatique vers la page de paiement WordPress

Après un échec, le composant renvoyait le client vers `order.payUrl` au bout
de 6 s. **Retiré le 22/09/2026, et à ne pas rétablir** :

- il envoyait le client payer une commande dont on venait d'établir qu'on ne
  savait pas l'encaisser, **à un montant non vérifié** — sur #26534, une page
  réclamant **31 € pour une commande approuvée à 16 €** ;
- il **effaçait la console au bout de 6 s**, avec la seule trace exploitable
  de l'échec. Ça a coûté un cycle de diagnostic complet.

En cas d'échec, on affiche le numéro de commande et on invite à nous
contacter. Le `payUrl` reste disponible côté back-office.

### 💳 Aucun test n'avait encaissé AVANT #26530 — et comment on l'a su

ℹ️ Section écrite **avant** le paiement réussi de #26530. Elle reste valable
pour tous les tests qui l'ont précédé, et la règle de méthode qu'elle pose
est celle qui a fini par trancher : c'est l'e-mail du **compte marchand**
(« Vous avez reçu un paiement de 16,00 € ») qui a prouvé le succès de #26530,
pas la page de confirmation.

**Le compte marchand PayPal de la SAS BRASSERIE DES PLANTES ne montrait AUCUNE
transaction le 22/09/2026** avant #26530. Le dernier paiement reçu datait du
**09/09/2026** (70 €). Vérifié sur capture d'écran du compte marchand.

Les lignes de 16 € apparues sur le relevé **personnel** de Guillaume pendant
les tests portent la mention **« Restitué »** : ce sont des **autorisations**
(empreintes de carte) posées à la création de la commande PayPal, jamais des
encaissements. Avec `intent=capture`, l'argent ne bouge qu'à la capture — et
aucune capture n'a jamais eu lieu.

🔑 **Règle de méthode, apprise à la dure** : un relevé bancaire **personnel**
ne prouve pas un encaissement. Une autorisation y ressemble trait pour trait,
et elle se libère seule. Le seul endroit qui répond à « la boutique a-t-elle
encaissé ? » est le **compte marchand PayPal**, doublé côté WooCommerce par
`transaction_id` non vide + statut « En cours ». Regarder le compte marchand
**avant** de qualifier un incident.

⚠️ **Un test n'est pas pour autant sans conséquence** : une autorisation non
libérée immobilise l'argent du client, et rien ne garantit le délai.

✅ **Routes REST relevées le 22/09/2026** — namespace **`wc-ppcp/v1`**, 13
routes, listées dans `docs/paypal-checkout.md`. Les deux qui comptent :
`POST /wc-ppcp/v1/cart/order` (crée la commande PayPal depuis le panier) et
`POST /wc-ppcp/v1/cart/checkout` (crée la commande WC + capture).

Deux enseignements :
- **Le plugin a son propre tunnel, parallèle à la Store API.** Deux
  architectures sont donc possibles et le relevé réseau tranchera : **A**
  tout dans `wc-ppcp/v1` (et alors aucune inconnue sur `payment_data`), ou
  **B** finalisation via `/wc/store/v1/checkout` avec l'ID en `payment_data`.
- `cart/order-update-callback` prend un **`cart_token`** — le plugin raisonne
  en session de panier Store API, celle que le front Astro gère déjà. Signal
  très encourageant pour le headless.

✅ **SDK PayPal relevé le 22/09/2026** : `client-id` complet (dans
`docs/paypal-checkout.md`), `intent=capture`, `commit=true`, `currency=EUR`,
`enable-funding=paylater` et **aucun `merchant-id`** (compte marchand direct).

🔒 **Arbitrage Guillaume du 22/09/2026 : « mets juste le bouton PayPal »** —
sans « Payer en plusieurs fois » ni « Carte bancaire ». Il avait été appliqué
côté Astro via `disable-funding=paylater,card` dans le SDK.

✅ **Toujours tenu par le code Astro** : `src/lib/paypal.ts` envoie
`disable-funding=paylater,card`. C'est un avantage du tunnel retenu — sur la
page de paiement WordPress, au contraire, c'est le réglage de l'extension qui
décidait, et le Pay Later réapparaissait.

⚠️ **Ne pas rétablir `enable-funding=paylater`** en croyant corriger un oubli :
le Pay Later est bien actif sur le WordPress et cette doc a d'abord
recommandé de le reproduire, mais la décision l'a écarté.

✅ **`cart/order` disséqué le 22/09/2026** (relevé réseau complet dans
`docs/paypal-checkout.md`) :

- l'appel passe par le **tunnel AJAX** `/?wc-ajax=wc_ppcp_frontend_request&path=/wc-ppcp/v1/cart/order`,
  pas par `/wp-json/` — le tunnel démarre la session WooCommerce ;
- le corps est le **formulaire de commande classique** à plat
  (`billing_first_name`…), pas le format Store API ;
- 🔑 **le champ qui porte l'ID PayPal est `ppcp_paypal_order_id`** — vu en
  clair, vide à la création. C'était la dernière inconnue de fond ;
- la réponse est une simple chaîne JSON : `"3Y617367DX331090K"` ;
- ⚠️ un **`woocommerce-process-checkout-nonce`** est transmis : c'est le
  nouvel obstacle, le front Astro n'a pas de moyen évident de l'obtenir.

✅ **Test décisif exécuté le 22/09/2026** (console sur `test.`, aucun
paiement) : le **même `Cart-Token`** renvoie un panier complet sur
`/wc/store/v1/cart` (1 article, 5500) et **un corps vide** sur
`/wc-ppcp/v1/cart/order` — 200, `application/json`, `""`. Pas de 403, pas
d'erreur CORS, aucune plainte sur le nonce.

**Le plugin ignore donc le `Cart-Token`** et cherche un cookie de session,
que le front Astro n'a pas (autre domaine). Le nonce n'est pas l'obstacle
immédiat : le plugin sort avant d'y arriver.

🌉 **Corrigé dans `astro-cors` 1.3.0** (cf. section « Plugin WordPress CORS »)
— deux hooks qui étendent le gestionnaire de session Store API aux routes
`wc-ppcp` et chargent le panier.

🎉 **PONT VÉRIFIÉ EN PRODUCTION le 22/09/2026.** Plugin installé sur le WP
live, test console rejoué depuis `test.` :

```
PPCP → 200 | corps : "36L47978HU4613710"
```

Une vraie commande PayPal créée depuis le front Astro avec le seul
`Cart-Token` — **sans cookie de session et sans nonce**. L'approche headless
est validée sur le terrain. Un corps minimal suffit
(`{ payment_method: "ppcp", context: "checkout" }`) : les dizaines de champs
du formulaire classique ne sont pas nécessaires à cette étape.

❌ **Conclusion ERRONÉE du 22/09/2026, conservée ici comme mise en garde** :
une sonde avait créé la commande **#26516** via `POST /wc/store/v1/checkout`
avec `ppcp_paypal_order_id` en `payment_data`, réponse `payment_status:
"success"` — et on en avait déduit « même endpoint que la carte ». Faux : la
commande était créée mais **jamais encaissée**. Voir la section « commande
fantôme » pour le chemin réel (`/wc-ppcp/v1/cart/checkout`).

**Leçon** : « une commande WooCommerce est apparue » ne prouve pas qu'un
paiement a eu lieu. Le seul critère est `transaction_id` non vide et un
statut « En cours ».

## 🛑 PayPal — le faux incident du 22/09/2026 (À LIRE EN PREMIER)

**Cette section a longtemps affirmé que `POST /wc-ppcp/v1/cart/checkout` avait
encaissé 16 € deux fois sans créer la moindre commande WooCommerce. C'était
FAUX**, et la version fausse est conservée ici pour que personne ne la
reconstitue à partir des mêmes indices.

**Ce qui s'est réellement passé** : trois lignes de 16 € sont apparues sur le
relevé bancaire **personnel** de Guillaume pendant les tests, sans commande
WooCommerce en face. J'en ai conclu « encaissement orphelin », qualifié ça
d'incident grave, et réécrit l'architecture autour de cette prémisse.

**Ce que le compte marchand a montré ensuite** : **aucune transaction ce
jour-là**, dernier paiement reçu le 09/09/2026. Les lignes de 16 € étaient des
**autorisations de carte**, dont deux portaient déjà la mention
« Restitué ». **La brasserie n'a jamais encaissé un centime d'aucun test.**

### La leçon de méthode, qui est la vraie valeur de cet épisode

🔑 **Un relevé bancaire personnel n'est pas une preuve d'encaissement.** Une
autorisation y ressemble exactement et se libère seule. La seule source qui
répond à « la boutique a-t-elle encaissé ? » est le **compte marchand PayPal**,
doublé côté WooCommerce par `transaction_id` non vide + statut « En cours ».
Regarder le compte marchand **avant** de qualifier un incident — pas après
avoir réécrit l'architecture.

### Ce qui reste vrai, et qu'il ne faut pas jeter avec l'erreur

1. **`cart/checkout` n'est PAS la route de finalisation.** Elle renvoie vers
   sa page de relecture (`_ppcp_order_review`) au lieu d'encaisser — c'est le
   flux **express**. Rien ne prouve qu'elle encaisse ; rien ne prouve non plus
   qu'elle ne le fera jamais. Elle reste écartée : on ne la remet pas dans le
   tunnel.
2. **Une sonde ne prouve rien sur l'encaissement**, puisqu'elle travaille sur
   une commande PayPal non approuvée, donc incapturable par construction.
3. **Ne jamais laisser un moyen de paiement actif tant qu'un cycle complet
   n'a pas été observé dans WooCommerce** — commande créée **et**
   `transaction_id` non vide. Ni la page de confirmation ni la réponse HTTP
   ne valent comme preuve.
4. **Créer la commande WooCommerce AVANT tout encaissement reste la bonne
   architecture**, même si la raison invoquée à l'époque était fausse : elle
   garantit que tout débit est rattaché à une commande, donc visible et
   remboursable depuis le back-office.

⚠️ **L'architecture décrite plus haut (« Flux PayPal implémenté ») est celle
qui fait foi** : le client reste sur le site Astro, l'encaissement se fait
côté serveur via `astro-cors`. Le repli par redirection vers la page de
paiement WordPress a été **écarté par Guillaume** le 22/09/2026.

## 🚨 PayPal — la commande fantôme du 22/09/2026 (À LIRE)

**Premier vrai paiement de test : le client a vu « Merci pour votre commande »
pour une commande JAMAIS ENCAISSÉE.** C'est le pire scénario possible, et il
est passé à deux doigts de la production.

Commande **#26518** (`created_via: store-api`, `payment_method: ppcp`) :

| Champ | Valeur |
|---|---|
| `status` | **pending** |
| `transaction_id` | **vide** |
| `date_paid` | **null** |
| meta `_ppcp_paypal_order_id` | **absente** |

Guillaume était bien allé au bout côté PayPal, et n'a reçu **aucun e-mail**
PayPal — cohérent : avec `intent=capture`, l'approbation n'débite rien, c'est
le marchand qui encaisse ensuite côté serveur. **L'approbation a eu lieu,
l'encaissement non.**

### Les deux enseignements

1. 🔑 **Ce n'est PAS un problème de nom de champ — c'est la MAUVAISE ROUTE.**

   `POST /wc/store/v1/checkout` avec `ppcp_paypal_order_id` en `payment_data`
   crée bien une commande WooCommerce, mais **ne l'encaisse jamais**. Le
   `payment_data` de la Store API n'atteint pas la logique PayPal.

   ✅ **La bonne route est `POST /wc-ppcp/v1/cart/checkout`**, celle de
   l'extension — établi le 22/09/2026 sans dépenser un centime. Cette route
   renvoie dans sa `redirect` un paramètre `_ppcp_order_review` qui contient,
   en base64, **ce qu'elle a compris de la requête**. Sonde A/B/C :

   ```
   envoyé paypal_order_id      → {"paypal_order":null}                 ignoré
   envoyé ppcp_paypal_order_id → {"paypal_order":"4XS78307X1722144X"}  ✅
   envoyé rien                 → {"paypal_order":null}                 témoin
   ```

   ⚠️ **Deux noms cohabitent** : le champ **envoyé** est
   `ppcp_paypal_order_id`, le champ **interne** `paypal_order`. Ne pas
   confondre, et ne pas « corriger » l'un en l'autre.

   ⚠️ **Erreur de méthode à ne pas refaire** : une première lecture de ce
   `_ppcp_order_review` avait conclu à `paypal_order_id`. Le base64 avait été
   reconstitué à partir d'une capture d'écran en devinant les caractères
   illisibles — la reconstruction donnait un JSON valide, donc crédible, mais
   fausse. **Ne jamais deviner un base64 : le faire décoder en console.**

2. ⚠️ **`payment_status: "success"` NE VEUT PAS DIRE « payé ».** Le plugin
   renvoie « success » aussi bien pour « c'est payé » que pour « la commande
   est créée, il reste à l'approuver chez PayPal » — avec alors une
   `redirect_url` vers paypal.com. La sonde A/B l'avait montré ; on ne l'avait
   pas interprété.

**`PayPalButtons.tsx` exige désormais trois conditions** avant d'afficher la
confirmation : `payment_status === "success"`, **et** aucune `redirect_url`
vers paypal.com, **et** un `status` de commande qui n'est ni `pending` ni
`failed`. Au moindre doute, message d'échec explicite. Une page de
confirmation mensongère est bien pire qu'une erreur.

### 🔴 `cart/checkout` N'ENCAISSE PAS — c'est la route du flux « express »

**Vrai paiement de test du 22/09/2026, après recâblage sur `cart/checkout`.**
Guillaume a approuvé chez PayPal ; la route a répondu :

```json
{"result":"success",
 "redirect":"…/checkout/?_ppcp_order_review=…",
 "notApproved":true}
```

et le `_ppcp_order_review` décodé montre que **le plugin avait bien reçu et
retenu la commande PayPal approuvée** :

```json
{"payment_method":"ppcp","paypal_order":"1NB13994BK111421E","fields":[]}
```

Donc : la requête est comprise, le champ est le bon, la session est bonne —
mais la route répond « envoie le client à la page de relecture » au lieu
d'encaisser. **`cart/checkout` sert au flux express** (bouton PayPal depuis
la fiche produit ou le panier, sans formulaire rempli) : elle renvoie le
client vers le checkout WordPress pour qu'il confirme, et c'est ce
formulaire-là qui encaisse.

✅ **Bilan de ce test** : aucune commande WooCommerce créée (total resté à
511), **aucun débit**, et le garde-fou a affiché un message d'échec au lieu
d'une fausse confirmation. Le filet fonctionne.

### 🔴 `order/pay` n'encaisse pas non plus

Essayée le 22/09/2026 sur une vraie commande WooCommerce (#26519, créée via
la Store API) avec les trois noms de champ candidats : **200 à chaque fois,
corps vide, aucune note de commande, `transaction_id` toujours vide**. La
route ne se plaint de rien et ne fait rien.

**Les deux routes propres de l'extension sont donc écartées.** Ne pas y
retourner sans élément nouveau.

### ✅ Ce qui marche de façon fiable

`POST /wc/store/v1/checkout` **crée la commande WooCommerce** à tous les
coups, avec les bons montants et la bonne adresse (#26516, #26518, #26519).
C'est donc là que se fait la finalisation, comme pour la carte.

🔑 **Les trois noms de champ candidats partent ENSEMBLE** dans
`payment_data` (`buildPpcpPaymentData`). C'est une liste de couples
clé/valeur que `Legacy.php` déverse dans `$_POST` : une clé inconnue de la
passerelle est ignorée sans dommage. Plutôt que de parier — ce qui a produit
la commande fantôme — on pose `ppcp_paypal_order_id` (formulaire classique),
`paypal_order` (nom interne du plugin) et `paypal_order_id` (la métadonnée
des commandes payées, sans préfixe), et le plugin lit celui qu'il connaît.

⚠️ **Les sondes ne peuvent pas trancher l'encaissement.** Toutes utilisaient
une commande PayPal **non approuvée**, donc incapturable par construction :
elles ne disent que « le plugin a compris la requête ». Seul un **vrai
paiement approuvé** peut répondre à « est-ce encaissé ». C'est pourquoi le
prochain pas est un paiement réel, protégé par le garde-fou.

⚠️ **Repli garanti si le headless bute** : toute commande WooCommerce porte
un `payment_url` de la forme
`/checkout/order-pay/{id}/?pay_for_order=true&key=…`. Rediriger le client
dessus fonctionne à coup sûr, au prix d'une page WordPress dans le tunnel.

### 🧪 `cart/checkout` est une sonde GRATUITE

Découvert le 22/09/2026, et très utile pour la suite : appeler
`POST /wc-ppcp/v1/cart/checkout` avec un `paypal_order_id` absent ou non
approuvé **ne crée AUCUNE commande WooCommerce** — le plugin se contente de
renvoyer une redirection vers sa page de relecture. Vérifié : aucune commande
n'est apparue après la sonde.

C'est l'inverse de `POST /wc/store/v1/checkout`, qui crée une vraie commande
à chaque appel — c'est ainsi que sont nées #26516 et #26518 (toutes deux à la
corbeille). **Pour explorer le contrat du plugin, passer par `cart/checkout`.**

⛔ **Reste à faire** : refaire un paiement réel de bout en bout avec la bonne
clé, et **vérifier dans WooCommerce que la commande est en « En cours » avec
un `transaction_id`** — ne jamais se fier à la seule page de confirmation.
Mode opératoire dans
`docs/paypal-checkout.md`.

Aucun risque client : la boutique publique reste le WordPress sur `www.`
jusqu'à la bascule DNS, et les deux variables ne sont posées que sur ce
projet Vercel.

Rappel : ces relevés se font **côté Guillaume**, l'environnement de dev ne
joint pas le WordPress. Pistes de lecture du code du plugin épuisées le
22/09/2026 (`downloads.wordpress.org`, `plugins.svn.wordpress.org`, miroirs
CDN, `add_repo` GitHub) — ne pas repartir en chasse.

## 💶 Store API : tous les montants sont HORS TAXE (sauf `total_price`)

Piège contre-intuitif sur une boutique française, repéré par Guillaume le
22/09/2026 : le checkout annonçait **« Forfait 12,50 € »** pour un forfait
facturé **15 € TTC**.

WooCommerce est réglé en prix TTC (`prices_include_tax: true`), les fiches
produit affichent 55 €… mais la Store API renvoie les montants **hors taxe**,
avec la TVA dans un champ séparé :

| Champ | Contenu | Son pendant TVA |
|---|---|---|
| `totals.total_items` | HT | `total_items_tax` |
| `totals.total_shipping` | HT | `total_shipping_tax` |
| `items[].totals.line_total` | HT | `line_total_tax` |
| `shipping_rates[].price` | HT | `taxes` |
| **`totals.total_price`** | **TTC** | — (seul montant TTC) |

⚠️ `items[].prices.price` (prix unitaire), lui, **suit** le réglage
d'affichage de la boutique : il était donc TTC. Le panier affichait « 55,00 €
l'unité / 45,83 € le sous-total » sur la même ligne, pour une quantité de 1.

⚠️ **Pourquoi ça a survécu si longtemps** : les deux présentations tombent
juste arithmétiquement (45,83 + 12,50 + 11,67 de TVA = 70,00 comme
55,00 + 15,00 = 70,00). Un contrôle par l'addition ne l'aurait pas détecté.
En revanche le récapitulatif, qui dit « **dont** TVA » (donc comprise), était
bel et bien faux : 45,83 + 12,50 = 58,33 pour un total affiché à 70,00.

**Règle** : tout montant montré au client se calcule en TTC avec
`addMinor()` (`src/lib/cart-store.tsx`), et la TVA s'affiche en « dont TVA ».
Ne jamais afficher un `total_*` brut, sauf `total_price`.

Appliqué au panier, au mini-panier et au checkout (lignes, sous-total,
livraison, sélecteur de mode de livraison).

## Variables d'environnement

Variables `PUBLIC_*` → exposées côté client (non-secret par design).

| Variable | Valeur (Vercel) | Rôle |
|---|---|---|
| `PUBLIC_WC_BASE_URL` | `https://www.labrasseriedesplantes.fr` | Base URL de la Store API |
| `PUBLIC_STRIPE_PUBLISHABLE_KEY` | `pk_live_51ETDmy…TvtxNs` | Clé Stripe publique (WooPayments) |
| `PUBLIC_STRIPE_ACCOUNT_ID` | `acct_1Mg83iFkUaBLmhte` | Compte Stripe Connect de WooPayments |
| `PUBLIC_PPCP_ENABLED` | `true` — **posée le 22/09/2026** (Production + Preview) | Interrupteur PayPal |
| `PUBLIC_PAYPAL_CLIENT_ID` | **posée le 22/09/2026** (Production + Preview) | `client-id` du SDK PayPal — c'est le site Astro qui le charge, le client restant sur place. Valeur dans `docs/paypal-checkout.md` (clé publique, pas un secret). |

⚠️ **Les deux sont requises** pour que PayPal s'affiche : `isPpcpConfigured()`
exige `PUBLIC_PPCP_ENABLED === "true"` **et** un `client-id` non vide. Sans le
`client-id`, on préfère ne rien proposer plutôt qu'un bouton mort.

⚠️ Comme toutes les `PUBLIC_*`, elles sont **figées au build** : les modifier
exige un redéploiement pour prendre effet.

Variables non-`PUBLIC_` (optionnelles, jamais exposées client) :

| Variable | Rôle |
|---|---|
| `WC_CONSUMER_KEY` / `WC_CONSUMER_SECRET` | Clé REST API v3 WC pour des scripts de build (pas utilisé en runtime) |

Pour développer localement : `cp .env.example .env` puis remplir. `.env` est
gitignore. Ne **jamais** commiter de secret.

## Mapping produits

**Architecture depuis avril 2026 (Phase 2 CMS)** :

- **Source de vérité éditoriale** = `src/content/products/*.md` (1 fichier
  par produit). Éditable via Sveltia CMS à `/admin/` → collection "Produits".
  Frontmatter YAML pour les champs structurés, body markdown pour la
  description longue.
- **Source de vérité e-commerce** = WooCommerce (prix, stock, variations,
  wcId). Synchronisé au build via `sync-wc-stock.mjs`.
- `src/data/products.ts` est maintenant un **thin wrapper** qui lit
  `src/data/products.generated.json` (généré au prebuild par
  `scripts/generate-products.mjs`). L'API publique (`products`, `ranges`,
  `featuredProducts`, `productsBySlug`, types `Product` / `ProductRange`)
  reste identique, zéro changement côté 14 fichiers consommateurs.

### 🔴 Flux ajout nouveau produit — la version documentée NE MARCHE PAS

**Ce fichier a longtemps décrit ce flux, et il est structurellement
impossible.** Conservé ici en tant que mise en garde :

> ~~2. Au prochain build, `sync-wc-stock.mjs` détecte le nouveau `wcId`, crée
> un stub `src/content/products/<slug>.md` avec `draft: true`~~
> ~~3. Guillaume/Étienne ouvre `/admin/` → la nouvelle fiche apparaît avec un
> badge "draft"~~

**Pourquoi c'est faux** (établi le 18/12/2026, sur le cas réel du **Réconfort
d'Antan**, créé sur le WordPress le 01/12 et jamais apparu côté Astro) :

1. le script écrit bien le stub, avec `writeFileSync`, dans
   `src/content/products/` ;
2. sur Vercel, cela écrit sur le **disque du conteneur de build** ;
3. ce disque est **détruit** à la fin du build, et rien n'est commité vers
   GitHub ;
4. or **Sveltia CMS lit GitHub**, pas la sortie du build.

Le stub est donc créé puis jeté à chaque build, sans jamais atteindre
`/admin/`. L'auto-draft ne fonctionne que si quelqu'un lance le build
**en local, avec les clés WC, puis commite** — ce que personne ne fait.

⚠️ **Ne pas « re-tester » en déclenchant un build Vercel** : il passera, et
le stub n'apparaîtra toujours pas. Le mécanisme n'est pas cassé, il est mal
câblé par construction.

**Le flux qui marche aujourd'hui** :
1. Création côté WooCommerce (nom, prix, variations, stock, photos)
2. **Guillaume demande à Claude d'ajouter la fiche.** Claude lit le produit
   via le MCP WooCommerce (`wp_wc_get_product`), télécharge les photos,
   écrit le `.md`, met à jour les compteurs et la redirection 301, commite.
3. Vercel redéploie → fiche publique en 90 s, et le commit laisse la trace
   de ce qui a été fait.

⛔ **Correctif de fond à faire** : une tâche programmée (GitHub Action) qui
exécute la synchronisation et **renvoie le stub vers GitHub**. C'est la seule
façon de rendre le flux automatique sans passer par Claude.

🔑 **Et une conséquence qu'on oublie** : un nouveau produit WooCommerce publie
une **nouvelle URL `/shop/<slug>/`**, qui tombera en 404 le jour de la bascule
si personne n'ajoute la redirection dans `vercel.json`. Même classe de
problème que le renommage `lessence-des-cimes`. **Ajouter l'URL à
`docs/wordpress-urls.txt` dans le même commit** : le garde-fou du build la
contrôlera alors à chaque fois.

Chaque produit a un `wcId` (ID numérique WooCommerce).

**Attribut de variation** :
- Par défaut : `"Contenance"` (attribut local WC, **pas** `pa_contenance`)
- Exception Flasque Entonnoir : `wcSizeAttribute: "Gravure"` (attribut propre
  avec variantes "Sans personnalisation" / "Avec personnalisation")

## Plugin WordPress CORS

`wordpress-plugin/astro-cors/astro-cors.php` autorise le site Astro à appeler
`/wp-json/*` depuis un navigateur, et expose les en-têtes `Cart-Token` /
`Nonce` du panier.

✅ **1.4.0 installé sur le WP live ET dans le dépôt — ils sont alignés.**
Relevé en direct via `wp_list_plugins` le 18/12/2026 : version `1.4.0`,
modifiée le 22/09/2026, active. Sa description confirme les origines
autorisées : `www.` + apex + `test.` + `localhost:4321`.

⚠️ **Cette section affirmait « 1.1.0 installé / 1.3.0 dans le dépôt » — c'était
faux**, et ça laissait croire qu'il restait un téléversement à faire avant la
bascule. Il n'en reste aucun. La version installée avait été lue sur une
capture d'écran de septembre et jamais revérifiée, alors que le MCP WordPress
donne la réponse en une requête. **Relever, ne pas supposer.**

**Historique des versions** — ce que chacune a apporté :

- **1.2.0** ajoute `www.` et l'apex aux origines. ⚠️ **Téléversable dès
  maintenant** sans attendre la bascule : autoriser une origine qui n'existe
  pas encore n'a aucun effet, le navigateur n'envoie un en-tête `Origin` que
  depuis le domaine réellement servi. L'installer tôt retire une étape du
  jour J.
- **1.3.0** ajoute le **pont de session PayPal** : WooCommerce n'installe son
  gestionnaire de session « Store API » (celui qui lit l'en-tête
  `Cart-Token`) que sur les routes `/wc/store/*`. Les routes `wc-ppcp`
  cherchent un cookie, n'en trouvent pas depuis Astro, et renvoient un 200
  avec un corps vide. Deux hooks corrigent ça :
  `woocommerce_session_handler` (étend le gestionnaire) et `rest_api_init`
  (appelle `wc_load_cart()`).

  ✅ **Sans danger pour le checkout WordPress actuel** : tout est conditionné
  à la présence de l'en-tête `Cart-Token`, que seul le front Astro envoie.
  Le nom de classe est protégé par `class_exists()` — en cas de renommage
  côté WooCommerce, on retombe sur le gestionnaire par défaut plutôt que de
  provoquer une erreur fatale.

  ⚠️ **Écrit sans pouvoir être testé** (l'env de dev ne joint pas le WP).
  `php -l` passe, donc pas d'erreur fatale au téléversement, mais le
  comportement reste à confirmer en rejouant le test console de
  `docs/paypal-checkout.md`. Désactiver l'extension remet tout en état.

L'origine est celle du site qui **affiche** les pages (Astro), pas celle qui
sert l'API — donc le passage du WordPress sur `wp.labrasseriedesplantes.fr`
ne demandera aucune retouche de cette liste.

## 🔌 MCP WordPress — DEUX serveurs, un seul fonctionne

⚠️ Ne pas confondre :

| Serveur | État | Pourquoi |
|---|---|---|
| **`WordPress_com`** | ❌ inutilisable | Les 60 opérations renvoient « requires a paid Jetpack plan ». Le site est auto-hébergé chez IONOS, simplement rattaché via Jetpack. **Ne plus le retester** — le verrou est côté WordPress.com, ni la reconnexion ni la réautorisation n'y changent rien. |
| **`mcp_wordpress`** | ✅ **fonctionne** | Connecté le 22/09/2026 via l'extension **Easy MCP AI** installée sur le WP. Accès administrateur complet : pages, articles, médias, plugins, réglages, utilisateurs, menus, révisions. **+ 46 outils WooCommerce** (préfixe `wp_wc_`) activés le 22/09/2026 : produits, commandes, clients, coupons, rapports, webhooks. |

⚠️ **Piège des outils Easy MCP AI** : activer un groupe d'outils dans
WordPress (onglet Plugins de l'extension) ne le rend PAS disponible dans la
conversation en cours. La liste des outils est figée à l'ouverture de chaque
conversation — il faut **ouvrir une nouvelle conversation**. Reconnecter le
serveur ne suffit pas. Vérifié sur trois tentatives le 22/09/2026, le bandeau
de l'extension le dit explicitement.

Autres groupes disponibles mais **non activés** : SEOPress (7 outils), et des
groupes pour des extensions non installées (ACF, Events Calendar, BuddyPress,
Yoast, Rank Math, AIOSEO, Slim SEO, SEO Framework).

C'est `mcp_wordpress` qu'il faut utiliser pour toute lecture du WordPress.

**Limites relevées le 22/09/2026** — à connaître pour ne pas les redécouvrir :

- **Pas d'accès aux options WP** ni aux réglages d'une extension. En
  particulier, `wp_wc_list_payment_gateways` **retire volontairement** le bloc
  `settings` de chaque passerelle (il contiendrait des identifiants d'API).
- **Pas de lecture des routes REST** (`/wp-json/`) ni du code des extensions :
  aucun outil générique de requête n'est exposé.
- `wp_ability_woocommerce_orders_query` est **cassé** : ses dates ne valident
  pas contre son propre schéma de sortie. Utiliser `wp_wc_list_orders`.
- `wp_wc_list_orders` **ne renvoie pas `payment_method`** — impossible de
  filtrer ou compter les commandes par passerelle sans tirer chaque commande.
- Les **notes de commande sont invisibles** de `wp_list_comments` (WooCommerce
  les masque de l'API commentaires). Passer par `wp_wc_list_order_notes`.
Il lève enfin la limite qui pesait sur le projet : le domaine est bloqué par
le proxy réseau de l'environnement de dev, donc c'était jusqu'ici le seul
moyen d'accéder au WP — et il ne marchait pas.

## 🧩 Inventaire réel du WordPress (22/09/2026)

**32 extensions actives**, relevées via `wp_list_plugins`.

⚠️ **Relevé refait le 18/12/2026, et la liste a bougé** : ce fichier disait 33.
**SumUp a disparu**, et huit extensions sont apparues depuis septembre (AI
Provider for Anthropic, Enable Media Replace, Force Regenerate Thumbnails,
Increase Maximum Upload File Size, SVG Support, Use Any Font, WooCommerce
Analytics, IONOS Single Sign-On). Ne pas se fier à un décompte daté : le
relever.

### 🔴 PHP 8.0.30 — non maintenu depuis novembre 2023

Découvert le 18/12/2026, **non pas en lisant un réglage** (le MCP n'y donne pas
accès) **mais par un effet de bord** : trois extensions refusent de se mettre à
jour avec le motif « requires PHP version 8.3, but the version installed is
8.0.30 » — **Age Gate** (la vérification d'âge, obligatoire pour l'alcool),
Contact Form 7 et Flamingo.

PHP 8.0 ne reçoit plus aucun correctif de sécurité. Sur un site qui encaisse
des paiements, c'est à traiter. À faire monter chez IONOS en 8.2 ou 8.3,
**avant la bascule et avec une sauvegarde récente** — un saut de version PHP
peut casser une extension.

ℹ️ **Neuf extensions ont une mise à jour en attente**, dont PayPal
(2.0.31 → 2.0.33) et WP Fastest Cache. À faire après la sauvegarde.

### Ce que le relevé de septembre corrigeait

### ❌ Trois erreurs de cette doc, corrigées

1. **SEOPress, pas Yoast.** L'extension SEO est **SEOPress 10.2**. C'est ce
   qui explique le format `/sitemaps.xml` du plan de site — Yoast produit
   `sitemap_index.xml`. Toutes les mentions « sitemap Yoast » de ce fichier
   étaient fausses.
2. ✅ **EasyBeer n'est PAS un transporteur** — clarifié par Guillaume le
   22/09/2026. C'est **le logiciel de gestion de la brasserie**
   (app.easybeer.fr) : stocks, production, clients, commandes, comptabilité,
   douanes, traçabilité. Il est **connecté à WooCommerce** via son écran
   Intégrations partenaires, et chaque produit WooCommerce est associé à un
   stock EasyBeer, **contenance par contenance** (Empilable 20 cl, 50 cl,
   70 cl, Magnum 150 cl…). Association vérifiée complète sur capture.

   Le **transporteur**, lui, c'est **Sendcloud Shipping 1.0.33**, l'extension
   WordPress qui gère les étiquettes et l'expédition.

   Cette doc écrivait « EasyBee » (orthographe fausse) et le présentait comme
   le transporteur notifié à la commande. Corrigé partout.

   ℹ️ EasyBeer est aussi accessible en MCP dans les sessions Claude
   (`mcp__easybeer__*`) : commandes, clients, stocks, indicateurs de vente.
3. **Trois extensions de paiement, mais deux passerelles actives.** En plus de
   WooPayments et PayPal, **SumUp Payment Gateway 2.17.1** est installé.
   ✅ **Tranché le 22/09/2026** via `wp_wc_list_payment_gateways` : la
   passerelle `sumup` est **désactivée** (`enabled: false`). Elle n'apparaît
   donc légitimement pas dans les `payment_methods` de la Store API, et n'est
   **pas un sujet pour la bascule**. Ne pas rouvrir la question.

### ⚠️ Deux extensions qui touchent DIRECTEMENT le checkout Astro

- **Checkout Field Editor for WooCommerce 2.2.0** — personnalise les champs
  de la page de commande. ✅ **Risque définitivement levé le 22/09/2026.**

  🔑 **La preuve ne vient pas des réglages, elle vient des commandes.** #26535
  (PayPal) et #26537 (carte) sont `created_via: store-api` — donc passées par
  le checkout Astro — et toutes deux **acceptées et payées**. Si un champ
  obligatoire manquait, WooCommerce aurait refusé la commande.

  Les `meta_data` le confirment côté contenu : aucun champ personnalisé, ni
  sur ces deux-là ni sur quatre commandes passées par le checkout **WordPress**
  (#26042, #26012, #25953, #25926) — seulement `is_vat_exempt`, les hachages
  de panier, l'attribution WC, les métadonnées de paiement et le suivi.

  ⚠️ À re-vérifier seulement si quelqu'un touche aux réglages de l'extension,
  et alors **par une vraie commande**, pas en lisant les réglages : le MCP
  WordPress n'expose ni les options WP ni celles d'une extension.
- **Age Gate 3.7.3** — vérification d'âge, obligatoire pour l'alcool.
  ✅ Le site Astro a bien son propre `src/components/AgeGate.astro`
  (18 ans, France). Rien de perdu à la bascule.

### Autres extensions notables

**Maintenance 4.32** (mode maintenance — actif en tant qu'extension, ce qui
ne veut pas dire que le mode est enclenché), **WP Fastest Cache 1.5.2** (cf.
risque de panier partagé ci-dessous), **GTM4WP** + **Google Site Kit**
(analytics côté WP — à ne pas dupliquer avec le GA4 du site Astro),
**Complianz** (bandeau cookies), **WP Mail SMTP** + **WP Mail Logging**
(envoi et journal des e-mails), **WPvivid Backup**, **Akismet**,
**WooCommerce Legacy REST API**, **Easy MCP AI** (qui fournit ce MCP),
**Contact Form 7** + **Flamingo** + **WPForms Lite** (trois systèmes de
formulaires en parallèle).

ℹ️ E-mail d'administration du WP : `commande@labrasseriedesplantes.com`
— noter le **`.com`**, pas `.fr`.

## ✅ Cache WordPress — le risque de panier partagé est écarté

**Vérifié le 22/09/2026 sur `/wp-json/wc/store/v1/cart`, déconnecté** :
`x-cache`, `age`, `x-wp-fastest-cache`, `x-litespeed-cache`,
`cf-cache-status` et `x-proxy-cache` sont **tous absents**, et
`cache-control` vaut **`no-store`** — le serveur interdit lui-même la mise
en cache de cette route.

Aucune couche de cache ne touche donc la Store API : ni WP Fastest Cache
(toujours actif), ni le cache IONOS en amont (le plugin IONOS Performance a
été désactivé le 21/09/2026, mais le service hébergeur, lui, ne se désactive
pas depuis WordPress).

**Le danger écarté** : une réponse de panier mise en cache aurait fait
recevoir **le même panier à deux clients différents**. Le second voit les
articles du premier, et une commande peut partir avec le mauvais contenu.
Rien ne l'aurait signalé — tout aurait eu l'air de fonctionner.

⚠️ **Refaire ce contrôle déconnecté** si un jour on y revient : les caches
contournent les visiteurs connectés, donc une vérification faite en session
admin donne un faux « tout va bien ». Le lire **en console**
(`fetch(...).then(r => r.headers.get(...))`), pas dans l'onglet Réseau de
l'inspecteur — dont une capture exposerait le cookie de session admin.

Autres plugins repérés au passage : **WPvivid Backup** (le pré-requis backup
est donc à portée de clic), Complianz (bandeau cookies), SEOPress, WPForms,
Flamingo, Contact Form 7, Popup Maker, thème Flatsome.

## Commandes clés

```bash
npm run dev       # dev server http://localhost:4321
npm run build     # build de production → ./dist
npm run preview   # aperçu du build de prod
npm run astro ... # CLI Astro
```

## Langues supportées — statut actuel

Le site est structuré autour de 4 langues :

- **FR** — langue par défaut, 100% des pages traduites (58 pages)
- **EN** — 28 pages traduites : home, notre-histoire, boutique (index + 20 fiches produit), cocktails, plantes, ateliers, contact, coffret DIY, 5 articles blog + routing `/en/journal/*`
- **ES** — **fondations uniquement** : home minimale `/es/` + slugs mappés dans `routes.ts`. Pages à créer progressivement.
- **IT** — **fondations uniquement** : home minimale `/it/` + slugs mappés. Pages à créer progressivement.

Pour ajouter une page ES ou IT :
1. Créer `src/pages/{es|it}/{slug-localisé}.astro`
2. Le slug doit correspondre à celui déclaré dans `src/i18n/routes.ts` (section ES/IT déjà remplie pour les pages principales)
3. Dans le fichier, passer `lang="es"` ou `lang="it"` au `Layout`
4. Ajouter les traductions UI spécifiques dans `src/i18n/ui.ts` (les clés non traduites retombent automatiquement sur FR via le fallback de `t()`)

## Bascule `www.` → Astro

**Checklist complète et toujours à jour dans `docs/bascule-www.md`.**

Ce fichier contient 3 sections :
1. **Pré-requis** avant bascule (tests paiement, backups, etc.)
2. **Plan de bascule en 4 étapes** (DNS, CORS, env vars)
3. **⏭ À faire APRÈS la bascule** — checklist complète (sitemap GSC,
   IndexNow, Featurable prod, DMARC, GBP URL, schema validation, 404
   monitoring, hreflang, etc.)

**Convention** : toute décision ou intégration qui sort "j'active ça après
la bascule" DOIT être ajoutée à la section "À faire APRÈS la bascule" de
`docs/bascule-www.md` dans le même commit. Objectif : le jour J, il suffit
de dérouler la liste sans avoir à retrouver les décisions éparpillées.

## Coffret DIY — configurateur "Chute & rebond"

Feature de différenciation : le visiteur compose son propre coffret en
**empilant** dynamiquement des bouteilles parmi la gamme. Refonte UX avril 2026
depuis un design handoff professionnel (variante "Chute & rebond" choisie).

- **UI** : `src/components/coffret/CoffretBuilder.tsx` (île React, client:load)
  - Layout 2 colonnes desktop / 1 colonne mobile avec pile sticky à gauche
  - Animation **Framer Motion** `<AnimatePresence>` + spring physics (stiffness
    280, damping 18) pour l'effet "bouteille qui tombe et rebondit"
  - Tilt déterministe par `uid` pour éviter une pile trop rigide
  - Doublons autorisés (plusieurs fois la même bouteille via `uid` unique)
  - Persistance localStorage (clé `lbdp-coffret-v2`)
  - Pas de limite stricte — la "taille cible" est 3 (metadata WC), mais on
    peut empiler 2, 4, 5… ou plus
- **Pages** : `/composer-mon-coffret` (FR) et `/en/build-your-gift-box` (EN)
- **Teaser homepage** (FR + EN) — après le carousel produits
- **Photos** : utilise `p.sizeImages[20]` (format empilable 20 cl) quand dispo,
  fallback sur `p.image` sinon
- **⚠️ Spécificité images `sizes/*-20cl-stack.webp`** — CRITIQUE : ces fichiers
  DOIVENT avoir un **fond transparent** (`hasAlpha: true, channels: 4`), sinon
  la bouteille apparaît dans un carré blanc opaque qui casse l'effet Chute &
  rebond (bouteille toute petite au milieu d'un rectangle blanc au lieu de se
  fondre dans le layout).

  Format cible : environ 459×551 (ratio ~5:6, les autres varient 456→513 en
  largeur). La bouteille doit **remplir tout le cadre** (fit: cover) — pas
  contain qui ajoute des bordures blanches.

  Recette sharp pour convertir un packshot fond blanc en stack transparent :
  ```js
  // 1) Convertir tout pixel presque-blanc (>245 RGB) en transparent
  const raw = await sharp(SRC).ensureAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  const buf = Buffer.from(raw.data);
  for (let i = 0; i < buf.length; i += raw.info.channels) {
    const [r, g, b] = [buf[i], buf[i+1], buf[i+2]];
    if (r > 245 && g > 245 && b > 245) buf[i+3] = 0;
  }
  // 2) Trim serré + cover 459×551 + WebP avec alpha
  await sharp(buf, { raw: { width, height, channels: 4 } })
    .trim()
    .resize({ width: 459, height: 551, fit: 'cover', position: 'center' })
    .webp({ quality: 82, alphaQuality: 90 })
    .toFile('public/images/products/sizes/<slug>-20cl-stack.webp');
  ```

  Cas typique où on se plante : `.flatten({ background: '#ffffff' })` avant
  export WebP → détruit la transparence, on se retrouve avec un carré blanc.
  À NE PAS FAIRE pour les fichiers stack.

  Diagnostiqué le 29 août 2026 sur la Flèche Ardente 20cl.

  **Cache navigateur** : le fichier corrigé garde la même URL, donc les
  visiteurs qui avaient chargé la version à fond blanc continuaient de la
  voir (bouteille minuscule dans un rectangle blanc) — signalé par Guillaume
  le 21/09/2026, des semaines après le correctif. Les deux pages coffret
  suffixent désormais les images empilables d'un `?v=2`. Si un fichier stack
  est re-corrigé un jour, incrémenter ce numéro dans
  `composer-mon-coffret.astro` **et** `en/build-your-gift-box.astro`.
- **Trios suggérés** (`src/data/coffret-trios.ts`) — 6 compositions curées
  affichées sous le configurateur, clic → remplit la pile d'un coup
- **Intégration panier** : à l'ajout, `cartActions.addItem` est appelé N fois
  avec `cart_item_data` : `_coffret_diy: N`, `_coffret_position: i/N`,
  `_coffret_label`, et optionnel `_coffret_gift_message`. Côté WooCommerce,
  ces métadonnées apparaissent dans l'admin de commande sous chaque ligne.
- **Pas de plugin WP requis** : la Store API native accepte `cart_item_data`
  et WC Blocks le préserve en BO. Stock, TVA, livraison, emails, WooPayments,
  EasyBeer → fonctionnent comme d'habitude.
- **Contenance commandée** : 20 cl (format empilable) si dispo côté WC,
  sinon la plus petite taille. Ajustable dans la page `.astro` via le champ
  `defaultSize` et `wcSizeAttribute`.

Design handoff d'origine : `design_handoff_coffret_bouteilles/` (reçu en zip).
Variante retenue : Chute & rebond. Variantes 2 (coffret bois) et 3 (vitrine)
disponibles dans le handoff si on veut changer un jour — il suffit de
remplacer le contenu de la colonne gauche.

## Fichiers critiques i18n

| Fichier | Rôle |
|---|---|
| `src/i18n/ui.ts` | Dictionnaire des chaînes UI FR + EN (type `UIKey`) |
| `src/i18n/routes.ts` | Mapping FR↔EN des slugs (`routeMap`) + helpers `localizedPath`, `alternateLangPath` |
| `src/i18n/utils.ts` | Helpers `getLangFromUrl`, `t`, `useTranslations`, `getHreflangLinks`, `getHtmlLang`, `getOgLocale` |
| `src/data/plants.en.ts` | Descriptions EN des 12 plantes (keyed par nom FR) |
| `src/data/cocktails.en.ts` | Traductions EN des 5 cocktails (keyed par slug) |

## Fichiers critiques

| Fichier | Rôle |
|---|---|
| `src/lib/woocommerce.ts` | Client Store API (fetch wrapper, Cart-Token, Nonce) |
| `src/lib/cart-store.tsx` | Store de panier partagé entre îles Astro (module singleton + `useSyncExternalStore`, pas de Context) |
| `src/components/cart/PayPalCheckoutButton.tsx` | Boutons PayPal du checkout. ⚠️ **L'ordre des appels EST la sûreté** : commande PayPal → approbation → création de la commande WooCommerce → encaissement serveur via `astro-cors`. Ne jamais inverser les deux derniers, ni revenir à `cart/checkout` (flux express : elle ne finalise rien). Les valeurs du formulaire passent par une `ref`, les callbacks PayPal étant figés au rendu. |
| `src/lib/paypal.ts` | Chargeur du SDK JS PayPal (mémoïsé). Porte `disable-funding=paylater,card` — l'arbitrage « un seul bouton ». |
| `src/lib/wc-text.ts` | `decodeEntities()` — WooCommerce renvoie ses libellés **échappés en HTML** (`Mariage Aurore &amp; Damien`, `L&#8217;ALCHIMIE`, `&times;`). React ré-échappe ce qu'il affiche, donc sans décodage le client lit les entités en clair. À appeler sur **tout** texte venu de la Store API (nom d'article, variation, tarif de livraison, `alt`). Volontairement sans DOM (les îles sont rendues au build) et **en un seul passage** : `&amp;times;` doit donner `&times;`, pas `×`. |
| `src/lib/payment-methods.ts` | **Source unique** du choix de moyen de paiement : croise `cart.payment_methods` (déclaré par WC) avec ce que le front sait faire. Porte le verrou `PPCP_FLOW_IMPLEMENTED` et toutes les hypothèses PayPal, regroupées et annotées. Ne jamais coder une liste de passerelles en dur ailleurs. |
| `src/components/cart/CartIcon.tsx` | Icône panier Header (badge + total) |
| `src/components/cart/AddToCartButton.tsx` | Bouton ajouter au panier fiche produit |
| `src/components/cart/CartPage.tsx` | Page panier (tableau + récap + code promo) |
| `src/components/cart/CheckoutPage.tsx` | Page commande (adresse + Stripe Elements + livraison dynamique) |
| `src/pages/panier.astro` | Route `/panier` |
| `src/pages/commande.astro` | Route `/commande` |
| `src/pages/commande/confirmation.astro` | Route `/commande/confirmation` |
| `src/pages/blog/index.astro` | Route `/blog` (label UI "Actualité" côté FR). Hero staggered (BlogHeroIntro) + filtre catégories client-side (Fabrication / Terroir / Actualité / Plantes / Recettes). |
| `src/components/BlogHeroIntro.tsx` | Hero éditorial staggered (flou → net) pour /blog — kicker + titre + script + paragraphe d'intro. |
| `src/content/products/*.md` | **Source de vérité éditoriale** des fiches produit (1 fichier par SKU). Éditable via Sveltia CMS. `ingredients` (mention d'étiquette) et `composition` (même info en puces) alimentent un seul bloc « Ingrédients » — voir la section dédiée. Pendant EN : `productsEn[slug]` dans `src/data/products.en.ts`. |
| `src/data/products.ts` | Thin wrapper — importe `products.generated.json` + définit types + ranges + helpers |
| `src/data/products.generated.json` | Généré au prebuild par `generate-products.mjs`. Ne pas éditer à la main. |
| `scripts/generate-products.mjs` | Script prebuild : compile les .md → JSON consommable sync |
| `scripts/sync-wc-stock.mjs` | Script prebuild : fetch stock WC + prix par contenance (variations) + auto-draft des nouveaux produits WC |
| `scripts/indexnow-submit.mjs` | Script postbuild : POST sitemap à IndexNow (Bing/Yandex) |
| `src/lib/wc-live.ts` | Helpers `getSchemaAvailability`, `isOutOfStock`, `getSizePrices`, etc. |
| `src/lib/featurable.ts` | Fetch (mémoïsé) des avis Google via Featurable au build. Expose `getFeaturableWidget()`, `getFeaturableAggregate()` et `buildAggregateRatingSchema()`. Single fetch partagé par `GoogleReviewsEmbed.astro` + le schema `LocalBusiness` (FR + EN home). |
| `src/content/static-pages/notre-histoire.md` | Contient le **décompte des distinctions** (titre « Douze distinctions », tagline, bloc stats, paragraphe d'intro, cartes `productsWithMedals`). ⚠️ **Non dérivé des fiches produit** — à remettre à jour à la main quand une médaille est ajoutée, en même temps que le pendant EN `src/pages/en/our-story.astro` (compteur + paragraphe, tous deux en dur). Au 21/09/2026 : 12 distinctions, 5 produits. |
| `src/data/award-logos.ts` | Table libellé de distinction → visuel officiel du concours (`findAwardLogo`). Consommée par la fiche produit et la section « Des arguments de vente solides » de `/professionnels`, qui affiche **toutes** les distinctions de la maison en dérivant les `awards` des fiches produit (12 au 21/09/2026) — aucune liste en dur, une médaille ajoutée à un frontmatter apparaît au build suivant. Ajouter un logo = déposer le WebP dans `public/images/awards/` + une entrée avec lookaheads (millésime + concours + niveau). |
| `src/data/wc-live.json` | Snapshot stock + prix par contenance live (régénéré à chaque build, committé) |
| `public/admin/index.html` + `public/admin/config.yml` | Interface CMS (Sveltia) + config collections blog |
| `public/llms.txt` | Manifest IA (Markdown) — résumé structuré pour AI Overviews / ChatGPT / Perplexity. À garder synchronisé avec la gamme produits + distinctions |
| `docs/cms-admin.md` | Guide utilisateur du CMS (auth GitHub, rédaction, SEO) |
| `astro.config.mjs` | Config Astro + filtre sitemap (exclut /panier, /commande, /admin) + priorités différenciées + locales sitemap **alignées sur les codes courts** (`fr`, `en`, `es`, `it` — pas `fr-FR`) pour cohérence avec `getHreflangLinks` HTML |
| `vercel.json` | **Source de vérité** des en-têtes et des 44 redirections 301. Headers sécurité (HSTS, X-Frame, **CSP enforced** depuis 2026-04-27) + noindex sur `test.*`. Le CSP global est assez permissif pour Sveltia (unpkg, cdn.jsdelivr, auth.sveltia.app, api.github.com) — il n'y a **pas** de règle `/admin/*` séparée, contrairement à ce que disait ce tableau avant le 21/09/2026. |
| `public/_redirects` + `public/_headers` + `public/.htaccess` | **Générés** depuis `vercel.json` au prebuild, et committés pour être relisibles en diff. Chaque plateforme ignore les fichiers qui ne la concernent pas, donc les **trois cibles** (Vercel, Cloudflare Pages, Apache) restent atteignables sans branche ni build séparé. Ne jamais éditer à la main. |
| `scripts/generate-cloudflare-config.mjs` | Traduit `vercel.json` → `_redirects` / `_headers` |
| `scripts/generate-htaccess.mjs` | Traduit `vercel.json` → `.htaccess` (Apache : IONOS, Hostinger…). ⚠️ Retire le slash initial des motifs — cf. la section « Hébergement Apache ». |
| `scripts/verify-vercel-redirects.mjs` | **Garde-fou de la plateforme réellement utilisée.** Reproduit la sémantique Vercel à la lettre (une source ne matche QUE son chemin exact) et **fait échouer le build** si une source n'a pas sa jumelle à slash final. Il comble le trou qui a laissé 44 redirections en 404 pendant des mois. ⚠️ Ne pas « régler » ça avec `trailingSlash` — lire son en-tête. |
| `src/components/Breadcrumb.astro` | **Markup unique du fil d'Ariane** : `<nav aria-label>` + `<ol>` + `aria-current`. Ne jamais en réécrire un à la main. |
| `scripts/verify-breadcrumbs.mjs` | Vérifie sur le **HTML rendu** que toute page déclarant un `BreadcrumbList` l'expose au visiteur. Tourne au **postbuild**. |
| `scripts/verify-htaccess.mjs` | Pendant Apache de `verify-cloudflare-config.mjs` : mêmes trois contrôles, même jeu de test, sémantique mod_rewrite. **Fait échouer le build.** |
| `.github/workflows/deploy-ionos.yml` | Build + envoi SFTP vers un mutualisé. **Manuel** (`workflow_dispatch`), non configuré. Voir `docs/hebergement-ionos.md`. |
| `scripts/verify-cloudflare-config.mjs` | **Filet de sécurité du plan 301**, indépendant de l'hébergeur. Trois contrôles, qui **font échouer le build** : (1) les redirections de `vercel.json` sont fidèlement traduites, testées sur 156 URL avec ET sans slash final ; (2) 23 pages vivantes ne sont capturées par aucune règle ; (3) **aucune URL réellement publiée par le WordPress ne tombe en 404** — lues dans `docs/wordpress-urls.txt`. |
| `docs/wordpress-urls.txt` | **Jeu de test, pas de la doc.** Les URL réelles du WordPress live, relevées depuis son sitemap SEOPress. Historiquement copiées à la main par Guillaume, faute d'accès au domaine. ✅ **Depuis le 18/12/2026, le domaine RÉPOND depuis l'environnement de dev** (photos produit téléchargées en direct) — on peut donc relever une URL soi-même, et le MCP WooCommerce donne les produits. ⚠️ Incomplet : il manque encore les articles, catégories et étiquettes du blog WP. |
| `docs/tableau-de-bord.md` | **L'état du projet en un endroit** : fait / reste / possible, avec la preuve de chaque vérification et le partage « toi / moi ». À tenir à jour dans le même commit que toute modification non-triviale. |
| `docs/cloudflare-pages.md` | Plan de repli Cloudflare Pages en 5 étapes (migration envisagée puis écartée le 21/09/2026) |
| `docs/hebergement-ionos.md` | Option « vitrine sur un mutualisé Apache » — outillée en décembre 2026, **préparée mais pas activée**. Étapes côté IONOS, et ce qu'on y perd. |
| `wordpress-plugin/astro-cors/astro-cors.php` | Plugin WP pour autoriser CORS depuis Astro |
| `blog-audit-report.md` | Audit qualité 28 articles blog FR (2026-04-27) — scoring 100 pts, action queue priorisée |
| `seo-technical-report.md` | Audit technique site (2026-04-27) — score 81/100, 5 issues pré-bascule www. |
| `seo-content-report.md` | Audit éditorial pages statiques (2026-04-27) — score 72/100 |
| `seo-schema-report.md` | Audit Schema.org (2026-04-27) — couverture, validations, code Recipe prêt à coller |
| `seo-geo-report.md` | Audit GEO/AI (2026-04-27) — score 62/100, llms.txt template |

## Pages statiques éditables via CMS (Option B — Phase 3)

Depuis septembre 2026, le contenu éditorial des pages statiques est extrait
dans `src/content/static-pages/<slug>.md` (Content Collection Zod), éditable
via Sveltia CMS. La structure HTML/Tailwind reste dans le fichier `.astro`,
seuls les **textes + images** sont exposés au CMS.

**Pattern à suivre pour ajouter une page au CMS** :

1. Décider quels champs sont éditables (kickers, titres, paragraphes, images,
   listes) et lesquels restent en dur (structure, animations, logique).
2. Écrire le schema Zod dans `src/content.config.ts` sous la clé
   `staticPages`. Étendre la définition ou créer un schema discriminé si les
   pages ont des structures très différentes.
3. Créer `src/content/static-pages/<slug>.md` avec le frontmatter YAML +
   les valeurs actuelles (extraites du .astro).
4. Refactor le `.astro` :
   - `const entry = await getEntry('static-pages', '<slug>')` + guard
   - Remplacer chaque texte/image hardcodé par `entry.data.xxx`
   - Wrapper les blocs optionnels dans `{condition && (...)}`
5. Ajouter les champs dans `public/admin/config.yml` (miroir du Zod), avec
   `widget: image` pour les visuels et `widget: file` pour les vidéos mp4.

**Pages livrées (sept. 2026)** — 6 pages statiques éditables via
Sveltia `/admin/` → collection **Pages du site** :
- `ateliers` — hero, workshopsSection, workshops[], locationSection,
  artisanSection, groupsSection, ctaSection
- `notre-histoire` — pageHeader, videoHero, stats[], storySections[]
  (image + texte alterné avec `layout: image-left|image-right|prose`),
  distinctionsSection (flagship + productsWithMedals[] + innovationAward),
  teamSection (members[]), gallerySection (photos[]), ctaSection
- `nos-plantes` — pageHeader, videoBanner, introParagraphs[]
  (Markdown **gras** + *italique*), listClosing, demarcheSection,
  ctaSection. La grille des 40 plantes reste dans `src/data/plants.ts`
- `contact` — pageHeader, contactBlocks (labels), form (labels + options
  du sujet). Le formulaire Netlify Forms reste intact ; adresse/tel/email
  viennent toujours de `src/data/site.ts`
- `faq` — pageHeader, faqCategories[] (nom + questions[]), ctaSection.
  Schema FAQPage @ Schema.org généré automatiquement depuis les Q/A
- `presse` — pageHeader (avec placeholder `{{count}}` = compteur total),
  ctaSection. La revue de presse (mentions) reste dans `src/data/press.ts`

**Architecture** : Sveltia utilise `files:` collection (chaque page = un
fichier fixe avec son propre schéma) → UX propre côté CMS (chaque page
apparaît comme sa propre entrée avec les seuls champs pertinents).
Côté Zod, un schéma unifié avec presque tous les blocs `.nullish()` —
chaque template `.astro` consomme uniquement les champs dont il a
besoin, en optional chaining.

**Rendu inline Markdown** : les paragraphes CMS sont rendus via un
petit helper `renderInline(s)` qui convertit `**gras**` et `*italique*`
en HTML sans dépendre de `marked` (import lourd pour 3 balises).
Pattern à réutiliser dans les futures pages.

**Pages livrées supplémentaires (sept. 2026, batch 2)** — la totalité
des pages statiques FR sont désormais éditables via Sveltia CMS :

- `index` (page d'accueil) — heroHome (badge, logo, vidéo, CTAs),
  carouselSection (kicker/heading), historySection (paragraphes +
  liens), introVideoSection (bandeau vidéo), coffretTeaser (3
  stackImages), cocktailsSection (4 cocktails éditables), visitSection
  (visite boutique avec placeholders `{{address}}`/`{{city}}`),
  ctaSection, featuredSection
- `mentions-legales` — meta + pageHeader + **body markdown complet**
  (widget `markdown` dans Sveltia, éditeur riche)
- `cgv` — meta + pageHeader + body markdown complet
- `politique-cookies` — meta + pageHeader + body markdown +
  cookiesTable structurée (functionalCookies + analyticsCookies)
- `cocktails` — meta + pageHeader + ctaSection (les 5 recettes
  restent dans `data/cocktails.ts` — logique catalogue)
- `lumiere-obscure` **⚠️ YMYL** — meta uniquement (le corps + la FAQ
  YMYL sur CBD/THC restent en dur pour ne pas casser accidentellement
  le cadre légal THC < 0,1 % arrêté 30 déc 2021)
- `liqueurs-de-plantes`, `liqueur-digestive`, `liqueurs-artisanales`
  — meta uniquement (landing SEO au contenu figé)
- `professionnels` — meta uniquement (multi-sections + formulaire
  quote, à ouvrir en Phase 4 si besoin)

**Sveltia** : 12 pages listées dans la collection « Pages du site » —
Page d'accueil, Ateliers, Notre histoire, Nos plantes, Contact, FAQ,
Presse, Cocktails, Lumière Obscure (CBD), Liqueurs de plantes (SEO),
Liqueur digestive (SEO), Liqueurs artisanales (SEO), Professionnels,
Mentions légales, CGV, Politique de cookies.

**Pattern body markdown (pages légales)** : import `render` depuis
`astro:content`, `const { Content } = await render(entry);`, puis
`<Content />` dans le template avec la classe `.prose` de Tailwind
Typography. Sveltia expose un widget `markdown` riche (H2, gras,
italique, listes, liens, citations `>`) → l'équipe édite comme un
Google Doc.

**Phase 4 possible** : ouvrir `lumiere-obscure` FAQ (avec **grand
warning YMYL**), professionnels sections marketing, catégories SEO
prose profonde. À faire seulement à la demande de Guillaume.

## ⚠️ Orthographe des noms produit — ne pas « corriger »

Les noms commerciaux suivent **l'étiquette physique de la bouteille**, pas
l'orthographe du dictionnaire. Ne jamais les corriger sans photo de
l'étiquette à l'appui.

| Nom correct (= étiquette) | Ne PAS écrire | Note |
|---|---|---|
| **Le Gorgeon des Machurés** | ~~Mâchurés~~ | Vérifié sur photo d'étiquette le 2026-09-21. Le mot commun *mâchurer* prend bien un circonflexe, mais l'étiquette imprime MACHURÉS sans accent — le site doit correspondre à ce que le client a en main. Corrigé à tort en septembre 2026 (PR #25), reversé aussitôt (PR #28). |
| **La Pralicoquine** | ~~PraliCoquine~~ | Minuscule au c, confirmé par Guillaume. |
| **L'Essence des Cimes** | ~~L'Essence des Alpes~~ | Renommé le 2026-09-21 (arbitrage Guillaume). Le slug reste `essence-des-alpes` — fichier `.md`, images `sizes/essence-des-alpes-*.webp`, clé `products.en.ts` et URL inchangés. |

S'applique aussi au mot commun quand il désigne les mineurs (« en mémoire
des Machurés »), pour rester cohérent avec le nom du produit.

Les slugs d'URL restent en minuscules sans accent
(`/boutique/gorgeon-des-machures`) : ne jamais les toucher, des liens
externes et des redirections 301 en dépendent.

### ⚠️ Flèche Ardente 20 cl — l'étiquette de la photo ne correspond PAS à la fiche

`sizes/fleche-ardente-20cl*.webp` montre l'**ancienne bouteille** :
« Alc 27% vol » et « CASSIS · FRAMBOISE · MYRTILLE · PITAYA », là où la fiche
annonce 22 % et framboise / pétale de rose / jus de citron.

**C'est voulu** — confirmé par Guillaume le 21/09/2026 : on écoule l'ancien
stock, donc la photo montre ce que le client va recevoir. Ne pas « corriger »
la photo ni aligner le degré ou les plantes dessus. Décision d'origine :
commit `529fb8c` « garde l'ancienne bouteille (écoulement stock) ». À revoir
seulement quand le stock 20 cl sera écoulé.

**La rose est une rose de Provins** (*Rosa gallica* var. *officinalis*), pas
une rose de Damas — corrigé le 21/09/2026 sur la fiche produit FR, la fiche
plante FR/EN et la description EN. Ne pas rétablir *Rosa × damascena*. Comme
pour toute plante, on ne mentionne pas son origine géographique (règle d'or
sourcing) : « rose de Provins » est un nom de variété, pas une provenance.

## Listes d'ingrédients (champ `ingredients`)

Depuis le 2026-09-21, chaque fiche liqueur porte deux champs distincts :

**Un seul bloc « Ingrédients » à l'écran** (arbitrage Guillaume, 21/09/2026 :
« ingrédient et composition sont la même chose »).

| Champ | Contenu | Où il s'affiche |
|---|---|---|
| `ingredients` | mention type étiquette (eau, sucre, alcool, puis les plantes) | le bloc « Ingrédients » de la fiche produit, FR et EN |
| `composition` | les plantes en liste | **plus sur la fiche produit** — uniquement les vignettes de `/lumiere-obscure` et `/en/dark-light` |

**Une fiche sans `ingredients` n'affiche aucun bloc.** C'est volontaire pour
**Le Gorgeon des Machurés** et **La Pralicoquine** (Guillaume, 21/09/2026) :
ne pas les « compléter », et ne pas rétablir de repli sur `composition`.

Pendant EN : `productsEn[slug].ingredients` dans `src/data/products.en.ts`
(le template retombe sur la valeur FR si la clé EN manque).

**Provenance — à savoir avant de modifier** :
- **5 mentions reprises mot pour mot du WordPress live** (doc fourni par
  Guillaume le 21/09/2026) : Herbe des Druides, Lime des Prés, Nectar
  d'Ostara, Flèche Ardente, Gorgeon des Machurés.
- **11 mentions dérivées** de `composition` sur le patron des 5 premières,
  appliquées sur instruction de Guillaume le 21/09/2026. Elles n'ont **pas**
  été relues sur l'étiquette physique. À confronter aux étiquettes avant la
  bascule www.

**Mention bio** : ajoutée uniquement là où une source l'atteste (les 3
produits que le WordPress documente + le génépi de l'Essence des Cimes).
Jamais généralisée — cf. règle d'or sourcing plantes.

**Allergène** : la Pralicoquine contient des **amandes** (fruits à coque).
Sur une vraie étiquette l'allergène doit ressortir typographiquement ; la
ligne du site ne le met pas en gras pour l'instant.

**⚠️ Contradiction FR/EN non résolue sur les colorants** : la FAQ FR
(`src/content/static-pages/faq.md`) affirme « pas de colorant », alors que
la FAQ EN (`src/pages/en/faq.astro`) cite le charbon végétal du Gorgeon et
la **cochenille** de la Pralicoquine — et que `composition` du Gorgeon liste
bien « Charbon végétal ». Aucun colorant n'a donc été inscrit dans les
`ingredients`. À trancher avec Guillaume, puis aligner les deux FAQ.

## 🚨 Vocabulaire interdit — procédé de fabrication

**Consigne de Guillaume (2026-09-21)** : ne jamais écrire **macération**,
**macérat**, **macérer**, **macéré(e)(s)** — ni leurs équivalents anglais
*maceration*, *macerated*, *macerating* — nulle part sur le site.

Vocabulaire de remplacement, **qui ne doit pas nommer un autre procédé** :
« élaboration », « fabrication », « préparation », « travail des plantes »,
« extrait », « travaillé à froid », « temps longs ». Ne pas substituer
« infusion » ou « distillation », qui affirmeraient une autre technique.

Balayage fait le 2026-09-21 : 162 occurrences → **1 restante**, dans un
**avis client recopié mot pour mot** sur `/ateliers`
(`src/data/wecandoo-reviews.json`). On ne réécrit pas les mots d'un client :
à remplacer par un autre avis si Guillaume le souhaite.

L'article `maceration-froide-pourquoi-pas-distillation.md` a été **supprimé**
(son titre, son URL et sa thèse entière reposaient sur le procédé). Vérifié le
21/09/2026 : le fichier n'existe plus et la collection blog ne contient aucun
brouillon.

**Commande de vérification :**
```bash
grep -rniE "mac[ée]r" src/ public/*.txt | grep -v generated.json | grep -v wecandoo-reviews
```

## 🚨 « Sans arôme ajouté » — ne JAMAIS généraliser à la gamme

**Guillaume, 2026-09-21 : il y a de l'arôme dans Le Menthor et La
Pralicoquine.** Toute formulation qui affirme l'absence d'arôme pour
*l'ensemble* de la gamme est donc fausse.

**Deux interdits :**
1. Ne jamais écrire que la gamme, « nos liqueurs » ou « toutes nos
   recettes » sont sans arôme ajouté.
2. Ne jamais écrire non plus **qu'il y a** de l'arôme dans Le Menthor ou
   La Pralicoquine. Ces deux fiches ne parlent pas d'arôme, dans un sens
   ni dans l'autre.

**Ce qui reste autorisé** : le claim au niveau d'un produit précis dont
c'est vrai. Conservé à date sur **L'Herbe des Druides** et **L'Alchimie
Végétale**. Ne pas l'étendre à un autre produit sans confirmation.

Nettoyage du 2026-09-21 — claims gamme retirés de : FAQ FR et EN,
meta de la home, `/boutique` (meta + texte), `/liqueurs-artisanales`
(meta + intro), `/liqueurs-de-plantes` (meta + bloc « nos trois
engagements »), `/digestif-naturel` (×2), `/aperitif-artisanal`,
`/en/our-story`, `public/llms.txt`, article `likora-2022`.

Au passage, la FAQ FR affirmait aussi « pas de colorant » alors que le
Gorgeon est coloré au charbon végétal. Les deux FAQ disent maintenant la
même chose : pas de conservateur, un ingrédient naturel pour la couleur,
jamais de colorant de synthèse. La mention « cochenille pour le rose de
la Pralicoquine », qui n'existait que côté EN, a été retirée faute de
confirmation.

✅ **Tension résolue** — les landings `/liqueurs-artisanales`,
`/liqueurs-de-plantes` et `/aperitif-artisanal` conseillaient au lecteur de
chercher la mention « sans arôme ajouté » comme critère de reconnaissance
d'une vraie liqueur artisanale, ce qui lui aurait fait tirer une mauvaise
conclusion sur Le Menthor. Vérifié le 21/09/2026 : **plus aucune occurrence
du mot « arôme »** dans les articles de blog ni dans ces trois pages.

## Brouillons d'articles

`draft: true` masque un article de `/blog` et `/en/journal` (index + page
d'article). Le champ n'existait que pour les produits jusqu'au 2026-09-21 :
posé sur un article, **Zod le supprimait silencieusement et l'article
partait quand même en ligne**. Il est désormais déclaré dans `blogSchema` et
`blogEn`, filtré dans les quatre templates, et exposé dans Sveltia.

## Règle d'or CMS (Sveltia)

**NE JAMAIS** utiliser un widget `object` avec clés numériques dans
`public/admin/config.yml`. Sveltia CMS les interprète comme indices
d'array et sauvegarde un array sparse de N valeurs null (N = max
index). Bug rencontré en avril 2026 sur `sizeImages` qui utilisait
`{"20": "...", "50": "...", "150": "..."}` → Sveltia a écrit un array
de 170 entrées.

**Pattern à utiliser** : `widget: list` avec sous-champs
`[{name: key, widget: number}, {name: value, widget: ...}]`. Le script
`generate-products.mjs` reconvertit la list en `Record<number, string>`
pour préserver l'API côté templates.

Aussi : schema Zod toujours en `.nullish()` (pas `.optional()`) pour
accepter les `null` que Sveltia injecte sur les champs optionnels
laissés vides. Helper `emptyToUndefined` dispo dans `content.config.ts`.

## Page "Actualité" (ex-Journal)

Avril 2026 : la section blog/chroniques s'appelle **"Actualité"** côté UI FR
(`nav.journal` → `"Actualité"` dans `src/i18n/ui.ts`). **L'URL reste `/blog`** —
on n'a pas renommé les routes pour éviter de casser des liens externes et des
vieux partages. Côté EN, l'URL est `/en/journal/*` et le label reste "Journal".

## 📊 Compteurs de gamme — chiffres de référence

Le retrait de la gamme CBD (21/09/2026) a fait passer le catalogue de 18 à
15 références, mais **le chiffre 18 était resté partout** : 6 articles FR/EN,
les deux pages 404, `llms.txt`, le configurateur de coffret et
`/composer-mon-coffret` — qui promettait 18 bouteilles au choix alors que la
grille n'en affiche que 11. Corrigé le 21/09/2026.

| Ce qu'on compte | Nombre | Comment le recalculer |
|---|---|---|
| Références au catalogue | **16** | tous les produits |
| Liqueurs | **14** | hors `range: accessoire` (coffret + flasque) |
| Dans le configurateur de coffret | **11** | hors `accessoire`, `edition-limitee`, et sans `wcId` |

**Mis à jour le 18/12/2026** (ajout du Réconfort d'Antan) : 15 → 16 et 13 → 14.
Le configurateur **ne bouge pas** — c'est une édition limitée, donc exclue.
12 occurrences corrigées dans 5 articles FR, 3 articles EN, les deux pages 404
et `llms.txt`.

ℹ️ Commande pour recalculer sans se fier à ce tableau :

```bash
node scripts/generate-products.mjs && node -e "
const p=require('./src/data/products.generated.json').products.filter(x=>!x.draft);
console.log('références', p.length);
console.log('liqueurs  ', p.filter(x=>x.range!=='accessoire').length);
console.log('coffret   ', p.filter(x=>x.range!=='accessoire'&&x.range!=='edition-limitee'&&x.wcId).length);"
```

⚠️ Ces chiffres sont **écrits en dur** dans le contenu — aucun n'est dérivé de
`products.generated.json`. Toute création ou suppression de produit oblige à
repasser dessus. Commande de contrôle :

```bash
grep -rn -iE "\b(1[0-9]|2[0-9])\s*(liqueurs?|références?)" src/ public/*.txt | grep -v generated.json
```

## ✏️ Faits vérifiés sur les articles (21/09/2026)

- **« Deux amis, une brasserie »** — l'article ne raconte que deux fondateurs,
  Étienne et Guillaume. 14 fichiers annonçaient « Trois amis » / « Three
  friends ». Corrigé. ⚠️ Le **slug reste `trois-amis-une-brasserie`** : à
  renommer tant que l'Actualité est masquée (aucun lien externe).
- **« liqueur house »** était employé dans deux articles **français** — reste
  de la version anglaise. Corrigé. L'expression est légitime dans les textes
  EN, ne pas la traquer là-bas.
- Les degrés cités dans les articles sont désormais alignés sur les fiches
  produit. Deux étaient des **contradictions internes** (le même article
  donnait deux chiffres différents pour le même produit).

  ⚠️ Piège pour un futur contrôle automatique : `L'Alchimie Végétale` (50 %) et
  `L'Alchimie Végétale — Cuvée Michel` (48,3 %) — de même pour `L'Herbe des
  Druides` (28 %) et sa finition fût de chêne (27,1 %). Un matching par nom
  court produit de faux écarts. Et « à 4°C » ou « +40 % de ventes » ne sont pas
  des degrés d'alcool.

## 🚨 Vercel compare la source À LA LETTRE — le slash final décide

**Bug trouvé en production le 18/12/2026, et il aurait détruit le
référencement le jour de la bascule.**

```
/shop/la-fleche-ardente    → 308 → /boutique/fleche-ardente   ✅
/shop/la-fleche-ardente/   → 404                               ❌
```

Une source écrite `/shop/x` ne matche **pas** `/shop/x/`. Et c'est la forme
**à slash final** que WordPress publie : les 32 URL de
`docs/wordpress-urls.txt` se terminent toutes par `/`. Ce sont donc celles que
Google a indexées. **44 des 45 redirections étaient inopérantes.**

🔑 **L'indice qui traînait depuis le début** : `/shop` était la seule source
écrite **deux fois** dans `vercel.json`, avec et sans slash. Ça passait pour
une maladresse — c'était le seul endroit où le problème avait été contourné,
et c'était aussi la seule règle qui survivait au slash final. Ne pas
« nettoyer » ce genre de doublon sans comprendre pourquoi il est là.

### Pourquoi les garde-fous ne l'ont pas vu

`verify-cloudflare-config.mjs` vérifie la traduction **Cloudflare**,
`verify-htaccess.mjs` la traduction **Apache**. Les deux étaient verts, et ils
avaient raison de l'être : leurs générateurs émettent bien les deux formes.

**Personne ne testait la plateforme sur laquelle le site tourne.** Le trou
était là, pas dans les scripts existants.

➡️ **`scripts/verify-vercel-redirects.mjs`** comble ça : il reproduit la
sémantique Vercel à la lettre et **fait échouer le build** si une source n'a
pas sa jumelle à slash final. Contrôle négatif effectué.

### Le correctif : des jumelles, pas `trailingSlash`

`vercel.json` contient désormais **88 redirections** : chaque source a sa
jumelle à slash final. Pour `/shop/x/:path*`, la jumelle est `/shop/x/`.

⚠️ **Ne PAS « simplifier » avec `trailingSlash`.** Les deux valeurs ont été
examinées et écartées :

- **`false`** → Astro est en `build.format: 'directory'`, donc le
  `<link rel="canonical">` qu'il émet porte le slash
  (`/boutique/fleche-ardente/`). Vercel redirigerait **loin de l'URL que le
  canonical déclare** : on remplacerait un bug par un défaut SEO plus
  sournois. Essayé, puis abandonné.
- **`true`** → casserait la forme SANS slash, qui marche aujourd'hui. L'ordre
  d'évaluation entre normalisation et redirections n'est pas documenté : pas
  une base sur laquelle parier.

La duplication ne dépend d'aucun comportement implicite. C'est pour ça qu'elle
est préférée, malgré les 88 lignes.

### 🔑 La leçon de méthode

**Un contrôle au build ne vaut que pour ce qu'il mesure.** Trois chaînes de
vérification étaient vertes pendant que la production était cassée, parce
qu'aucune n'interrogeait la production.

Depuis le 18/12/2026, le domaine répond depuis l'environnement de dev :
**vérifier une redirection sur le vrai site** après chaque changement, avec
`curl -o /dev/null -w "%{http_code} → %{redirect_url}"`.

**Et on peut vérifier une PREVIEW aussi**, donc avant de fusionner :

| Outil | Ce qu'il donne sur une preview |
|---|---|
| `curl` | ❌ rien — 302 vers `vercel.com/sso-api`, la preview est protégée par le SSO Vercel |
| MCP Vercel `web_fetch_vercel_url` | ✅ **franchit le SSO** et suit les redirections de même origine |

⚠️ Il **masque le code HTTP** de la redirection (il renvoie 200 et le contenu
final). Le test consiste donc à regarder **où l'on atterrit** : demander
`/shop/le-reconfort-dantan/` et vérifier qu'on reçoit la fiche produit, pas
une page 404. C'est suffisant pour prouver qu'une règle matche.

C'est comme ça que les 88 règles ont été validées **avant** la fusion de la
PR #45 — et c'est la bonne habitude à prendre : ne plus jamais conclure sur
la seule foi d'un contrôle au build.

## 🔗 Redirections 301 : confrontées aux VRAIES URL du WordPress

Jusqu'au 21/09/2026, les 44 redirections de `vercel.json` avaient été écrites
**de mémoire**, sans jamais avoir pu lire le WordPress — le domaine est bloqué
par le proxy réseau de l'environnement de dev (en `www.` comme en apex, en
curl comme en fetch), et le MCP WordPress est verrouillé faute de plan Jetpack.

Guillaume a relevé le sitemap SEOPress (`/sitemaps.xml`, **pas** `wp-sitemap.xml`
— le format natif n'existe pas sur ce site) et collé les URL. Résultat sur les
31 premières : **30 couvertes, 1 trou**.

⚠️ **Le trou était instructif** : `/shop/lessence-des-cimes/`. Le slug
WordPress a suivi le renommage du produit (Essence des Alpes → des Cimes),
alors que le slug Astro est resté `essence-des-alpes`. La redirection visait
l'ancien slug. **Leçon : un renommage produit côté WooCommerce change le
permalien WP, donc casse une redirection écrite depuis le slug Astro.** Les
deux slugs sont désormais redirigés.

Ces URL sont maintenant un **jeu de test permanent** (`docs/wordpress-urls.txt`,
relu à chaque build). Contrôle négatif effectué : une URL non couverte fait
bien échouer le build.

### ✅ Le WordPress n'a AUCUN article de blog

`post-sitemap1.xml` relevé le 21/09/2026 : **1 seule URL, la page d'accueil**.
Le risque redouté — des dizaines d'articles indexés tombant en 404 faute de
redirection — **n'existe pas**.

Deux conséquences qui simplifient beaucoup :
1. Aucune redirection d'article à écrire.
2. **L'Actualité du site Astro peut rester masquée aussi longtemps qu'on
   veut.** Elle ne remplace aucune URL WordPress existante : les 33 articles
   sont du contenu **neuf**, pas une migration. Rien ne se perd à attendre
   que la relecture soit finie.

`category-sitemap1.xml` et `post_tag-sitemap1.xml` ont été relevés dans la
foulée : **les deux sont vides**, zéro ligne. Cohérent avec l'absence
d'article. Rien à rediriger, pas besoin de règle `/category/*` ni `/tag/*`.

### ✅ Le relevé du WordPress est COMPLET

Les 5 sitemaps de l'index ont été vérifiés le 21/09/2026. **Le plan de 301
n'est plus une hypothèse : il est confronté à l'inventaire réel du site
WordPress, et le contrôle tourne à chaque build.** Ne pas redemander ces
sitemaps à Guillaume — sauf si le WordPress publie de nouvelles pages d'ici
la bascule, auquel cas il suffit d'ajouter les URL à `docs/wordpress-urls.txt`.

## 🔌 MCP Vercel — ce qui marche et ce qui ne marche pas

Connecté le 21/09/2026, ré-autorisé dans la foulée. Portée **partielle** :

| Marche | Refuse (403 « scope lbdp43s-projects ») |
|---|---|
| `list_projects` | `get_team` → le **plan de l'abonnement n'est pas lisible** |
| `list_project_domains` | `list_deployment_events` → **pas d'accès aux logs de build** |
| `list_deployments` | |
| `filter_project_envs` | |

Conséquences pratiques :
- Le plan (Hobby / Pro) ne se vérifie **que** dans le tableau de bord.
- On ne peut pas lire un log de build pour diagnostiquer un échec : il faut
  passer par l'interface, ou reproduire en local avec `npm run build`.

Projet : `prj_l85xURdLb1X1S0RzCyZB96OgfdzJ` (`new-site`), équipe
`team_4z7NhXXiwGttRzsD5ifwUPEU`. Domaines à ce jour : `test.` uniquement
(+ l'URL `.vercel.app` qui redirige dessus). `www.` n'est pas encore ajouté.

### ✅ Variables d'environnement vérifiées (21/09/2026)

Les 5 variables attendues sont bien présentes — vérifié via l'API, sans
déchiffrer les valeurs :

| Variable | Environnements |
|---|---|
| `PUBLIC_WC_BASE_URL` | development, preview, production |
| `PUBLIC_STRIPE_PUBLISHABLE_KEY` | development, preview, production |
| `PUBLIC_STRIPE_ACCOUNT_ID` | development, preview, production |
| `WC_CONSUMER_KEY` | preview, production |
| `WC_CONSUMER_SECRET` | preview, production |

Deux points confirmés au passage :
- Les clés `WC_CONSUMER_*` sont bien posées sur **Production ET Preview** —
  donc `sync-wc-stock.mjs` synchronise un vrai stock, il ne se rabat pas
  silencieusement sur le `wc-live.json` committé. Elles sont absentes de
  `development`, ce qui est voulu : le dev local passe par `.env`.
- `INDEXNOW_ENABLED` est **absente**, comme prévu. À ne créer qu'**après** la
  bascule `www.` — sinon on soumet aux moteurs des URL qui redirigent encore
  vers WordPress.

⚠️ Ne jamais déchiffrer une valeur (`decrypt: true`) sans demande explicite
de Guillaume.

## 🚧 Actualité temporairement retirée — décision du 21/09/2026

**Guillaume : « on les passe tous en revue mais on laisse en Actualité
temporairement retirée ».** La section reste masquée **y compris après la
bascule www.**, jusqu'à ce que les 33 articles aient été relus.

Trois leviers la masquent, à lever **ensemble** le jour où on rouvre :
1. `noindex={true}` dans `src/pages/blog/index.astro`,
   `src/pages/blog/[...slug].astro`, `src/pages/en/journal/index.astro`,
   `src/pages/en/journal/[...slug].astro`
2. Entrées retirées du `Header.astro` et du `Footer.astro`
3. Filtre sitemap dans `astro.config.mjs`

État de la revue : `blog-revue-2026-09-21.md`. La passe systématique
(conformité, liens, métadonnées, maillage) est faite — **la relecture
éditoriale article par article reste à faire**.

⚠️ À traiter **avant** de rouvrir : 24 titres sur 33 dépassent 60 caractères,
29 descriptions sur 33 sont hors des 70–160 caractères, 4 articles ne sont
liés depuis aucun autre, et le slug `producteurs-partenaires-bio-velay`
devrait être renommé tant qu'aucun lien externe n'existe.

Le hero `/blog` utilise `BlogHeroIntro` (stagger flou → net) suivi d'un filtre
client-side par catégorie (Fabrication / Terroir / Actualité / Plantes /
Recettes). Pas de galerie 3D parallaxe (retirée), pas de bouton "Voir tous les
articles" (retiré).

## 🚨 Règle d'or sourcing plantes — TOUS supports (site + articles + meta + alt)

**Règle absolue formulée par Guillaume (2026-04-27) :**
> "Faut vraiment que sur Internet tu ne marques pas comme quoi les plantes
> viennent de la région ou sont locales. La plupart de nos plantes sont bio,
> pas tous. Mais tu ne peux pas dire que nos plantes sont cueillies ou
> cultivées à proximité de Saint-Didier. Parce que c'est pas forcément le
> cas pour tout. Donc tu peux pas jouer là-dessus.
>
> Un article ou une actualité en parle sur notre site internet — tu n'en
> parles pas. Même si dans l'article externe il en a parlé."

**Conséquences strictes** :
1. **Aucun claim de proximité géographique** des plantes/cueilleurs/maraîchers
   sur le site, dans aucun support (page, article blog, meta, alt, schema,
   tagline, kicker). Pas de "Haute-Loire", "Velay", "Auvergne", "Massif
   Central", "à proximité", "à quelques km", "près de l'atelier", "voisins",
   "auvergnats", "départements voisins", "circuit court", "du territoire",
   "du coin", "locales".
2. **"La plupart de nos plantes sont bio, pas toutes"** — formulation à
   utiliser. JAMAIS "100 % bio" ni "toutes bio".
3. **Liens vers articles externes (presse) OK** — mais le label du lien et
   le texte autour doivent être neutres. On ne reformule pas le claim de
   l'article externe en notre nom.
4. **Articles d'actualité écrits par nous** : même règle que les pages.
   Pas de claim de proximité, même quand on cite/résume un article externe.

**Référence de formulation correcte :** `src/content/blog/producteurs-partenaires-bio-velay.md`
+ `src/pages/nos-plantes.astro` (intro et "Notre démarche").

**Formulations BANNIES** — à grep avant tout commit touchant à du contenu :
- toute occurrence de "Haute-Loire", "Velay", "Auvergne", "Massif Central",
  "Margeride", "Pilat", "Forez", "Cévennes" associée aux plantes/sourcing
- "plantes locales", "du coin", "à proximité", "à quelques km", "près de
  l'atelier", "voisins", "auvergnat(s)", "départements voisins"
- "circuit court", "du territoire", "de la région"
- "cueilleurs et maraîchers de Haute-Loire/du Velay/voisins"
- "**Locale**" en bullet seul
- "100 % bio", "tous bio", "toutes nos plantes en bio"
- "culture des plantes" appliqué à NOUS (on ne cultive pas)
- EN : "plants of Auvergne", "plants from Auvergne", "harvested in
  Haute-Loire", "local plants", "harvested nearby"

**Formulations OK** :
- "Liqueurs artisanales **de plantes** — Haute-Loire" (Haute-Loire qualifie
  la MAISON, pas les plantes)
- "fabriquées **en** Haute-Loire", "macération et embouteillage à
  Saint-Didier-en-Velay" (production maison, c'est vrai)
- "plantes oubliées sourcées chez nos cueilleurs et maraîchers partenaires,
  la plupart en bio"
- "La plupart de nos plantes sont en agriculture biologique — pas toutes"
- Citer le nom d'une marque concurrente avec son ancrage (ex : "Verveine du
  Velay (Pagès)" ou "Salers (auvergnat)") — c'est factuel sur le concurrent
- Ancrage géographique du LIEU : "atelier à Saint-Didier-en-Velay" / "fondateurs
  nés au pays" — vrai, n'engage pas la matière première

**Formule de sourcing de référence (Guillaume, 21/09/2026)** — celle du hero
de la home, à reprendre partout :

> « des plantes soigneusement sélectionnées, notamment auprès de
> **producteurs et cueilleurs partenaires** »

Elle remplace « des cueilleurs et des maraîchers que nous sélectionnons **un
par un** », qui sur-promet (on ne choisit ni ne rencontre chacun d'eux).
Bannir aussi ce qui va avec : « chaque récoltant est rencontré »,
« producteur rencontré », « tous nous connaissent par leur prénom »,
EN « we pick one by one », « hand-picked », « every grower is met ».

Appliqué au 21/09/2026 sur la **home** et **/nos-plantes** (+ `/en/our-plants`).

✅ **Blog balayé et vérifié le 21/09/2026** (voir `blog-revue-2026-09-21.md`) :
les 41 fichiers FR + EN ne contiennent plus aucune occurrence de l'ancienne
formule (« un par un », « chaque récoltant est rencontré », « hand-picked »)
ni de claim géographique sur les plantes. Les 6 matches restants du grep de
vérification sont légitimes : concurrents nommés avec leur ancrage
(« Verveine du Velay (Pagès) ») et greffe de Haute-Loire (la maison, pas la
matière première).

`producteurs-partenaires-bio-velay` **a déjà été réécrit** (màj 2026-04-27) :
il parle aujourd'hui de « cueilleurs, maraîchers, coopératives et filières
spécialisées », dit que certaines plantes viennent d'altitude et d'autres de
l'autre bout du monde, et que la plupart sont en bio — pas toutes.

⚠️ **Seul reste** : le **slug** contient encore `bio-velay`. Le corps est
conforme, l'URL non. L'Actualité n'ayant jamais été publique sur Astro,
le slug peut être changé sans redirection — mais seulement tant que la
section reste masquée. Slug proposé : `comment-nous-sourcons-nos-plantes`
(6 articles pointent vers lui, à mettre à jour en même temps).

**Commande de vérification (à lancer avant tout commit contenu) :**
```bash
grep -rn -i -E "(plantes?|cueilleurs?|maraîch|matière première).{0,80}(haute-?loire|velay|auvergne|massif central|d[ée]partements? voisins?|à proximit|à quelques km|près de l'atelier|locales?|circuit court|du territoire|auvergnat|du coin)" src/pages/ src/components/ src/data/ src/i18n/ src/content/ | grep -v "/admin/\|generated.json\|press.ts\|veille\|alt=\|partenaires-bio-velay\|aria-label="
```

Historique :
- PR #5 (2026-04-26) : 1ère passe sur le site (alt, meta, badges, taglines)
- Commit 2026-04-27 (matin) : 3 articles d'actualité oubliés + hero index +
  notre-histoire + ateliers
- Commit 2026-04-27 (après-midi, après clarification stricte de Guillaume) :
  retrait COMPLET de toute mention géographique appliquée aux plantes —
  pages liqueurs-de-plantes / nos-plantes / liqueurs-artisanales /
  boutique / cgv / faq / notre-histoire (schema + body), tous les articles
  blog (10 articles modifiés : choisir-liqueur, nos-cocktails-signature,
  likora, liqueur-artisanale-vs, plantes-liqueur-haute-loire (réécriture
  intro + suppression bloc "Pourquoi la Haute-Loire"), elixir, reconnaitre,
  reussir, quelle-verveine, alchimie, plantes-oubliees-du-velay,
  trois-amis), fiches produit (alchimie-vegetale, cerf-gent,
  herbe-des-druides) + régénération `products.generated.json`.
- Commit 2026-04-27 (soir, audit blog + SEO complet) :
  - **Sprint A conformité (7 fixes)** : claim "circuit court" dans
    `liqueur-gentiane-suze-salers-difference.md`, "En Haute-Loire elle
    pousse / nos maraîchers la protègent" dans `la-verveine-citronnelle.md`,
    "des plantes sauvages partout" dans `trois-amis-une-brasserie.md`,
    "du coin" + "serpolet sauvage" dans `loire-semene-tourisme-plantes-oubliees.md`,
    "moyenne montagne" → "moyenne montagne, partout en Europe" dans
    `plantes-oubliees-du-velay.md`, 3 violations dans
    `velay-attractivite-portrait-institutionnel.md` (verveine/serpolet/carvi
    sauvages → liste neutralisée + climat ne donne plus "caractère plus
    concentré aux plantes"), "Plante cueillie localement" + "nom auvergnat"
    dans `src/data/plants.ts` (Baraban).
  - **Sprint A-bis (5 fixes hors blog)** : "Le thym sauvage de nos estives
    du Velay" dans `plants.ts` (Serpolet), alt "cueillies en Haute-Loire"
    dans `notre-histoire.astro`, "Organic craft liqueurs" qualifie toute la
    gamme dans `en/index.astro`, "nos 18 liqueurs artisanales bio" dans
    `boutique/index.astro` ("bio" supprimé, "18" est le bon compte), FAQ
    "sans aucune trace de THC" → aligné sur "THC < 0,1 % seuil légal arrêté
    30 décembre 2021" (cohérence YMYL avec `lumiere-obscure.astro`),
    `lumiere-obscure.astro:156` "CBD < 0,1 %" corrigé en "THC < 0,1 %",
    excerpt presse "plantes médicinales locales" → "plantes oubliées dans
    la palette des liquoristes français".
- **Tous les claims sourcing géographiques sur les plantes ont été
  audités et corrigés** au 2026-04-27 soir (28 articles blog + plants.ts +
  press.ts + 4 pages statiques + FAQ). Le grep de vérification ne renvoie
  plus que des matches légitimes (slugs URL, qualifs maison, citations
  externes).

## 🖥️ Hébergement Apache (IONOS, Hostinger) — outillé, pas activé

Guillaume a demandé trois fois, en septembre puis en décembre 2026, si la
vitrine pouvait être hébergée sur son mutualisé IONOS plutôt que sur Vercel.
L'option est donc **outillée** plutôt que seulement discutée :
`generate-htaccess.mjs`, `verify-htaccess.mjs` et un workflow GitHub de
déploiement SFTP. Mode opératoire : **`docs/hebergement-ionos.md`**.

**Rien n'est activé** : le workflow est en `workflow_dispatch` (bouton manuel,
secrets non posés) et `.htaccess` est inerte sur Vercel. La décision en
vigueur reste « on reste sur Vercel ».

### 🔑 Le piège mortel : mod_rewrite retire le slash initial

Dans un `.htaccess` (contexte « par répertoire »), mod_rewrite compare le
chemin **sans son `/` de tête**. Un motif écrit `^/shop/?$` — la forme
naturelle quand on recopie depuis `vercel.json` — **ne matche JAMAIS**.

⚠️ **Et l'échec est totalement silencieux** : pas d'erreur Apache, pas
d'avertissement, juste un 404 à la place de la redirection. Recopiées à la
main, les 45 règles seraient parties cassées, et on ne l'aurait su qu'en
voyant le trafic Google s'effondrer.

La destination, elle, **garde** son slash : elle est lue comme un chemin
absolu. Ne pas « harmoniser » les deux.

### Ce qu'Apache fait mieux que Cloudflare Pages

- **Conditionner par nom d'hôte** : la règle `X-Robots-Tag: noindex` réservée
  à `test.` est traduite automatiquement, là où côté Cloudflare elle devait
  être recréée à la main en Transform Rule.
- **`DirectorySlash Off`** sert `/boutique` directement. Sans lui, Apache
  répondrait par une redirection vers `/boutique/` sur **chaque page**, alors
  que les liens du site et les URL canoniques sont sans slash.

### Ce qu'aucun script ne rattrape

🔴 **L'isolation** — c'est le seul point irréversible. Aujourd'hui une panne
WordPress ne casse que le panier ; la vitrine continue de servir. Les deux
moitiés sur la même machine, une panne WordPress ferme **toute** la boutique,
y compris les vingt pages qui n'ont pas besoin de WordPress. C'est le
bénéfice central du headless, et l'héberger chez IONOS l'annule.

🟠 **Le CDN** — un mutualisé sert depuis une machine, avec 64 Mo de vidéos à
encaisser à chaque visite.

ℹ️ **Astro recopie bien les fichiers cachés** : vérifié en décembre 2026,
`dist/.htaccess` est présent après `npm run build`. C'était la condition qui
décidait de la faisabilité.

## 🧭 Fil d'Ariane — un seul composant, et un garde-fou

**`src/components/Breadcrumb.astro` porte le markup. Ne pas en réécrire un.**

### Ce que le relevé du 18/12/2026 a montré

| | |
|---|---|
| Pages déclarant un `BreadcrumbList` à Google | **101** |
| L'exposant dans un `<nav aria-label>` | **22** |
| Fil visible, mais dans un `<div>` — invisible pour un lecteur d'écran | **75** |
| Aucun fil | **4** (`/ateliers`, `/blog`, `/en/journal`, `/professionnels`) |

Le fil était recopié à la main dans **six gabarits**. Aujourd'hui : **101 / 101**.

### ⚠️ Le défaut a été sous-estimé TROIS fois — parce que mesuré sur le source

- un `grep` des fichiers contenant « Fil d'Ariane » **rate toutes les pages qui
  le reçoivent de `PageHeader`** (16 pages comptées à tort comme dépourvues) ;
- il **en compte d'autres à tort** : les fiches produit avaient un fil, dans un
  `<div>` sans rôle ;
- et un motif cherchant `&#39;` ne trouve rien : **Astro sort l'apostrophe
  littérale** dans le HTML.

Le chiffre « 25 pages » annoncé en septembre, et repris dans le tableau de
bord, était donc faux sur le nombre **et** sur la nature du problème.

🔑 **Seul le rendu dit la vérité.** `scripts/verify-breadcrumbs.mjs` lit
`dist/`, pas `src/`, et tourne au **postbuild** (il lui faut le HTML). Il
distingue « visible sans rôle » de « absent ». Contrôle négatif effectué.

### Ce que le markup apporte

`<nav aria-label>` (annoncé comme navigation, et sautable), `<ol>`/`<li>`
(l'ordre est de l'information), `aria-current="page"` sur le dernier, et les
séparateurs `/` en `aria-hidden` — sinon un lecteur d'écran épelle « slash »
entre chaque niveau.

⚠️ **Le dernier maillon n'est pas un lien** (un lien vers la page courante n'a
pas de sens) mais garde son `href` : le schema exige une URL à chaque position.

### Une divergence corrigée au passage

Sur les articles, le schema déclarait **le titre** en dernier maillon pendant
que le fil affiché montrait **la catégorie**. Les deux disent désormais la même
chose. C'est ce que deux copies tenues à la main finissent toujours par faire.

ℹ️ Sur `/ateliers` et `/professionnels`, le fil est placé **après** le hero :
ces pages ouvrent sur une vidéo plein écran qu'un bandeau au-dessus casserait.

## 🎬 Vidéos : jamais d'`autoplay` dans le markup

**Règle** : aucun `<video>` du site ne porte l'attribut `autoplay`.

**Pourquoi** : `autoplay` **annule `preload="none"`**. Le navigateur télécharge
alors chaque vidéo dès l'ouverture de la page, en concurrence avec le rendu —
~35 Mo sur la seule page d'accueil, dont un fichier de **8,3 Mo**
(`lbdp-pro.mp4`) juste pour le hero.

**Le pattern, unique et centralisé dans `Layout.astro`** (un seul script
`is:inline`, en bas de `<body>`, actif sur toutes les pages) :

| Sur le `<video>` | Quand la vidéo se charge |
|---|---|
| `data-defer-play="onload"` | après le `load` de la page — pour un héros déjà à l'écran |
| `data-defer-play` | à l'entrée dans le champ de vision (IntersectionObserver, marge 200 px) |

- le `<source>` porte **`data-src`**, pas `src` — tant qu'il n'est pas recopié,
  **aucune requête réseau** ;
- le script pose **toutes** les `<source>` d'un coup (certaines vidéos
  proposent un WebM avant le MP4 — n'en poser qu'une priverait le navigateur
  de son choix) ;
- `preload="none"` sur le `<video>` ;
- le `poster` reste affiché en attendant : c'est **lui** le LCP, et il est
  préchargé (`preloadImage` du Layout) sur les pages à héros.

⚠️ **Ne pas dupliquer ce script dans une page** : il vivait en double dans
`index.astro` et `en/index.astro`, désormais uniquement dans `Layout.astro`.

**Posters en WebP** (22/09/2026) : les 6 posters de `public/videos/` ont un
pendant `.webp` (−45 % en moyenne, le LCP de la home passe de 140 à 83 Ko).
Les attributs `poster=` et `preloadImage` pointent sur le WebP.

⚠️ **Les `.jpg` restent sur le disque et doivent y rester** : le schema
`VideoObject` les utilise en `thumbnailUrl`, et **Google n'accepte que
.jpg / .png / .gif** comme vignette vidéo. Idem pour les `cover:` d'articles
(og:image). Ne pas « finir le nettoyage » en les supprimant.

⛔ **Reste à faire** : `lbdp-pro.mp4` pèse toujours 8,3 Mo — il est désormais
hors du chemin critique, mais un ré-encodage (720p, CRF ~30) le ramènerait
sous 2 Mo. Pas faisable depuis l'environnement de dev : **pas de ffmpeg**.

## Gotchas

- **Hydratation entre îles** : plusieurs îles React doivent partager l'état
  panier. Astro ne partage pas le Context React entre îles séparées — on
  utilise donc un **store niveau module** + `useSyncExternalStore` dans
  `cart-store.tsx`. Ne pas remplacer par un Context React.
- **Stock + prix live au build** : `scripts/sync-wc-stock.mjs` s'exécute au
  `prebuild` et lit `/wp-json/wc/v3/products` avec `WC_CONSUMER_KEY` +
  `WC_CONSUMER_SECRET`. Pour chaque produit variable, il appelle en plus
  `/wp-json/wc/v3/products/{id}/variations` pour récupérer **le prix par
  contenance** (parse l'attribut `Contenance` / `Gravure` → `{[cl]: priceEUR}`).
  Le résultat va dans `src/data/wc-live.json` (committé). Les helpers de
  `src/lib/wc-live.ts` le consomment pour injecter le vrai `availability`
  dans le schema Product, les badges UI "Rupture temporaire" / "Sur commande",
  et l'affichage du prix du format sélectionné sur la fiche produit
  (`getSizePrices(wcId)`). Sans clés (dev local), le script préserve le
  fichier existant et sort en code 0 — le build ne plante jamais. Les clés
  `WC_CONSUMER_*` sont obligatoires côté **Vercel** (Production + Preview)
  pour un sync réel.
- **Fiche produit — prix dynamique + notes à droite + "Vu récemment"** :
  la fiche boutique `/boutique/[slug]` affiche le prix du format sélectionné
  + prix au litre entre parenthèses (`22 € (31,43 €/L)`), les notes de
  dégustation et le conseil de service directement dans la colonne droite
  du hero (plus en bas de page), et une section "Vu récemment" (localStorage,
  clé `lbdp-recently-viewed-v1`, 6 produits max) qui apparaît dès qu'on a
  consulté au moins une autre fiche.
- **Fiche produit — section "À propos" rendue en HTML + maillage interne
  vers le blog** : depuis 2026-04-27, le body markdown du fichier
  `src/content/products/<slug>.md` est rendu via `getEntry('products', slug)`
  + `render(entry)` (pipeline Markdown natif Astro, idem que le blog) au
  lieu d'être affiché en raw text. Les liens `[texte](/url)`, gras,
  H2/H3 et listes du body sont donc cliquables/formatés. Une section
  **"Articles qui parlent de {nom du produit}"** est ajoutée juste après
  "À propos" — elle liste jusqu'à 6 articles de blog dont le body
  contient un lien vers `/boutique/<slug>` (relation construite au build
  via `getCollection('blog').filter(...)`). Tri : dernière maj la plus
  récente d'abord. Aucun travail manuel : un nouveau lien depuis un article
  vers une fiche produit fait automatiquement apparaître l'article dans
  la section dédiée du produit au prochain build.
- **IndexNow au postbuild** : `scripts/indexnow-submit.mjs` s'exécute
  APRÈS `astro build` et POST les URLs du sitemap à `api.indexnow.org`
  (protocole Bing + Yandex). **Conditionné par `INDEXNOW_ENABLED=true`**
  côté env — tant que la variable n'existe pas, le script skippe. À
  activer dans Vercel uniquement APRÈS la bascule www. → Astro (sinon
  on submit des URLs qui redirigent vers WordPress → crawl inutile).
  Le script refuse explicitement les hosts `test.*` et `localhost`.
- **Mini-CMS admin (Sveltia CMS)** : `public/admin/` monte un CMS pour
  les articles de blog FR + EN. Auth GitHub directe (proxy hébergé par
  Sveltia, zéro backend de notre côté). L'équipe édite, commit → Vercel
  redeploy → article en ligne en 90s. Config dans `public/admin/config.yml`,
  qui miroite le schema Zod de `src/content.config.ts`. Si tu ajoutes
  un champ au schema, ajoute-le aussi dans `config.yml`. Doc complète
  dans `docs/cms-admin.md`.
- **SIZE_IMAGES dans products.ts** : une photo différente par contenance,
  téléchargées depuis le WP legacy. Format `.webp` (convertis depuis PNG
  pour perf).
- **Paiement = live, pas test** : WooPayments du site est en mode LIVE. Pour
  tester sans débiter un vrai client, passe par une vraie petite transaction
  (1-2 €) puis rembourse depuis l'admin WooCommerce.

## Audit SEO — avril 2026

Audit complet : `docs/audit-seo-2026-04.md`. Corrections critiques déjà
appliquées dans le commit qui a créé ce fichier :

- `getHreflangLinks` (`src/i18n/utils.ts`) émet maintenant les 4 langues
  (FR + EN + ES + IT + x-default). Bug auparavant : seuls FR/EN étaient
  émis, donc Google ne pouvait pas relier `/es/` et `/it/` à leurs
  équivalents. `translatedPages` contient désormais `es` et `it`.
- `Layout.astro` passe la vraie langue source à `getHreflangLinks`, émet
  `og:locale:alternate` pour toutes les autres langues, et ajoute
  systématiquement `<meta name="robots" content="index, follow,
  max-image-preview:large, max-snippet:-1, max-video-preview:-1">` sur
  les pages indexables.
- `getOgLocale('en')` renvoie `en_GB` (audience européenne).
- `defaultOgImage` pointe vers `/images/brand/logo-complet-fond-blanc.webp`
  (qui existe) au lieu de `/og-default.jpg` (fichier manquant qui cassait
  tous les partages sociaux). **TODO** : créer une vraie image OG 1200×630.
- `WebSite` schema (home FR + EN) intègre un `SearchAction` (sitelinks
  search box éligible) ciblant `/boutique?q=…`.
- `LocalBusiness` schema enrichi : `slogan`, `keywords` (12 mots-clés
  génériques de la profession), `alternateName` étendu.
- Title / description optimisés sur home FR, home EN et boutique FR pour
  "liqueur artisanale bio", "digestif artisanal", "liquoriste artisanal".
- Bloc texte SEO ajouté en bas de `/boutique` pour porter les requêtes
  longue traîne.

Restent ouverts : migration vers `<Image>` Astro pour AVIF/srcset,
redirections 301 WP→Astro à pré-remplir avant bascule www., article pilier
"Qu'est-ce qu'une liqueur artisanale ?", création vraie image OG.

## Audit blog + SEO complet — 27 avril 2026 (soir)

5 rapports générés à la racine du repo :
- `blog-audit-report.md` (28 articles FR scorés sur 100, ~38 liens internes
  recommandés)
- `seo-technical-report.md`, `seo-content-report.md`, `seo-schema-report.md`,
  `seo-geo-report.md`

**Sprints exécutés dans le commit du 2026-04-27 soir :**

1. **Sprint A — conformité éditoriale** : 7 claims sourcing plantes
   corrigés dans 7 articles blog + `plants.ts`.
2. **Sprint A-bis — conformité hors blog** : 5 claims supplémentaires
   (plants.ts Serpolet, notre-histoire.astro alt, en/index.astro,
   boutique/index.astro, faq.astro + lumiere-obscure.astro YMYL THC,
   press.ts excerpt).
3. **Sprint Quick Wins** : `public/llms.txt` réécrit (2 violations
   corrigées + maj compteur articles), schema **Recipe ×5** ajouté à
   `nos-cocktails-signature` (Zod + template + frontmatter), fallback
   `og-default.jpg` (manquant) → `logo-complet-fond-blanc.webp` dans
   `[...slug].astro`, hreflang sitemap aligné sur codes courts.
4. **Sprint C — maillage interne** : ~38 liens internes ajoutés sur 16
   articles (sections "À lire aussi" + transformations mention → lien).
   9 dead-ends résolus, 6 orphans réactivés.

**Restent ouverts post-bascule** :
- ~~Plan 301 WP→Astro à pré-remplir dans `vercel.json`~~ ✅ **FAIT le
  2026-04-27** : 32 redirections 301 configurées (18 fiches produit
  `/shop/X` → `/boutique/X` avec mapping de slugs, 10 pages WP →
  équivalent Astro, 4 wildcards catch-all `/produit-categorie/*` etc.).
  Inertes tant que www. pointe sur WP. Activation = jour de la bascule
  DNS. Voir `docs/bascule-www.md` pour la liste exacte.
- ~~CSP `report-only` → `enforced`~~ ✅ **FAIT le 2026-04-27** : enforced
  sur le site public (avec `upgrade-insecure-requests`) + override
  permissif sur `/admin/*` pour Sveltia (unpkg + auth.sveltia.app +
  api.github.com). Validé après un paiement Stripe réussi.
- Schema Product enrichi : `gtin` (EAN-13) — **NON applicable**. Confirmé
  par Guillaume le 2026-04-27 : pas de code-barre EAN sur les bouteilles
  LBDP. Les numéros de lot existent (logiciel de facturation) mais ne sont
  pas un substitut au GTIN — Schema.org/gtin n'accepte que des EAN/UPC
  globaux. Sujet à rouvrir si LBDP fait imprimer des EAN un jour (ou si
  un distributeur exige le code-barre pour la grande distribution).
- Images alt cover article : actuellement = title, pourrait être enrichi
  via un champ `coverAlt` au schema Zod
- Pages thin content : `/composer-mon-coffret` (~3 phrases hors React),
  enrichir le body Astro à 150-200 mots

**`aggregateRating` (2026-04-27 soir)** : injecté dans le schema
`LocalBusiness/Organization` des deux homes (FR + EN) à partir des **vrais
avis Google** récupérés via Featurable au build. `ratingValue: 5`,
`reviewCount: 38` à ce jour. Brand-level uniquement — **PAS** sur le
Product schema (les avis ne sont pas split par SKU, attacher la note
brand sur chaque produit = inflation artificielle = pénalité Google).
Le helper partagé `src/lib/featurable.ts` mémoïse l'appel : 1 seul
fetch pour les 116 pages générées. Si l'API Featurable est down, la
propriété est simplement omise du schema (pas d'invention de valeurs).

## Sécurité — notes importantes

- **Headers de sécurité** configurés dans `vercel.json` (HSTS, X-Frame-Options,
  X-Content-Type-Options, Referrer-Policy, Permissions-Policy)
- **`X-Robots-Tag: noindex, nofollow`** sur `test.labrasseriedesplantes.fr`
  uniquement (le WP live et les futurs `www.` ne sont pas affectés)
- **Clé publique Stripe** (`pk_live_…`) exposée côté client : c'est normal,
  elle est publique par design
- **Clés REST API WC** : régénérées en avril 2026. Celles actuellement
  utilisées par `WC_CONSUMER_KEY` / `WC_CONSUMER_SECRET` sur Vercel sont
  propres (n'ont pas transité par des conversations Claude).
- **Admin WP exposé** : `/wp-json/wp/v2/users` révèle le nom d'utilisateur
  admin. Corriger côté WP avec un plugin type "Stop User Enumeration"
  (indépendant de notre code)

## 🚨 La gamme Lumière Obscure (CBD) a été supprimée

**Décision de Guillaume, 21/09/2026 : plus de produits en stock, la gamme
sort du site.** Ne plus jamais parler de CBD, de chanvre, de THC ni de
Lumière Obscure — dans aucun support, aucune langue.

Supprimés : les 3 fiches produit, `/lumiere-obscure`, `/en/dark-light`,
l'article `cbd-et-plantes-lumiere-obscure` (FR + EN), la page CMS, les
visuels, la valeur `lumiere-obscure` du type `ProductRange` et de l'enum
Zod, les entrées de navigation, les catégories de FAQ, et la plante
« Chanvre (CBD) ».

**Trois plantes ont disparu avec la gamme** — elles n'entraient que dans
ces recettes : **Absinthe**, **Ortie**, **Chanvre**. `plants.ts` passe de
33 à 30 entrées.

**12 redirections 301** ajoutées dans `vercel.json` vers `/boutique`,
`/blog`, `/en/shop` et `/en/journal`. Les 3 redirections WordPress qui
visaient les fiches supprimées ont été recâblées sur `/boutique`.

**Commande de vérification :**
```bash
grep -rniE "\bcbd\b|chanvre|\bhemp\b|lumi(è|e)re.?obscure|dark-light|cannabis|\bthc\b" src/ public/*.txt public/admin/ | grep -v "#cbd5e1"
```
(`#cbd5e1` est une couleur hexadécimale dans `ui/award.tsx`, faux positif.)

Si la gamme revient un jour, tout est dans l'historique git au commit
qui précède cette suppression.

## Images manquantes — TODO

(Rien à signaler pour l'instant. Les 3 CBD ont leurs 20cl depuis avril 2026.)

## Backlog (ce qui reste à faire)

1. ~~**Tester un paiement réel PayPal**~~ ✅ **VALIDÉ le 22/09/2026** —
   commande **#26535** : processing, `transaction_id: 70T940984M4093806`,
   **16,00 €** (le montant approuvé), **« Retrait à la Brasserie » à 0,00 €**
   (le choix du client a tenu), les deux e-mails partis, page de confirmation
   affichée. Le tunnel headless est opérationnel.

   ✅ **Et le tunnel CARTE** — commande **#26537** : processing,
   `payment_method: woocommerce_payments`,
   `transaction_id: pi_3UIUGaFkUaBLmhte1VIXFc9V`, `_intention_status:
   succeeded`, **16,00 €**, **« Retrait à la Brasserie » 0,00 €**, 3D Secure
   passé. **Les deux moyens de paiement sont validés.**

   ✅ **EasyBeer a reçu la commande**, la fantôme #26534 est supprimée, et
   **toutes les commandes de test sont remboursées** — #26537 le 22/09/2026
   via WooPayments, avec `_wcpay_refund_status: successful` (un vrai
   remboursement passerelle, pas un « manuel » qui ne rend rien).

   ℹ️ 22/09/2026 : le plugin PayPal expose un **mode sandbox** (réglages API,
   liste « Environnement »). Il permettrait de tester sans argent réel — mais
   il s'applique à **tout le site**, donc il couperait PayPal pour les vrais
   clients pendant le test. Arbitrage à rendre par Guillaume le moment venu.
   Rien d'équivalent côté WooPayments, qui reste en mode LIVE.
2. ~~**Régénérer la clé REST API WC "Astro site"**~~ ✅ **FAIT (avril 2026)** —
   clé régénérée côté WooCommerce + injectée dans Vercel env vars
   (`WC_CONSUMER_KEY` + `WC_CONSUMER_SECRET` en Production + Preview).
3. **Préparer la bascule `www.`** : quand le moment est venu, ajouter
   `https://www.labrasseriedesplantes.fr` aux origines autorisées dans le
   plugin CORS, faire pointer `www.` sur Vercel, garder le WP accessible via
   un autre nom (ex. `wp.labrasseriedesplantes.fr`) pour les API.
4. ~~**Activer IndexNow**~~ ✅ **CÂBLÉ (avril 2026)** — script postbuild prêt.
   Reste à activer `INDEXNOW_ENABLED=true` dans Vercel **après bascule**
   (voir checklist `docs/bascule-www.md`).
5. ~~**Sync stock live**~~ ✅ **FAIT (avril 2026)** — `scripts/sync-wc-stock.mjs`
   au prebuild + `src/lib/wc-live.ts` helpers consommés par les templates.
6. ~~**Interface d'admin de contenu**~~ ✅ **PHASE 1 + 2 FAITES (avril 2026)** —
   Sveltia CMS à `/admin/` édite articles de blog (FR + EN) ET fiches
   produit. `products.ts` migré en Content Collection, sync auto avec
   WooCommerce pour détecter les nouveaux SKU (stubs `draft: true`).
   Édition des pages statiques (Notre histoire, etc.) non couverte —
   rarement modifiées, pas prioritaire.
