# Recette du studio

## Montage photo, playlist et fin de vidéo

Après `python tools/build.py`, lancer les tests avec Node, `@napi-rs/canvas`, Playwright et Chromium.

```sh
node --test tools/{photo-plan,vertical24,pochette37,chant31,translation23,origine49}.test.cjs
HIME_OFFLINE=1 HIME_RENDER=1 node --test tools/photo-portrait.test.cjs
HIME_OFFLINE=1 node tools/portrait-aim59.cjs
HIME_OFFLINE=1 HIME_RENDER=1 node tools/photos50.cjs
HIME_OFFLINE=1 HIME_RENDER=1 node tools/photos51.cjs
HIME_OFFLINE=1 node tools/scopes51.cjs
HIME_OFFLINE=1 node tools/playlist50.cjs
HIME_OFFLINE=1 node tools/credits50.cjs
HIME_OFFLINE=1 node tools/lyrics-rights.cjs
HIME_RENDER=1 node tools/portrait50.cjs
HIME_CPU=1 HIME_RENDER=1 node tools/portrait50.cjs
```

Le parcours `photos51.cjs` utilise une souris à 1 440 px et simule le toucher à 390 et 320 px. Il teste la cadence, les fondus, les cases vides, le passage au plan et au refrain, le recadrage avec annulation, le remplacement, les imports multiples et la restauration des pixels après réouverture. Donne à `HIME_CLIP` le chemin d’une vidéo pour tester aussi l’aller-retour entre photos et vidéo sur ordinateur. Le parcours `scopes51.cjs` vérifie les réglages et logos distincts de deux morceaux, la remise en commun et son annulation après sauvegarde.

Le test photo fabrique une piste de treize secondes, avec des attaques à 120 BPM et deux passages au même texte. Il importe quatre images du dépôt, les échange depuis les cases et la médiathèque, rouvre le projet, puis décode chaque export pour comparer les plans et le final au rendu de l’éditeur. Pour conserver les MP4 et le projet, indique un dossier existant avec `HIME_DEMO`. Le test du planificateur contrôle aussi les répétitions sans texte, les changements de vitesse et les sources courtes.

Le test de playlist vérifie le changement de morceau en lecture, la conservation de deux logos, les réglages indépendants et le retour à un style commun. Le test de crédits vérifie les pixels du titre et de l’artiste en portrait et paysage. Le test de droits reste local, sans publication.

## Les 24 animations de paroles

Après `python tools/build.py`, lancer les contrôles avec Node, `@napi-rs/canvas`, Playwright et Chromium.

```sh
node --test tools/origine49.test.cjs
CHROMIUM=/usr/bin/chromium HIME_RENDER=1 node tools/animations49.cjs
CHROMIUM=/usr/bin/chromium HIME_OFFLINE=1 HIME_WIDTH=320 node tools/animations49.cjs
```

Le premier test compare les pixels des animations, vérifie les limites du cadre, les mots brefs répétés, les graphèmes, le curseur d’intensité, la réouverture des fichiers et les changements de vitesse. Le parcours dans Chromium sélectionne les 60 vignettes et retrouve les 24 nouveautés par leurs deux noms. Le mode `HIME_RENDER=1` exporte chaque nouvel effet sur ordinateur et compare les images décodées au rendu de référence. Ajouter `HIME_OUTPUT=/tmp/hime-animations` pour conserver les vidéos. Le dernier parcours bloque les ressources externes au fichier autonome.

## Accueil, reprise et édition directe

Les parcours de `tools/parcours46.cjs` utilisent Playwright et Chromium. Le script sert les fichiers du dépôt en local et bloque les requêtes vers les autres origines. Choisis au besoin le navigateur avec `CHROMIUM=/chemin/vers/chromium`. Lance `python3 tools/build.py` avant la passe autonome.

```sh
HIME_HUB=1 HIME_SWEEP=1 HIME_SETTINGS=1 HIME_OPTIONS=1 HIME_RENDER=1 HIME_MONTAGE=1 node tools/parcours46.cjs
HIME_OFFLINE=1 HIME_HUB=1 HIME_SETTINGS=1 node tools/parcours46.cjs
node tools/voix48.cjs
HIME_OFFLINE=1 node tools/voix48.cjs
node --test tools/{lecteurs37,vibrations48,bandes29}.test.cjs
node tools/remplacement46.cjs
node tools/emplacements47.cjs
```

| Manipulation | Résultat attendu |
| --- | --- |
| Cliquer sur Commencer un projet, y compris après un premier montage | Aucun son, image ou clip. La médiathèque présente les trois listes ensemble. |
| Déposer deux fichiers portant le même nom dans deux projets, puis recharger | Mes projets permet de rappeler les deux montages avec leurs propres fichiers et leurs repères. |
| Importer une copie .hime puis supprimer son original | Annuler garde les deux projets. Confirmer retire uniquement l’original. |
| Reprendre le même projet dans un deuxième onglet | Le premier reste protégé. Un autre projet est disponible. |
| Ouvrir un ancien lien d’exemple puis revenir à l’accueil | L’exemple reste un projet séparé. Le prochain projet démarre vide. |
| Sélectionner une animation, changer la casse et les quatre guidages | Le texte source et ses horaires sont inchangés. Le trait ne suit le chant que sur demande. |
| Déposer quatre images dans Fenêtres roses et ouvrir la copie .hime | Chaque cadre retrouve son image. Les boutons ne sont pas inclus dans le rendu. |
| Changer le son d’un modèle puis rouvrir le fichier .hime | Les mots et les temps des coupes manuelles suivent le rapport des durées. Les images et les traductions restent présentes. |
| Lire une vidéo en mode Musical puis varier les plans | Les extraits changent si le moteur trouve une variante. Les raccords et les plans verrouillés sont conservés. Une annulation retrouve le montage précédent. |
| Ouvrir Voix Deep sous l’aperçu, appliquer une voix, puis activer Nightcore | La piste de huit secondes garde sa durée avec Deep. Nightcore la ramène à 6,4 s. Rétablir l’original laisse la vitesse choisie. |
| Chercher « opacité du fond », « fondu des bordures » et « Nightcore » | Le bon réglage reçoit le focus, sans changement du projet. Si les bandes sont désactivées, la recherche mène au choix de la forme. |
| Essayer les raccourcis Couleurs, Bandes et Vibrations sur un téléphone de 320 px | Le début de chaque section reste visible. Aucun curseur ne déborde. |
| Comparer les 24 mises en page avec des titres personnalisés en paysage puis en portrait | Aucun libellé fixe de lecteur ni nom de projet dans le rendu. Le texte du morceau dépend des options d’affichage. |
| Comparer les deux axes de vibration dans Vinyle en verre, mouvement lent désactivé | Le fond change seul. Le déplacement continue si l’analyse des basses est indisponible. |
| Essayer des opacités de fond de 0, 50 et 100 %, avec puis sans média | Le média apparaît progressivement en réduisant la valeur. Sans média, le fond devient plus clair. |
| Modifier l’opacité, la largeur et la fin du fondu, puis passer de Ondulées à Droites | Les valeurs sont conservées dans le projet et dans Mes styles. À 0 % de fondu, le bord redevient net. |
| Passer au thème sombre, puis recharger le studio | La préférence reste sur cet appareil sans modifier les couleurs du projet. |


## Fidélité renforcée et paroles d’un extrait

Exécuter `HIME_VOICE_REAL=1 node --test tools/{fidelite39,choix39,ab39,paroles39}.test.cjs` avec FFmpeg et les modèles fournis. Le test des deux prises de huit secondes compare la distance entre empreintes, l’écart spectral en dB, l’écart mélodique en cents et la part du chant mesurable avant et après réglage automatique. Les métadonnées sont lues dans des fichiers réellement encodés. Les réponses du catalogue sont simulées.

