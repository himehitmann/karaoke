# Hime · Lyrics Studio

[Ouvrir mon studio](https://himehitmann.github.io/karaoke/) · [Essayer avec deux morceaux de démonstration](https://himehitmann.github.io/karaoke/?essai=1)

## Mon premier montage

1. Dépose tes sons et, si tu en as, les fichiers de paroles portant le même nom. Réorganise les morceaux par glisser-déposer ou avec les flèches. Pour utiliser le son d’un MP4, dépose-le dans **Sons**.
2. Sélectionne le morceau, puis dépose plusieurs vidéos sur l’aperçu ou dans **Clips et rythme**. Les vidéos sont muettes et se succèdent dans l’ordre choisi. Les pistes audio de la playlist restent la bande-son.
3. Clique sur **Montage express** pour passer toute la playlist en 9:16, avec des sous-titres et un zoom de 4 % sur les impacts. Ajuste ensuite la cadence par morceau, les repères de cadrage, la position du texte et le disque. Les guides n’apparaissent pas dans la vidéo. **Annuler le style express** restaure les réglages précédents pendant la session.
4. Dans **Paroles**, vérifie le titre et l’artiste. Colle un texte ou importe un fichier LRC, SRT ou VTT. Les rythmes, les mots et les temps détectés restent des estimations. Corrige les repères à l’écoute, en particulier sur les reprises, les duos et les versions modifiées.
5. Ouvre **Description** pour copier les titres dans l’ordre réel avec leurs heures de départ, fondus inclus. Tu peux aussi exporter la liste en texte ou les sous-titres au format SRT. Pour les chapitres, [YouTube](https://support.google.com/youtube/answer/9884579?hl=fr) demande au moins trois chapitres de dix secondes minimum à partir de 00:00.
6. Écoute le résultat, sauvegarde le projet avec ses médias dans **Projet** et ouvre **Exporter**. Choisis la définition et le format pris en charge par ton navigateur. Chrome ou Edge récent sur ordinateur est conseillé. Pour une première vérification, commence par une vidéo courte en 720p.

## Personnaliser le résultat

Dans **Style & mouvement**, choisis l’un des dix modèles, par exemple **Vinyle aérien**, **Platine**, **Carnet de paroles** ou **Film sous-titré**. Ajuste les couleurs, la finition du disque et les particules. Dans **Clips et rythme**, le disque peut tourner, rester immobile ou disparaître. Choisis une coupe tous les 2, 4 ou 8 temps ou sur les impacts forts. Le montage suit le rythme et l’ordre de tes plans. Il ne fait pas d’analyse du sens des images.

Dans **Miniature**, prépare une image PNG. L’export vidéo peut aller jusqu’en 4K selon les capacités de ton appareil et de son encodeur.

## Voix, paroles et confidentialité

Le mixage et le rendu sont locaux. Les modèles de traitement téléchargés par le navigateur peuvent être volumineux. Utilise des enregistrements et des voix que tu es autorisé à employer.

- La recherche de paroles sur LRCLIB utilise les informations du morceau. Tu peux désactiver la recherche automatique à l’import dans **Paroles**.
- Pour un titre inconnu, la commande **Envoyer l’extrait à AudD** transmet jusqu’à 12 secondes de son et la clé personnelle saisie pour cet appel. Un crédit peut être consommé. La détection par nom de fichier ou métadonnées ne nécessite pas de clé.
- Dans **Remplacer la voix**, découpe une référence claire avec une seule personne, sans musique. Écoute un passage avant d’appliquer la conversion. OpenVoice fonctionne localement avec les modèles. Le mode Seed-VC envoie la voix isolée et la référence à Hugging Face. Le jeton facultatif est effacé du champ à la fermeture de l’atelier. L’option de repli local peut être décochée.
- La conversion conserve la mélodie autant que possible. Le timbre obtenu dépend des enregistrements et du modèle. La séparation peut laisser des traces du chant initial. Une copie exacte et un son sans artefact ne sont pas garantis.

## Hors connexion et tests

Ouvre **Projet** puis **Utiliser hors connexion**. Télécharge et extrais `Hime-hors-ligne.zip`, puis ouvre `Lancer-Hime.cmd` sous Windows ou `Lancer-Hime.command` sous macOS. La page tout-en-un contient l’interface et les workers. Les modèles volumineux restent dans les dossiers du kit.

Depuis la racine du dépôt, lance `node --test tools/studio.test.cjs` avec Node récent. Pour activer les tests de rendu, installe `@napi-rs/canvas` et rends FFmpeg et ffprobe disponibles. Les tests utilisent des signaux synthétiques et des réponses de services simulées. Les MP4 de test utilisent FFmpeg. Vérifie aussi l’encodeur du navigateur et les modèles sur tes sources.

## Déploiement

GitHub Pages publie la racine de la branche `claude/great-ride-bo764p`. Pour reproduire cette configuration, ouvre **Settings → Pages**, sélectionne **Deploy from a branch**, la branche concernée et **/ (root)**, puis valide avec **Save**.

Après une modification des sources, lance `python3 tools/build.py` dans une copie complète du dépôt. Le script actualise les liens versionnés dans `index.html`, puis reconstruit `Hime-Lyrics-Studio.html`, `offline-assets.json` et la version de `sw.js`. Publie ces fichiers avec les sources, puis contrôle le déploiement GitHub Pages et le kit hors connexion.
