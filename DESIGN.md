# DESIGN.md : Carte rando

## Ambiance
Outil de terrain, comme carte-ski : téléphone, plein soleil, réseau faible. La carte reste dégagée.

## Couleurs (`css/style.css`, thèmes clair et sombre)
`--foret` action principale, `--encre` texte, `--gris` secondaire, `--trait` séparateurs, `--alerte`, `--danger`.
Tracé framboise `#b4235a` liseré de blanc, refuges vert, position bleue.

## Règles
- Français partout. Zones tactiles de 44 px. Contraste AA.
- Pas de compilation ni de nouvelle dépendance ; ni `style="…"` ni `onclick="…"` (CSP).
- Un état n'est jamais signalé par la couleur seule.
- Ne pas publier sur `main` sans accord.