| Manipulation | Résultat attendu |
| --- | --- |
| Dans l’[atelier de chant](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=chant&v=60ab7cf131d6), choisir Essayer avec l’autre voix, puis Garder cet extrait. Lancer l’écoute du chant seul. | Fidélité renforcée est cochée, la durée proposée est de 4 secondes. Suivre la progression jusqu’au choix du timbre et comparer A et B. |
| Inverser les prises puis comparer à l’oreille avec et sans Fidélité renforcée. Conserver la hauteur initiale et le même gain. | Changer l’option invalide l’ancien rendu. Vérifier le timbre des voyelles, les consonnes et les notes aiguës. Si le premier timbre est conservé, le studio l’indique. |
| Importer une voix avec une introduction uniforme plus forte que le chant. Isoler la voix, proposer un autre passage puis rétablir la sélection. | La proposition privilégie le chant. La restauration garde la prise isolée et les bornes initiales. |
| Utiliser un extrait au milieu d’un morceau. Comparer les décalages de −500 et +500 ms sur la même écoute locale puis revenir à zéro. | Le début et la fin conservent le contexte de la prise. La comparaison A/B garde les deux canaux. Un changement de gain seul ne relance pas le calcul du timbre. |
| Utiliser une chanson longue puis un changement explicite d’octave. | Le calibrage porte sur un passage court. La transposition explicite désactive le calibrage et conserve l’octave demandée. |
| Chercher les paroles d’un M4A contenant titre et artiste avec un nom de fichier générique, puis utiliser une fiche contenant une boucle d’indications sonores. | La recherche utilise les informations du fichier. La boucle est écartée. Des paroles contradictoires pour la même version demandent un choix. |

## Chant, synchro et montage sur sources longues

Lancer `HIME_VOICE_REAL=1 node --test tools/*38.test.cjs tools/voix37.test.cjs tools/rendu32.test.cjs` avec FFmpeg et les modèles embarqués. Le contrôle sur le chant utilise les prises de l’[atelier de chant](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=chant&v=60ab7cf131d6). Les tests de raccords utilisent un moteur simulé pour pouvoir comparer chaque échantillon. Les mesures de hauteur et de distance entre empreintes ne suffisent pas à juger la ressemblance à l’oreille.

| Manipulation | Résultat attendu |
| --- | --- |
| Dans l’atelier, choisir la soprano puis Essayer avec l’autre voix. Activer Boucle A/B et écouter le chant seul. | B joue la conversion. A revient à la voix isolée au même instant. La boucle ne relance aucun calcul. L’arrêt coupe les deux sources. |
| Comparer le mix, décocher la boucle puis sélectionner un autre passage. | A restitue l’original avec accompagnement. La lecture s’arrête en fin d’extrait. La nouvelle comparaison démarre sur B et utilise le nouveau passage. |
| Garder une référence isolée. La redécouper sans toucher aux bornes, l’enregistrer et rouvrir le projet avec plusieurs références. | Le studio garde le son isolé et sa durée. Retirer une référence ne choisit pas une autre personne à sa place. |
| Comparer Fort et Maximal sur un mix, avec une voix encore perceptible dans l’accompagnement. | Contrôler séparément le chant et l’instrumental. Vérifier si l’atténuation justifie la perte éventuelle sur les instruments. |
| Afficher les paroles et deux traductions en Défilement. Recaler un mot, contrôler la fin d’une phrase sur une basse continue puis exporter le SRT. | Les traductions restent groupées avec leur phrase jusqu’au fondu. Le surlignage réagit au recalage. Une fin fournie explicitement reste prioritaire. |
| Monter une vidéo de plusieurs minutes avec un flash bref et des gestes en fin de vidéo. Refaire le montage avec deux vidéos de durées différentes. | Les passages analysés couvrent la vidéo. Un flash suivi du retour à l’image initiale ne déclenche pas de coupe. Les sources alternent sans déplacer les plans verrouillés. |
| Refaire le montage après un échec d’analyse audio. | Le montage reste disponible. Vérifier les repères de paroles et la prise en compte du tempo saisi à la main. |

## Couleurs des paroles, voix importées et son au casque

Lancer `node --test tools/couleurs37.test.cjs tools/voix37.test.cjs tools/audio37.test.cjs` avec `@napi-rs/canvas` pour contrôler les pixels. Les essais suivants utilisent la [démo de montage](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=clip&v=60ab7cf131d6) et [l’atelier de chant](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=chant&v=60ab7cf131d6). Pour la conversion, choisir **IA sur cet appareil** et une prise autorisée.

### Palette des paroles

| Manipulation | Résultat attendu |
| --- | --- |
| Mettre en pause sur une phrase, ouvrir Paroles → Animation → Négatif et choisir un texte blanc, un mot chanté rose et un soulignement noir | Les trois couleurs sont distinctes. Choisir le blanc pour les lettres désactive l’inversion automatique. La couleur du titre reste inchangée. |
| Changer uniquement la couleur du trait, puis désactiver Soulignement et Mot chanté séparément | Le trait change puis disparaît. Retirer la couleur du mot actif laisse les lettres dans la couleur du texte. |
| Réactiver Inverser le fond dans les lettres, puis changer la couleur du texte ou du mot chanté | L’inversion suit l’image jusqu’au retour aux couleurs fixes. Le trait garde sa couleur. |
| Passer à Saisie, Capsule, puis Défilement. Dans la galerie, activer Mon texte puis Pause et changer la palette | Saisie propose le curseur, Capsule la couleur de la capsule et Défilement le surlignage karaoké. Les vignettes reflètent les réglages, même en pause. |
| Vérifier les couleurs sur les modèles de lecteur, enregistrer le projet, le rouvrir, exporter puis cliquer sur Réinitialiser dans Couleurs des paroles | Les réglages sont conservés à la réouverture et dans la vidéo. La réinitialisation retrouve les couleurs par défaut sans changer de police, d’animation ni de décor. |

### Référence vocale

| Manipulation | Résultat attendu |
| --- | --- |
| Importer une référence avec une introduction instrumentale forte puis une voix nette. Essayer aussi Utiliser un son de la playlist | Le studio recherche un passage chanté. Si la sélection proposée diffère de la première sélection, Rétablir ma sélection permet de comparer. Les bords restent réglables. |
| Lancer Isoler la voix sur une référence accompagnée, écouter, puis alterner Revenir à l’original et Utiliser la voix isolée | Les comparaisons portent sur le même intervalle. La référence d’origine reste disponible pendant la découpe. |
| Déplacer un bord pendant une isolation ou annuler l’opération | Le résultat de la plage précédente est ignoré. Une erreur de séparation ne remplace pas l’extrait d’origine. |
| Garder cet extrait avec la voix isolée active. Recommencer en incluant la source complète puis choisir Redécouper | La liste signale la voix isolée. Avec la source complète, les bornes peuvent être déplacées au-delà de l’extrait retenu. |
| Régler Audio du morceau selon la piste à transformer. Comparer le chant seul, le mix et l’original puis rétablir l’original après application | Vérifier à l’oreille le timbre, la mélodie, les consonnes et les traces du chanteur initial. La restauration rend la piste de départ. |

Pour exercer les modèles embarqués avec les prises de soprano et d’alto et FFmpeg, lancer `HIME_VOICE_REAL=1 node --test tools/voix37.test.cjs`. Vérifier la durée, la stabilité de la hauteur et le rapprochement du profil spectral. Ces mesures ne garantissent pas la ressemblance perçue.

### Son 3D et 8D

| Manipulation | Résultat attendu |
| --- | --- |
| Sous le lecteur, ouvrir 3D / 8D pendant la lecture. Alterner Original, Scène 3D et Orbite 8D sur une voix mono, puis sur un morceau stéréo | La lecture continue à la même position. Au casque, la scène s’élargit ou le son tourne progressivement. Original retrouve le signal de départ. |
| Passer de 20 à 8 secondes par tour puis régler Profondeur à 0 % | L’orbite accélère sans modifier la hauteur ni la vitesse du morceau. À 0 %, l’effet disparaît. |
| Rétablir une profondeur audible, enregistrer, rouvrir et écouter la transition entre deux pistes | Le mode, la profondeur et la durée du tour sont conservés. Le mouvement se poursuit pendant le fondu. |
| Essayer un extrait à 1,25×, écouter sa boucle, couper le volume de l’aperçu puis exporter. Vérifier les rendus rapide et temps réel selon les capacités du navigateur | Le son de la vidéo reste audible. L’extrait et sa vidéo commencent à la même position dans l’orbite. L’effet stéréo ne change ni la durée ni les repères des paroles. |

## Clips courts et partage

