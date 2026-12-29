# Importer ou télécharger une vidéo avec un lien

Colle le lien dans le champ de l’accueil. Dans l’éditeur, ouvre **Médiathèque → Vidéos → Lien vidéo**. Tu peux aussi coller un lien TikTok, YouTube, Bilibili, X (Twitter), RedNote, MP4, MOV ou WebM directement avec Ctrl+V ou ⌘V en dehors d’un champ de texte.

- **Importer** affiche l’éditeur dès le lancement depuis l’accueil. Les fichiers lisibles s’ouvrent avec leur son. Hime ne déclenche aucun téléchargement avec ce bouton. Si tu as déjà des médias dans le montage, Hime préserve ce projet et ouvre la vidéo dans un autre.
- **Télécharger** enregistre le fichier reçu. Hime ne réencode ni l’image ni le son pendant cette opération.
- **Annuler et revenir** interrompt la réception et revient au champ de saisie vide. Tu peux aussi appuyer sur Échap pendant l’import ou utiliser le bouton précédent du navigateur. Après une erreur, modifie le lien sur place ou choisis **Retour à l’accueil**. Un traitement externe déjà lancé peut se terminer. Coller un lien seul ne déclenche aucun transfert.

Le site web lit directement les fichiers vidéo HTTPS quand leur hébergeur accepte la lecture par le navigateur (CORS). Une page web, un lien privé ou une adresse qui redirige ne sont pas des liens directs. Si l’hôte refuse la lecture, importe le fichier depuis ton appareil.

## Liens de partage

Tu peux coller le texte d’un partage contenant un seul lien. La reconnaissance du lien ne garantit pas que la plateforme donnera accès au fichier.

| Plateforme | Formats reconnus | Accès |
| --- | --- | --- |
| TikTok | Vidéo du profil, liens courts vm, vt et /t/ | Navigateur via TikWM sans compte, ou service Hime déjà connecté |
| YouTube | Vidéo, Short, youtu.be et rediffusion | SaveVideoKit sans compte ou service personnel déjà connecté |
| Bilibili | BV, av et b23.tv, avec le numéro de partie p | SaveVideoKit sans compte ou service personnel déjà connecté |
| RedNote | Xiaohongshu, RedNote et xhslink | SaveVideoKit sans compte ou service personnel déjà connecté |
| X ou Twitter | Publication, version mobile et numéro de vidéo dans /video/2 par exemple | Navigateur, puis service Hime en cas de problème réseau |

### TikTok sans compte

