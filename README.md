# Hime — Lyrics Studio

**Ouvrir l'outil : https://himehitmann.github.io/karaoke/**

Studio de vidéos de playlist avec paroles synchronisées, dans le navigateur.
Tout le calcul se fait sur ton appareil : rien n'est envoyé à un serveur,
sauf si tu choisis la conversion de voix en ligne Seed-VC.

## Ce que fait l'outil

- **Paroles calées automatiquement** : le chant est isolé de la musique, puis
  ton texte est posé directement sur la voix, ligne après ligne, et chaque
  ligne démarre sur l'attaque du chant (mode karaoké possible). Environ 40 s
  pour une chanson de 1 min 30.
- **Remplacer la voix** : importe un extrait de voix (un personnage par
  exemple), et le chant du morceau est rechanté avec ce timbre, mêmes notes et
  mêmes paroles. Sur l'appareil, plusieurs moteurs travaillent en parallèle.
  Pour le rendu le plus fidèle, choisis **Seed-VC en ligne** et colle un jeton
  Hugging Face gratuit (compte gratuit, jeton « Read » sur
  https://huggingface.co/settings/tokens). Sans jeton, le quota gratuit du
  service est vite épuisé et l'outil termine alors sur ton appareil.
- **Modèles vidéo** : Lecteur streaming, Vinyle aérien, Vinyle cristal,
  Platine, Disque cinéma, Carnet de paroles, Film sous-titré, etc. Sur chaque
  modèle : couleur d'accent, du texte et du fond, style du disque (noir,
  couleur, cristal, marbré, pailleté, métallique, picture disc) et sa couleur.
- **Particules** : paillettes scintillantes, bokeh, lucioles, étoiles filantes,
  pétales, cœurs, avec halo réglable et pulsation sur la musique.
- **Export 4K** (3840 × 2160) en MP4, miniature PNG en 4K.

Navigateur conseillé : Chrome ou Edge récent, sur ordinateur.

## Mettre le lien en ligne (une seule fois, par le propriétaire du dépôt)

Le lien ci-dessus est servi par GitHub Pages, sans dépendre d'aucun autre
service. Pour l'activer :

1. Sur GitHub, ouvre ce dépôt puis **Settings** → **Pages**.
2. Dans **Build and deployment**, choisis **Source : Deploy from a branch**.
3. Choisis la branche **claude/great-ride-bo764p** et le dossier **/ (root)**,
   puis **Save**.
4. Attends 1 à 3 minutes : le lien https://himehitmann.github.io/karaoke/
   fonctionne.

Si GitHub indique que Pages n'est pas disponible, c'est que le dépôt est
privé avec un compte gratuit : passe le dépôt en public
(**Settings** → **General** → **Danger Zone** → **Change visibility**), ou
prends un abonnement GitHub Pro.

## Utiliser l'outil sans Internet

Dans le studio, ouvre le menu hors ligne et télécharge **Hime-hors-ligne.zip**.
Extrais-le, puis lance **Lancer-Hime.cmd** (Windows) ou **Lancer-Hime.command**
(macOS). Le studio s'ouvre dans ton navigateur, sans connexion.

## Pour les développeurs

Après une modification de `index.html`, `studio.css`, `studio.js` ou d'un
worker, lance `python3 tools/build.py` : il reconstruit
`Hime-Lyrics-Studio.html` (version en un seul fichier), l'inventaire hors
ligne `offline-assets.json` et la version de `sw.js`.
