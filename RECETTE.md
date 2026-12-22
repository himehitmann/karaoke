# Recette du studio

Le point de départ est la [révision 5855377](https://github.com/himehitmann/karaoke/commit/5855377b71cc2c8c23d9fe6df91d4aef12d350ab). La première livraison est [3948049](https://github.com/himehitmann/karaoke/commit/39480495f3bd50b4ae167b3004d8a6a3ee38a269), suivie de [la correction des raccords](https://github.com/himehitmann/karaoke/commit/9c71eb8b007b4a50d0ed5cad2f3bb7fc1600a51d).

## Reproduire les vérifications

1. Ouvrir [Les heures bleues](https://himehitmann.github.io/karaoke/?essai=clip). Les trois pistes instrumentales de 12 secondes font 32 secondes au total après les deux fondus de 2 secondes. L’exemple contient quatre films originaux. Chaque film dure 2,5 secondes. La page normale et chaque exemple utilisent des bases distinctes. Les libellés de l’exemple sont des sous-titres écrits pour les essais.
2. Essayer **Clips et rythme**, le plan 2, le verrouillage, la variation et la cadence de deux temps. Le plan verrouillé doit conserver son clip et sa position de 2 à 4 secondes. Rétablir la cadence de quatre temps. Pour comparer à l’original, rouvrir le [fichier témoin inchangé](exemples/Les-heures-bleues.hime) dans la démo, après avoir sauvegardé les retouches utiles.
3. Choisir **Clip vertical**, puis **Exporter la vidéo** et **Créer la vidéo**. Ce sont les trois actions observées après chargement du projet. Le téléchargement est une quatrième action. Attendre la fin du calage si les lignes ne sont pas prêtes. Le lecteur de fin contrôle des images, les dimensions et la durée. L’écoute du mix reste à faire.
4. Avec Node 22 ou plus récent, installer localement `@napi-rs/canvas`, FFmpeg avec H.264, AAC et libmp3lame, et ffprobe. Utiliser `HIME_LONG=1 node --test tools/*.test.cjs`. Les fichiers d’essai vidéo légers sont dans `render-scratch/`. Pour reconstruire le site complet, exécuter `python3 tools/build.py` depuis une copie complète. Pour régénérer le projet de démonstration, lancer `node tools/demo.cjs` avant la construction.

## Résultats et limites

L’environnement de calcul était Debian 13, Node 24.24 et FFmpeg 7.1.6. Les 54 tests de départ ont réussi. La suite intégrée en compte désormais 127, tous réussis avec le test long activé. Les essais interactifs ont été réalisés dans Chrome sur les versions déployées. Les mesures ont été faites avec des médias de test, sans projet personnel. Le navigateur connecté ne pouvait pas accéder à la prévisualisation HTTP locale. Le numéro exact de version du navigateur n’a pas été relevé. La réduction de largeur ne reproduit ni un appareil tactile ni un navigateur mobile natif.

| Cas | Observation | Limite ou contrôle à poursuivre |
|---|---|---|
| 01 · Commandes | Voir [l’inventaire par commande](recette-commandes.csv). | Les tests de fonctions, lectures statiques et états seulement affichés ne sont pas comptés comme des clics. |
| 02 · Import | Lot simulé de dix fichiers, un échec, un homonyme et deux longs. Neuf éléments dans l’ordre prévu après déplacement. | Le décodage de cette série est simulé. |
| 03 · Sauvegarde | Réouverture de la sauvegarde binaire, refus d’un fichier tronqué, conservation du 1080p. Un défaut de quota simulé conserve le précédent lot. | Le test de quota simule le stockage. |
| 04 · Concurrence | Réponse tardive, double clic, modification du texte et annulation contrôlés avec des réponses de test. | Aucun service payant appelé. |
| 05 · Paroles | LRC enrichi, WebVTT, SRT, repères manuels, décalage, répétitions et vers absent testés. | Une ligne interpolée demande une écoute de contrôle. |
| 06 · Synchronisation | Trente mots synthétiques fournis avec leurs temps exacts. L’essai de recalage obtient 0 ms de médiane et de 95e centile. | Ce résultat mesure la conservation de repères fournis. Il ne donne aucune mesure de la précision de la transcription chantée. |
| 07 · Identification | Homonymes, extraits, version live, absence de réseau, réponses 429 et 503 et délai de reprise simulés. | AudD et Seed-VC ont été simulés. La recherche LRCLIB réelle est décrite plus bas. |
| 08 · Rythme | 22 accents sur 22 retrouvés à moins de 50 ms, sans faux positif sur le signal à 120 puis 150 BPM avec silence. | À réévaluer sur des tempos libres. |
| 09 · Visuels | 180 combinaisons de rendu, avec dix modèles, neuf animations et deux formats. Trois états du disque vérifiés sur les cinq modèles concernés. | Contrôles sur Canvas hors navigateur complétés par la démo. |
| 10 · Plans | Quatre sources de test dont un clip de 160 ms, 750 instants vérifiés après sauvegarde. Dans Chrome, découpage de 0,25 à 2,15 s puis retour à 2,50 s. | La détection des scènes échantillonne les images. Il faut écouter et vérifier les raccords. |
| 11 · Écrans | Largeurs demandées de 320, 390, 768 et 1 440 px. Aucune largeur de défilement supérieure à la largeur utile. Marges ajustées au clavier. | L’essai du volet de montage ouvert a été répété à 320 et 768 px. |
| 12 · Son | Sur 15 s de test, retard de 6 000 échantillons, crête à 0,30, post-traitement d’une note de 220 Hz mesurée à 219,66 Hz. Les contrôles de gain et décalage fonctionnent dans Chrome. | L’échantillon ne mesure ni la ressemblance du timbre ni la qualité sur un chant commercial. |
| 13 · Vidéo | Dans Chrome, export H.264 et Opus de 32 s en 1 080 × 1 920 à 30 i/s. Relecture au début, au premier raccord, au milieu et à la fin. Après interruption à 720p et 24 i/s, nouvelle création réussie en 1080p sans réimport. FFmpeg a aussi décodé deux MP4 de cinq secondes rendus sur Canvas. | Le test de dix minutes utilise le mixeur et le multiplexeur du studio, des mires 160 × 90 et FFmpeg. 18 000 images, 600 impulsions, décalage maximal de 0,417 ms et aucune dérive mesurée. La piste AAC inclut 21,3 ms d’amorçage. |
| 14 · Crédits | 00:00, 00:55, 02:05 pour 60, 75 et 45 secondes avec deux fondus de 5 s. 00:00, 00:40, 01:35 après déplacement. | Les crédits utilisent les métadonnées choisies par l’auteur. |
| 15 · Chapitres | Validation de trois départs dans Chrome à 00:00, 00:10 et 00:20. Liste simple pour les morceaux trop courts. Format court et noms des clips testés. | Tester un presse-papiers refusé sur l’appareil cible. |
| 16 · Performance | Les contrôles de file, annulation et libération des ressources ont été examinés. Les tests simulent les quotas des sorties vidéo et le nettoyage du fichier de travail. | Profiler à froid et à chaud sur plusieurs appareils et sur trois longs rendus consécutifs. |
| 17 · Hors connexion | Version autonome reconstruite. 36 fichiers contrôlés localement et 22 entrées de modèles conservées avec les empreintes de départ. Le build normal requiert tous les fichiers. | Le transfert des gros modèles vers la copie de travail était indisponible. Construction avec `--reuse-models`. Le mode léger a été installé et contrôlé. L’installation complète et la navigation réseau coupé restent à tester. |
| 18 · Confidentialité | Référence locale et appels AudD simulés avec une valeur de test. Test de limitation à 12 s. Aucun jeton fourni avec le projet. | Les informations de titre et d’artiste peuvent partir vers LRCLIB si la recherche automatique est activée. |

## Vérifications complémentaires

- [Annulation du rendu](https://github.com/himehitmann/karaoke/commit/e13c93b3882329e0f81ae5022bf57b957760d9d0). Dans Chrome, un arrêt à 34 % laisse le message « Export annulé. Ton montage est conservé. ». La barre de progression est masquée, les trois morceaux et quatre clips sont disponibles au retour dans le studio.
- [Vinyle](https://github.com/himehitmann/karaoke/commit/679b65aecf85616b27b0aa34d369455474d89739). Après passage de « Playlist » à « Film sous-titré », le menu indiquait encore un disque en rotation. Les deux menus indiquent désormais l’état du modèle utilisé. Contrôle du point d’ancrage de la signature et de la rotation sur les cinq modèles avec disque, y compris les finitions cristal. À la réouverture, les projets antérieurs sans mouvement de fond conservent leur disque immobile.
- La relecture d’un passage de 0 à 0,900 s dans Aurore.mp4 pouvait avancer jusqu’à 1,056 s avant la pause dans Chrome. Le suivi s’effectue désormais à chaque rafraîchissement de l’écran et rétablit le repère demandé. Le test de régression couvre aussi un événement vidéo tardif et la fermeture du dialogue.

La [révision du lecteur](https://github.com/himehitmann/karaoke/commit/b8950fd5e02fea5656871a18565b1ac497f21102) a été contrôlée dans une deuxième session de Chrome. Pour « Aurore.mp4 », le lecteur s’arrête à 0,900 s et le bouton « Sortie ici » reprend 0,900 s. La sélection du modèle Film sous-titré affiche bien « Masqué ». Le réglage de la vitesse à zéro affiche « Immobile » dans les deux menus.
- Le passage à la coupe directe a produit une vidéo prévue de 36 secondes, avec les morceaux à 0, 12 et 24 secondes. Retour au fondu sur 32 secondes, puis coupe manuelle à 3,200 s avec un septième plan, et retour à six après effacement.
- Sur la recherche LRCLIB réelle, le titre de démonstration ne donne aucun résultat sûr. L’annulation d’une nouvelle demande garde les repères. Une comparaison avec les métadonnées publiques de « Get Lucky » propose notamment des versions de 4 min 09 et 6 min 10. Les repères seuls restent indisponibles lorsque le texte ne correspond pas. Les paroles proposées n’ont pas été importées dans le projet témoin.
- Le collage de trois lignes LRC à 0,40 s, 3,80 s et 6,99 s applique les trois repères. Annuler rétablit 0,35 s, 3,60 s et 6,85 s.
- La copie de la description a produit une confirmation. Les téléchargements TXT, SRT et PNG 1280 × 720 ont abouti. Après renommage, la sauvegarde .hime a rendu son titre, sa durée, ses trois pistes et ses clips au projet.
- Le ZIP complet a été interrompu volontairement à 75 Mio sur 152 puis préparé intégralement, avec contrôle des empreintes. L’installation dans le cache du navigateur s’est interrompue séparément. La reprise des ressources vérifiées et la conservation du lot actif sont testées sur des données locales.

La [révision du cache](https://github.com/himehitmann/karaoke/commit/f58eeeb3d2a852982c0c8fe23b91c6ccfabae9b8) a permis de reproduire un manque d’espace à l’écriture du modèle de transcription. Un rendu 360 × 640 à 24 i/s a épuisé ce même quota à 53 %. Pour éviter que ces deux traitements se bloquent, le studio libère maintenant les ressources partielles si le quota est atteint. Lorsque la première installation complète dépasse la place disponible, 19 fichiers permettent de continuer en mode léger. Un téléchargement vidéo estimé à moins de 64 Mio est préparé en mémoire, avec une limite de 80 Mio pour les fluctuations de débit. L’écriture directe dans un fichier reste prioritaire si elle est demandée.

L’atelier vocal a traité une piste instrumentale originale sur l’appareil d’essai. Les contrôles d’écoute de l’original, de l’effet, de la couche importée, du mix et de la séparation locale ont démarré sur quatre secondes. Le traitement a produit un WAV téléchargeable, puis le studio a restauré l’original. Pour le test d’import, le WAV a servi de seconde couche. Ce parcours teste le fonctionnement du mixage. Aucune comparaison auditive sur un chant humain n’a été réalisée.

Avec le [correctif de stockage](https://github.com/himehitmann/karaoke/commit/fdc4568c411814e7f3ea0cd0507071fa50518c53), le même rendu de 32 s en 360 × 640 à 24 i/s a abouti dans Chrome. Quatre images de contrôle ont été relues et le téléchargement a été reçu. L’installation légère de 19 fichiers pour 5 Mio a été vérifiée. Après rechargement, les trois pistes et les quatre clips de la démo sont revenus, l’autorisation des services web était désactivée. Le manque de place à la mise à niveau est signalé sans retirer la version légère. La déconnexion physique du réseau n’a pas été testée.

OpenVoice a aussi traité quatre secondes de la démo instrumentale en mode chant isolé avec la référence intégrée « Le narrateur » et un modèle de 33 Mo. Le lecteur est devenu disponible. Après annulation du traitement complet, les trois pistes portaient l’indication « Original ». Aucun service payant n’a été sollicité.

Un PNG remis au studio sans extension ni type exploitable avait été refusé. Le [correctif d’import](https://github.com/himehitmann/karaoke/commit/ac84d06cc19ea032cf23437d4c03b34517ac1ce4) a été contrôlé en test automatique avec les en-têtes PNG, WAV et MP4. Un test de changement de projet pendant l’identification vérifie que le lot en attente ne s’ajoute pas au nouveau projet.

La mise à jour depuis le mode léger a rencontré un second problème de quota dans Chrome. La première installation de 5 Mio fonctionnait, mais l’espace disponible ne permettait pas de stocker une seconde copie avant activation. La [mise à jour du service worker](https://github.com/himehitmann/karaoke/commit/20fe93985a3a346f6e42b5b2cd3f469dcc4d27a4) essaie alors de conserver 17 fichiers, soit 1 459 140 octets avant compression. Les deux ressources facultatives, projet vidéo et page autonome, sont disponibles en ligne avec vérification de leur empreinte. Les tests contrôlent la décompression, les plages HTTP, le rejet des contenus altérés, le retour au pack complet et la conservation de la copie précédente quand le quota est épuisé.

### Contrôle après publication de la version 20fe939

Dans Chrome, la première tentative de remplacement du cache a atteint la limite de stockage, même avec la sélection de 17 fichiers. Le studio de départ est resté utilisable. Seule la démo de test a été vidée, après sauvegarde puis essai de restauration. Une nouvelle installation a affiché « Mise à jour vérifiée ». Après fermeture de l’onglet et réouverture, la page chargeait `studio.js?v=91bce8f21d8e`. La vérification a confirmé le mode léger avec 19 fichiers. Le mode à 17 fichiers a fait l’objet de tests automatiques, sans installation complète dans ce navigateur. En cas de manque de place, sauvegarder ses projets et libérer de l’espace sur son appareil avant de relancer la mise à jour. Ne pas supprimer les données du site.

Le même PNG sans extension a été accepté depuis **Images** et par le bouton de pochette. Un WAV de 12 s sans extension est entré depuis l’atelier vocal. Le MP4 sans extension exporté précédemment a été reconnu comme un fond de 32 s. Le découpage de 3,2 à 28,8 s a donné un extrait de 25,6 s. Après les essais, la sauvegarde antérieure à la mise à jour a été rouverte. Au rechargement suivant, la démo contenait ses trois titres et quatre clips pour 32 s.

Le déplacement à la souris de « Retour à quai » au premier rang a produit les trois chapitres dans le nouvel ordre. Un dépôt près du bord inférieur de la dernière ligne est resté sans effet. Un dépôt sur la poignée de cette ligne a rétabli l’ordre. Le message d’application du fond à un seul morceau employait le pluriel. Le singulier et le pluriel ont été corrigés avec un contrôle automatique de la copie du fond sur deux pistes.

La première correction des espaces vides a réussi au test de calcul mais [l’essai Chrome sur la version 8b0f329](https://github.com/himehitmann/karaoke/commit/8b0f32900c2010b6956fd5882e7f5fafd89f6fba) a montré que le navigateur pouvait ignorer le dépôt entre les lignes ou à cinq pixels sous la liste. La poignée et le numéro suivent désormais le pointeur jusqu’au relâchement. La cible s’étend jusqu’à douze pixels sous la dernière piste lorsque la liste est en bas. Les tests simulent le clic simple, le déplacement, Échap, l’annulation par le navigateur et le changement de projet en cours de geste. La vérification sur un écran tactile physique reste à faire.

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

Sur 370 commandes ou familles de commandes inventoriées, 348 ont été actionnées avec un résultat observé pendant cette livraison. Les 22 autres restent classées « Non exécuté » dans la matrice, même lorsque le calcul associé a été testé automatiquement. Les essais sont cumulés sur les versions indiquées. L’ouverture du sélecteur vérifie que le bouton répond. Seule la colonne « Résultat observé » indique si un fichier a ensuite été validé. Les essais de retrait et de restauration ont porté sur la démonstration isolée. Les lignes répétées par titre ou par clip sont regroupées par fonction. Les entrées brutes de fichiers, cachées derrière leur bouton, ne sont pas comptées deux fois.

Sur la version corrigée, les dix modèles ont été sélectionnés à la suite sur l’exemple avec vidéos. Un réglage de 100 BPM avec un décalage de 150 ms et des clips de 2,50 secondes produisait une coupe de 50 ms. Les limites sont désormais 1,275 puis 2,550 secondes dans ce cas. Le verrouillage du deuxième plan puis la variation des plans libres donnent les clips 3, 2 et 4 aux trois premiers emplacements. Le clip 2 reste ancré de 2 à 4 secondes.