Lancer `node --test tools/*34.test.cjs`. Pour les vérifications dans le navigateur, ouvrir la [playlist de démonstration](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=clip&v=60ab7cf131d6) ou une vidéo locale avec son. S’arrêter à la préparation des brouillons. Réserver les essais d’ouverture externe, de partage, de connexion Google et d’envoi aux simulations automatisées. Aucun compte, identifiant OAuth réel ou envoi sur une plateforme n’est nécessaire.

| Manipulation | Résultat attendu |
| --- | --- |
| Ouvrir Montage → Créer des clips courts, choisir un morceau puis comparer Voix et paroles et Impacts et gestes | Les suggestions indiquent les repères disponibles. En leur absence, des passages répartis sur la durée restent ajustables. |
| Déplacer l’extrait pendant l’analyse, puis utiliser Lire en boucle | Le résultat tardif conserve les bornes saisies. L’image, le son et les paroles reprennent ensemble au début du passage. |
| Saisir une fin antérieure au début, puis la corriger | La plage invalide bloque l’export. La correction le rétablit. |
| Ajouter une vidéo avec son, puis comparer Vidéo continue, sans les coupes au montage sur la même plage | La vidéo forme un nouveau morceau. La version continue lit la source au bon instant. Les bornes saisies restent en place. |
| Essayer une piste de plus de 20 minutes ou une vidéo source d’au moins 256 Mio sans analyse audio en cache | La recherche de passages évite le décodage intégral du son. Les repères disponibles et le réglage manuel restent utilisables. Si le rendu se fait en temps réel, garder l’onglet visible. |
| Sur un morceau assez long à 1,25×, choisir les secondes 10 à 35, un format vertical et une accroche puis exporter cet extrait | Le rendu dure environ 20 secondes et démarre sur la dixième seconde de la source. L’accroche disparaît après 2,5 secondes. Les autres titres sont exclus. |
| Essayer Autre extrait puis fermer les fenêtres et ouvrir Exporter la vidéo normalement | Le sélecteur permet de continuer sur le même titre. L’export normal reprend la playlist et le format du projet sans accroche. |
| Préparer les fiches YouTube, TikTok, RedNote et Instagram avant l’export puis les relire dans Partage rapide | Changer de plateforme conserve chaque brouillon. Enregistrer le texte télécharge le titre et la description de la fiche active. Aucune publication ne démarre. |
| Simuler un onglet bloqué, une copie refusée ou une application de partage indisponible | Un lien ou une sélection manuelle permet de reprendre la copie. Si le fichier est inaccessible au studio, les brouillons restent utilisables. |
| Simuler l’activation Google puis un refus d’autorisation ou un titre invalide | La visibilité initiale est privée. La préparation seule ne transmet aucune vidéo. Le refus et les données invalides bloquent l’envoi sans effacer le brouillon. |
| Simuler une coupure, l’annulation de l’envoi et l’ouverture d’un nouvel export | Une reprise utilise la même session. Après annulation, aucune nouvelle tentative ne part. Le nouvel export efface les anciens brouillons et le lien précédent. |

## Recherche et transcription des paroles

Lancer `node --test tools/*35.test.cjs`. Utiliser les réponses LRCLIB simulées et des textes fictifs pour les cas du catalogue. Pour l’archivage, travailler sur une copie d’un projet sans lancer de recherche en ligne.

| Manipulation | Résultat attendu |
| --- | --- |
| Rechercher `JISOO (지수) Addicted.mp3` de 2 min 59 sans métadonnées ni paroles | La première requête demande Addicted de JISOO. L’alias 지수 est reconnu. LRCLIB ne reçoit aucun audio. Les rééditions de durée voisine au texte identique ne bloquent pas à elles seules l’import. |
| Essayer un titre sans séparateur, puis des résultats de même titre avec plusieurs artistes, une reprise ou des textes différents | Aucun artiste n’est inventé. Un résultat ambigu demande une vérification. La version exacte de bonne durée passe devant une reprise. |
| Fournir un LRC avec des horaires Lyricsfile détaillés, puis décaler un mot ou changer le texte d’une ligne | Les mots concordants suivent leurs horaires, y compris après un silence. La ligne incompatible revient aux repères du LRC sans priver les autres lignes des horaires détaillés. |
| Comparer une introduction bruyante suivie de chant à une piste de langue imposée | En automatique, la détection peut comparer plusieurs passages. Un choix de langue explicite est conservé. |
| Transcrire un passage avec une indication musicale, une boucle parasite et un refrain répété plus loin | Les passages parasites sont écartés. Les lignes chantées et les reprises espacées conservent leurs repères. Si aucun texte fiable ne reste, le studio invite à rechercher les paroles. |
| Rouvrir une ancienne transcription automatique entièrement répétitive, puis consulter Paroles → Texte et langues → Ancienne transcription écartée | La copie reste consultable en lecture seule. Elle n’apparaît ni dans l’aperçu, ni dans les traductions, ni dans la vidéo. Les phrases utiles peuvent être copiées dans Texte. |
| Comparer avec un texte importé, une ligne corrigée et un mot recalé à la main | Les paroles et les corrections sont conservées lors de la réouverture. |

## Playlist, traduction et synchronisation

Lancer `node --test tools/*33.test.cjs`. Les adaptateurs LRCLIB, MyMemory et les modèles linguistiques y sont simulés. Pour essayer les commandes dans le navigateur, ouvrir la [playlist de démonstration](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=clip&v=60ab7cf131d6).

| Manipulation | Résultat attendu |
| --- | --- |
| Ouvrir Paroles avec au moins deux titres et choisir une langue | Toute la playlist indique le nombre de titres. La recherche et les traductions du morceau sélectionné restent disponibles plus bas. |
| Lancer le traitement puis changer de morceau | L’avancement continue. Le morceau sélectionné reste affiché. Les paroles existantes et les corrections manuelles sont conservées. |
| Arrêter, reprendre les titres à vérifier, puis annuler les traductions | Les titres terminés ne sont pas retraités. Le texte original et les pistes retouchées entre-temps restent en place. |
| Modifier une chanson en attente pendant une traduction en ligne | Le nouveau texte ne part pas au service. Le bilan invite à vérifier ce titre. |
| Passer à Synchro, avancer puis retarder de 50 ms | Sur les repères éloignés des bords, les temps de départ retrouvent leur valeur initiale. La boucle de correction cesse en quittant Synchro. |
| Passer à Animation, puis revenir à Texte et langues | L’aperçu reste visible. Les poignées de positionnement et la galerie ne s’affichent plus. |

## Recherche et sous-titres en plusieurs langues

Lancer `node --test tools/*32.test.cjs`. Les échanges avec LRCLIB, MyMemory et les traducteurs locaux sont simulés. Le rendu utilise Canvas.

| Essai | Résultat attendu |
|---|---|
| Trouver les paroles pour un titre connu sans texte, puis annuler | Une correspondance fiable importe les lignes et les repères disponibles. Le son reste local. L’annulation restitue l’état antérieur. |
| Chercher avec des corrections existantes ou plusieurs versions | La comparaison se fait dans le panneau. La fermeture ne modifie ni les mots ni les temps. |
| Traduire en deux langues puis corriger une ligne | Les trois lignes restent lisibles au format vertical et horizontal. Le surlignage reste sur le chant. La traduction ne revient pas pendant un silence. |
| Arrêter, changer de titre ou faire échouer le deuxième moteur | Aucune piste partielle n’écrase une traduction existante. Le mode en ligne ne se propage pas au morceau suivant. |
| Masquer les traductions, les réactiver et rouvrir le projet | Les deux traductions et les repères sont préservés. Un changement de texte masque les anciennes lignes à vérifier. |
| Télécharger un SRT de traduction seule puis le SRT de la playlist | Le premier garde les temps du morceau. Le second tient compte des fondus et de la vitesse, avec l’original seul par défaut. |

## Mouvement et profondeur
Lancer `node --test tools/*30.test.cjs tools/*31.test.cjs tools/auto26.test.cjs tools/effets25.test.cjs`. Les décodeurs vidéo et ImageDecoder y sont simulés. Le rendu et les vérifications pixel par pixel utilisent Canvas.

