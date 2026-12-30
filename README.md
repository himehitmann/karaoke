# Hime · Lyrics Studio

[**Ouvrir le studio**](https://hime-lyrics-studio.formaskills-examens.workers.dev/?v=60ab7cf131d6) · [Essayer le glisser-déposer](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=atelier&v=60ab7cf131d6) · [Tester les paroles](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=1&v=60ab7cf131d6) · [Comparer deux voix chantées](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=chant&v=60ab7cf131d6)

Tes projets restent dans le navigateur où tu les as créés. [Retrouver mes anciens projets sur GitHub Pages](https://himehitmann.github.io/karaoke/?v=60ab7cf131d6). Utilise **Projet → Télécharger une copie .hime**, puis **Importer un fichier .hime** sur Cloudflare pour transférer un montage.

Monte tes clips, synchronise les paroles et ajoute ta signature dans le navigateur.

**Vidéo par lien** · **Importer** ouvre directement l’éditeur. **Télécharger** enregistre un fichier sur ton appareil. Utilise **Annuler et revenir** pour corriger un lien pendant la préparation. [Plateformes, traitement externe et limites](LIENS-VIDEO.md).

## Couper, recadrer ou signer une vidéo déjà montée

Dépose une vidéo seule sur l’accueil ou importe-la dans un projet vide. Elle s’ouvre dans **Signature** avec son cadrage et son audio, sans lecteur ni coupe automatique. Tu peux aussi exporter une vidéo muette. Pour créer un montage rythmé dès l’import, ouvre **Montage** avant d’ajouter la vidéo.

- **Découper** se trouve au-dessus de l’aperçu. Règle le début et la fin avec les deux poignées ou au curseur. **Garder cet extrait** raccourcit la vidéo. **Retirer l’extrait** enlève le passage sélectionné et raccorde les deux parties. Le son et les paroles déjà calées suivent la coupe. La flèche à côté de **Recadrer** annule la dernière découpe. **Clip entier** permet de repartir du fichier d’origine.
- **Recadrer**, juste à côté, modifie la partie visible. Déplace les bords ou les coins, règle le zoom ou saisis un pourcentage pour chaque côté. **Adapter le format au cadre** donne à la sortie les dimensions de ta sélection. Pour plusieurs plans, chaque clip conserve son cadrage dans le format commun.
- **Sur la vidéo**. Entre ton nom ou importe un logo, puis règle la position et l’animation. Depuis un montage existant, **Signer** sous une vidéo ouvre sa source dans un projet séparé, avec son propre son. Le montage reste dans l’historique.
- **Fondu final** centre la signature sur la fin du montage. Sur une vidéo importée seule, Hime cherche le fondu noir ou blanc dans les dernières images conservées, y compris après une découpe. Si le fond devient blanc, le texte clair s’assombrit pour rester lisible. Si aucun fondu n’est détecté, le studio en crée un sur les dernières secondes. **Lire la fin** permet de vérifier le raccord. La durée reste intacte, sauf si tu actives **Prolonger sur noir**.
- **Améliorer en HD** agrandit les petites vidéos en gardant les proportions. **Cadrage → Netteté et agrandissement** permet d’ajuster le traitement. Les dimensions de sortie sont paires, de 64 à 4 096 px par côté. Le rendu réencode la vidéo. Un agrandissement ne récupère pas les détails absents du fichier.

## Importer un lien et partager le résultat

Colle le lien sur l’accueil ou dans **Médiathèque → Vidéos → Lien vidéo**. **Importer** ouvre le montage dans cet onglet. **Télécharger** enregistre le fichier reçu sans le réencoder dans Hime. Un fichier HTTPS direct passe du site source à ton navigateur, si ce site l’autorise. Pour TikTok, colle un lien public que tu es autorisé à télécharger. Sans service personnel, Hime cherche le fichier via TikWM puis le récupère sur TikTok, sans compte ni installation. Pour YouTube, Bilibili et RedNote, le navigateur peut demander le fichier à SaveVideoKit sans activation GitHub. Ce service externe applique un quota horaire et peut conserver la vidéo environ 30 minutes. Pour X (Twitter), Hime recherche le numéro de la publication via FxTwitter et récupère la vidéo chez X. La plateforme doit fournir des pistes publiques accessibles sans connexion. Quand tu recoles le lien d’une vidéo déjà importée, Hime la recherche d’abord dans les projets de ce navigateur. Tu peux reprendre le montage même hors connexion. [Formats et limites](LIENS-VIDEO.md).

Dans **Exporter la vidéo → Préparer la publication**, sélectionne **YouTube**, **TikTok**, **RedNote** ou **Instagram**. Tu peux modifier le titre et la description avant le rendu. Après l’export, **Partage rapide** reprend ton brouillon. [Configurer l’envoi YouTube](#envoyer-directement-sur-youtube) permet de transmettre la vidéo et ses informations. Pour les autres réseaux, vérifie le texte et confirme la publication dans l’application ou sur son site.

### Pendant la préparation

Tu peux régler le montage dès l’ouverture de l’éditeur. **Retour**, la touche Échap pendant la préparation ou le bouton précédent du navigateur permettent de changer de lien. Un projet resté vide pendant cet import ne remplit pas ton historique. Les modifications que tu as faites sont enregistrées.

Si le traitement est encore disponible, Hime reprend la demande après un rechargement ou depuis un deuxième onglet du même site. La durée estimée concerne la piste en cours. L’assemblage du son et de la vidéo peut prendre un peu plus de temps.

Le [paquet Cloudflare](cloudflare/README.md) réunit le studio et le relais vidéo. Les deux adresses du studio utilisent le même relais pour les fichiers temporaires compatibles. Certains hébergeurs autorisent seulement le téléchargement. Hime le signale et attend ton choix. Pour transférer un projet entre les deux adresses, utilise **Projet → Télécharger une copie .hime**, puis **Importer un fichier .hime** sur l’autre accueil.

## Voix du morceau et voix off

Sous **Images**, **Voix du morceau** et **Voix off** partagent le même emplacement. Dans **Voix du morceau**, choisis **Timbre** pour écouter un effet ou **Autre voix** pour utiliser une référence. Les commandes de **Voix off** sont disponibles même dans un projet vide.

Dans **Médiathèque → Voix off**, transforme un texte, un document ou un dialogue en voix off. Ajoute une référence autorisée depuis le micro ou un fichier, compare les voix et récupère les pistes séparées. Tu peux écouter une sélection, reprendre une génération interrompue et doubler des sous-titres SRT ou VTT. Le serveur local permet aussi de suivre une partition MIDI et de remplacer le son d’une vidéo sans réencoder ses images. La synthèse Web télécharge environ 99 Mo au premier usage. Le [guide du studio vocal](STUDIO-VOCAL.md) décrit le mode local sans connexion, les formats d’export, les esquisses musicales, le consentement et les limites.

## Commencer et reprendre un projet

Clique sur **Commencer un projet** pour ouvrir un éditeur vide. Tu peux aussi déposer directement des fichiers sur l’accueil. Les sons, vidéos, images et paroles peuvent arriver ensemble. Donne le même nom à un son et à son fichier de paroles pour les associer.

Chaque projet s’enregistre automatiquement dans le navigateur, sur cet appareil. Clique sur Hime en haut à gauche ou sur **Projet → Mes projets** pour retrouver la liste, avec la date de modification. La corbeille demande confirmation et ne supprime que le projet choisi. **Projet → Nouveau projet** conserve le précédent. Tu peux ouvrir des projets différents dans plusieurs onglets.

**Projet → Télécharger une copie .hime** garde aussi les médias. C’est utile pour changer de navigateur, passer sur un autre appareil ou protéger ton travail avant de vider le stockage local. Réimporter le fichier crée une copie indépendante. Laisse les imports se terminer avant de fermer la page. La navigation privée et l’effacement des données du site peuvent faire disparaître les projets locaux.

## La médiathèque

**Importer des fichiers** accepte plusieurs types de médias ensemble. Le bouton **+** de chaque liste ouvre le sélecteur correspondant. Sélectionne le morceau à modifier, puis clique sur **Pochette** ou **Fond** sous l’image. Un second clic sur le bouton actif retire son association sans effacer le fichier. Tu peux réordonner les morceaux et les images, puis utiliser **Associer dans l’ordre** pour traiter une série.

Glisse une vignette depuis **Images** sur l’aperçu. Le libellé indique **Arrière-plan**, **Pochette** ou le cadre visé. L’image traverse le texte et la lecture se met en pause. Si elle remplace une vidéo ou un GIF de fond, retire la photo pour retrouver l’animation et sa découpe. Pour réactiver une série de plans, ouvre **Montage**.

À l’arrêt, clique sur le titre, l’artiste ou la phrase visible pour corriger le texte. **Maj + clic** ouvre les réglages de police ou la galerie des animations. Tu peux aussi cliquer directement sur un disque ou une photo. Les quatre cadres de **Fenêtres roses** restent indépendants.

Les anciens liens de démonstration restent disponibles et ouvrent leurs propres projets. Pour essayer les coupes, ouvre [Les heures bleues](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=clip&v=60ab7cf131d6), choisis **Effets → Brume** et lance la lecture.

## Retrouver un réglage

Écris directement dans **Trouver un réglage** ou utilise **Ctrl K** (**⌘ K** sur Mac). Tape « disque », « vitesse » ou « couleur des paroles ». Les flèches parcourent les résultats et Entrée ouvre le réglage. Sur mobile, passe de **Médias** à **Réglages** pour accéder à la recherche.

Tape le nom d’un modèle, d’une animation ou d’un rythme de montage pour aller directement à sa vignette. Tu peux examiner le résultat avant de l’appliquer. Les raccourcis sous la recherche permettent aussi de rejoindre une section en un clic. Par exemple, ouvre **Mise en page → Vibrations** ou **Signature → Position**.

**Mise en page** organise le lecteur et ses éléments. **Effets** applique un montage ou uniquement la couleur en conservant le format. Depuis **Paroles → Animation**, le lien au-dessus de l’aperçu des animations mène aux interrupteurs du titre et de l’artiste. Pour récupérer de la place, clique sur **Replier** dans la médiathèque. Le bouton **Médias** la réaffiche. La rangée sous le lecteur donne accès à **Voix Deep**, **Ralenti**, **Normal** et **Nightcore**. Le bouton **1×** ouvre le réglage précis de la vitesse.

## Créer ta vidéo

1. **Ajoute tes sons.** Sur mobile, passe de **Médias** à **Réglages** avec le même bouton. Dépose tes fichiers dans **Sons** et déplace les morceaux par leur numéro. Pour préparer un clip en une fois, dépose le son, le LRC du même nom, une image et tes plans ensemble sur la vidéo ou sur une zone libre du studio. Pour les pochettes, utilise **Images → Associer dans l’ordre**.
2. **Choisis le format.** Choisis **Paysage · 16:9**, **Vertical · 9:16** ou un autre format au-dessus de l’aperçu. Les morceaux s’enchaînent automatiquement. Le karaoké s’active dans **Paroles**. Dans **Effets**, le format et le modèle restent en place. Chaque carte règle les transitions, la cadence et l’animation des paroles pour toute la playlist.
3. **Monte ta vidéo.** Dans **Médiathèque → Vidéos**, dépose une vidéo. **Musical** crée le premier montage sur la musique du morceau sélectionné. Pour monter une vidéo muette sur de la musique, ajoute d’abord le son ou dépose les deux fichiers ensemble sur l’aperçu.
4. **Cale les paroles.** Dans **Paroles**, clique sur **Trouver les paroles**, colle ton texte ou importe un LRC, SRT ou VTT. Si les lignes correspondent, **Prendre les repères seuls** conserve ton texte. Vérifie les reprises après un silence dans **Ajuster les repères**.
5. **Exporte.** Ouvre **Description** pour copier les chapitres YouTube ou télécharger le SRT. Garde une copie avec les médias via **Projet → Télécharger une copie .hime**. Choisis **Exporter la vidéo → Créer la vidéo**. Vérifie le son et l’image avant de télécharger. Tu peux rédiger le titre et la description dès l’ouverture de l’export.

## Extraire un clip court

1. Dans **Montage → Créer des clips courts**, choisis un morceau. Pour partir d’une longue vidéo avec son, utilise **Ajouter une vidéo**. Elle rejoint le projet comme nouveau morceau.
2. Choisis une **Durée cible** de 15 à 90 secondes. Essaie **Voix et paroles** pour une phrase chantée, **Impacts et gestes** pour une action ou **Équilibre** pour combiner les deux. L’analyse locale compare les phrases, le rythme, l’énergie du son et les mouvements disponibles. Sans repères suffisants, les suggestions sont réparties sur la durée.
3. Choisis un passage, puis utilise **Lire en boucle**. Déplace l’extrait ou ajuste **Début** et **Fin** en minutes et secondes ou en secondes. Les repères correspondent à la source. À vitesse 1,25×, un passage de 25 secondes donne 20 secondes de vidéo.
4. Choisis le **Format** et l’**Habillage**. **Plein écran** privilégie la vidéo et le texte. **Mon style** reprend les réglages du projet. Si la vidéo fournit aussi le son du morceau, **Vidéo continue, sans les coupes** permet de repartir du plan d’origine. Pour afficher une accroche pendant les 2,5 premières secondes, écris-la ou utilise **Reprendre une phrase** si des paroles sont disponibles.
5. Choisis **Exporter cet extrait → Créer la vidéo**. Vérifie le résultat et télécharge-le. **Autre extrait** rouvre le sélecteur. Une fois la fenêtre fermée, **Exporter la vidéo** reprend le projet entier avec ses réglages d’origine.

Pour un morceau de plus de 20 minutes ou une vidéo source d’au moins 256 Mio, l’analyse des extraits évite de décoder tout le son. Elle s’appuie sur les repères disponibles. En cas de suggestions imprécises, règle la plage à la main. Si le navigateur prend en charge l’enregistrement en temps réel dans le format choisi, garde l’onglet visible pendant le rendu.

## Monter des photos sur une chanson

1. Ouvre **Montage → Montage photo**. Si le projet est vide, clique sur **Ajouter un son**. Le morceau donne la durée et le rythme. Le format reste celui choisi au-dessus de l’aperçu.
2. Clique sur **Ajouter** pour importer des photos ou sur **Utiliser mes images** pour reprendre celles de la médiathèque. Glisse une photo sur une autre pour les échanger. Au clavier, utilise Alt et une flèche horizontale. La croix libère la case et conserve le fichier. **Compléter** remplit les places libres avec les images inutilisées.
3. Clique sur une vignette pour la remplacer ou cadrer le sujet. Déplace le cadre sur la photo et ajuste **Zoom**. Tu peux aussi déplacer le cadre avec les flèches du clavier. **Auto** efface ton cadrage manuel pour cette photo. Sur une nouvelle série, **Cadrage auto des portraits** cherche une zone de traits fins près du regard dans les images verticales. Vérifie le cadre sur les photos très détaillées. Ton réglage manuel a toujours la priorité et suit la photo à chaque retour dans le morceau.
4. Choisis un modèle. **Carrousel** ouvre les portraits en cercle. **Impact** joue sur les zooms et les volets. **Refrain** rappelle la première photo avec un effet d’écho. **Fondu** privilégie les plans longs. **Portrait** alterne gros plans et respirations avec des volets diagonaux, un iris et des flous directionnels sur le rythme. Dans **Coupes**, choisis **Espacées**, **Auto** ou **Rapides**. Les coupes suivent les variations du tempo. Quand la pulsation est incertaine, le studio cherche les attaques les plus marquées du son. La musique garde sa vitesse. Dans **Transitions**, tu peux imposer des fondus doux ou des coupes nettes.
5. Les vignettes numérotées sous les réglages suivent la lecture. Clique sur un plan pour le revoir ou utilise les flèches. Les boutons **Refrain** vont au début des retours repérés. Le studio compare les paroles horodatées, puis cherche des passages musicaux similaires si les paroles ne suffisent pas. L’analyse du son peut aussi repérer un motif instrumental.

Pour un montage sombre, choisis **Portrait → Transitions → Clair-obscur · volets et iris**. Sur un cycle de dix plans, deux volets se referment puis s’ouvrent, un cadre clair se résorbe, et un panoramique relie les plans 8 et 9 avant l’ouverture en cercle. Les plans 6 et 7 se superposent. Clique sur chaque vignette et place le repère sur les yeux pour aligner les regards. La visée reste visible au bord du cadre. Ajuste **Lumière** pour éclaircir ou assombrir cette photo à chaque apparition. **Coupes douces** remplace les effets par des fondus.

Avec **Clair-obscur**, les paroles restent visibles sur les volets noirs et le cercle qui s’ouvre. Pour les faire disparaître pendant la transition, décoche **Garder les paroles pendant les volets et l’iris**. Le texte revient sur le mot en cours. Un mot terminé entre-temps reste masqué. Le choix est enregistré pour chaque morceau.

Dans un projet **Portrait** déjà calé sur une référence, clique sur une vignette pour remplacer son image. Les coupes des deux passages restent en place. Choisis une cadence pour revenir au rythme calculé sur le son. Tu peux annuler ce changement avec la flèche du montage photo.

Chaque morceau accepte jusqu’à 32 photos, qui passent en boucle. Utilise les deux flèches en haut du montage photo pour annuler et rétablir les dernières modifications de la session. Désactive **Afficher le montage** pour retrouver la vidéo ou le modèle. Les cases et les cadrages restent enregistrés dans le projet.

## Créer un montage automatique

Dans **Montage**, laisse **Monter dès l’import** activé pour lancer le montage à la première importation. Une seule vidéo suffit. Pour un morceau qui a déjà des clips, choisis **Musical → Monter sur la musique**. Le format reste celui du projet. Les autres morceaux conservent leurs réglages.

- **Lire** permet de vérifier le résultat. En pause, les vignettes et les flèches montrent chaque plan après son fondu. Pour atteindre le point de coupe exact, clique sur son horaire dans **Régler les plans et le tempo**. Dans le panneau, **À l’écran** indique le rythme actif, le nombre de plans et leur durée moyenne. Le tempo affiché tient compte de la vitesse de lecture.
- **Varier les plans** essaie d’autres extraits aux mêmes moments. Pour conserver un passage, choisis sa vignette, puis **Régler les plans et le tempo → Verrouiller ce plan**.
- **Transitions → Au rythme du son** alterne fondus, travellings, zooms et coupes nettes. Les repères sur la forme d’onde indiquent les raccords. **Fondus doux** allonge les fondus, **Coupes nettes** retire le mélange et **Réglage de Styles** reprend la transition de la playlist.
- **Image → Vidéo plein cadre** donne la priorité au film. **Mon modèle** retrouve le lecteur, la pochette ou la mise en page de la playlist. Le studio conserve les paroles, la signature et le format.
- **Annuler la modification** rétablit l’état précédent. **Lire la source sans coupes** permet de revoir les vidéos dans l’ordre.

Pour essayer un autre rythme, sélectionne sa vignette et vérifie le nom sur le bouton **Appliquer le montage**. Le bloc **À l’écran** indique quel montage est réellement affiché pendant ce choix.

Sur les navigateurs compatibles, le studio parcourt les vidéos de 5 à 60 secondes en lecture accélérée et affine les limites entre scènes. Si cette lecture échoue ou saute trop d’images, il examine des images fixes. Le lecteur prépare le plan suivant et garde l’image disponible pendant un saut. L’export image par image attend le décodage des deux côtés d’un raccord.

Le morceau sélectionné donne la durée et le rythme. Si tu commences par une vidéo, le son de la première vidéo lisible reste continu. Les autres clips sont muets. Un LRC du même nom peut accompagner la vidéo. Le montage utilise les repères disponibles et se recalcule si tu modifies les paroles. Vérifie le résultat après le calage.

| Style | Rythme et image |
|---|---|
| Musical | Repère les attaques et les changements d’énergie, varie la durée des plans et choisit différents passages de la vidéo. Les fondus se croisent sur les temps sélectionnés. |
| Anime | De quatre temps à un temps selon l’énergie. Zoom sur la reprise et panoramique fouetté sur les accents. |
| Cinéma | Quatre à huit temps. Plans tenus, coupes franches et passages au noir. |
| Velocity | Accélération aux deux bords du plan et ralenti au centre. Sur les plans de 0,38 à 4 secondes, la vitesse de l’image varie de 0,32× à 1,68×. |
| Paroles | Priorité aux débuts des phrases. Les pics de mouvement peuvent coïncider avec les mots calés. |
| Portrait | Le plan tient sur le chant, avec un rapprochement centré et un ralenti en fin de geste. Le mode Affiche place les mots derrière le sujet. |
| Rafale | Deux à quatre plans courts précèdent un impact ou un mot fort. Le plan suivant dure plus longtemps. Les mouvements changent d’une rafale à l’autre. |
| Récit | Un changement de plan au début des phrases calées. Quand une phrase revient, le studio essaie de retrouver le même clip à un autre moment. Les silences laissent respirer le plan. |

Le studio estime les mouvements par comparaison d’images réduites. La sélection des extraits tient compte du rythme, des retours après silence et des passages déjà utilisés. Les débuts de phrase à moins de 120 ms d’une attaque rejoignent celle-ci. Le studio ignore les lignes estimées pour ce choix. Si tu recales un mot à la main dans une telle ligne, ce mot peut guider un geste sans valider le minutage des autres mots.

Pour une vidéo de plus de 80 secondes, le studio observe 16 courts passages répartis du début à la fin. Un geste situé entre ces passages peut lui échapper. Il recherche des images voisines pour distinguer un changement de plan d’un simple éclair. Avec plusieurs vidéos, il varie les extraits récents et privilégie un geste qui peut rejoindre un mot calé sans sortir du plan.

Si le navigateur peut lire la vidéo mais manque de mémoire pour analyser toute la bande-son, le montage reste disponible. Le studio ne déduit pas le sens des paroles ou des scènes. Sans rythme fiable, il utilise les repères disponibles ou un espacement régulier. Pour corriger le résultat, utilise **Ajuster le tempo et le décalage**.

Pour les sept autres rythmes, règle **Effets sur la playlist** avant de cliquer sur **Appliquer le montage**. Le nom du rythme apparaît sur ce bouton. Les coupes s’appliquent au morceau sélectionné.

- **Coupes seules · garder les réglages** conserve la présentation actuelle. C’est le choix par défaut.
- **Avec effets · garder le format** adapte les couleurs, les transitions et l’animation des paroles sur toute la playlist. Le format, la résolution et le modèle restent en place.

Pour essayer **Récit**, ajoute plusieurs clips et des paroles calées. Choisis **Avec effets · garder le format** pour associer **Trame** aux paroles et **Volets obliques** aux retours de refrain. Le studio repère les répétitions à partir du texte. Il peut donc manquer un refrain dont les mots changent. Sur un passage instrumental, il s’appuie sur les temps et les variations d’énergie.

Dans **Effets → Transitions et couleurs → Transition entre les plans**, choisis **Selon le montage** pour adapter les transitions à chaque raccord, ou choisis un effet pour tous les plans. Pour un raccord marqué, essaie **Papier déchiré**, **Brûlure de pellicule** ou **Lentille prismatique**. **Coupes douces** atténue les transitions et désactive les variations de vitesse automatiques.

**Verrouiller ce plan** conserve le passage source et sa courbe de vitesse. **Varier les plans libres** change les extraits sans décaler les coupes. **Annuler la dernière modification** restaure le montage et les réglages associés tant que tu ne les as pas retouchés. Les analyses de scènes sont réutilisées entre les essais.

## Choisir une mise en page

Active **Sans modèle · média et paroles** pour dégager l’image. **Titre du morceau** et **Artiste** restent disponibles séparément dans **Éléments visibles**. Dans **Titre et artiste**, chaque ligne a sa police, sa couleur et sa taille. Changer de modèle réactive la mise en page.

Avec plusieurs titres, tu peux partager la mise en page, le style de paroles et la signature séparément. Chaque panneau a sa propre case de partage, cochée au départ. Décoche-la pour personnaliser un morceau. La recocher applique la version du morceau sélectionné à toute la playlist et remplace les variations précédentes de cette catégorie. Les fichiers, les textes et les repères restent individuels. En cas d’erreur, **Annuler le partage** restaure les variations de cette catégorie pendant la session. L’historique des annulations ne fait pas partie du fichier `.hime`.

Ouvre **Mise en page**. Les flèches permettent d’essayer les 24 compositions sans quitter l’aperçu. **Voir toutes les mises en page** les présente côte à côte. Changer de composition conserve le format et les particules que tu as choisis.

Dans **Éléments visibles**, tu peux masquer séparément **Titre du morceau**, **Artiste** et **Barre de progression**. Le nom du projet et les intitulés comme « Liste de lecture » restent hors de la vidéo. Pour voir la durée sur la vidéo, active **Barre de progression** et choisis **Style de la barre**. Essaie **Ligne simple**, **Guirlande de Noël**, **Étoiles**, **Onde sonore** ou **Segments**. La barre suit la position dans le morceau. L’onde est décorative. Pour suivre le signal du son, active aussi **Spectre audio** sur les mises en page qui le proposent.

| Pour obtenir… | Essaie… |
| --- | --- |
| Un lecteur avec sa liste de morceaux | **Baladeur bleu**, **Baladeur horizontal**, **CD vert**, **CD violet**, **CD en orbite** ou **Écouteurs** |
| Une pochette et un disque | **Vinyle rose**, **Pochette et vinyle**, **Vinyle et photo** ou **Fenêtres roses** |
| Un disque au premier plan | **Grand vinyle**, **Vinyle clair** ou **Vinyle en verre** |
| Un lecteur centré sur une image | **Lecteur flou**, **Lecteur audio**, **Pochette et reflet** ou **Image encadrée** |
| Des photos ou deux plans côte à côte | **Photos et paroles**, **Deux images** ou **Viseur** |
| Des paroles sur la vidéo | **Sous-titres**, **Plein écran** ou **Texte centré** |
| Une décoration suspendue et une guirlande | **Boule de Noël** |

Les listes suivent l’ordre des morceaux et mettent en couleur celui qui passe. **Liste compacte** affiche davantage de titres à la fois. Dans **Deux images**, la seconde zone montre un détail du même plan tant que tu ne lui as pas associé de pochette.

Le menu **Disque** propose **Masqué**, **Immobile** et **En rotation**. Sur les mises en page sans disque d’origine, un petit disque apparaît en haut de l’image quand tu l’actives. Pour **Boule de Noël**, un interrupteur dédié masque la boule en verre tout en conservant la guirlande. Pour ajouter de la neige, ouvre **Effets → Particules**.

## Animer un portrait

1. Associe une image fixe à un morceau. Pour essayer, utilise [le portrait de démonstration](exemples/portrait-hime.png).
2. Ouvre **Cadrage → Animer un portrait → Détecter le visage**. Si plusieurs visages sont repérés, **Autre visage** change de sujet. Un seul portrait est animé à la fois sur un morceau. Une vidéo active reste prioritaire sur le fond fixe.
3. Déplace les deux repères verts au centre des yeux et le repère corail sur la bouche. Si la détection échoue, choisis **Placer 3 points**. Commence par l’œil à gauche de l’image, puis l’œil à droite et la bouche.
4. Essaie **Voir le mouvement**, puis choisis les zones à animer et l’intensité. **Grands yeux de dessin** augmente la hauteur de la paupière. La prévisualisation locale fait bouger les lèvres pour montrer l’effet. Dans le montage, les mots donnent le rythme quand les paroles sont calées.

Les deux détecteurs intégrés travaillent sur l’appareil. Ils sont prévus pour les visages de face. Les profils, les cheveux devant les yeux et les très gros plans peuvent nécessiter une correction. Le mouvement des cheveux est estimé par couleur autour des tempes. La bouche s’ouvre sur le rythme des mots sans reproduire les phonèmes. Les trois repères et les réglages sont enregistrés dans le projet.

## Ajouter des particules ou une superposition vidéo

Dans **Effets → Particules**, choisis par exemple **Flocons de neige**, **Neige légère**, **Pétales de cerisier** ou **Paillettes**. Règle la densité, la taille et la vitesse pour toute la vidéo. **Pulser avec la musique** fait varier l’éclat et la taille sur les temps forts. Désactive **Afficher** pour comparer avec et sans particules. Réactive-le pour retrouver ton dernier effet et ses réglages.

Pour ajouter ta propre vidéo en boucle sur un seul morceau, sélectionne le morceau, ouvre **Effets → Vidéo de particules** et choisis **Importer une vidéo de particules**. La fusion Écran rend le noir invisible. L’opacité se règle séparément. Le son du fichier est ignoré.

Pour utiliser [les particules de Yurikago](https://drive.google.com/drive/folders/1vWcNfbePvlvB32ocY_IiDF6d_nUl9w72), sélectionne la version **黒背景** sur fond noir. La version **青背景** sert de démonstration. La licence autorise la modification et l’utilisation dans des vidéos, y compris commerciales. Elle interdit de redistribuer le fichier brut. Un projet **.hime** avec médias contient ses fichiers sources, garde-le pour ton usage et partage la vidéo exportée.

## Améliorer l’image et animer les bandes
Dans **Cadrage → Netteté et agrandissement**, les nouveaux projets démarrent en **Auto**. Hime examine chaque photo sur ton appareil. Il éclaircit les ombres, atténue le grain des aplats et corrige une dominante quand l’image le justifie. Il préserve les traits noirs et les blancs purs. Une photo déjà nette et équilibrée peut rester intacte. Les GIF et les vidéos gardent un réglage stable pour éviter les variations de luminosité entre deux images.

Pour raviver une photo ou une vidéo, choisis **Éclat**. Le studio éclaircit les tons moyens et renforce les couleurs peu saturées sans lisser les traits. Si un visage paraît trop clair, baisse **Intensité**. **Avant** permet de vérifier le résultat sur le même plan.

Si les aplats de couleur fourmillent en mouvement, monte la **Réduction du grain** sous **Éclat**. Commence à 40 % et compare les cils ou un trait fin à la même seconde avec **Avant**. Le réglage est à 0 % sur les anciens projets.

Dans **Montage → Montage photo**, le bouton **Qualité auto · Ajuster** ouvre ces réglages. En mode **Auto** ou **Éclat**, sélectionne une photo dans le montage. Si la peau tire vers le vert, pousse **Teinte** vers le rose. Si elle paraît trop rose, déplace le curseur vers le vert. Chaque photo garde sa correction. En **Clair-obscur**, le reflet se déplace sur le côté pendant l’ouverture de l’iris.

Pour régler toi-même le rendu, essaie **Douceur** pour atténuer le bruit, **Relief** pour préciser les détails ou **Anime** pour renforcer les contours. Ajuste **Intensité** et compare avec **Avant**. La comparaison change seulement l’aperçu. L’export conserve le traitement choisi. Tout se fait sur ton appareil, sans IA générative. Les détails absents de la source ne peuvent pas être récupérés et une intensité excessive peut accentuer les traces de compression.

Dans **Mise en page → Couleurs**, règle **Opacité du fond**. À 100 %, tu conserves le rendu du modèle. En baissant le curseur, tu laisses davantage apparaître ta photo ou ta vidéo. Sans média, le fond s’éclaircit jusqu’au blanc. Après avoir choisi une couleur pour l’accent ou le texte, règle son intensité pour retrouver progressivement la teinte du modèle.

Dans **Mise en page → Vibrations**, choisis **Doux** ou **Énergique** et lance la lecture. Modifie l’amplitude, la vitesse et la direction. La photo ou la vidéo bouge derrière les paroles. Sur un aplat opaque, un reflet rend le mouvement visible. Réduis l’opacité du fond pour retrouver le mouvement de ton image. **Suivre les basses** module les vibrations dès que l’analyse est prête. **Mouvement lent** contrôle le panoramique séparément.

Dans **Mise en page → Bandes**, choisis **Droites** ou **Ondulées**. **Auto · coupes et musique** suit les raccords du montage et les accents du son. Pour privilégier un seul signal, choisis **Temps forts** ou **Basses**. Le curseur **Épaisseur des bandes** indique l’épaisseur au repos de chaque bord, entre 0 et 30 %. Réduis **Mouvement au rythme du son** à zéro pour garder une épaisseur fixe.

Pour adoucir les bords, règle **Opacité des bandes** puis **Fondu vers l’image**. À 0 %, le bord reste net. À 100 %, le dégradé couvre toute l’épaisseur. **Opacité en fin de fondu** fixe la part d’opacité qui reste côté image. Essaie 80 % d’opacité, 90 % de fondu et 0 % en fin de fondu pour obtenir un bord transparent.

## Terminer la vidéo et les paroles

**Effets → Fin de la vidéo** propose une coupe directe, un fondu noir ou blanc et un disque qui rentre dans sa pochette. Le final se joue sur les dernières secondes, même avec un seul morceau ou un extrait. Les nouveaux projets commencent avec un fondu au noir de deux secondes. Les anciens projets gardent la coupe directe.

**Signature étoilée sur fond noir** prépare un final de 2,5 secondes avec netteté progressive et reflet. Dans **Signature → Affichage**, tu peux aussi choisir les changements de morceau, les temps forts ou un intervalle régulier. **Verre transparent** laisse lire la scène à travers les lettres.

Dans **Paroles**, le réglage de fin applique un fondu, une montée, un resserrement ou aucune animation au dernier texte de chaque morceau. Si tu coupes au milieu d’une phrase, le studio respecte les repères disponibles. Un silence sans repère peut demander une correction manuelle. Avec **Négatif**, active l’inversion pour ajuster sa teinte et le mélange.

## Réutiliser une signature et un style

Dans **Signature → Animation**, choisis **Plume** pour faire apparaître ton nom sur le fond choisi. Le lettrage « hime » en **Serif italique** avec le rendu **Classique** se trace à la main, puis le point du « i » apparaît. Pour un autre nom, le studio le révèle progressivement. **Focus étoilé** fait briller un détail du lettrage. Pour un générique sobre, active **Une seule fois, puis signature fixe** et vérifie le résultat avec **Lire la fin**.

Dans **Signature → Animation**, **Révélation douce** dévoile progressivement le texte ou le logo avec un bord diffus. **Cœur en tracé** dessine un cœur fin au-dessus du nom. **Liseré nacré** balaie le contour des lettres de reflets colorés.

Dans **Signature**, saisis ton nom ou ajoute un logo. **Taille** descend à 5 % et **Opacité** à 1 %. Le passage d’un coin au centre conserve la taille, dans la limite de la place disponible. Le rendu **Classique** laisse les lettres sans bordure. Ouvre **Mes signatures** pour enregistrer le texte, le logo et les réglages ensemble ou les réutiliser dans un autre projet.

Dans **Position**, choisis **Sur la pochette · en haut à droite**. Le texte ou le logo suit le coin de la pochette, même inclinée. Sans pochette, il se place dans le coin supérieur droit de la vidéo.

**Reflet de lumière**, **Tracé lumineux**, **Cascade**, **Écho de mouvement**, **Orbite étoilée**, **Comète dorée**, **Ailes de lumière**, **Constellation** et **Prisme RVB** fonctionnent sur le texte et les logos. Dans **Mouvement et aperçu**, clique sur la vignette pour revoir l’effet sans déplacer la vidéo. Ajuste la durée du cycle de 2 à 12 secondes ou choisis **Un seul cycle par apparition**. Le modèle garde ces réglages.

**Transparent** laisse voir l’image à travers ton texte ou ton logo. **Négatif** inverse les couleurs sous la signature. **Négatif transparent** en mélange une partie avec l’image d’origine. Ces deux rendus transparents utilisent 34 % de l’opacité choisie. Pour une inversion plus forte, choisis **Négatif** puis règle **Opacité**.

Dans **Mouvement et aperçu**, ajoute une ondulation douce, un balancement ou un souffle à l’effet choisi. Pour signer uniquement les dernières secondes, choisis **Affichage → À la fin**, puis règle la durée et le fondu, le glissement ou le zoom. La durée correspond au temps de la vidéo exportée, même en mode Nightcore. Si les deux apparitions se chevauchent sur un clip court, la signature reste visible entre elles.

Les paroles et la signature proposent cinq nouvelles polices locales, **Manrope**, **Bebas Neue**, **Bodoni Moda**, **Caveat** et **Barlow Condensed**. Tu peux choisir une police différente dans chaque onglet.

Dans **Effets → Mes styles**, enregistre l’apparence de la playlist et la cadence du morceau sélectionné. Le rappel s’applique à tous les titres et laisse les médias, les paroles et la signature en place. Tu peux revenir en arrière avec **Annuler le style**. Les deux bibliothèques de modèles restent dans ce navigateur sur cet appareil. La sauvegarde du projet conserve les réglages appliqués.

## Écouter et relire

Dans **Projet → Qualité de l’aperçu**, choisis la cadence maximale adaptée à ton appareil. **Automatique** vise 30 images par seconde. **Léger** vise 24 images par seconde et limite le grand côté à 720 pixels pendant la lecture. **Haute cadence** vise 60 images par seconde pour examiner les mouvements rapides. Ce choix reste dans ton navigateur. La vitesse du morceau, la définition et la cadence de l’export ne changent pas.

Quand tu déplaces le curseur, le studio allège temporairement l’image. Relâche-le en pause pour retrouver le détail. Lors d’un fondu entre deux titres qui utilisent la même vidéo, les deux extraits continuent chacun à leur propre position.

Pour monter une longue playlist ou travailler sur un appareil moins puissant, active **Paroles → Synchro → Calage léger** avant d’ajouter les sons. Le studio laisse les morceaux sans texte tranquilles. Pour les paroles collées, il estime les départs sur le son sans charger les modèles vocaux. Les repères importés et les corrections manuelles sont conservés.

Le studio vérifie les départs tardifs et cherche où le chant s’arrête quand la basse continue. Ces repères restent des estimations. Les fins de mots mesurées servent aussi à couper le surlignage et à dater les sous-titres automatiques sans fin explicite.

Le choix s’applique à toute la playlist et reste enregistré dans le fichier `.hime`. Désactive l’option pour affiner les estimations avec la reconnaissance vocale, activée par défaut. Vérifie les entrées à l’écoute, surtout quand l’accompagnement couvre la voix.

Sur les longues chansons, **Paroles → Synchro → Ajuster les repères** affiche 40 lignes à la fois. Utilise **Au curseur** pour revenir au passage que tu écoutes. La navigation fonctionne aussi avec le filtre des passages à vérifier.

Le studio prépare le plan suivant pendant la lecture, même si les deux extraits viennent du même fichier vidéo. Pour comparer plusieurs styles de montage, garde tes vidéos dans le projet. Le studio réutilise les scènes déjà analysées tant que les mêmes fichiers sont disponibles.

Sous l’aperçu, règle le volume de 0 à 100 % ou utilise le haut-parleur pour couper et rétablir le son. Le niveau et le mode muet sont mémorisés dans ce navigateur. **Boucle** rejoue la playlist. Pendant le calage d’un mot, la boucle de la phrase est prioritaire. Ces commandes ne modifient ni le volume ni la durée de l’export.

Dans **Paroles → Synchro → Ajuster les repères**, le filtre des lignes à vérifier signale les phrases très courtes, les chevauchements, les mots hors de leur ligne et les passages difficiles à lire. Les alertes de vitesse sont indicatives.

### Écouter en 3D ou en 8D

À côté du volume, ouvre **3D / 8D**. Essaie les effets au casque sur un passage avec une voix bien centrée.

- **Original** conserve le son du montage. C’est le réglage de départ.
- **Scène 3D** élargit la stéréo avec de légères réflexions, même sur une source mono.
- **Orbite 8D** fait tourner le son autour de toi. Règle **Un tour en** de 4 à 30 secondes. Un tour de 20 secondes est plus lent qu’un tour de 8 secondes.

Ajuste **Profondeur** pour doser l’effet. À 0 %, tu retrouves le son d’origine. Tu peux aussi basculer sur **Original** pendant la lecture sans perdre tes réglages. Le projet enregistre ton choix pour toute la playlist, les extraits et la vidéo exportée. La sortie reste stéréo.

## Préparer toute une playlist

À partir de deux titres, ouvre **Paroles → Texte et langues**. Dans **Toute la playlist**, choisis la langue et clique sur **Trouver et traduire**. Le studio traite d’abord les textes disponibles. Il cherche ensuite les paroles manquantes sur LRCLIB à partir des titres et artistes, sans envoyer de son. Il garde les repères et les corrections déjà présents. Le calage vocal des nouvelles paroles peut continuer après la recherche.

Dans **Options**, tu peux limiter le traitement à la recherche ou à la traduction, ou ajouter une deuxième langue. Chaque titre conserve son original. Si l’original est déjà dans une des langues choisies, seule l’autre est traduite. Une traduction existante conserve sa place, même sans indication de langue. **Remplacer les autres traductions** libère les places nécessaires à ta demande. Un brouillon en cours reste protégé.

Le studio propose la traduction locale quand le navigateur la prend en charge. **Continuer** autorise le premier téléchargement si nécessaire. Sur un appareil incompatible, le bouton propose la recherche seule. Pour utiliser le service en ligne, choisis **Trouver et traduire** puis **MyMemory en ligne** dans **Options**. Les mêmes conditions de confidentialité et de quota que pour un seul titre s’appliquent à l’ensemble. Le studio réutilise les phrases répétées pendant le traitement.

**Arrêter** conserve les titres terminés. Dans le bilan, clique sur un titre pour choisir une version ou préciser sa langue. **Réessayer les titres à vérifier** reprend les titres restants avec les réglages affichés. **Annuler les traductions** retire les changements du dernier traitement et de ses reprises, sauf si tu as retouché les pistes entre-temps. Les paroles récupérées restent disponibles. Le bilan et l’annulation de la playlist restent accessibles jusqu’au prochain traitement ou à la fermeture du projet.

## Trouver les paroles en un clic

Dans **Paroles**, choisis **Trouver les paroles**. Le studio lit les informations du fichier ou son nom, puis cherche le titre et l’artiste sur [LRCLIB](https://lrclib.net/docs). Le son reste sur ton appareil. Si la version correspond sans ambiguïté au morceau et que le champ est vide, le studio importe le texte et les repères disponibles. **Annuler l’import** permet de revenir en arrière.

À l’import, le studio lit les paroles intégrées aux fichiers ID3, M4A, MP4, FLAC, Opus et Vorbis. Si tu ajoutes aussi des sous-titres du même nom, ils ont la priorité. Les repères complets et cohérents restent en place, même hors connexion. Le studio reconnaît aussi les mentions de vitesse telles que « accéléré », « slowed » et « 1.25x ».

Le studio écarte les fiches dont les paroles dépassent la durée annoncée et regroupe les rééditions compatibles. Si plusieurs versions restent possibles, il écoute le chant localement. Pour un extrait de 90 secondes ou moins, il commence par le début et examine les passages suivants si nécessaire. Dès que plusieurs phrases permettent de situer l’extrait dans le morceau complet, il garde les paroles du passage et ajuste leurs horaires. Un clic sur **Trouver les paroles** pendant la recherche automatique laisse l’analyse en cours continuer.

Lorsque le chant contredit le nom du fichier, le studio peut vérifier d’autres interprètes du même titre. S’il ne confirme aucune version, il privilégie la transcription locale sur une piste vide. Le nom du fichier peut rester affiché. Il ne garantit pas que le morceau a été identifié. Aucun son ni mot reconnu ne part sur LRCLIB. La première écoute peut prendre du temps. Le calage léger et la recherche groupée de la playlist restent sans écoute automatique.

Si plusieurs versions restent possibles, en choisir une affiche un **essai sur la vidéo**. À l’arrêt, l’aperçu rejoint une phrase si le curseur est dans un silence. Pendant la lecture, le morceau continue sans saut. **Appliquer** confirme le choix et affiche les paroles. **Prendre les repères seuls** conserve tes mots si les lignes correspondent. Tu peux revenir à l’original sans modifier le texte enregistré. Si les durées diffèrent, **Ajuster la durée** permet de préciser un extrait ou une vitesse compatible. Dans **Titre et artiste**, appuie sur Entrée pour relancer la recherche après une correction.

Le studio reconnaît aussi les doubles noms d’artiste. Avec un fichier nommé `JISOO (지수) Addicted.mp3`, il cherche **Addicted** de **JISOO** et tient compte de l’alias **지수**. Il compare le titre, l’artiste, la version et la durée. Plusieurs éditions avec le même texte peuvent correspondre au même morceau. En cas d’homonymie ou de reprise, vérifie l’artiste proposé avant l’import.

Quand LRCLIB fournit des horaires mot par mot au format Lyricsfile, le studio les vérifie par rapport aux lignes synchronisées. Si les mots ou les horaires divergent sur une ligne, celle-ci garde les repères du LRC.

### Corriger une transcription automatique

Si l’introduction est bruyante, la détection automatique de la langue peut comparer plusieurs passages. Tu peux aussi choisir la langue dans **Titre et artiste**. La transcription locale filtre les indications de musique, les crédits parasites et les répétitions anormales. Si elle ne trouve aucune parole fiable, vérifie le titre et l’artiste puis relance **Trouver les paroles**.

À la réouverture d’un projet, une ancienne transcription automatique entièrement répétitive et jamais retouchée peut être mise de côté. Dans **Paroles → Texte et langues → Ancienne transcription écartée**, tu peux relire cette copie et récupérer les phrases utiles dans **Texte**. La copie reste hors de l’aperçu, des traductions et de la vidéo. Les paroles importées et les corrections manuelles sont conservées.

## Afficher deux ou trois langues ensemble

1. Dans **Paroles → Texte et langues → Sous-titres multilingues**, vérifie la langue proposée pour le chant. Choisis la traduction principale, puis éventuellement une **3e langue**. Une seule pression sur **Traduire** lance les deux pistes.
2. **Sur cet appareil** utilise le [traducteur du navigateur](https://developer.chrome.com/docs/ai/translator-api). Le premier usage peut télécharger les langues. La disponibilité dépend de l’appareil et de la paire choisie. Le studio passe par l’anglais si nécessaire et si les deux paires sont disponibles.
3. **MyMemory en ligne** est facultatif. **Envoyer et traduire** et **Renvoyer les titres à vérifier** transmettent les phrases et les langues à ce service. Aucun audio n’est joint. Évite les textes privés et vérifie que tu peux transmettre les paroles. Consulte les [conditions de conservation et de partage](https://mymemory.translated.net/terms-and-conditions) et la [limite de 5 000 caractères par jour](https://mymemory.translated.net/doc/usagelimits.php). Dans le studio installé hors connexion, il faut aussi autoriser les services en ligne pour cet onglet.
4. **Corriger ou saisir une traduction** sert à rectifier les tournures, les noms et les jeux de mots, ou à ajouter de la phonétique à la main. Garde une ligne par phrase chantée. Une ligne vide laisse passer la phrase. Le bouton **Rétablir** annule la dernière modification des traductions du morceau.
5. Les pistes suivent les repères de l’original, y compris si tu ajustes les horaires. Le surlignage mot à mot reste sur le chant. Les traductions longues changent de page pendant la phrase. Si les paroles changent, le studio masque les pistes qui ne correspondent plus. **Afficher les traductions** les masque ou les réactive sans les effacer.

Dans **Sous l’original**, choisis l’une des deux traductions ou les deux ensemble. Le studio garde ce choix pour le morceau sans effacer les autres langues. Avec **Défilement**, les paroles et leurs traductions montent ensemble. Les traductions de la phrase suivante apparaissent sous celle-ci, même si une traduction manque sur la phrase précédente.

Les traductions appliquées sont conservées dans le projet et s’affichent à l’export vidéo. **Exporter .srt** télécharge les lignes du morceau aux temps d’origine, ensemble ou dans une seule langue. Pour le montage complet avec sa vitesse et ses fondus, ouvre **Description**, coche **Inclure les traductions dans le SRT de la playlist**, puis choisis **Sous-titres .srt**.

## Choisir une animation

### Faire suivre les paroles à un mouvement
Dans **Paroles → Suivi**, les flèches passent d’une phrase chantée à la suivante. Le curseur sous la phrase permet de retrouver un instant précis, au centième de seconde. La vidéo reste visible pendant les réglages.
1. Pour suivre un mouvement, mets la lecture en pause, clique sur **Suivre un point**, puis sur un détail contrasté de la vidéo ou du GIF, par exemple le bord d’une veste. Le studio analyse les images dans les deux sens et garde le trajet avec le projet. Le suivi se limite à la phrase, au plan courant et à dix secondes de trajet au total. **Placer le texte** fixe la phrase à un endroit précis, même sur une photo.
2. Ajuste **Gauche / droite** et **Haut / bas** pour décaler le texte par rapport au point. Le repère sélectionné change avec la lecture. Si le détail est perdu, le cercle devient orange. Mets la lecture en pause à cet endroit, choisis **Corriger ici**, puis clique sur le détail. Le studio ajuste le trajet autour de cet instant en conservant les autres points manuels.
3. **Annuler la modification** rétablit le dernier placement, décalage, retrait ou trajet avant correction, tant que tu restes sur le même morceau. Les repères et le tracé d’aide disparaissent en lecture et à l’export.
4. Active **Paroles derrière le sujet** et mets la lecture en pause sur une phrase. **Voir le masque** colore en turquoise le premier plan détecté dans l’aperçu. Si le sujet cache trop de lettres, réduis **Masquage**. Essaie **Reflet de la scène** pour faire apparaître la lumière du décor dans les lettres, ou **Ombre décalée** pour les doubler sur les accents. Ces options s’appliquent à la playlist. Les placements restent propres à chaque morceau.

Le détourage estime le premier plan à partir des contours et des couleurs sur une image réduite. Un sujet flou ou très proche du décor peut rester difficile à isoler. Sans contour fiable, le texte reste visible. Une disparition brève du point peut être compensée si le mouvement reste régulier. Si le détail reste invisible, le studio conserve sa dernière position fiable. Refais le suivi après un recadrage ou un changement du plan. Le suivi d’un GIF, WebP animé ou APNG nécessite un navigateur doté d’ImageDecoder.

### Comparer les animations

Le panneau **Paroles** regroupe le texte, les langues, la synchronisation et les animations. Les raccourcis en haut font défiler le panneau. Le lecteur réserve sa zone de paroles à l’animation. Pour choisir une autre position, ouvre **Taille et position** et coche **Sortir de la zone du modèle**. Le modèle Film et les placements manuels ou suivis utilisent directement la scène.

**Bloc** construit la phrase en capitales serrées sur plusieurs lignes. **Affiche** associe un mot dominant et un fragment en italique. **Murmure** révèle doucement une phrase fine et **Raccord** fait glisser de petits groupes de mots d’un côté à l’autre.

**Négatif XL** affiche un mot à la fois et inverse l’image à travers les lettres. **Superposé** place une phrase fine devant un grand mot. Choisis le dernier mot, un mot clé ou le mot chanté et règle la couleur et l’opacité du texte de fond.

Dans **Paroles → Animation → Animation des paroles**, la galerie de 62 animations s’ouvre dans le panneau de réglages et laisse l’aperçu visible. Active **Mon texte** pour comparer les effets sur la phrase en cours. **Pause** fige les vignettes. Un clic applique l’effet à la playlist.

Le filtre **Nouveaux** regroupe [24 animations inspirées des démos OriginKit](ANIMATIONS.md). Tu peux aussi taper leur nom français ou anglais dans **Trouver un réglage**. Par exemple, **Mise au point** et **Focus Reveal** ouvrent la même vignette.

Le curseur **Intensité de l’animation** va de 0 à 140 % pour ces effets. À 0 %, les lettres restent fixes et le guidage du karaoké reste disponible. Essaie 60 % pour un couplet dense ou 110 % pour un refrain plus marqué. Le réglage suit le projet et les styles enregistrés.

**Pastille** entoure l’initiale et décale les mots sur la diagonale. **Cristalline** ajoute des reflets aux lettres. **Plume** trace la ligne avec une pointe de pinceau. **Salve RVB** dispose les mots sur quatre rangées au maximum, puis écarte les franges colorées à la sortie.

**Duo** alterne les phrases à gauche et à droite avec une lune et une étoile. C’est la ligne suivante qui déclenche le changement de côté. Le studio ne distingue pas les chanteurs. **Trame** met en valeur le mot en cours avec une ombre découpée et des points d’imprimerie.

Avec **Défilement**, les paroles à venir montent depuis le bas et les lignes passées rétrécissent au-dessus de la phrase chantée. Le mouvement suit aussi les mots quand une phrase occupe plusieurs lignes. **Capsule** déplace un fond coloré sous le mot chanté, **Prisme** dessine un contour irisé et **Volet** révèle le texte verticalement.

### Régler le texte et le karaoké

Dans **Paroles**, le menu **Casse** règle le rendu sur les 62 animations. **Original** respecte les majuscules du texte saisi ou reconnu. **MAJUSCULES** et **minuscules** imposent ton choix. **Selon l’animation** reprend la typographie du style. Les mots et leurs horaires restent intacts.

Active **Karaoké** et choisis le guidage. **Mot chanté** colore le mot en cours. **Lettres progressives** avance à l’intérieur des mots. **Trait sous le mot** suit la voix avec une ligne. **Phrase entière** met en valeur la ligne active. Le choix automatique suit l’animation. La couleur se règle à côté de l’interrupteur.

Les traits décoratifs et le curseur de saisie sont désactivés à l’ouverture des anciens projets. Si tu les réactives dans **Animation**, le studio garde ce choix. Dans **Négatif**, réactive **Inverser le fond dans les lettres** pour que le remplissage suive la vidéo.

Pour varier le rendu, essaie **Opaline** pour les reflets nacrés, **Photogramme** pour le cadre de pellicule, **Papier plié** pour les mots en relief ou **Constellation** pour les étoiles.

Les repères internes LRC et VTT peuvent placer une syllabe au milieu d’un mot. Sans repères fournis, vérifie le calage à l’écoute dans **Ajuster les repères**. Les corrections restent possibles à la main.

## Recaler une phrase à l’oreille

Quand toutes les paroles sont en retard, ouvre **Paroles → Synchro**. Choisis un pas de 50, 100 ou 250 ms puis clique sur **Avancer**. Si elles arrivent trop tôt, clique sur **Retarder**. Pour une seule syllabe, utilise **Caler un mot**. Les pauses courtes entre des attaques distinctes sont mieux prises en compte sur les passages rapides. Un creux isolé pendant une note tenue ne suffit pas pour découper un mot.

Le calage automatique suit mieux les entrées rapides et ajuste la fin du surlignage quand le chant s’interrompt. Pour en profiter sur un ancien projet, garde une copie de tes corrections, désactive **Calage léger** puis choisis **Paroles → Synchro → Ajuster les repères → Relancer le calage automatique**. Vérifie à l’écoute les notes tenues et les reprises après un silence.

Dans **Paroles → Synchro → Ajuster les repères**, le départ d’une ligne accepte trois décimales en secondes. Avec **Annuler la dernière modification des paroles**, tu peux revenir sur plusieurs corrections du même morceau. Après une annulation, le marquage reprend à la ligne concernée. Le bouton **Ici** confirme aussi un mot estimé quand son départ est déjà juste.

L’historique des repères dure le temps de la session et conserve jusqu’à 32 corrections par titre, dans la limite de 512 lignes sauvegardées. Une action plus large conserve une seule annulation. Saisir ou remplacer le texte ouvre un nouvel historique.

Dans **Paroles → Synchro → Caler un mot**, choisis une ligne et clique sur le mot à déplacer. Le lecteur se positionne à son départ. **Écouter en boucle** rejoue uniquement la phrase. Le trait doré indique ce que tu entends, le fond violet désigne le mot à corriger. Décale-le avec **−50 ms** et **+50 ms**, saisis le temps du morceau en secondes ou utilise **Ici** pendant la lecture. La correction est limitée par les repères voisins. Pour déplacer toute la phrase, utilise **Ajuster les repères**.
**Exporter le LRC** enregistre les paroles du morceau sélectionné avec les départs de mots et les syllabes disponibles. Les lignes sans calage détaillé utilisent des estimations. Les temps restent ceux de la piste originale quelle que soit la vitesse choisie. Pour les sous-titres de la playlist montée, utilise le SRT de **Description**.

## Comparer les 22 styles de montage
Un style conserve le format et le modèle. Il règle la cadence du montage, les transitions, le traitement de l’image et l’animation des paroles. Pour changer uniquement les couleurs, coche **Appliquer seulement le filtre couleur** avant de choisir une vignette. Dans **Mise en page → Couleurs**, le **Filtre de couleur** permet aussi d’activer ou de suspendre ta propre teinte sans perdre son intensité.

Dans **Effets**, essaie **Cascade** ou **Minuit** pour le défilement, **Spectre** pour le contour irisé, **Éclair** ou **Alizé** pour suivre chaque mot et **Oblique** pour le volet.

Ces deux vidéos présentent les 16 premiers styles, huit par vidéo en 32 secondes.

- [Éclipse, Impact, Planche, Signal, Velours, Fluo, Vertige et Rivage](https://hime-lyrics-studio.formaskills-examens.workers.dev/exemples/Styles-Hime.mp4?v=60ab7cf131d6)
- [Brume, Aube, Reflet, Tunnel, Iris, Scope, Cabine et Cassette](https://hime-lyrics-studio.formaskills-examens.workers.dev/exemples/Styles-Hime-2.mp4?v=60ab7cf131d6)

Pour un vinyle, choisis **Mise en page → Disque vinyle**. Règle la rotation, la couleur et l’intensité du halo ou masque le disque. Dans **Cadrage**, déplace la pochette ou le fond. Avec **Projet → Créer une miniature**, enregistre l’image de ton choix en PNG.

Sous l’aperçu, **Ralenti** (0,85×), **Normal** (1×), **Nightcore** (1,25×) et le curseur de 0,70× à 1,50× modifient localement la vitesse et la hauteur du son. Les repères restent en temps d’origine. La vidéo, les paroles, les chapitres et le SRT suivent la vitesse choisie.

## Essayer une autre voix

Dans la colonne de gauche, choisis **Voix du morceau → Timbre**. Compare **Original** et **Effet** avec **Deep**, **Velours** ou **Intense**, puis clique sur **Appliquer**. Le tempo reste constant. Sur une piste mono, l’effet touche tout le son. Sur un mixage stéréo, l’isolation du chant est approximative. **Rétablir l’original** annule l’effet.

Dans [l’atelier de chant](https://hime-lyrics-studio.formaskills-examens.workers.dev/?essai=chant&v=60ab7cf131d6), sélectionne la soprano ou l’alto et clique sur **Essayer avec l’autre voix**. L’autre piste sert de référence. Vérifie le passage proposé, puis clique sur **Garder cet extrait** pour pouvoir lancer la comparaison. [Crédits et repères des extraits de *Locus iste* · usage non commercial](exemples/chant/CREDITS.md).

La section **Voix du morceau** réunit le choix du son, la référence et l’écoute. Le premier calcul local dépend de ton appareil. Si tu modifies le mixage du même passage, le studio réutilise la conversion en mémoire tant que la source, la référence et les réglages de conversion restent identiques.

Dans **Voix du morceau → Autre voix**, sélectionne le morceau à transformer, puis **Voix de référence · local**. Utilise une référence que tu es autorisé à employer, avec une seule personne qui chante dans un registre proche du morceau.

1. Clique sur **Fichier** ou **Playlist**. À l’ouverture d’une nouvelle référence de plus de 4 secondes, le studio cherche un passage de 4 à 12 secondes qui contient des notes chantées et des variations de hauteur ou d’intensité. Vérifie surtout le choix si une introduction instrumentale précède la voix.
2. Clique sur **Écouter la sélection**. Déplace les bords sur l’onde ou règle le début et la fin. Tu peux garder de 0,5 à 25 secondes. **Proposer un passage** retrouve la sélection automatique. **Rétablir ma sélection** permet de revenir à celle que tu avais avant la proposition.
3. Si la référence contient de la musique, clique sur **Isoler la voix**. Le calcul se fait sur ton appareil. Compare avec **Revenir à l’original**, puis **Utiliser la voix isolée**. Un extrait isolé déjà enregistré se rouvre tel quel. Si tu déplaces les bornes dans l’audio source, relance l’isolation. Clique sur **Garder cet extrait** avec la version souhaitée. Coche **Inclure la source complète dans le projet pour redécouper plus tard** si tu veux pouvoir déplacer la sélection hors de cet extrait.
4. Dans **Audio du morceau**, indique si le morceau à transformer contient un accompagnement ou si le chant est déjà isolé. Ce choix est indépendant du traitement de la référence.
5. Laisse **Fidélité renforcée** activée et commence par un essai de 4 secondes. Coche **Boucle A/B**, puis lance **Chant**. La lecture commence sur **B · Chant converti**. Passe à **A · Chant initial** au milieu d’une note pour comparer les timbres sans relancer le calcul. Essaie ensuite **Mix** pour comparer avec l’accompagnement. Clique sur le bouton d’arrêt quand tu as fini.
6. Si la voix d’origine s’entend encore dans le mix, écoute **l’instrumental**. Dans **Réglages du timbre et de la hauteur**, essaie **Effacer la voix d’origine → Maximal**. Reviens à **Fort** si les instruments perdent du relief.
7. Si la conversion te convient, applique-la. Le studio conserve les versions déjà enregistrées dans ton projet. Pour profiter des corrections sur un ancien morceau, refais la conversion. **Rétablir l’original** permet ensuite d’annuler le remplacement.

**Fidélité renforcée** compare le timbre produit à la voix importée, puis teste une correction des différences restantes. Le studio évalue aussi la répartition des harmoniques et du souffle. Il garde le premier essai si les autres dégradent trop les notes ou ne rapprochent pas assez le timbre de la référence. Tu peux décocher l’option pour accélérer le calcul. L’audio reste sur l’appareil.

Sur un extrait de 4 ou 8 secondes, le studio peut réutiliser directement l’essai retenu. Sur une chanson longue, le réglage se fait sur 3 secondes de chant avant la conversion du morceau entier. Le choix peut donc varier selon le passage. Si tu demandes de monter ou descendre d’une octave, la comparaison automatique des timbres est désactivée.

Le moteur local surveille les notes qui décrochent sur les passages tenus et s’aide de la mélodie d’origine pour les stabiliser. Il laisse les changements d’octave demandés intacts. Sur les passages corrigés, on peut encore reconnaître une partie du timbre initial.

La conversion adapte le timbre de l’interprétation. La ressemblance dépend de la voix, de la mélodie et de la qualité de la référence. Une prise parlée, des chœurs ou un accompagnement très présent peuvent laisser des traces. Si le résultat est peu convaincant, essaie d’abord une autre phrase chantée, sans saturation.

### Le narrateur

**Le narrateur** est une référence vocale intégrée à Hime pour les essais. Tu peux la sélectionner dans **Voix du morceau → Autre voix** pour essayer la conversion sans importer de référence.

## Préparer une publication

Dans **Description** ou **Exporter → Droits YouTube**, indique pour chaque morceau l’origine des droits et, si nécessaire, le crédit demandé. Le studio inclut le crédit dans la description et garde le statut dans ton projet. Conserve tes licences et tes justificatifs séparément. Cette liste sert de rappel et ne vérifie pas les droits à ta place.

Changer la hauteur ou la vitesse d’un titre ne garantit ni sa [monétisation](https://support.google.com/youtube/answer/1311392?hl=fr) ni l’absence de [réclamation Content ID](https://support.google.com/youtube/answer/6013276?hl=fr). Utilise des compositions et des enregistrements que tu peux exploiter ou consulte la [bibliothèque audio de YouTube](https://support.google.com/youtube/answer/3376882?hl=fr). Respecte les mentions demandées pour chaque piste.

Dans **Exporter la vidéo**, sélectionne le réseau et prépare le titre, la description et les hashtags avant le rendu. Tu peux garder un texte différent pour chaque plateforme. Après le rendu, **Modifier** permet de relire la fiche. Choisis ensuite le réseau dans **Partage rapide**. Rien ne part automatiquement à la fin de l’export.

- **Copier et ouvrir YouTube** copie la description. Sélectionne ta vidéo téléchargée sur YouTube, colle la description, puis reviens au studio pour **Copier le titre**.
- Sur **TikTok**, **RedNote** et **Instagram**, le bouton copie le titre et la légende ensemble. Connecte-toi si nécessaire, sélectionne ta vidéo et colle la légende. Si l’onglet est bloqué, utilise le lien proposé. La publication se confirme sur la plateforme.
- Si **Partager la vidéo avec une application** apparaît, choisis l’application et vérifie qu’elle a repris le texte avec la vidéo.

### Envoyer directement sur YouTube

Cette option nécessite une connexion, un fichier vidéo accessible au studio et un identifiant client Google OAuth. Tu peux utiliser la copie et l’ouverture de la plateforme sans configurer OAuth.

1. Avant le rendu, choisis **YouTube → Configurer l’envoi direct sur YouTube**. Utilise **Créer un client Web** dans un projet Google avec YouTube Data API v3 activée. Ajoute l’origine JavaScript indiquée dans le studio. Pour le studio hébergé, c’est `https://hime-lyrics-studio.formaskills-examens.workers.dev`, sans chemin. Saisis uniquement l’identifiant client public. Ne colle jamais de clé secrète.
2. Clique sur **Activer la connexion Google**. Vérifie le titre, la description, le public visé et la déclaration de contenu modifié. La visibilité est **Privée** par défaut. Vérifie tes droits sur le son et les images.
3. Le bouton d’envoi indique la visibilité choisie. En cliquant dessus, tu choisis le compte Google de ta chaîne et autorises l’envoi de la vidéo et des informations affichées. Vérifie ensuite la visibilité effective dans YouTube Studio. Si tu utilises **Annuler l’envoi**, vérifie aussi la chaîne avant de réessayer pour éviter un doublon.

Si la connexion est refusée ou que le quota du projet est épuisé, conserve la vidéo et utilise **Copier et ouvrir YouTube**.

## Services en ligne
Le montage et le rendu sont locaux. La recherche de paroles transmet à LRCLIB le titre et l’artiste, sans le son, et se règle dans **Paroles → Texte et langues → Titre et artiste**. La recherche externe de voix envoie les mots saisis à Openverse. Sur demande, AudD reçoit jusqu’à 12 secondes du morceau. **Seed-VC** envoie le chant isolé et la référence à Hugging Face.

## Hors connexion et tests

Ouvre **Projet** puis **Utiliser hors connexion**. Le pack complet occupe environ 166 Mio, exemples inclus. Lors d’une mise à jour à la même adresse, le studio vérifie chaque fichier déjà présent et récupère seulement les fichiers manquants ou modifiés. Si un modèle ou un exemple est indisponible à la première installation, le studio installe la version allégée qui reste accessible. Une mise à jour incomplète conserve la version déjà prête. Si l’espace manque lors de la première installation, le mode léger conserve le montage et l’export hors connexion avec environ 11 Mio. Les deux vidéos de styles nécessitent alors une connexion. Si la place est encore trop limitée, le mode **Studio seul** conserve les outils de montage et d’export. Dans ce dernier mode, les exemples de chant, le projet de démonstration et la page tout-en-un demandent aussi une connexion. Dans les deux modes allégés, la transcription et la conversion par modèle demandent une connexion pour accéder aux modèles publics ou l’utilisation du ZIP complet. Pour rechercher une mise à jour, utilise **Vérifier le hors connexion** en ligne. Si le studio annonce une mise à jour prête, ferme les onglets du studio après sauvegarde puis rouvre-le. Pour garder aussi les modèles dans le navigateur, libère de l’espace et clique sur **Ajouter les modèles hors connexion**. Si une interruption survient, la première installation peut reprendre les fichiers déjà vérifiés de la même version. Une fois le studio installé en local dans le navigateur, les services distants restent désactivés à l’ouverture. Pour les utiliser avec une connexion, coche **Autoriser les services en ligne dans cet onglet**. Cette autorisation expire au rechargement.

Pour utiliser un dossier autonome, télécharge et extrais `Hime-hors-ligne.zip`, puis ouvre `Lancer-Hime.cmd` sous Windows ou `Lancer-Hime.command` sous macOS. La page tout-en-un contient l’interface et les workers. Les modèles volumineux restent dans les dossiers du kit.

Depuis la racine du dépôt, lance `HIME_LONG=1 node --test tools/*.test.cjs` avec Node 22 ou plus récent. La variable ajoute un contrôle de dix minutes. Pour inclure la vidéo comparative, utilise `HIME_LONG=1 HIME_STYLES=1 node --test tools/*.test.cjs`. Les comparatifs sont créés dans le sous-dossier de rendu sous les noms `Styles-Hime.mp4` et `Styles-Hime-2.mp4`. Le générateur du projet d’essai se lance avec `node tools/demo.cjs`. Pour activer les tests de rendu, installe `@napi-rs/canvas` et rends FFmpeg et ffprobe disponibles. Les tests utilisent les deux extraits de chant, des signaux synthétiques et des réponses de services simulées. Les MP4 de test utilisent FFmpeg. Vérifie aussi l’encodeur du navigateur et les modèles sur tes sources.

Pour produire le comparatif de 32 secondes des quatre premiers montages automatiques, exécute `HIME_AUTO=1 node --test --test-name-pattern="quatre montages automatiques" tools/studio.test.cjs`. Le rendu `Montage-Hime.mp4` utilise le son et les quatre vidéos de démonstration du dépôt. Chaque style dure huit secondes.

## Déploiement

Le [déploiement Cloudflare](cloudflare/README.md) réunit les fichiers publics et le relais d’import. Pour mettre à jour le site, lance `npx wrangler deploy` depuis la racine du dépôt avec le compte Cloudflare propriétaire. Pour automatiser les publications, relie le Worker existant à ce dépôt dans **Settings → Builds**. L’utilisation du studio ne nécessite aucun compte Cloudflare.

Pour les projets déjà enregistrés à l’ancienne adresse, GitHub Pages publie aussi la racine de la branche `claude/great-ride-bo764p`. Pour reproduire cette configuration, ouvre **Settings → Pages**, sélectionne **Deploy from a branch**, la branche concernée et **/ (root)**, puis valide avec **Save**.

Après une modification des sources, lance `python3 tools/build.py` dans une copie complète du dépôt. Le script actualise les liens versionnés dans `index.html`, puis reconstruit `Hime-Lyrics-Studio.html`, `offline-assets.json` et la version de `sw.js`. Le script met aussi à jour les liens du studio et des essais dans les guides Markdown. Le paramètre `v` reprend les 12 premiers caractères de l’empreinte de la version. Le paramètre `essai` continue de choisir la démonstration. Publie les guides et les fichiers générés avec les sources, puis contrôle les versions Cloudflare et GitHub Pages ainsi que le kit hors connexion.

Pour une copie partielle sans les modèles binaires, `python3 tools/build.py --reuse-models` réutilise les tailles et empreintes des modèles absents. Utilise cette option uniquement si les modèles du dépôt restent ceux de la version de départ. Le mode normal relit tous les fichiers. Le navigateur vérifie chaque téléchargement lors de la préparation hors connexion.

## Vérifications et retour arrière

Consulte [le rapport de recette](RECETTE.md). Pour revenir à la version précédente, sauvegarde les projets avec leurs médias. Rétablis le contenu de la [révision de départ](https://github.com/himehitmann/karaoke/commit/5855377b71cc2c8c23d9fe6df91d4aef12d350ab) dans un nouveau commit et vérifie les tests avant de publier sur la branche de Pages. Conserve une copie des projets récents pour préserver leurs nouveaux réglages. Pour les appareils configurés hors ligne, rouvre le studio en ligne et actualise l’installation depuis **Projet**.
