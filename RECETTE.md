# Recette du studio

Le point de départ est la [révision 5855377](https://github.com/himehitmann/karaoke/commit/5855377b71cc2c8c23d9fe6df91d4aef12d350ab). La première livraison est [3948049](https://github.com/himehitmann/karaoke/commit/39480495f3bd50b4ae167b3004d8a6a3ee38a269), suivie de [la correction des raccords](https://github.com/himehitmann/karaoke/commit/9c71eb8b007b4a50d0ed5cad2f3bb7fc1600a51d).

## Reproduire les vérifications

1. Ouvrir [Les heures bleues](https://himehitmann.github.io/karaoke/?essai=clip). Les trois pistes instrumentales de 12 secondes font 32 secondes au total après les deux fondus de 2 secondes. L’exemple contient quatre films originaux. Chaque film dure 2,5 secondes. La page normale et chaque exemple utilisent des bases distinctes. Les libellés de l’exemple sont des sous-titres écrits pour les essais.
2. Essayer **Clips et rythme**, le plan 2, le verrouillage, la variation et la cadence de deux temps. Le plan verrouillé doit conserver son clip et sa position de 2 à 4 secondes. Rétablir la cadence de quatre temps. Pour comparer à l’original, rouvrir le [fichier témoin inchangé](exemples/Les-heures-bleues.hime) dans la démo, après avoir sauvegardé les retouches utiles.
3. Choisir **Clip vertical**, puis **Exporter la vidéo** et **Créer la vidéo**. Ce sont les trois actions observées après chargement du projet. Le téléchargement est une quatrième action. Attendre la fin du calage si les lignes ne sont pas prêtes. Le lecteur de fin contrôle des images, les dimensions et la durée. L’écoute du mix reste à faire.
4. Avec Node 22 ou plus récent, installer localement `@napi-rs/canvas`, FFmpeg avec H.264, AAC et libmp3lame, et ffprobe. Utiliser `HIME_LONG=1 node --test tools/*.test.cjs`. Les fichiers d’essai vidéo légers sont dans `render-scratch/`. Pour reconstruire le site complet, exécuter `python3 tools/build.py` depuis une copie complète. Pour régénérer le projet de démonstration, lancer `node tools/demo.cjs` avant la construction.

## Résultats et limites

L’environnement de calcul était Debian 13, Node 24.24 et FFmpeg 7.1.6. Les 54 tests de départ ont réussi. La suite intégrée en compte désormais 104, tous réussis avec le test long activé. Les essais interactifs ont été réalisés dans Chrome sur la version déployée. Le navigateur connecté ne pouvait pas accéder à la prévisualisation HTTP locale. Le numéro exact de version du navigateur n’a pas été relevé. La réduction de largeur ne reproduit ni un appareil tactile ni un navigateur mobile natif.

| Cas | Observation | Limite ou contrôle à poursuivre |
|---|---|---|
| 01 · Commandes | Voir [l’inventaire par commande](recette-commandes.csv). | Les tests de fonctions, lectures statiques et états seulement affichés ne sont pas comptés comme des clics. |
| 02 · Import | Lot simulé de dix fichiers, un échec, un homonyme et deux longs. Neuf éléments dans l’ordre prévu après déplacement. | Le décodage de cette série est simulé. |
| 03 · Sauvegarde | Réouverture de la sauvegarde binaire, refus d’un fichier tronqué, conservation du 1080p. Un défaut de quota simulé conserve le précédent lot. | Le test de quota simule le stockage. |
| 04 · Concurrence | Réponse tardive, double clic, modification du texte et annulation contrôlés avec des réponses de test. | Aucun service payant appelé. |
| 05 · Paroles | LRC enrichi, WebVTT, SRT, repères manuels, décalage, répétitions et vers absent testés. | Une ligne interpolée demande une écoute de contrôle. |
| 06 · Synchronisation | Trente mots synthétiques fournis avec leurs temps exacts. L’essai de recalage obtient 0 ms de médiane et de 95e centile. | Ce résultat mesure la conservation de repères fournis. Il ne donne aucune mesure de la précision de la transcription chantée. |
| 07 · Identification | Homonymes, extraits, version live, absence de réseau, réponses 429 et 503 et délai de reprise simulés. | AudD, LRCLIB et Seed-VC n’ont pas été validés de bout en bout avec ces médias. |
| 08 · Rythme | 22 accents sur 22 retrouvés à moins de 50 ms, sans faux positif sur le signal à 120 puis 150 BPM avec silence. | À réévaluer sur des tempos libres. |
| 09 · Visuels | 180 combinaisons de rendu, avec dix modèles, neuf animations et deux formats. Trois états du disque vérifiés sur les cinq modèles concernés. | Contrôles sur Canvas hors navigateur complétés par la démo. |
| 10 · Plans | Quatre sources de test dont un clip de 160 ms, 750 instants vérifiés après sauvegarde. Dans Chrome, découpage de 0,25 à 2,15 s puis retour à 2,50 s. | La détection des scènes échantillonne les images. Il faut écouter et vérifier les raccords. |
| 11 · Écrans | Largeurs demandées de 320, 390, 768 et 1 440 px. Aucune largeur de défilement supérieure à la largeur utile. Marges ajustées au clavier. | L’essai du volet de montage ouvert a été répété à 320 et 768 px. |
| 12 · Son | Sur 15 s de test, retard de 6 000 échantillons, crête à 0,30, post-traitement d’une note de 220 Hz mesurée à 219,66 Hz. Les contrôles de gain et décalage fonctionnent dans Chrome. | L’échantillon ne mesure ni la ressemblance du timbre ni la qualité sur un chant commercial. |
| 13 · Vidéo | Dans Chrome, export H.264 et Opus de 32 s en 1 080 × 1 920 à 30 i/s. Relecture au début, au premier raccord, au milieu et à la fin. Après interruption à 720p et 24 i/s, nouvelle création réussie en 1080p sans réimport. FFmpeg a aussi décodé deux MP4 de cinq secondes rendus sur Canvas. | Le test de dix minutes utilise le mixeur et le multiplexeur du studio, des mires 160 × 90 et FFmpeg. 18 000 images, 600 impulsions, décalage maximal de 0,417 ms et aucune dérive mesurée. La piste AAC inclut 21,3 ms d’amorçage. |
| 14 · Crédits | 00:00, 00:55, 02:05 pour 60, 75 et 45 secondes avec deux fondus de 5 s. 00:00, 00:40, 01:35 après déplacement. | Les crédits utilisent les métadonnées choisies par l’auteur. |
| 15 · Chapitres | Validation de trois départs dans Chrome à 00:00, 00:10 et 00:20. Liste simple pour les morceaux trop courts. Format court et noms des clips testés. | Tester un presse-papiers refusé sur l’appareil cible. |
| 16 · Performance | Les contrôles de file, annulation et libération des ressources ont été examinés. | Profiler à froid et à chaud sur plusieurs appareils et sur trois longs rendus consécutifs. |
| 17 · Hors connexion | Version autonome reconstruite. 36 fichiers contrôlés localement et 22 entrées de modèles conservées avec les empreintes de départ. Le build normal requiert tous les fichiers. | Le transfert des gros modèles vers la copie de travail était indisponible. Construction avec `--reuse-models`. L’installation et la navigation hors connexion complètes restent à tester. |
| 18 · Confidentialité | Référence locale et appels simulés. Clé AudD utilisée pour le seul appel demandé. Test de limitation à 12 s. Aucun jeton fourni avec le projet. | Les informations de titre et d’artiste peuvent partir vers LRCLIB si la recherche automatique est activée. |

## Moteurs contrôlés dans les sources

Le rendu et les descriptions utilisent la même chronologie en secondes. Le traitement vocal travaille sur des tampons audio. Les scripts sont intégrés dans la version tout-en-un, les modèles restent des ressources distinctes. L’inventaire hors ligne de cette version représente environ 159 Mo.

| Fichier | Fonction et points de contrôle |
|---|---|
| `speech-worker.js` | Reconnaissance et comparaison de paroles avec Whisper base quantifié et Transformers.js. Les messages de progression portent l’identifiant du travail. Contrôle de l’annulation et des réponses tardives. |
| `acoustic-worker.js` | Analyse acoustique du signal et estimation des repères. Les temps estimés doivent être revus à l’écoute. |
| `vocal-worker.js` | Séparation spectrale locale de la voix, utilisée en repli. Des restes de chant ou d’instruments sont possibles. |
| `clone-worker.js` | Séparation neuronale avec Open-Unmix puis conversion du timbre avec OpenVoice V2 et traitement par fragments. Contrôle de durée et de hauteur sur signaux de test. |
| `voice-worker.js` | Traitement de couleur et de hauteur par blocs, indépendant de l’identification musicale. |

Les notices et licences des modèles distribués se trouvent dans [voice-model](voice-model/) et [recognition](recognition/). Les références de modèles vocal et de séparation sont indiquées dans [NOTICE.txt](voice-model/NOTICE.txt). Les conditions des services externes restent propres à chaque fournisseur.

## Priorités suivantes

1. Mesurer la transcription et le calage sur des prises de chant autorisées annotées à la main avec des silences, des reprises et plusieurs langues.
2. Mesurer les temps, les pics mémoire et la fidélité perçue du chant sur des machines de puissance différente.
3. Compléter la recette des sélecteurs de fichiers, des parcours clavier, du cache hors connexion et des appareils tactiles avec des projets longs.

## Commandes essayées dans le navigateur

Sur 367 commandes ou familles de commandes inventoriées, 86 ont été actionnées avec un résultat observé pendant cette livraison. Les 281 autres restent classées « Non exécuté » dans la matrice, même lorsque le calcul associé a été testé automatiquement. Les sélecteurs de fichiers, l’envoi à un service externe et les actions destructives n’ont pas été validés sur un projet personnel. Les lignes répétées par titre ou par clip sont regroupées par fonction. Les entrées brutes de fichiers, cachées derrière leur bouton, ne sont pas comptées deux fois.

Sur la version corrigée, les dix modèles ont été sélectionnés à la suite sur l’exemple avec vidéos. Un réglage de 100 BPM avec un décalage de 150 ms et des clips de 2,50 secondes produisait une coupe de 50 ms. Les limites sont désormais 1,275 puis 2,550 secondes dans ce cas. Le verrouillage du deuxième plan puis la variation des plans libres donnent les clips 3, 2 et 4 aux trois premiers emplacements. Le clip 2 reste ancré de 2 à 4 secondes.