| Essai dans le studio | Résultat attendu |
|---|---|
| Ouvrir le projet d’essai, choisir Bloc, puis Placer le texte | La phrase change de place sans ouverture de fenêtre. Un clic hors du cadre laisse le choix actif. |
| Suivre un point sur un plan en mouvement, puis changer le décalage et revenir au début du plan | Le repère suit le même trajet après le saut de lecture. Le texte revient à sa position habituelle au plan suivant. |
| Placer deux phrases séparées par une pause, revenir à la première et la décaler | Les flèches sautent le silence. Le réglage horizontal et vertical modifie seulement la phrase affichée. |
| Avancer dans une phrase suivie, choisir Corriger ici puis désigner le détail | Le cercle indique un point manuel. Vérifier la trajectoire de part et d’autre, puis annuler, corriger à nouveau et rouvrir le projet. |
| Activer Voir le masque et essayer 0, 50 puis 100 % de masquage | Le guide turquoise disparaît en lecture et à l’export. À mi-course, les lettres restent partiellement visibles sur le premier plan. |
| Lire une piste comportant un long silence puis une attaque chantée rapide avec Néon | La ligne précédente ne revient pas. Les syllabes déjà minutées à la main conservent leurs repères. |
| Annuler une analyse, relancer et sauvegarder le projet | Seule la trajectoire validée est enregistrée. Elle est disponible à la réouverture. |
| Activer Paroles derrière le sujet, comparer Normale et Reflet de la scène | Le sujet masque les lettres. Vérifier la lisibilité sur un fond complexe et le retour au texte visible sur un fond uniforme. |
| Choisir Portrait puis Rafale dans Montage | Vérifier le rythme des reprises, le ralenti final et les changements de plan sur les accents. Les coupes verrouillées restent en place. |
| Relire un export et son aperçu | Le repère circulaire de réglage reste absent de la vidéo. |

Pour isoler les exports si le banc de tests manque de mémoire, activer les variables de rendu habituelles et séparer `tools/studio.test.cjs` en deux exécutions. Utiliser d’abord `--test-skip-pattern='en 32 secondes|montage témoin MP4'`, puis `--test-name-pattern='en 32 secondes|montage témoin MP4'`.

## Paroles, bandes cinéma et image du 23 décembre 2026

Après reconstruction, lance `node --test tools/*29.test.cjs`. Complète les contrôles automatiques par ces essais dans le navigateur, en paysage et en portrait.

| Action | Résultat attendu |
|---|---|
| Ouvrir **Paroles → Animation des paroles** pendant la lecture. | La galerie intégrée laisse l’aperçu visible. Les 21 animations sont accessibles. Dans **Styles**, les 22 modèles comprennent les six nouveautés de Cascade à Alizé. |
| Essayer **Défilement** avec une phrase longue, une reprise rapide et un silence. | Les lignes à venir montent, les anciennes rétrécissent au-dessus du chant. Le passage à la ligne suit les mots. Le surlignage s’arrête pendant le silence. |
| Sur une copie d’un ancien projet, relancer le calage automatique et écouter les passages rapides puis les notes tenues. | Les entrées et les fins de surlignage suivent le chant. Contrôler à l’oreille les passages couverts par la musique. |
| Passer de **Droites** à **Ondulées** sous **Mise en page → Bandes cinéma**, puis réduire l’intensité à zéro. | En **Auto · coupes et musique**, le mouvement accompagne les coupes et les accents. À zéro, les bandes restent fixes. |
| Créer un projet avec une petite image, un GIF et une vidéo compressée. Comparer **Auto**, **Douceur**, **Relief** et **Anime** dans **Image**. | **Auto** est actif à la création. Le bouton **Avant** permet de comparer avec l’original sans modifier l’export. Vérifier les contours et le grain sur la vidéo exportée. |
| Changer de police dans **Paroles** puis dans **Signature** et ouvrir **Projet → Créer une miniature**. | Les cinq nouvelles polices locales sont disponibles indépendamment. La miniature peut être enregistrée en PNG. |

## Cadence de l’aperçu et montage du 23 décembre 2026

Comparaison avec `3251ce3`. Les mesures de temps sont locales sous Node. Les tests de cadence utilisent une horloge et des lecteurs simulés. Ils vérifient le nombre de dessins demandés et les horodatages. La fluidité sur un téléphone dépend aussi du décodage vidéo et de l’écran.

| Vérification | Résultat |
|---|---|
| 10 secondes à 120 Hz | 300 dessins en mode automatique au lieu de 1 200, 240 en mode léger, 600 en haute cadence. Le transport audio reste actualisé 1 200 fois. |
| Déplacement du curseur | La prévisualisation de 1 920 × 1 080 passe à 720 × 406 pendant le geste et retrouve sa résolution en pause, même après annulation du geste. |
| Fondu avec une même vidéo sur deux titres | 237 repositionnements du lecteur pendant 120 images avant la correction, zéro avec les deux lecteurs indépendants. Les tests d’export vérifient aussi les deux positions source. |
| Montage de 15 minutes, 60 clips et 1 800 scènes | Les 1 328 plans restent identiques. Médiane sur sept essais après quatre passages de chauffe, de 86,8 à 46,3 ms à la création et de 91,7 à 0,6 ms à la revalidation sans changement de repères. |
| Correction d’un mot sur une piste de 2 000 lignes | Aucune lecture du texte de la première ligne pour modifier la dernière. Vérification des 32 annulations, de la reprise du marquage et des syllabes de la ligne voisine. |
| Ouverture et cache | HTML, CSS et JS compressés séparément en gzip niveau 9 passent de 507 159 à 394 907 octets. La pochette WebP originale de 112 866 octets est préchargée en parallèle et peut rester en cache après une mise à jour du code. Première ouverture avec la pochette, 507 773 octets. La version autonome conserve les mêmes octets intégrés. |

Pour rejouer les contrôles ciblés après avoir reconstruit le site, lance `node --test tools/*28.test.cjs`. Pour le rendu complet, utilise `HIME_LONG=1 HIME_STYLES=1 HIME_AUTO=1 node --test --test-concurrency=2 tools/*.test.cjs`.

## Calage léger et reprises après silence du 23 décembre 2026

Sur l’extrait parlé de la démo, la deuxième phrase commence à 5,53 s d’après la détection des silences de FFmpeg (seuil de −32 dB pendant au moins 250 ms). Le calage léger la place à 5,54 s. Lors du test dans Chrome, le décodeur vocal avait avancé cette ligne à 2,76 s. Le test de régression reproduit cette erreur sur le son d’origine. La correction conserve les deux autres entrées et rétablit la deuxième comme estimation. Un accompagnement continu, une entrée confirmée à 5,52 s et les corrections manuelles sont préservés.

Sur 200 pistes dont 190 sans texte, le mode léger prépare 10 calages en une seule planification. Les fichiers horodatés gardent leurs repères et les titres sans texte attendent une saisie. Le retour au mode complet reprend les pistes à traiter. Un aller-retour du projet `.hime` vérifie la mémorisation du choix.

La préparation de l’audio se fait par blocs de 262 144 échantillons. Le test compare les canaux à 16 et 8 kHz, y compris le dernier bloc impair et les canaux en opposition de phase. Le contrôle utilise une horloge simulée pour vérifier que l’interface peut reprendre la main.

Sur cinq essais locaux sans export concurrent sous Node 24, la durée médiane de préparation de 180 secondes de stéréo synthétique passe de 164 à 56 ms par rapport à `8986dc7`. La médiane du plus long bloc ininterrompu passe de 164 à 11 ms. Les quatre tableaux de sortie sont identiques à chaque essai. Ces mesures excluent le décodage initial du fichier et les modèles vocaux. Les performances dans le navigateur varient selon le matériel.

Contre-vérification de la version publiée `2e252f0` dans Chrome sur Moonlight. Après rechargement, le calage léger reste coché et conserve 1,54 s, 5,54 s et 9,16 s. Sa désactivation relance le calage vocal. Les départs finaux sont 1,52 s, 5,54 s et 9,32 s, dont un seul confirmé par la voix. Le bilan distingue les lignes à vérifier à l’écoute.

Après correction du bilan, le total HTML, CSS et JS est de 1 179 043 octets, soit 507 159 octets en gzip niveau 9, contre 656 576 avant les deux séries d’optimisations. Les 59 fichiers du manifeste local ont été vérifiés par taille et par empreinte SHA-256.

## Fluidité et chargement du 23 décembre 2026

