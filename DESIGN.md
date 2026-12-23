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
