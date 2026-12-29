# Carte rando

Une appli pour téléphone, sans compte ni compilation, en deux moments.

- **Préparer** (avec réseau) : chercher une randonnée balisée (GR, GR de pays, PR), voir relief et refuges, choisir la portion et les nuits, télécharger les cartes IGN.
- **En rando** (sans réseau) : carte précise le long du chemin, position GPS, alerte hors tracé, temps et heure d'arrivée jusqu'au prochain refuge, à l'étape du soir et à la fin, coucher du soleil.

Temps calculés à 4 km/h à plat, 400 m/h en montée, 600 m/h en descente, ajustés par l'allure choisie, sans les pauses.

## Limites

- Fonds de carte et relief : France (IGN). Le Plan IGN n'est pas la carte topographique 1:25 000.
- La recherche, la fiche et la création d'une rando demandent du réseau. Une rando créée et téléchargée fonctionne sans.
- Sur iPhone, ajouter l'appli à l'écran d'accueil **avant** de télécharger les cartes, et les vérifier en mode avion avant de partir.
- Sur iPhone, chaque icône de l'écran d'accueil a sa propre mémoire : créez et téléchargez vos randos depuis cette icône.
- Le GPS s'arrête quand l'écran est verrouillé : l'appli le garde allumé pendant le suivi, ce qui use la batterie.
- Tracés collaboratifs : gardez une carte papier et vérifiez l'ouverture des refuges.

## Lancer et publier

```sh
npm test
npx serve .
```

Publication : GitHub, **Settings > Pages > Deploy from a branch > main**.

## Données

Tracés © contributeurs OpenStreetMap (ODbL), via [Waymarked Trails](https://hiking.waymarkedtrails.org) et Overpass en secours.
Refuges © contributeurs [refuges.info](https://www.refuges.info) (CC BY-SA 2.0). Carte et altitudes © IGN.
Leaflet (BSD-2, `vendor/LICENSE-leaflet.txt`).