**339 tests distincts réussis, aucun échec ni test ignoré.** La suite étendue a exécuté 333 tests. Les 6 contrôles de chargement, de sauvegarde et de médiathèque ont été exécutés séparément sur le même code. Les cinq MP4 de comparaison sont identiques octet pour octet à ceux de la version précédente. L’export de dix minutes reste sans dérive mesurée sur les 600 marqueurs. Les 2 000 simulations du site et de la page autonome ont de nouveau validé 53 084 plans et 5 148 pics calés.

Comparaison avec la version `9de2edc`. Les valeurs ci-dessous comptent des octets et des opérations dans des scénarios reproductibles. Le temps de chargement réel dépend du réseau, du navigateur, de l’appareil et des médias.

| Parcours | Résultat |
|---|---|
| Première ouverture | Les trois fichiers initiaux HTML, CSS et JS passent de 1 508 124 à 1 173 466 octets. Avec les fichiers compressés séparément en gzip niveau 9, le total passe de 656 576 à 505 581 octets, soit 23 % de moins. |
| Démonstrations | Les deux chansons et l’extrait parlé sont identiques aux originaux. Chargement à la demande sur le site, données intégrées dans le HTML autonome. Les 59 éléments du manifeste hors connexion ont été vérifiés. |
| Lecture | Sur les lecteurs simulés, 60 sauts rapides avec un lecteur en attente passent de 61 lecteurs retenus à 6. Une rafale de 50 réglages passe de 52 rendus à un seul dans le scénario de test. |
| Analyse | Sur les 10 entrées vidéo de la démo décodées par FFmpeg avec positions de lecture simulées, deux analyses successives passent de 580 à 290 recherches de position et de 660 à 300 lectures de pixels. Les scènes et les pics détectés restent identiques. |
| Paroles | Sur 240 images d’une phrase de huit mots, les mesures des préfixes passent de 1 920 à 8. Sur une piste bilingue de 2 000 repères, le nombre de lectures de texte passe de 1 200 000 à 2 240. |
| Navigation | Sur 100 titres, 50 changements de sélection sans reconstruction des lignes. Sur 2 000 repères, 40 champs à la fois avec navigation par page et retour à la ligne du curseur. |
| Enregistrement | Une seule écriture du journal pour 120 changements en 480 ms suivis d’une fermeture. Neuf fragments de média relus à l’identique après trois lectures du fichier source. |

Les nouveaux tests ciblés s’exécutent depuis la racine du dépôt.

```sh
python3 tools/build.py
node --check studio.js
node --test tools/*27.test.cjs
```

Le navigateur peut interrompre une page sans prévenir. Les réglages sont regroupés pendant la saisie et le journal est écrit dès que la page devient masquée. Pour un projet volumineux, attendre **Enregistré sur cet appareil** avant de fermer l’onglet et conserver une copie `.hime`.

## Montage automatique, signatures et aperçu du 23 décembre 2026

**314 tests réussis, aucun échec ni test ignoré.** La suite complète inclut la bibliothèque de styles et le recalage manuel des mots dans les lignes estimées. Les simulations de montage sont rejouées séparément sur les deux versions du studio.

### Essais reproductibles

```sh
python3 tools/build.py
node --check studio.js
HIME_LONG=1 HIME_STYLES=1 HIME_AUTO=1 node --test --test-concurrency=2 --test-reporter=tap tools/*.test.cjs
node tools/stress-montage.cjs
HIME_STUDIO=Hime-Lyrics-Studio.html node tools/stress-montage.cjs
```

Le comparatif automatique utilise uniquement les médias du projet **Les heures bleues**. La signature en haut à gauche identifie chaque style. Les paroles illustrent les effets sur une musique instrumentale. Pour vérifier le calage sur une vraie voix, les tests de chant emploient les extraits soprano et alto fournis séparément.

| Parcours | Résultat observé |
|---|---|
| Quatre styles automatiques | Le comparatif passe d’Anime à Cinéma, puis à Velocity et Paroles toutes les huit secondes. FFprobe confirme 768 images H.264 en 540 × 960 à 24 i/s et deux flux de 32,000 s, avec son AAC. |
| Découpage et médias | Sur les trois morceaux de la démo, contrôle de 7 560 positions sur sept cadences avec les MP3 et MP4 décodés. Les quatre styles automatiques donnent respectivement 15, 9, 15 et 8 plans par morceau avec la grille de la démo. |
| Continuité | Sur les sources du site et sur le fichier autonome, les mêmes 2 000 simulations couvrent 53 084 plans et 5 148 pics de mouvement calés. Aucune interruption, durée négative ou sortie des bornes des extraits. |
| Mouvement | Tests sur le pic au milieu d’un geste, les coupes, les bords noirs, les plans trop courts et la position des mots. Dans une simulation de 120 s comportant 80 plans, les 30 scènes retenues couvrent le début et la fin. |
| Vitesse | Sur un plan Velocity, vérification de la progression strictement croissante, des bornes de la source, du verrouillage et de la réouverture du projet. Les variations d’image ne changent pas la durée du morceau. |
| Signature et styles | Comparaison des cinq variantes typographiques sur trois rendus, avec ou sans mouvement. Rappel d’un logo entre deux projets, remplacement, suppression et gestion d’une bibliothèque indisponible. Les modèles de style excluent les médias et les repères. |
| Paroles | Contrôle d’une ligne très courte, du surlignage jusqu’au dernier mot, des silences internes après réimport LRC et de la correction d’un repère devant une autre ligne. Sur une ligne estimée, le mot corrigé à 1,75 s guide le geste après réouverture du projet. L’annulation rétablit le montage initial. Filtre de lecture rapide vérifié sur un DOM simulé. |
| Écoute | Volume nul puis rétablissement du niveau positif, retour au début sur une ou plusieurs pistes et priorité à la boucle de phrase. Comparaison des échantillons du mix exporté. |
| Pack autonome | Les sources intégrées dans la page tout-en-un correspondent à celles du studio. Les tailles et empreintes des 58 ressources correspondent à l’inventaire hors connexion. |
| Export long | À 160 × 90 et 30 i/s, décodage de 18 000 images et 600 secondes de son. L’écart maximal sur les marqueurs est de 0,417 ms et la dérive mesurée entre le début et la fin est nulle. |

Les contrôles ont utilisé Node, Canvas et FFmpeg. Les composants de navigateur sont simulés pour les tests de stockage et de lecture. Les essais Chrome rapportés plus bas portent sur les versions précédentes. Restent à vérifier sur la nouvelle version le rendu de l’interface sur téléphone, les codecs WebCodecs et le stockage persistant en conditions réelles.

### Origine des choix de rythme

