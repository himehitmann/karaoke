# Service de liens vidéo

Lorsqu’un service personnel est connecté, les transferts des pages publiques TikTok, YouTube, Bilibili et RedNote passent par **POST /api/video**. Le corps est une URL publique HTTPS en texte brut. Cet hébergement est séparé du site statique. Seul le contenu de ce dossier est nécessaire à la fonction. Ne pas déployer la médiathèque ou les modèles du studio.

- **Accès**. L’origine attendue est celle du studio GitHub Pages. L’en-tête Authorization doit contenir un jeton Bearer propre à cette fonction, créé avec 32 octets aléatoires encodés en base64url sans remplissage. Seule l’empreinte SHA-256 hexadécimale de ce jeton est nécessaire dans la variable de production HIME_ACCESS_SHA256. En son absence la fonction refuse tout accès. Pour révoquer les liens, remplacer cette empreinte et redéployer. Garder les liens personnels et les jetons hors du dépôt et des journaux.
- **Flux**. Le service sélectionne une vidéo publique et accepte seulement les noms d’hôtes et chemins vidéo prévus pour la plateforme. Les cookies anonymes de la réponse TikTok sont limités à cette lecture. Aucun en-tête de session n’est recopié vers le navigateur. Les adresses de flux signées ne sont jamais transmises au client. Les réponses indiquent no-store.
- **Pistes séparées**. X-Hime-Split indique la taille exacte de la première piste en octets. Le navigateur sépare alors les pistes et construit localement les index MP4. X-Hime-Alternative signale un flux de repli déjà assemblé. X-Hime-Fallback indique que le serveur ne peut transmettre que cette version. Le studio ne la présente jamais comme l’original.
- **Tests**. Depuis la racine du dépôt, utiliser Node.js 24 et lancer `node --test relay/tests/*.test.mjs tools/video-join64.test.cjs`. Les contrôles d’intégrité des flux utilisent FFmpeg et ffprobe. Pour la vérification des boutons, utiliser Playwright et lancer `CHROMIUM=/usr/bin/chromium node tools/liens57.cjs`. Lancer aussi `CHROMIUM=/usr/bin/chromium node tools/multilink65.cjs` pour contrôler un fichier 4K avec audio, les cinq formats de liens et la réouverture hors ligne. Les tests de réseau utilisent des réponses simulées.

Sans service connecté, le studio récupère les vidéos TikTok publiques via TikWM et les serveurs média TikTok. Ce parcours se trouve dans `video-link.js`. Le vérifier avec `CHROMIUM=/usr/bin/chromium node tools/public67.cjs` pour les succès, les refus et les reprises, et `CHROMIUM=/usr/bin/chromium node tools/library66.cjs` pour les sauvegardes. Ces deux tests simulent les requêtes distantes.

X utilise le module commun `twitter.mjs`, intégré au navigateur par `python3 tools/build.py`. Le service de Hime peut également lire les métadonnées publiques de FxTwitter et le MP4 de X si la requête directe du navigateur échoue pour une raison réseau.


## Hébergement personnel

Le service est configuré pour Paris. Les plateformes peuvent limiter la disponibilité des vidéos selon le réseau d’hébergement. Le studio ne tente aucune connexion à un compte vidéo.

Depuis le dossier `relay`, déployer le dossier `api`, le dossier `public`, les modules `.mjs`, `package.json` et `vercel.json` sur Vercel. Installer `HIME_ACCESS_SHA256` dans les variables de production. Laisser actives les variables système de Vercel pour reconnaître le domaine de production. Ne pas activer de mise à niveau payante. Les quotas de transfert et la durée maximale des fonctions peuvent interrompre les gros transferts avant 1 Gio.

Le navigateur vérifie la configuration avant d’envoyer un lien. La constante `installation` dans `video-link.js` correspond au SHA-256 des 32 octets de l’empreinte d’accès, en hexadécimal. Un changement de clé implique de la mettre à jour et de reconstruire le studio. La clé et la première empreinte doivent rester privées.

Le lien personnel utilise le fragment `#acces-video=CLE&service-video=HOTE.EXPIRATION.PREUVE`. Le serveur génère le paramètre de service dans `api/connect.mjs`, sans inclure la clé. La preuve HMAC-SHA256 authentifie le nom d’hôte et l’expiration. Une adresse de production utilise zéro pour l’expiration. Après un changement de domaine, **Connecter à Hime** sur la page du service enregistre l’adresse vérifiée sans divulguer la clé. Un ancien lien d’essai est accepté uniquement pour valider la clé locale. Le navigateur ne contacte plus les domaines de test, quelle que soit la date de son appareil.

## Sauvegardes privées

Le fragment privé `#acces-video=CLE&service-video=library` active la bibliothèque sans configurer de serveur. Une adresse de production valide reste prioritaire. L’index authentifié et chiffré du studio ne contient que les références de la bibliothèque, la taille et les empreintes des fichiers. Les médias et la clé restent hors du dépôt public.

Pour mettre à jour l’index, exécuter `node tools/source-index.cjs PROPRIETAIRE/DEPOT DOSSIER_PRIVE [TAG_BROUILLON] < FICHIER_CLE` à la racine du studio. Le dossier privé correspond à la branche `hime-sources`. Les fichiers se nomment `TikTok-ID.mp4` et, pour la sauvegarde facultative contenant un seul média, `TikTok-ID.hime`. Le script distingue un projet qui embarque le MP4 exact d’une copie de travail convertie. Lancer ensuite `python3 tools/build.py` et vérifier les liens de version.
