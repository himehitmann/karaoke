# Importer ou télécharger une vidéo avec un lien

Dans l’éditeur, ouvre **Médiathèque → Vidéos → Lien vidéo**. Tu peux aussi coller un lien YouTube, TikTok, MP4, MOV ou WebM directement avec Ctrl+V ou ⌘V en dehors d’un champ de texte.

- **Importer** ouvre la vidéo avec son audio dans l’éditeur. Si le projet contient déjà des médias, Hime le garde et ouvre la vidéo dans un nouveau projet.
- **Télécharger** enregistre le fichier fourni par la plateforme, sans réencodage de l’image ou du son. Si les pistes sont séparées, FFmpeg les assemble.
- **Annuler** interrompt le transfert. Aucun téléchargement ne démarre au simple collage du lien.

Le site web lit directement les fichiers vidéo HTTPS quand leur hébergeur accepte la lecture par le navigateur (CORS). Une page web, un lien privé ou une adresse qui redirige ne sont pas des liens directs. Si l’hôte refuse la lecture, importe le fichier depuis ton appareil.

Pour **YouTube et TikTok**, la récupération se fait depuis ton ordinateur. Après l’installation ci-dessous, garde le serveur allumé. Depuis le site web, **Ouvrir dans Hime local** prépare le lien dans le studio local, où tu peux choisir **Importer** ou **Télécharger**. Pour aller plus vite, utilise directement [Hime local](http://127.0.0.1:48192/). Le site web et Hime local ont des historiques de projets distincts. Utilise **Projet → Télécharger une copie .hime** pour passer de l’un à l’autre.

## Installer Hime local sur ordinateur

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

## Qualité et limites

Hime demande la meilleure qualité que la plateforme met à disposition, y compris la 4K lorsqu’elle est proposée. La plateforme peut déjà avoir réduit la qualité. Si le navigateur ne prend pas en charge le codec vidéo reçu, **Importer** peut générer une copie de travail H.264. Cette conversion peut prendre plusieurs minutes et réencode l’image. **Télécharger** conserve les flux d’origine. Un nouvel export après modification utilise les réglages de qualité et de taille de l’éditeur.

Utilise uniquement tes vidéos ou des vidéos publiques dont tu as le droit de télécharger et de modifier le contenu. Aucun accès aux cookies de ton navigateur, aux vidéos privées ou protégées, ni aux directs en cours. Les plateformes peuvent refuser la requête même pour une page publique. Si une vidéo disponible cesse de fonctionner, mets yt-dlp à jour avec la deuxième commande, puis redémarre le serveur.

La limite est de **1 Gio** par fichier. Prévois de la place pour les fichiers temporaires et la sauvegarde du projet. Les liens YouTube et TikTok sont traités un par un, même s’ils contiennent une référence à une playlist. Hime contacte la plateforme à partir de ton ordinateur et supprime ses fichiers temporaires après la réponse.