Deux listes publiques de modèles CapCut, [anime](https://www.capcut.com/template/record/anime?page=2) et [film](https://www.capcut.com/template/record/film?page=2), indiquent les durées totales des montages. Sur douze fiches distinctes par catégorie, les médianes observées sont de 10 s et 17,5 s. Ces durées ne permettent pas de mesurer les instants des coupes. Les grilles proposées sont des choix de conception testés sur les médias du dépôt. Aucun téléchargement massif de vidéos TikTok n’a été réalisé.

Le [montage AMV commenté](https://amvtutorial.com/tutorials/davinci-editing-beginner) détaille les zooms, le flou avant un raccord et les glissements. Le [guide de sélection des scènes](https://amvtutorial.com/tutorials/scene-selection-principles) décrit les changements de vitesse et les gestes qui tombent sur un accent. Le [retour de l’équipe de Baby Driver](https://blog.frame.io/2017/07/31/baby-driver-workflow/) montre comment caler l’action sur la musique. La courbe Velocity du studio accélère aux bords et ralentit au centre. Sa vitesse moyenne vaut 1 sur chaque plan, ce qui conserve les frontières du montage.

## Calage au mot près, montage et chant du 23 décembre 2026
[Essai clip](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=clip&v=60ab7cf131d6) · [Dépôt de fichiers](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=atelier&v=60ab7cf131d6) · [Chant réel](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=chant&v=60ab7cf131d6) · [Journal cumulatif des commandes](recette-commandes.csv)

**282 tests réussis, aucun échec ni test ignoré.** La suite inclut deux exports de 32 s avec les 16 styles, un export de 600 s en définition réduite et 36 nouveaux tests. La couverture des commandes dans Chrome est distincte.

```sh
HIME_LONG=1 HIME_STYLES=1 node --test --test-concurrency=2 --test-reporter=tap tools/*.test.cjs
```

| Vérification | Observation |
|---|---|
| Paroles | Aller-retour LRC avec accents, japonais, ponctuation, silence et repères internes. Sur une phrase de 150 ms, les ajustements successifs maintiennent des durées positives. La boucle isole la piste et respecte la vitesse. Contrôle du mot actif après des décalages de 40 s, 50 min et 6 h. |
| Animations | Les 15 effets plein écran laissent la traduction visible. Contrôle de 270 rendus sur des phrases longues et de la fin des lignes rapides. Les 18 vignettes fonctionnent sur le texte choisi et sur le texte de démonstration. |
| Montage | Sur le cas de 16 s à 120 BPM avec deux scènes très courtes, les répétitions de plan consécutives passent de 11 à zéro et les coupes hors temps de 4 à zéro. Un battement manquant ne décale plus toute la grille. Les plans verrouillés sont conservés. |
| Import | Dossiers et fichiers seuls, lots successifs, même lot réimporté, changement de projet pendant la lecture des médias, audio WebM et MP4, dépôt hors cible et conservation des cinq zones spécialisées. |
| Traitement vocal | Après une crête isolée, les phrases très douces de la soprano et de l’alto traversent le traitement à −52,08 et −48,53 dBFS. Sur le dernier raccord des extraits coupés, la variation de niveau est inférieure à 0,01 dB. Vérifications sur de vrais enregistrements avec une sortie de conversion contrôlée pour isoler le traitement des fragments. |
| Hauteur | Sur les deux prises de Locus iste, le mode rapide donne des écarts médians de 2,78 et 1,42 cents par rapport aux notes chantées à l’origine. Ces mesures renseignent sur la mélodie. La ressemblance du timbre reste à juger à l’écoute. |

### Contrôles sur le site en ligne
Les tests ont utilisé les ateliers séparés du projet personnel. Dans Chrome, le lot de sept fichiers a été déposé sur l’espace libre de l’en-tête. Le premier geste court n’a pas déclenché l’import. Un geste plus lent a ajouté une seule piste, trois lignes et quatre clips. Le montage a produit six plans et la description a repris les six morceaux dans l’ordre avec les départs à 00:00, 00:05, 00:10, 00:20, 00:30 et 00:40.
OpenVoice a traité huit secondes dans chaque sens sur les pistes de Dagstuhl ChoirSet. L’écart médian rapporté est de trois cents. La comparaison couvre 92 % du chant détecté de l’alto vers la soprano et 71 % dans l’autre sens. L’écart spectral passe de 8,1 à 3,3 dB et de 8,0 à 3,4 dB. La conversion a été appliquée à la seule piste soprano. Le MP4 Full HD de 16,02 s a été relu dans Chrome jusqu’à 16,004 s. L’original a ensuite été rétabli. Aucun test perceptif en aveugle n’a été réalisé.
La sélection de phrase, le pas dans les deux sens, l’annulation, la saisie directe et le calage à la lecture ont été actionnés. La commande de téléchargement du LRC a été déclenchée. La réimportation du texte généré a été vérifiée séparément par test automatisé. À 390 × 844 dans Chrome sur ordinateur, la vidéo est restée à 95 px du haut sur 253 px de hauteur pendant le défilement, et la galerie est passée à deux colonnes.

Après la mise à jour 9872b0e, les trois corrections à 4,571 s, 5,175 s et 6,100 s étaient présentes après rechargement. Le mot visé est souligné même à la limite du précédent. Le passage de 1,25× à 1× puis à 1,25× a conservé la phrase en boucle. Le montage des six titres en Négatif a été exporté en MP4 H.264 + Opus à 1920 × 1080 et 30 i/s. La durée lue est de 41,92 s. Le lecteur a contrôlé le début, le premier raccord, le milieu et la fin. La compatibilité avec tous les lecteurs externes n’est pas établie.

## Version précédente du 23 décembre 2026 · Interface et animations

[Studio](https://hime-lyrics-studio.formaskills-examens.workers.dev/?v=60ab7cf131d6) · [Démonstration](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=clip&v=60ab7cf131d6) · [Chant réel](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=chant&v=60ab7cf131d6) · [Journal cumulatif des commandes](recette-commandes.csv)

**246 tests automatisés réussis, aucun échec ni test ignoré.** La suite complète comprend le parcours de dix minutes, les deux compilations vidéo, les voix isolées, les sous-titres et le rendu des animations. Exécution avec Node et FFmpeg depuis la racine du dépôt.

```sh
HIME_LONG=1 HIME_STYLES=1 node --test --test-concurrency=2 --test-reporter=tap tools/*.test.cjs
```

Le journal est cumulatif. Les lignes datées de versions précédentes décrivent des vérifications antérieures. Le journal regroupe les essais des commandes et des parcours, sans décompter chaque champ ajouté dynamiquement. Il ne garantit pas la fiabilité des services distants.

### Chrome sur le studio publié

| Parcours | Résultat observé |
|---|---|
| Défilement | À 390 × 844, le haut de la vidéo est resté à 95 px et sa hauteur à 253 px pendant un défilement de 545 px dans Paroles. Le défilement de Styles sur grand écran n’a pas déplacé le canevas. |
| Interface | Les six onglets s’ouvrent. Bascule Médias et Réglages vérifiée, ainsi que l’accès à la dernière animation à 360 × 740. Émulation de taille dans Chrome sur ordinateur. |
| Styles et paroles | Sélection des 16 styles, contrôle de la transition correspondante et application des 18 animations par la galerie. Pause, reprise et fermeture sans sélection testées. |
| Négatif | À la lecture, les mots apparaissent une seule fois, groupés. Le test de pixels vérifie l’inversion de #213465 vers #decb9a. |
| Exports | Deux exports 9:16 en H.264, 1080 × 1920, 30 i/s. La lecture de contrôle indique 25,62 s pour le montage de 32 s à 1,25×. Premier essai avec Brume, second avec Négatif et Filé vertical. Contrôle du début, du milieu, du premier raccord et de la fin. |
| Essais de rendu | 10 compositions × 18 animations × 2 orientations, soit 360 combinaisons par rendu Canvas. Les tests de la galerie comparent plusieurs instants de chaque animation et vérifient que le projet ne change pas. |

### Onze commandes reprises dans Chrome

1. Ouverture du clip complet dans un autre onglet.
2. Chargement de la démonstration Après le crépuscule.
3. Sélection des dix compositions dans le menu.
4. Import des repères seuls d’Afterglow avec départs à 0,75 s et 4,50 s.
5. Annulation puis remplacement par le texte horodaté.
6. Retrait du jeton inactif de l’atelier.
7. Dépôt du son et de son LRC.
8. Dépôt du PNG.
9. Dépôt mixte avec quatre vidéos. Au premier essai les plans suivaient le morceau précédent. Après correction les quatre sont attachés au nouveau morceau À l’aube.
10. Récupération des 13 médias du modèle par le bouton de réassociation intégré.
11. Interruption de l’import des deux films avant validation du premier. Les quatre clips existants sont restés intacts.

Les dépôts partent des vrais fichiers de l’[atelier](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=atelier&v=60ab7cf131d6) avec la souris. Le bouton de [récupération](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=reprise&v=60ab7cf131d6) utilise la sauvegarde intégrée et le même traitement que la réassociation par fichier. Le téléchargement suivi du sélecteur système n’a pas abouti pendant cet essai. La sélection depuis le disque reste testée par simulation. Aucun jeton utilisateur ni contenu vocal personnel n’a servi aux essais.

### Chant et alignement

Dans Chrome, chaque piste isolée de huit secondes a servi de référence à l’autre avec le moteur local et la finition active. Les mesures comparent des bandes spectrales moyennes et des hauteurs détectées. Les [crédits des enregistrements et les annotations](exemples/chant/CREDITS.md) accompagnent la démonstration.

| Source et cible | Écart spectral avant et après | Écart mélodique médian | Part du chant mesurée |
|---|---|---|---|
| Soprano vers alto | 8,0 puis 3,4 dB | 3 cents | 71 % |
| Alto vers soprano | 8,1 puis 3,3 dB | 3 cents | 92 % |

Une baisse de l’écart spectral ne prouve pas une ressemblance à l’oreille. Il reste à l’évaluer sur d’autres voix et sur des mixages denses. Les timecodes du chant d’essai sont annotés. Les tests automatiques du calage acoustique s’appuient sur ces deux prises courtes et ne mesurent pas la précision générale d’une transcription. Les essais de vitesse sur la soprano mesurent 519 Hz à vitesse normale, 442 Hz au ralenti et 649 Hz en Nightcore. Après compression AAC, la différence entre le retour du chant et le sous-titre est de 31 ms à 0,85× et 26 ms à 1,25×.

## Historique des versions précédentes

Les totaux et remarques qui suivent correspondent à l’état du studio aux dates de chaque essai.

Le point de départ est la [révision 5855377](https://github.com/himehitmann/karaoke/commit/5855377b71cc2c8c23d9fe6df91d4aef12d350ab). La première livraison est [3948049](https://github.com/himehitmann/karaoke/commit/39480495f3bd50b4ae167b3004d8a6a3ee38a269), suivie de [la correction des raccords](https://github.com/himehitmann/karaoke/commit/9c71eb8b007b4a50d0ed5cad2f3bb7fc1600a51d).

## Version du 23 décembre 2026

[Studio en ligne](https://hime-lyrics-studio.formaskills-examens.workers.dev/?v=60ab7cf131d6) · [Comparaison des huit styles en 32 secondes](https://hime-lyrics-studio.formaskills-examens.workers.dev/exemples/Styles-Hime.mp4?v=60ab7cf131d6) · [Détail des commandes](recette-commandes.csv) · [Code testé](https://github.com/himehitmann/karaoke/commit/4b161d8e583724b04410643d0e1f868fc1927010)

La suite complète a exécuté 186 tests, sans échec, annulation ni test ignoré. Les essais interactifs ont porté sur les exemples originaux fournis dans le dépôt. La vidéo comparative a été rendue avec le moteur du studio et encodée par FFmpeg. Les noms des styles et la jauge de comparaison sont des annotations propres à ce fichier.

| Contrôle | Observation | Portée |
| --- | --- | --- |
| 22 commandes restant à vérifier | Neuf essais interactifs supplémentaires, onze vérifications en simulation et deux destinations publiques vérifiées. | Chaque ligne indique le moyen de vérification. La suppression d’une ancienne clé a utilisé une valeur fictive. |
| Styles et commandes ajoutées | Vingt et une entrées supplémentaires dans la matrice. Chaque carte a été activée dans Chrome. Retour de Rivage à Vertige, personnalisation des effets et variations d’intensité au clavier. | L’historique cumule plusieurs versions. Il ne correspond pas à 391 clics sur la seule version du jour. |
| Mise en page | Dix modèles × quatorze animations × deux formats, avec comparaison aux pixels d’une version sans texte. Huit styles supplémentaires testés de chaque côté des coupes et après déplacement du curseur. | La seconde ligne a été contrôlée en haut, au centre et en bas sur trois formats avec une grande taille de caractères. L’inspection visuelle ne couvre pas chaque image possible. |
| Montage | En mode Énergie, Montée et Phrases, respectivement 6, 12 et 8 plans par piste sur le projet d’essai, 3 240 positions contrôlées après décodage. Dans Chrome, quatre passages après analyse des quatre vidéos du premier titre. | Des calculs de mouvement et d’énergie guident le choix des plans. Il n’y a pas d’identification des personnages ni de compréhension des dialogues. |
| Repères et traduction | Une ligne sur trois refuse l’application. Les trois traductions de « À l’aube » ont été appliquées, retirées et réappliquées. Les trois débuts manuels de Moonlight ont été restaurés puis annulés. | Le studio ne génère pas la traduction. Le SRT conserve les paroles originales. |
| Reconnaissance réelle | Dans Chrome, la démo parlée Moonlight a donné 1,52 s, 5,52 s et 9,32 s après isolation et recalage. Deux lignes ont été confirmées, la troisième a été indiquée comme estimée. Les sorties de silence à −35 dB sur au moins 460 ms se trouvent à 1,532 s, 5,526625 s et 9,321687 s. | La distance entre un repère de phrase et une sortie de silence est une indication acoustique. Elle ne mesure pas l’exactitude des mots reconnus. |
| Synchronisation synthétique | Sur trois phrases parlées avec pauses de 6 et 16 secondes, écarts de 68, 13 et 6 ms. En mode de secours, 68, 7 et 6 ms. Le guide décalé de 2,35 s et ralenti d’un facteur 1,065 est retrouvé sur les données de test. | Ces chiffres n’établissent pas la précision sur une prise chantée avec instruments. |
| Voix dans Chrome | Le narrateur, 4,61 s au total, a donné une proposition de 0,04 à 4,24 s. Le découpage est resté disponible après réouverture. Sur Moonlight, OpenVoice local a traité deux extraits de 4 s, le premier en piste isolée, le second avec séparation et mix. Le moteur a conservé le calage initial et indiqué 2 puis 2,2 secondes de pauses atténuées. | Aucun son personnel ou appel payant. Seed-VC distant, reproduction d’une voix cible sur chant humain et qualité perceptive en aveugle restent à évaluer. |
| Voix en laboratoire | Sur la voix du narrateur, les six décalages imposés de −60, −32, 0, 20, 48 et 76 ms ont été retrouvés. Une note de 275 Hz a été mesurée à 275,04 Hz après correction. | La hauteur d’une note et la latence ne mesurent pas la fidélité du timbre. |
| Export Chrome | Planche, 3 titres, 32 s, 1080 × 1920, 30 i/s, MP4 H.264 et Opus. Contrôle du début, du premier raccord, du milieu et de la fin. Lecture jusqu’à 32,02 s. Texte et traduction inspectés à 2, 5 et 8 s. | Le résultat dépend des codecs du navigateur. Les essais sur appareil mobile physique restent à faire. |
| Export autonome | La vidéo de comparaison comporte 768 images à 24 i/s, 540 × 960 en H.264 et une piste AAC de 32 s. Deux exécutions ont produit des fichiers identiques. Le test long séparé comporte 18 000 images sur dix minutes. | Les exports de vérification locaux utilisent FFmpeg. Les libellés de la vidéo de comparaison ne sont pas ajoutés aux exports personnels. |
| Livraison | Les 19 fichiers de la mise à jour applicative ont été relus par empreinte. La version tout-en-un et le manifeste ont été reconstruits. | Le contrôle local porte sur 36 ressources présentes et 22 entrées de modèles conservées telles quelles. |

### Choix de montage

L’analyse a porté sur des motifs visuels et des extraits en mouvement. Les associations retenues sont des choix créatifs. Les essais n’incluent aucune vidéo ni bande sonore provenant de la collection de référence.

- Les plans serrés suivis d’une disparition de l’image ont inspiré le fondu d’Éclipse et le double zoom d’Impact.
- Les aplats, les bandes horizontales et les traits convergents se retrouvent dans Planche et Signal. Les transitions suivent les limites des plans. La typographie est dessinée après les traitements de fond.
- Le passage d’une capitale très marquée à une phrase fine a conduit à dissocier la mise en avant des mots clés, le suivi du mot chanté et la ligne de lecture secondaire. Les marqueurs forcés gardent la priorité.
- Les séquences denses alternant avec des plans tenus ont inspiré le mode Montée. Le mode Phrases s’appuie sur des repères fiables et peut se replier sur l’énergie. Les coupes douces limitent les mouvements.

Les guides de référence sont regroupés dans [ECC](https://github.com/affaan-m/ecc/tree/40de59afeb0e345d880c9847ee7e4abaf77a918e/skills). Les techniques de comparaison des signaux et de vérification des résultats sont adaptées au moteur existant. [WhisperX](https://arxiv.org/abs/2303.00747) sert de référence méthodologique sur l’activité vocale et l’alignement. Le moteur conserve ses propres traitements, les poids Whisper déjà distribués et les choix de conversion [OpenVoice](https://github.com/myshell-ai/OpenVoice) et [Seed-VC](https://github.com/Plachtaa/seed-vc).

## Reproduire les vérifications

1. Ouvrir [Les heures bleues](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=clip&v=60ab7cf131d6). Les trois pistes instrumentales de 12 secondes font 32 secondes au total après les deux fondus de 2 secondes. L’exemple contient quatre films originaux. Chaque film dure 2,5 secondes. La page normale et chaque exemple utilisent des bases distinctes. Les libellés de l’exemple sont des sous-titres écrits pour les essais.
2. Essayer **Clips et rythme**, le plan 2, le verrouillage, la variation et la cadence de deux temps. Le plan verrouillé doit conserver son clip et sa position de 2 à 4 secondes. Rétablir la cadence de quatre temps. Pour comparer à l’original, rouvrir le [fichier témoin inchangé](exemples/Les-heures-bleues.hime) dans la démo, après avoir sauvegardé les retouches utiles.
3. Choisir **Clip vertical**, puis **Exporter la vidéo** et **Créer la vidéo**. Ce sont les trois actions observées après chargement du projet. Le téléchargement est une quatrième action. Attendre la fin du calage si les lignes ne sont pas prêtes. Le lecteur de fin contrôle des images, les dimensions et la durée. L’écoute du mix reste à faire.
4. Avec Node 22 ou plus récent, installer localement `@napi-rs/canvas`, FFmpeg avec H.264, AAC et libmp3lame, et ffprobe. Utiliser `HIME_LONG=1 HIME_STYLES=1 node --test tools/*.test.cjs`. Les fichiers d’essai vidéo légers sont dans `render-scratch/`. Pour reconstruire le site complet, exécuter `python3 tools/build.py` depuis une copie complète. Pour régénérer le projet de démonstration, lancer `node tools/demo.cjs` avant la construction.

## Résultats et limites

L’environnement de calcul était Debian 13, Node 24.24 et FFmpeg 7.1.6. Les 54 tests de départ ont réussi. La suite intégrée en compte désormais 186, tous réussis avec le test long activé. Les essais interactifs ont été réalisés dans Chrome sur les versions déployées. Les mesures ont été faites avec des médias de test, sans projet personnel. Le navigateur connecté ne pouvait pas accéder à la prévisualisation HTTP locale. Le numéro exact de version du navigateur n’a pas été relevé. La réduction de largeur ne reproduit ni un appareil tactile ni un navigateur mobile natif.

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
| 09 · Visuels | 280 combinaisons de rendu, avec dix modèles, quatorze animations et deux formats. Trois états du disque vérifiés sur les cinq modèles concernés. | Contrôles sur Canvas hors navigateur complétés par la démo. |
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

La liste initiale couvrait 370 commandes ou familles de commandes dont 348 avaient un résultat observé dans le navigateur. Les 22 autres ont désormais chacune un contrôle documenté. Avec les 21 nouvelles entrées, la matrice compte 378 résultats interactifs cumulés, 11 simulations et deux destinations web vérifiées. Les essais sont cumulés sur les versions indiquées. L’ouverture du sélecteur vérifie que le bouton répond. Seule la colonne « Résultat observé » indique si un fichier a ensuite été validé. Les essais de retrait et de restauration ont porté sur la démonstration isolée. Les lignes répétées par titre ou par clip sont regroupées par fonction. Les entrées brutes de fichiers, cachées derrière leur bouton, ne sont pas comptées deux fois.

Sur la version corrigée, les dix modèles ont été sélectionnés à la suite sur l’exemple avec vidéos. Un réglage de 100 BPM avec un décalage de 150 ms et des clips de 2,50 secondes produisait une coupe de 50 ms. Les limites sont désormais 1,275 puis 2,550 secondes dans ce cas. Le verrouillage du deuxième plan puis la variation des plans libres donnent les clips 3, 2 et 4 aux trois premiers emplacements. Le clip 2 reste ancré de 2 à 4 secondes.

## Lecteurs, visibilité, filtres et signatures

| Essai | Résultat attendu |
| --- | --- |
| Renommer un projet de 31 titres et sélectionner le 27e sur **Baladeur bleu** puis **Baladeur horizontal**. Réordonner la liste, essayer **Liste compacte** et passer en portrait. | Le nom du projet reste dans l’éditeur. Seuls le titre en cours, le total et l’ordre sont actualisés sur la vidéo. Au changement de morceau, le châssis reste en place. |
| Dans **Fenêtres roses**, choisir plusieurs pochettes et un fond pour le premier titre. Avancer jusqu’au dernier morceau. | Les cartes montrent les images choisies et le morceau suivant revient au début de la liste. |
| Sur chacune des compositions, masquer le titre puis l’artiste, la progression et le disque. Réactiver les options une par une. | Aucun changement de composition. La vidéo et les paroles restent à la même position temporelle. L’export reprend les options visibles. |
| Activer **Appliquer le filtre seul**, sélectionner un style vertical sur un projet horizontal puis annuler. | Les dimensions, les paroles et les coupes d’origine restent intactes. L’annulation rétablit la couleur. |
| Faire varier l’épaisseur des bandes droites et ondulées, avec et sans mouvement. | La valeur affichée correspond à chaque bord au repos. Les battements s’ajoutent uniquement quand le mouvement est actif. |
| Essayer les six animations avec texte et logo. Activer le maintien final, enregistrer, rappeler le modèle puis revenir en arrière et exporter. | Même phase à temps identique, aucun décalage après un retour arrière. La signature reste fixe après sa première animation. |
| Dans **Boule de Noël**, avancer, reculer et revenir à la première seconde. Essayer les cinq variantes de la barre, puis la désactiver. | La boule de verre reste suspendue. La guirlande commence avec la première lampe allumée. Les suivantes s’allument selon la position. Le masquage enlève toutes les variantes et conserve le choix. |
| Dans **Vinyle rose**, activer **Sur la pochette · en haut à droite**, changer de format et masquer le disque. Tester aussi sur **Fenêtres roses**. | La signature reste dans le cadre de la pochette, suit son inclinaison et ne s’affiche pas en double. |
| Dans **Lecteur flou**, choisir **Défilement**, traduire en deux langues puis alterner les options **Sous l’original**. | Pendant le chant et en pause, chaque phrase reste au-dessus de ses traductions. Le choix reste enregistré par titre sans nouvel appel au traducteur. |
| Dans les vingt-quatre compositions, vérifier des paroles sur trois langues avec une ligne laissée vide, en portrait et paysage. | Les blocs visibles glissent dans le même ordre. Un blanc ne décale ni la seconde traduction ni le morceau suivant. |

## Vidéo seule, recadrage, signature et partage

Avec FFmpeg, ffprobe et Playwright installés, exécuter depuis la racine du dépôt les commandes suivantes. Définir CHROMIUM si le navigateur n’est pas installé par Playwright.

```sh
node tools/recadrage57.cjs
node tools/final57.cjs
node tools/liens57.cjs
node tools/free70.cjs
node tools/speed71.cjs
node tools/import72.cjs
node --test tools/start72.cjs tools/storage72.cjs tools/cloudflare72.test.cjs
node tools/audio72.cjs
node tools/interactions72.cjs
node tools/voice-dock71.cjs
node tools/preview71.cjs
node --test tools/projects71.cjs
node tools/native70.cjs
node tools/public67.cjs
node tools/library66.cjs
node tools/multilink65.cjs
node tools/partage57.cjs
python3 -m unittest discover -s tools -p 'test_video_link.py'
```

- Retarder le chargement du studio et saisir un lien. Le texte et la sélection doivent rester intacts. Modifier le lien avant la fin du chargement annule le premier envoi.
- Lancer le même import dans deux onglets. Attendre une seule préparation, aucun téléchargement et une empreinte identique à la source. Vérifier le retour depuis un téléphone et un ordinateur avant et après réception. Tester aussi le refus de lecture sur la version statique.
- Vérifier les quatre bords, le zoom, le déplacement, l’annulation et la restauration dans un projet .hime.
- Signer un MP4, rouvrir le projet depuis l’accueil et relire le fichier exporté. Mesurer la durée du noir existant, la position de la signature et l’énergie du signal avant et après la fin de la source. Refaire le test sur un portrait muet.
- Vérifier la copie du fichier reçu par lien, le refus d’une page HTML et le passage au serveur local. Les tests de partage interceptent les appels et vérifient les octets du fichier sans publier.
