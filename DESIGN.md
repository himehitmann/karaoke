# Hime · interface du studio

Le montage reste au centre. Les couleurs de l’interface ne modifient jamais celles du fichier exporté.

## Onde et l’accueil

La silhouette à trois crêtes évoque un fragment de forme d’onde. Ses deux yeux reprennent le symbole de pause et l’étoile rose rappelle le reflet qui suit les paroles. Le verre irisé mêle bleu glacier, lilas et rose, avec des inclusions pailletées. La pastèque utilise un grain plus diffus. Les zones de commande gardent un fond uni.

[Les bots de Libraries](https://libraries.dev/bots) et [le regard interactif de Bencho](https://bencho.dev/blocks/eye-tracker) ont servi de références. L’illustration d’Onde et les quatre décors ont été générés pour Hime. Les yeux sont dessinés en CSS. Leur position utilise le pointeur local, sans caméra ni enregistrement. Le suivi s’arrête pendant la lecture et l’export. Le bouton de pause sur l’accueil et la réduction des animations du système coupent aussi le clignement.

Le bouton principal de l’accueil ouvre un projet sans aucun média. Les anciens liens d’essai utilisent encore les exemples intégrés. Les images de la galerie servent à comparer les mises en page et restent hors du rendu du projet.

La liste **Mes projets** lit les résumés et les vignettes dans IndexedDB. Chaque projet utilise son propre stockage de médias et son journal de récupération. Le verrou du navigateur protège un projet ouvert dans un autre onglet. Une vérification de la dernière version enregistrée complète cette protection. La médiathèque montre les trois listes en même temps et les boutons de chaque image précisent son rôle.

## Repères visuels

- Le thème clair associe un fond bleu pâle (#edf1fa) à des panneaux blancs et un texte bleu nuit (#172343). Le bleu (#3158e6) identifie les actions principales. La lune donne accès au thème sombre. Le choix reste sur l’appareil.
- DM Sans sert aux commandes, Instrument Serif au nom Hime et IBM Plex Mono aux durées. Les polices sont locales.
- À partir de 1 200 × 640 px, la barre d’outils verticale reste visible pendant le défilement. Sur téléphone, les six outils tiennent sur une ligne à partir de 365 px en mode portrait. Sur les écrans plus étroits, ils passent sur deux rangées.
- Les trois vignettes montrent un groupe stable de compositions. Les flèches, les vignettes et la galerie utilisent le même sélecteur. Les exemples utilisent les réglages par défaut.
- Le graphique de lecture représente l’énergie du spectre déjà calculé. La barre simple reste disponible tant qu’un morceau manque dans le cache et sur les petits écrans.
- Les transitions de panneau durent 160 ms. Le réglage système de réduction des animations les désactive.

## Références de conception

[Frontend Design](https://github.com/anthropics/skills/tree/main/skills/frontend-design) a guidé le choix du symbole audio et la hiérarchie. Les guides typeset, colorize et polish d’[Impeccable](https://github.com/pbakaus/impeccable) ont servi à distinguer les rôles typographiques et les états de sélection.

Les exemples de [BoardUI](https://www.boardui.com/) et [Kobra](https://kobra.systems/) ont orienté la navigation et les commandes. [Bencho](https://bencho.dev/) et [Evil Charts](https://evilcharts.com/) ont inspiré le graphique. [Transitions.dev](https://transitions.dev/) a servi de référence pour les changements d’état. [Recent](https://recent.design/) et [Recordmee](https://recordmee.com/) ont été consultés pour les galeries. Les composants sont écrits localement en HTML, CSS et JavaScript.

## Portraits et références de montage

Le lecteur Écouteurs reprend le principe du téléphone incliné de [jaeyithree](https://x.com/jaeyithree/status/2136057586990588018). Le cadre, le compteur et la petite pochette du Viseur s’inspirent du lecteur de [mirageve](https://x.com/mirageve/status/2136114423567978534). Hime dessine les deux compositions à partir des médias et du son du projet.

Les animations s’inspirent des entrées typographiques de [Yurikago](https://x.com/Yurikago_55/status/2013085637134729373), des rangées de mots de [tanmraa](https://x.com/tanmraa/status/2135814565279793205) et du travail sur les reflets de [Fe_Glass](https://febrero-company.com/glass/en). Les signatures explorent trois autres pistes proposées par [Inoshita](https://x.com/Inoshita0427/status/2136039641581330606), [Cor](https://x.com/Cor_09_/status/2136062398901719320) et [Do1](https://x.com/Do1_1of1/status/2136140304705331337). Tous les dessins et les effets sont générés par Hime. Aucun pack ni module After Effects n’est embarqué.

La détection locale utilise les cascades LBP de [nagadomi](https://github.com/nagadomi/lbpcascade_animeface) et d’[OpenCV 3.4](https://github.com/opencv/opencv/blob/3.4/data/lbpcascades/lbpcascade_frontalface.xml), sous licences MIT et BSD à trois clauses. Les notices font partie de `portrait-models.js` et du fichier HTML autonome. Le script `tools/portrait-models.py` convertit les tables XML en tableaux JavaScript. Le studio ne télécharge aucun modèle pour animer les portraits.

## Montage musical

Le panneau sépare les plans visibles du prochain choix de rythme. La vignette entourée de bleu suit le plan en cours. Les repères turquoise sur la forme d’onde indiquent les transitions de Musical, les blancs les coupes franches. Sur un petit écran, les légendes du rythme laissent la place au nom et au descriptif de la sélection.

La liste Vidéos et le panneau Montage partagent la sélection du morceau, les fichiers et leurs limites de découpe. Cliquer sur une vidéo dans la médiathèque ouvre le réglage de sa source. Cliquer sur un plan dans le panneau de montage déplace le curseur. L’action de création reste accessible pendant le défilement quand un autre rythme est sélectionné.

## Montage photo

Dans la [référence de @zarqhall](https://www.tiktok.com/@zarqhall/video/7722933822421093654), les portraits circulaires se succèdent d’abord sur des halos colorés. Vers 4,5 s ils apparaissent ensemble. Les plans occupent tout l’écran vers 7,3 s et alternent zooms, trame, volets et flous directionnels. Les noirs tirent vers le bleu et certaines coupes de la seconde moitié s’accompagnent d’une forte hausse de luminosité. La signature blanche inclinée se précise sur fond noir après 12 s.

Carrousel adapte la première partie au nombre d’images. Impact alterne un volet et un filé tramé, avec une traînée courte pour garder le sujet visible. L’option Coupes douces atténue les mouvements. Le réglage Bleu acier refroidit les ombres et désature partiellement la scène. Le final étoilé utilise le nom ou le logo du projet. Les photos, les sons et les noms de l’edit d’origine restent extérieurs au studio.

Refrain et Fondu proposent deux autres rythmes. Le premier ramène l’image de départ lors d’une reprise. Le second laisse les plans respirer sur plusieurs mesures. Les quatre modèles partagent les mêmes cases. Le choix du format reste indépendant.
