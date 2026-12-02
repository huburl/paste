# huburl/paste, pastebin (`huburl.github.io/paste`)

**huburl/paste** permet de coller et partager du texte ou du code : un pastebin complet, avec
coloration syntaxique, protection par mot de passe, expiration et lecture unique en option.
C’est le quatrième outil de la famille **huburl**, à côté de
[`manage`](https://github.com/huburl/manage) et [`-`](https://github.com/huburl/-) (liens courts)
et de [`one`](https://github.com/huburl/one) (secrets à usage unique) — les quatre dépôts
partagent le même projet Firebase.

Site statique en JavaScript natif (pas de framework, pas de build) + Firebase (Auth et Firestore
uniquement).

Contrairement à `one`, le contenu n’est **pas chiffré de bout en bout** par défaut : un paste
« classique » (non protégé) est lisible par l’opérateur du projet Firebase, exactement comme sur
un pastebin public ordinaire. La protection par mot de passe (ci-dessous) limite l’accès, mais ne
constitue pas un chiffrement zero-knowledge — pour un secret qui doit rester confidentiel même
vis-à-vis du service, utilisez `one`.

## Fonctionnalités

- Création sans compte obligatoire.
- Titre, langage indicatif et coloration syntaxique (via [highlight.js](https://highlightjs.org/), chargé en CDN).
- **Protection par mot de passe** : le contenu est alors stocké sous un identifiant dérivé par
  SHA-256 de l’identifiant du paste et du mot de passe (même principe que les liens protégés de
  `manage`) — jamais en clair, et son empreinte n’est jamais exposée dans le document public.
- **Lecture unique** (détruit après la première ouverture), indépendamment du mot de passe.
- **Expiration** (jamais, 10 minutes à 30 jours).
- Connectez-vous (Google) pour retrouver vos pastes dans « Mes pastes » : pause/réactivation,
  modification (pastes non protégés uniquement), suppression, nombre de vues.

## Structure

```
paste/
├── index.html             # création/édition, lecture (?p=ID) et tableau de bord
├── manifest.webmanifest
├── sw.js                  # service worker : coquille statique en cache (installation PWA,
│                          # ouverture hors ligne) — ignore toute requête vers Firebase et CDN
├── firebase.json          # déploiement des règles et index Firestore uniquement
├── .firebaserc
├── firestore.rules        # règles du PROJET — valent pour les quatre dépôts huburl
├── firestore.indexes.json
├── css/
│   └── style.css          # ⟷ partagé avec one/
├── js/
│   ├── firebase-config.js # configuration + adresses des quatre dépôts    ⟷ partagé
│   ├── firebase.js  auth.js  utils.js                                    ⟷ partagés
│   ├── pastes.js          # accès Firestore (pastes/, pastes/{id}/secrets/)
│   └── app.js             # logique de l'application
└── icons/
```

**Fichiers partagés** entre `one` et `paste` (et, pour les trois premiers, avec `manage`/`-`) :
`js/firebase-config.js`, `js/firebase.js`, `js/auth.js`, `js/utils.js`, `css/style.css` et
`firestore.rules` doivent rester identiques dans tous les dépôts concernés. Après une
modification, recopiez-les.

## Mise en place

### 1. GitHub

Créez le dépôt **`paste`** dans l’organisation `huburl`, poussez ce dossier, puis *Settings →
Pages → Deploy from a branch → `main` / `(root)`*. Vérifiez que
`https://huburl.github.io/paste/` affiche la page de création.

### 2. Firebase (même projet `urlhub-f4ef0` que les autres dépôts huburl)

1. **Authentication → Sign-in method** : Google doit déjà être activé (fait pour `manage`).
2. **Authentication → Settings → Authorized domains** : `huburl.github.io` doit déjà y figurer.
3. **Firestore** : déployez les règles depuis ce dossier (ou n’importe quel autre dépôt huburl,
   le fichier `firestore.rules` est identique partout) :
   ```
   firebase deploy --only firestore:rules,firestore:indexes
   ```
   ⚠️ Si `manage` a déjà déployé ses propres règles, **remplacez son `firestore.rules`** par
   celui-ci (surensemble complet) avant de redéployer, sinon la collection `pastes` resterait
   fermée.
4. **Effacement automatique (recommandé)** : Firestore → *Time-to-live* → *Create policy* →
   collection **`pastes`**, champ **`purgeAt`**.

### 3. Adresses

Dans `js/firebase-config.js` (des quatre dépôts), vérifiez :

```js
pasteUrl: "https://huburl.github.io/paste",
```

## Modèle de données

- `pastes/{id}` (**public**) : `ownerId` (nul si créé anonymement), `title`, `content` (nul si
  `protected`), `protected`, `language`, `burnAfterRead`, `active`, `views`, `expiresAt`,
  `purgeAt`, `burnedAt`, `createdAt`, `updatedAt`.
- `pastes/{id}/secrets/{sha256(id+motDePasse)}` : `{ content }`, uniquement pour un paste
  protégé — introuvable sans le mot de passe.

## Lancer en local

```
npx serve .        # puis http://localhost:3000/
```

## Limites connues

- Le service worker met en cache les fichiers statiques (`css/`, `js/`, icônes) : après une
  modification de l’un d’eux, incrémentez `CACHE` dans `sw.js` (ex. `huburl-paste-v2`) pour que
  les appareils qui ont déjà installé l’application reçoivent la nouvelle version.
- Un paste protégé par mot de passe n’est pas modifiable depuis le tableau de bord (supprimez-le
  et recréez-le pour en changer le contenu ou le mot de passe) ; la suppression peut laisser une
  trace chiffrée orpheline dans `secrets/`, inaccessible sans le mot de passe.
- Compteur de vues incrémenté depuis le navigateur du visiteur : falsifiable par un script qui
  connaît l’identifiant (même limite que les compteurs de clics de `manage`).
- Un paste créé anonymement n’apparaît dans aucun tableau de bord.
- Dépendances CDN : SDK Firebase 10.12.2, highlight.js 11.9.0, Google Fonts.
