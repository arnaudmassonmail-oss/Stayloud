# STAYPIT — Radar Metal

Application web (installable sur téléphone) pour suivre ses groupes de metal : actualités, concerts près de chez soi, albums et extraits, clips, radio métal, amis.

En ligne : https://staypit.com

## Organisation

- `public/index.html` : toute l'interface (une seule page), `public/sw.js` : mode hors ligne, `public/confidentialite.html` : politique de confidentialité.
- `src/server.js` : serveur Express (API, comptes, amis, partages, concerts signalés, administration).
- `src/d1.js` : base Cloudflare D1 (comptes et données des utilisateurs) ; `src/db.js` : copie locale SQLite.
- `src/providers/` : sources de données (MusicBrainz, Deezer, concerts : Concerts-Metal, Sueur de Metal, Songkick, Bandsintown ; radio : Radio Browser).
- `src/apicache.js` : cache partagé des réponses des services extérieurs ; `src/health.js` : surveillance des sources de concerts ; `src/ratelimit.js` : protection contre les essais de mots de passe.
- `public/rephoto/` : **Reprise**, application à part (sans lien avec STAYPIT) pour refaire une photo avec le même cadrage qu’une ancienne (avant / après), en ligne sur `/rephoto/`. `align.js` mesure l’écart de cadrage (testé dans `tests/rephoto.test.js`) ; les photos restent dans le téléphone.
- `public/fresque/` : **Fresque**, autre application à part (en ligne sur `/fresque/`) : une photo est déchirée au hasard en 2 à 12 morceaux, chacun dessine le sien dans un style imposé (crayon, fusain, Posca, feutres, aquarelle, pastels, stylo bille, gouache, bombe), puis on recolle le tout. `tear.js` calcule la déchirure à partir d’une graine (testé dans `tests/fresque.test.js`), `brushes.js` contient les outils de dessin. `autodraw.js` est « l’IA » qui peut dessiner un morceau à la place d’un joueur (hachures ou touches de couleur calculées à partir de la photo, avec ces mêmes outils). On joue sur un seul téléphone qu’on se passe (tout reste dans le téléphone) ou chacun sur le sien avec un code : `src/fresque.js` garde alors la photo et les dessins dans R2 (dossier `fresque/`, à purger après 30 jours par une règle de cycle de vie du bucket) ou, sans R2, en mémoire.
- `public/orbite/` : **Orbite**, jeu d'arcade à part (en ligne sur `/orbite/`) : un satellite tourne autour d'une planète sur deux orbites ; on touche l'écran pour changer d'orbite, ramasser les éclats et éviter les rochers, de plus en plus vite. `game.js` contient toute la logique (testée dans `tests/orbite.test.js`, avec un joueur automatique qui vérifie que les parties sont toujours franchissables) ; le meilleur score reste dans le téléphone.
- `public/bitume/` : **Bitume**, jeu de course à part (en ligne sur `/bitume/`), vu de dessus : la voiture accélère seule sur une route qui serpente, on glisse le doigt pour doubler la circulation, ramasser les pièces et attraper le nitro (qui écarte les voitures). `game.js` contient toute la logique (testée dans `tests/bitume.test.js`, avec un pilote automatique qui vérifie qu'on peut toujours passer) ; le meilleur score reste dans le téléphone.
- `public/pulsar/` : **Pulsar**, jeu de tir à part (en ligne sur `/pulsar/`), avec deux thèmes au choix, de quatre décors chacun qui changent à chaque niveau : l'espace (vaisseau contre monstres ; nébuleuse de feu, planète bleue, piliers violets, trou noir, peints par le programme dans `space.js`) ou le ciel (avion de chasse contre avions et hélicoptères ; mer, campagne, jungle, désert, avec un porte-avions ou une base à détruire en fin de niveau, dessinés dans `sky.js`). On pilote en glissant le doigt, il tire tout seul ; les ennemis arrivent en masse et tirent aussi, chaque coup reçu vide la barre d'énergie, qui ne revient jamais. Un bouton bascule entre un tir concentré, droit devant et plus puissant à chaque niveau, et un tir en éventail, vers les côtés et plus rapide à chaque niveau ; les deux grossissent et changent de couleur à chaque niveau, et détruisent aussi les tirs ennemis (2 touches par tir ennemi). Dans l'espace, des blindés coriaces (5 coups de tir concentré) tirent des obus violets. Parfois, une orbe bleue arrive parmi les tirs ennemis : l'attraper entoure le vaisseau d'une bulle protectrice qui rétrécit avant de disparaître. Un ennemi manqué explose en bas de l'écran et ses débris font perdre de l'énergie. Dans le ciel, des unités au sol tirent des obus vers l'avion : bateaux sur la mer, chars dans le désert, bases dans la campagne et la jungle. Des bombes tombent du dessus vers le vaisseau : une zone rouge marque l'impact, et il faut en sortir avant qu'elle explose. Chaque niveau finit par un gros monstre ; le battre fait passer au niveau suivant : nos deux tirs se renforcent, les ennemis deviennent plus nombreux et tirent plus souvent. `game.js` contient toute la logique (testée dans `tests/pulsar.test.js`, avec un pilote automatique) ; le meilleur score reste dans le téléphone.
- `public/gribouilles/` : **Gribouilles**, jeu d'arcade à part (en ligne sur `/gribouilles/`) dont les personnages sont de vrais dessins d'enfants (images détourées `hero.png`, `vert.png`, `monstre-vert.png`…) : une troupe de héros repousse une horde à gauche, gagne des héros en passant dans les panneaux à droite, puis affronte un monstre par niveau (feu, tornades, éclairs, pieds géants). `game.js` contient toute la logique (testée dans `tests/gribouilles.test.js`), `art.js` le dessin, `sound.js` les sons ; le record reste dans le téléphone.
- `public/viki/` : **Viki**, jeu à part (en ligne sur `/viki/`) : Viki, braque allemand marron, court toute seule de plus en plus vite et croque le plus de poules possible. On touche pour sauter (deux fois pour monter plus haut), on glisse vers le bas pour se baisser ; il faut éviter les barbelés, la clôture électrique et les voisins à pantoufles, à batte ou à taser. `game.js` contient toute la logique (testée dans `tests/viki.test.js`, avec un joueur automatique qui vérifie que le parcours est toujours franchissable), `art.js` tous les dessins (SVG fabriqués par le programme) ; le meilleur score reste dans le téléphone. Police du titre : Titan One (licence libre OFL).
- `docs/notes/` : notes de chaque version.

## Lancer en local

```
npm install
npm start          # http://localhost:8787
```

Variables utiles (sur Render) : `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_D1_DATABASE_ID`, `CLOUDFLARE_API_TOKEN` (base D1), `RESEND_API_KEY` (e-mails), `TICKETMASTER_API_KEY` (🎫 Billets : concerts en vente sur Ticketmaster, clé gratuite sur developer.ticketmaster.com), `SETLISTFM_API_KEY` (setlists des concerts passés, clé gratuite sur setlist.fm/settings/api), `YOUTUBE_API_KEY` (clips lus dans l’app, clé gratuite « YouTube Data API v3 » sur console.cloud.google.com), `APP_PUBLIC_URL`, `ADMIN_USERS` (administrateurs), `ALERT_EMAIL` (adresse des alertes du contrôle quotidien, par défaut contact@staypit.com), `MONITOR_CRON` (heure du contrôle, par défaut « 17 7 * * * », heure de Paris), `SCRAPERAPI_KEY` (relais gratuit pour lire les agendas qui bloquent le serveur, compte sur scraperapi.com ; `SCRAPERAPI_PREMIUM=1` pour son mode renforcé), `JINA_API_KEY` (autre relais, payant en tokens, utilisé si `SCRAPERAPI_KEY` est vide), `PHOTO_WIDE_SEARCH=1` (recherche de photos sur le web, désactivée par défaut).

## Tests

```
npm test
```

Les tests n'utilisent pas Internet : la base D1 est simulée et les services extérieurs sont remplacés par de fausses réponses. Ils se lancent automatiquement sur GitHub à chaque pull request (`.github/workflows/tests.yml`).
