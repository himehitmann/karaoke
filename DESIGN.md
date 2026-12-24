# Hime · interface du studio

Le montage reste au centre. Les couleurs de l’interface ne modifient jamais celles du fichier exporté.

## Repères visuels

- Le fond graphite (#0d0e10) distingue le cadre du studio des panneaux (#191a1e). Le corail (#ffa586) identifie la lecture, la sélection et l’export. La position de lecture reste identifiable par un trait blanc.
- DM Sans sert aux commandes, Instrument Serif au nom Hime et IBM Plex Mono aux durées. Les polices sont locales.
- À partir de 1 200 × 640 px, la barre d’outils verticale reste visible pendant le défilement. Les fenêtres plus petites reprennent deux rangées d’onglets.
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

Le panneau sépare les plans visibles du prochain choix de rythme. La vignette entourée de corail suit le plan en cours. Les repères turquoise sur la forme d’onde indiquent les transitions de Musical, les blancs les coupes franches. Sur un petit écran, les légendes du rythme laissent la place au nom et au descriptif de la sélection.

Les onglets Vidéos et Montage partagent la sélection du morceau, les fichiers et leurs limites de découpe. Cliquer sur une vidéo dans la médiathèque ouvre le réglage de sa source. Cliquer sur un plan dans le panneau de montage déplace le curseur. L’action de création reste accessible pendant le défilement quand un autre rythme est sélectionné.
