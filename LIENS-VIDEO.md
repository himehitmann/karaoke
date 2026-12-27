# Importer ou télécharger une vidéo avec un lien

Colle le lien dans le champ de l’accueil. Dans l’éditeur, ouvre **Médiathèque → Vidéos → Lien vidéo**. Tu peux aussi coller un lien YouTube, TikTok, MP4, MOV ou WebM directement avec Ctrl+V ou ⌘V en dehors d’un champ de texte.

- **Importer** ouvre la vidéo avec son audio dans l’éditeur. Si le projet contient déjà des médias, Hime le garde et ouvre la vidéo dans un nouveau projet.
- **Télécharger** enregistre le fichier fourni par la plateforme, sans réencodage de l’image ou du son. La version locale peut aussi assembler des pistes séparées.
- **Annuler** interrompt le transfert. Aucun téléchargement ne démarre au simple collage du lien.

Le site web lit directement les fichiers vidéo HTTPS quand leur hébergeur accepte la lecture par le navigateur (CORS). Une page web, un lien privé ou une adresse qui redirige ne sont pas des liens directs. Si l’hôte refuse la lecture, importe le fichier depuis ton appareil.

## TikTok et YouTube dans le navigateur

Le [studio privé](https://hime-liens-video.saslor-2204.chatgpt.site/?v=02f757aeec21) est réservé au propriétaire du site. Connecte-toi au même compte ChatGPT si nécessaire. Colle le lien et clique sur **Importer** ou **Télécharger**. Le site GitHub Pages ouvre ce studio dans un nouvel onglet. Si ton navigateur sépare les onglets, le lien est prérempli et tu peux relancer l’action. Les historiques sont séparés par site. Une copie **.hime** permet de passer de l’un à l’autre.

Le service lit uniquement une page vidéo publique et ses fichiers disponibles. Il supprime les paramètres de partage et utilise sa propre session anonyme pour lire les médias de la page. Il ne récupère aucun compte TikTok ou YouTube et ne conserve pas les vidéos. Si la plateforme bloque le service, exige une connexion ou ne propose aucun fichier directement exploitable, récupère ta vidéo depuis ton compte sur la plateforme, puis dépose le fichier dans Hime.

Sur YouTube, seuls les fichiers publics avec son et image réunis et une adresse directe sont pris en charge. De nombreuses vidéos ne proposent aucun fichier de ce type. La 4K n’est pas garantie.

Si le navigateur ne peut pas afficher la première image, **Importer** essaie de convertir le fichier en H.264 sur l’appareil, jusqu’à 256 Mio. Le convertisseur FFmpeg est téléchargé depuis jsDelivr et vérifié avant utilisation (environ 31 Mo). Cette étape peut prendre une minute ou davantage. Seules la première piste vidéo et la première piste audio sont conservées dans la copie de travail. **Télécharger** garde le fichier original.

## Option locale sur ordinateur

Cette méthode reste disponible pour héberger soi-même le traitement.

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