Avec un lien public que tu es autorisé à télécharger, utilise directement **Importer** ou **Télécharger**. Sans service personnel connecté, le navigateur envoie uniquement le lien nettoyé à [TikWM](https://www.tikwm.com/) pour trouver le flux HD. Aucun cookie, projet, fichier local ou code d’accès du studio ne lui est transmis. Comme tout service en ligne, TikWM peut voir ton adresse IP et le lien demandé. Hime lit ensuite le fichier directement sur un serveur vidéo de TikTok.

Hime vérifie le numéro pour les liens complets, le domaine du fichier, la taille annoncée et la présence d’une piste vidéo MP4. Si un serveur est indisponible, Hime essaie de récupérer la même version. S’il ne reste qu’une version différente, tu peux choisir de la télécharger. Quand le navigateur ne peut pas lire le fichier depuis le studio, **Ouvrir le MP4 sur TikTok** permet d’essayer le lecteur du navigateur sans connexion à GitHub. Si le lecteur s’ouvre, enregistre la vidéo puis dépose-la sur l’accueil.

L’accès dépend de TikWM, de TikTok et du réseau. La définition maximale est celle fournie par la plateforme pour cette vidéo. Le téléchargement conserve les octets reçus. Si le navigateur ne sait pas monter du HEVC, Hime prépare une copie H.264 pour l’éditeur. Un nouvel export du montage implique un réencodage.

### Autres plateformes

Pour X, le navigateur envoie uniquement le numéro de la publication publique à [FxTwitter](https://docs.fxembed.com/), puis lit le MP4 sur le serveur vidéo de X. Aucun cookie de connexion ni accès personnel à Hime n’est transmis à ces deux sites. La disponibilité dépend des deux services. Pour RedNote, Hime garde les paramètres de partage nécessaires à la lecture de la page. Pour Bilibili, une partie différente est traitée comme une vidéo différente.

## YouTube, Bilibili et RedNote sur le site

Pour une vidéo publique que tu as le droit de télécharger, colle le lien et clique sur **Importer** ou **Télécharger**. Hime vérifie d’abord les vidéos déjà présentes dans tes projets. Sur le site, ces boutons fonctionnent sans installation et sans activation depuis GitHub.

Sur le déploiement **Cloudflare Workers**, une adresse temporaire de fichier protégé par une signature peut être transmise au relais du studio. Il vérifie la provenance et le fichier attendu puis transmet le contenu sans stockage permanent ni réencodage. La vidéo reste enregistrée dans le projet de ton navigateur. Ce relais reçoit uniquement le nom et l’adresse temporaire du fichier. Les réglages, les projets et les autres médias restent sur ton appareil.

Si l’hébergeur bloque la lecture directe et que le relais est absent ou indisponible, tu peux choisir **Télécharger**, puis **Importer la vidéo téléchargée** une fois le transfert terminé. Le navigateur exige cette sélection avant de laisser le site lire un fichier de ton appareil. Sur la version statique GitHub Pages, cette limite concerne notamment certains liens YouTube.

En l’absence de service personnel, ce clic transmet l’adresse de la vidéo à [SaveVideoKit](https://www.savevideokit.com/terms/). Le service voit ton adresse IP et l’adresse du média, y compris les paramètres de partage nécessaires à RedNote. Hime ne transmet ni identifiant GitHub, ni cookie de connexion, ni projet. Le traitement peut avoir lieu aux États-Unis. Les fichiers préparés sont temporaires, avec suppression prévue après environ 30 minutes selon le service. N’utilise que des liens publics autorisés. Pour éviter ce traitement externe, dépose le fichier vidéo sur l’accueil.

Hime demande la meilleure qualité disponible avec le son. La définition dépend de la source et du service. Le fichier reçu peut différer de l’original mis en ligne. L’assemblage peut prendre plusieurs minutes. La barre suit la piste en cours, puis la réception du fichier. Elle peut repartir de zéro quand le service passe de la vidéo au son. Le compteur indique le temps écoulé depuis ta dernière demande.

Pendant la préparation, tu peux commencer à régler le projet. Si tu ouvres un autre montage ou ajoutes tes médias, le suivi passe dans **Médiathèque → Vidéos**. Quand la vidéo est prête, Hime te laisse décider quand l’ouvrir.

Si tu recharges la page, annules le suivi ou perds la connexion, recolle le même lien puis relance l’action. Chaque onglet garde jusqu’à six références temporaires pendant 30 minutes. Elles contiennent une empreinte de l’adresse, le numéro de tâche et son échéance. Après un clic sur le même lien, les onglets ouverts du même studio peuvent se communiquer la référence sans échanger l’adresse signée. Fermer les onglets peut effacer ces références.

En cas de quota horaire atteint, attends son renouvellement. Ce service tiers peut changer ou devenir indisponible.

### Si tu as déjà un service personnel

Une adresse permanente vérifiée reste prioritaire pour ces trois plateformes. Une ancienne adresse d’essai donne uniquement accès à la bibliothèque privée et laisse la voie sans compte disponible.

1. Colle un lien vers une seule vidéo publique. Les liens de partage TikTok et les Shorts YouTube sont acceptés.
2. Choisis **Importer** ou **Télécharger**. Le studio traite la demande dans le même onglet et indique les dimensions reçues lorsqu’elles sont connues.
3. Après l’import, ouvre **Signature** pour signer la vidéo, **Paroles** pour ajouter ton texte, **Cadrage** pour corriger l’image ou **Montage** pour préparer les coupes. Utilise ensuite **Exporter la vidéo** et les commandes de partage.

Le service de Hime reçoit le lien débarrassé des paramètres de suivi et des listes de lecture. Il contacte la plateforme sans tes cookies de connexion. Il ne reçoit ni ton projet, ni tes autres fichiers. Il transmet les données en continu sans archiver les vidéos. Si tu enchaînes les deux actions sur le même lien, l’onglet peut réutiliser le fichier d’origine pendant deux minutes, jusqu’à 256 Mio. Les fichiers vidéo directs et le montage local continuent à fonctionner indépendamment de ce service, dans les limites du navigateur.

### Si le service est indisponible

Quand une vidéo figure dans ta bibliothèque GitHub privée, Hime peut proposer le MP4 original ou le projet prêt à monter. Connecte-toi au compte GitHub qui possède le dépôt. Choisis le bouton de sauvegarde du MP4 ou du projet si tu souhaites le récupérer depuis GitHub. Dépose le fichier **.hime** sur l’accueil ou clique sur **Ouvrir le fichier .hime**. Ton navigateur garde tes identifiants GitHub et exige que tu choisisses toi-même le fichier téléchargé.

Une fois le projet ouvert, Hime compare son média aux empreintes de ta bibliothèque. La prochaine fois que tu colles ce lien, le studio peut récupérer le média correspondant sur cet appareil, même hors connexion. Un fichier renommé garde son empreinte. Un montage recompressé ne remplace jamais l’original.

Tu peux aussi déposer ton propre fichier ou utiliser un lien direct vers un MP4, MOV ou WebM accessible au navigateur.

### Reprendre un lien déjà importé

Hime cherche la vidéo dans les projets de ce navigateur avant de contacter la plateforme. Si tu colles le même lien après une fermeture ou une coupure de connexion, **Importer** ouvre la vidéo du projet enregistré. Les liens mobiles et les paramètres de partage d’un TikTok identifié par son numéro donnent accès à la même vidéo. Cette recherche fonctionne même lorsque l’hébergement du service est indisponible.

**Télécharger** utilise l’original lorsqu’il est disponible. Si une conversion a été nécessaire pour le montage, Hime essaie aussi de conserver l’original dans le projet local jusqu’à 128 Mio, dans la limite de l’espace disponible. Une copie convertie ou fournie à la main ne remplace jamais l’original lors d’un téléchargement.

Si tu as déjà le fichier sur ton appareil et que la plateforme ne répond pas, clique sur **Associer mon fichier à ce lien**. Choisis la vidéo correspondant au lien. Elle s’ouvre dans le studio et tu peux ensuite la retrouver avec **Importer**.

Ces associations restent privées dans le navigateur. Les sauvegardes `.hime` contiennent les médias du montage. Elles excluent les associations de liens, l’accès au service et les éventuels originaux supplémentaires. La suppression d’un projet efface ses associations et ses copies locales.

### Qualité et disponibilité

**Qualité**. Hime privilégie la meilleure définition disponible sur la page publique parmi les flux compatibles, dans la limite de 1 Gio. Si YouTube ou Bilibili fournit l’image et le son séparément en MP4, Hime peut réunir la vidéo et l’audio AAC sur l’appareil sans les réencoder. Si la meilleure piste sélectionnée est illisible ou inaccessible, **Importer** peut ouvrir une version de repli et l’indique à l’écran. **Télécharger** te laisse choisir avant de passer à cette version. Un fichier MP4 tronqué ou sans piste vidéo est refusé. La plateforme a pu compresser la vidéo avant sa publication. Un export après montage réencode l’image.

**Limites**. Une vidéo visible dans ton compte peut exiger une connexion, même lorsqu’elle est publique. Les directs, contenus privés ou protégés et les flux sans adresse directement accessible ne sont pas pris en charge. YouTube et RedNote peuvent demander une connexion et Bilibili une vérification humaine. Le service ne peut pas les effectuer à ta place. En cas de refus, tu peux associer un fichier local ou coller son URL HTTPS directe. Si tu utilises le mode hors connexion, réactive d’abord les services en ligne pour cet onglet.

Si le navigateur ne peut pas afficher la première image, **Importer** essaie de convertir le fichier en H.264 sur l’appareil, jusqu’à 256 Mio. Le convertisseur FFmpeg est téléchargé depuis jsDelivr et vérifié avant utilisation (environ 31 Mo). Lorsque le navigateur le permet, il garde une copie vérifiée du convertisseur pour les prochaines fois. Cette étape peut prendre une minute ou davantage. Seules la première piste vidéo et la première piste audio sont conservées dans la copie de travail. **Télécharger** garde le fichier original.

## Option locale sur ordinateur

Cette méthode facultative concerne le traitement local des liens YouTube et TikTok. Utilise le studio web pour Bilibili et RedNote.

1. [Télécharge le dossier du studio](https://github.com/himehitmann/karaoke/archive/HEAD.zip), décompresse-le et ouvre un terminal dans le dossier contenant le fichier README.md.
2. Installe [Python 3.11 ou plus récent](https://www.python.org/downloads/), [FFmpeg avec ffprobe](https://ffmpeg.org/download.html) et [Deno](https://deno.com/). Vérifie que le terminal reconnaît les commandes `ffmpeg -version`, `ffprobe -version` et `deno --version`. La commande d’installation suivante inclut les composants JavaScript recommandés par [yt-dlp pour YouTube](https://github.com/yt-dlp/yt-dlp#dependencies).
3. **Sous Windows**, double-clique sur **Lancer-Hime-Video.cmd**. Le premier lancement te propose d’installer yt-dlp dans le dossier du studio. Le navigateur s’ouvre ensuite sur Hime local. Pour installer manuellement ou utiliser un autre système, suis les étapes ci-dessous.

### Windows

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -U "yt-dlp[default]"
.\.venv\Scripts\python.exe tools\vocal_server.py
```

### macOS et Linux

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -U 'yt-dlp[default]'
.venv/bin/python tools/vocal_server.py
```

Pour les sessions suivantes, réutilise le lanceur Windows ou la dernière commande. Le serveur commun au studio vocal et à la vidéo écoute sur ton ordinateur. Aucune voix ni modèle vocal n’est nécessaire. Arrête-le avec Ctrl+C. Si le port est occupé, ajoute `--port 48193` à la commande du serveur et ouvre l’adresse affichée dans le terminal. Le raccourci du studio web utilise le port standard 48192.

## Qualité et limites de la version locale

Hime demande la meilleure qualité que la plateforme met à disposition, y compris la 4K lorsqu’elle est proposée. La plateforme peut déjà avoir réduit la qualité. Si le navigateur ne prend pas en charge le codec vidéo reçu, **Importer** peut générer une copie de travail H.264. Cette conversion peut prendre plusieurs minutes et réencode l’image. **Télécharger** conserve les flux d’origine. Un nouvel export après modification utilise les réglages de qualité et de taille de l’éditeur.

Utilise uniquement tes vidéos ou des vidéos publiques dont tu as le droit de télécharger et de modifier le contenu. Aucun accès aux cookies de ton navigateur, aux vidéos privées ou protégées, ni aux directs en cours. Les plateformes peuvent refuser la requête même pour une page publique. Si une vidéo disponible cesse de fonctionner, mets yt-dlp à jour avec la deuxième commande, puis redémarre le serveur.

La limite est de **1 Gio** par fichier. Prévois de la place pour les fichiers temporaires et la sauvegarde du projet. Les liens YouTube et TikTok sont traités un par un, même s’ils contiennent une référence à une playlist. Hime contacte la plateforme à partir de ton ordinateur et supprime ses fichiers temporaires après la réponse.
