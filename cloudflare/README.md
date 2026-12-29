# Déployer Hime sur Cloudflare Workers depuis GitHub

La publication par Wrangler nécessite un compte Cloudflare. Seule la liaison automatique à GitHub demande en plus l’autorisation de lire le dépôt. Le studio et les fichiers publics utilisent Workers Static Assets. Seule la route `/api/import` passe en priorité par le Worker.

## Mettre à jour le studio

Le Worker de production s’appelle **hime-lyrics-studio**. Depuis la racine du dépôt, lance `python3 tools/build.py` puis `npx wrangler deploy` avec le compte propriétaire. Vérifie les quatre liens du README sur la nouvelle version. Les projets et les fichiers privés restent en dehors du déploiement.

## Automatiser les mises à jour

1. Dans **Workers & Pages**, ouvre le Worker existant, puis **Settings → Builds**. Relie le dépôt `himehitmann/karaoke`. Pour une première installation sur un autre compte, choisis **Connect to Git** à la création du Worker.
2. Choisis la branche de production `claude/great-ride-bo764p`, le nom `hime-lyrics-studio` et la racine du dépôt. Laisse la commande de build vide.
3. Utilise `npx wrangler deploy` comme commande de déploiement. Wrangler lance automatiquement `python3 tools/cloudflare.py`. Aucun secret applicatif, bucket ou service payant à configurer.
4. Ouvre l’adresse HTTPS du Worker et vérifie l’accueil, l’import et le mode hors ligne. Les projets enregistrés sur une autre adresse restent dans le stockage de cette adresse. Pour les transférer, exporte une copie `.hime` puis ouvre-la sur le nouveau site.

## Vérifier sans publier

Avec Python 3 et Node.js 22 ou 24, exécute `npx wrangler deploy --dry-run` à la racine du dépôt. Après une modification du studio, régénère d’abord la version avec `python3 tools/build.py`. La commande recrée le paquet dans `.wrangler/hime-public` à partir du manifeste vérifié. Garde le dossier généré `.wrangler` hors de Git. Les chemins `/`, `/index.html` et les paramètres `?v=` restent utilisables sans redirection.

L’[offre gratuite](https://developers.cloudflare.com/workers/platform/limits/) accepte 20 000 fichiers de 25 Mio maximum chacun. Les [requêtes statiques](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) sont gratuites et illimitées. Les appels au Worker partagent le quota du compte de 100 000 requêtes par jour et disposent de 10 ms de calcul par requête. La disponibilité d’une vidéo dépend aussi de sa source.

## Première publication indépendante

Pour conserver le dépôt et ses mises à jour automatiques, privilégie **Connect to Git** ci-dessus. L’[assistant de déploiement Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/himehitmann/karaoke) offre aussi une installation depuis un navigateur déjà connecté. Il crée sa propre copie du dépôt. Les changements apportés ensuite au dépôt d’origine ne sont pas repris automatiquement dans cette copie.

L’import direct des fichiers temporaires est actif sur l’adresse HTTPS en `.workers.dev` ainsi que sur l’ancienne adresse du studio GitHub Pages. Le serveur répond uniquement sur `/api/import` pour les fichiers signés du fournisseur vidéo autorisé. Il n’enregistre aucune vidéo. Pour conserver un ancien montage, télécharge une copie `.hime` depuis **Projet** sur l’ancienne adresse et ouvre-la sur la nouvelle. Ne supprime pas les données de l’ancienne adresse avant de vérifier la réouverture.
