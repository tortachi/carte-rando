# Carte rando (v2)

Préparer une randonnée en ligne, puis la suivre sans réseau. Appli web installable (PWA), sans compte ni serveur.

## Ce que fait l'appli

**Préparer (avec réseau)**

- Chercher un itinéraire à l'IGN et parmi les GR d'OpenStreetMap à la fois (« GR 107 », « gr107 »), ou importer un ou plusieurs GPX, KML, KMZ, TCX ou FIT (ou un ZIP qui en contient) ;
  choisir les tracés d'un fichier et les réunir, les trous remplis par un chemin de l'IGN ou signalés.
  Le GR français d'abord, ses homonymes étrangers dans un volet à part.
  Pour un GR, un lien mène à sa fiche sur gr-infos.com, où l'on peut télécharger une trace (usage privé : rien n'en est recopié).
- Sur Android, appli installée : ouvrir un tracé reçu par « Partager » → Carte rando. L'iPhone ne le permet pas.
- Ajouter une rando déjà marchée (GPX, TCX, FIT ou KML avec ses heures) : elle entre dans le carnet et les chiffres.
- Renommer ses randos, les ranger par étiquettes, les voir toutes sur la carte.
- Glisser le doigt sur le profil : altitude, pente et endroit sur la carte ; pentes raides colorées.
- Mesurer sur la carte : altitude, distance et direction.
- Aller à un lieu : col, village, ou coordonnées et lien de carte collés (`src/lib/coordonnees.ts`). Les lieux de la rando et les coordonnées se trouvent sans réseau.
- Proposer une boucle : un départ et une durée, jusqu'à trois idées par les sentiers de l'IGN (`src/lib/sources/boucles.ts`).
- Météo heure par heure les cinq premiers jours, à l'endroit et à l'altitude où l'on sera ; altitude du gel, neige, froid ressenti, UV.
- Niveau des rivières mesurées à moins de 8 km (Hub'Eau) : débit, tendance sur 24 h, écart avec l'habitude du mois.
- Corbeille : une rando retirée se reprend pendant 30 jours, avec sa trace et ses photos, sans ses cartes.
- Exporter en GPX avec altitudes, refuges, eau et passages délicats, d'un bloc ou un fichier par étape.
- Choisir ses calques : fond (Plan IGN, photos aériennes, OpenHikingMap, OpenTopoMap, IGN espagnol, carte de 1950), sentiers balisés, relief LiDAR, pentes, lieux. Relief et pentes IGN téléchargeables avec les cartes.
- Sentiers balisés (GR, PR) sans réseau, à moins de 2 km du tracé : enregistrés d'office avec la rando, un appui donne leur nom et leur balisage (`src/lib/balises.ts`).
- Photos aériennes et relief LiDAR à la finesse du téléphone (`src/lib/finesse.ts`), sauf en marche ou en économie de données : ils pèsent environ quatre fois plus.
- Garder une portion (du km … au km …), dans un sens ou dans l'autre.
- Voir le tracé sur le Plan IGN (courbes de niveau, relief) et son profil.
- Choisir ses nuits parmi les refuges à moins de 500 m, ou les faire proposer selon ses heures de marche par jour,
  en refuge gardé si possible.
- Lire la fiche de chaque refuge (téléphone, équipements, accès) et la météo prévue de chaque étape.
- Ouvrir la page du GR sur gr-infos.com.
- Repérer en chemin les points de vue, lacs, cascades, grottes, cols, monuments et points d'eau de l'IGN (⭐ : importants selon l'IGN).
- Voir le parcours en 3D et le survoler ; sans réseau aussi, une fois les données et les cartes téléchargées.
- Savoir quand chaque étape est au soleil ou à l'ombre des montagnes, et jusqu'à quelle heure au bout de l'étape.
- Consulter la source et la date de chaque donnée.
- Voir, pour chaque étape, l'heure limite de départ pour arriver de jour, pauses comprises.
- Voir les zones réglementées traversées (cœur de parc national, réserves, biotopes), avec les règles de bivouac et de chiens des parcs.
- Repérer les pentes raides (30° environ et plus) sur le parcours ou au-dessus ; carte des pentes de l'IGN.
- Temps de marche et difficulté (facile à très difficile) de chaque journée et de la rando, avec leur raison : effort et terrain, le pire des deux (`src/lib/cotation.ts`).
- Connaître la difficulté du chemin (T1 à T6) et ses passages délicats : échelles, câbles, gués, sentiers exposés ou peu visibles, avec leur kilomètre.
- Alertes du jour : vigilance de Météo-France pour les départements traversés, risque d'avalanche des massifs (novembre à mai), rappel des massifs fermés l'été dans le Sud. Gardées sans réseau, avec leur date.
- Venir en voiture : parkings près des deux bouts et, si le parcours n'est pas une boucle, comment retrouver sa voiture.
- Alpages traversés, et conduite à tenir devant un troupeau et ses chiens de protection.
- Plan B de chaque étape (`src/lib/planB.ts`) : s'arrêter plus tôt, rejoindre une route, ou un chemin plus bas cherché d'avance.
- Contourner un passage délicat, ou un tronçon fermé touché sur la carte, par les sentiers de l'IGN (`src/lib/sources/contourner.ts`).
- Points de vigilance (`src/lib/vigilance.ts`) : endroits à plus de 2 h d'une route, marche sur une route passante, routes d'accès fermées l'hiver, névés probables. Sentiers interdits ou en travaux d'après OpenStreetMap : aucune liste nationale des arrêtés n'existe.
- « Changé depuis le dernier contrôle » : météo, alertes et rivières, jusqu'à « C'est vu ».
- Étape bien plus dure que toutes les journées déjà enregistrées : signalée.
- Argent liquide à prévoir d'un distributeur à l'autre, dernière pharmacie avant longtemps (`src/lib/especes.ts`).
- Suivre ses réservations : à appeler, réservé, payé, prix et mot pour chaque nuit ; l'appli prévient si le plan ne tombe plus le jour réservé.
- Mes GR en plusieurs fois : ce qui est déjà marché d'un long itinéraire (« 212 km sur 900 »), et la suite à préparer en un appui.
- Cocher son sac : liste adaptée aux nuits, à la saison, à l'altitude, à la météo et à l'eau.
- « Prêt à partir ? » : cartes, données, jour, nuits, météo, eau, trains, sac, GPS et sauvegarde contrôlés d'un coup, avec le bouton qui règle chaque point.
- Tout sauvegarder dans un fichier (randos, sac, traces, photos, réglages) et le restaurer sur un autre téléphone.
- Prévenir un proche : message prêt à envoyer avec l'itinéraire, les nuits, le retour prévu et l'heure à partir de laquelle appeler le 112. En marche, l'appli rappelle qu'il attend des nouvelles. Elle n'envoie rien seule.
- Quel jour partir : les départs possibles classés d'après la prévision ; départ conseillé à la fraîche les jours chauds.
- Étapes à ajouter à son agenda (.ics) ; dupliquer une rando ; listes de sac à reprendre d'une rando à l'autre.
- Allures types (enfants, raquettes, trail) ; boucles avec une montée maximale ; texte agrandi.
- Mes randos en chiffres : distance, montée, jours et nuits par année, d'après les traces.
- Imprimer une fiche A4 (ou l'enregistrer en PDF) : étapes, téléphones des refuges, eau, routes proches, profil.
- Partager un parcours par lien : le tracé est écrit dans l'adresse, aucun serveur ne le reçoit (`src/lib/lien.ts`). Trop long, il part par fichier.
- Partager une rando préparée par fichier (sans les cartes, à retélécharger sur l'autre téléphone).
- Garder aussi la carte autour des échappatoires, des plans B et des refuges à l'écart ; retirer d'un appui les cartes des randos finies.
- Télécharger les cartes du parcours, avec le nombre d'images, la taille estimée et la place restante ; les supprimer sans perdre la rando.

**En rando (sans réseau)**

- « Me situer » : le GPS s’allume pour s’orienter, puis s’éteint seul après 2 min ou écran éteint. La dernière position reste, avec son âge. Sur un aller-retour, l'appli suppose que l'on a avancé, et propose l'autre passage.
- L'essentiel en premier : état du GPS, temps jusqu'à la nuit, orage, vent, eau, montée, puis les secours. Toucher un repère mène au détail.
- Hors du tracé (30 m par défaut, après deux relevés GPS de suite) : bandeau, direction du tracé (flèche avec la boussole, ligne sur la carte).
- Rejoindre le tracé par les sentiers, sans réseau : le plus rapide, et celui qui fait arriver le plus tôt à l’étape, avec distance, montée et temps (`src/lib/rejoindre.ts`).
- Avant un gué : la rivière mesurée la plus proche, et si elle monte.
- Dans le carnet, chaque journée face au temps prévu, pauses à part, et de quoi corriger ses réglages.
- Chemin déjà parcouru dessiné sur la carte, pour revenir sur ses pas.
- Temps restant jusqu'au prochain refuge, à l'étape du soir et à l'arrivée.
- Secours : bouton SOS toujours à l'écran en marche, coordonnées à dicter, appel au 112, SMS prérempli (114 ou un proche), et l'abri le plus rapide à rejoindre,
  en continuant ou en faisant demi-tour.
- Échappatoires : le chemin le plus rapide vers une route, par les sentiers, en pointillés violets sur la carte.
- « Quels sont ces sommets ? » : panorama dessiné tout autour de soi, avec le nom des montagnes visibles à 20 km à la ronde. Au centre, la direction du chemin.
- Boussole : la carte et le panorama tournent avec le téléphone.
- Passages délicats dans les 3 km, avertissement à moins de 300 m.
- Carte plus grande : glisser la poignée sous la carte, ou la toucher ; la hauteur choisie est gardée.
- Mes repères : poser un point avec une note (bivouac, eau, source à sec, danger), ici ou sur la carte. Imprimés sur la fiche, exportés et relus en GPX ; jamais dans une rando partagée.
- Montée en cours ou à venir : dénivelé, pente, durée, sommet. Lieux à voir dans les 3 km.
- Trace réellement marchée, exportable en GPX avec les heures, reliée par le tracé entre deux positions éloignées (`src/lib/relier.ts`).
- Profil avec « vous êtes ici », fiches refuges et dernière météo enregistrée.
- Carnet : photos placées sur le parcours, légendes, résumé de chaque journée, export en page web.
- Prévoir des jours de repos : plusieurs nuits au même refuge.
- Changer de plan : dire où l'on dort ce soir, comparer les suites possibles, et savoir quels refuges prévenir.
- Dernière eau avant un long passage sec, signalée 1 km avant avec les litres à prendre.
- Plein soleil : noir sur blanc, traits épais, carte plus contrastée.
- Altitude GPS comparée à celle de la carte, signalée si elle est douteuse.
- Sans réseau : endroits du parcours les plus dégagés à moins de 3 km, d'après le relief (`src/lib/degage.ts`).

## Prérequis

- Node.js 22.22.2 ou plus récent (ou 24.15+), avec npm.
- Pour le GPS et le mode hors ligne sur un téléphone : une adresse en **HTTPS**
  (ou `localhost` sur l'ordinateur). Une adresse du type `http://192.168.x.x` ne suffit pas.

## Installer et lancer

```bash
npm install
npm run dev      # développement : http://localhost:5173 (sans service worker)
npm test         # tests unitaires
npm run lint     # promesses oubliées, hooks React
npm run build    # vérifie les types et produit dist/
npm run e2e      # contrôle dist/ dans un vrai navigateur (une fois : npx playwright install chromium)
npm run preview  # sert dist/ avec le service worker
```

`python3 -m http.server` ne sait pas compiler le TypeScript : il ne sert que le site construit.

```bash
npm run build
python3 -m http.server 8000 -d dist
```

## Diagnostiquer une panne

Les erreurs sont gardées sur le téléphone (50 au plus, `src/lib/erreurs.ts`), jamais envoyées. Quand il y en a, le bouton
« Copier le journal d’erreurs » apparaît en bas de l'écran « Mes randos » et sur l'écran de panne. Sur un ordinateur,
elles sont aussi dans la console, précédées de `[carte-rando]`.

## Publier sur GitHub Pages

1. Pousser le projet sur la branche `main`.
2. Dans le dépôt : **Settings → Pages → Source → GitHub Actions**.
3. Le flux `.github/workflows/deploy.yml` contrôle le code, teste, construit, essaie le site dans un navigateur et publie à chaque envoi.

Les chemins sont relatifs : le site fonctionne sous `https://compte.github.io/depot/`.

## Avant de partir

1. Installer l'appli sur l'écran d'accueil, **puis** préparer la rando dans l'appli installée
   (sur iPhone, elle ne partage pas forcément ses données avec Safari).
2. Télécharger les cartes et attendre « Cartes complètes ».
   La veille ou le matin, toucher « Actualiser les données ».
3. Passer en mode avion chez soi, rouvrir l'appli et regarder la carte.
4. Emporter une carte papier : une appli n'est pas un équipement de sécurité.

## Limites connues

- **Pas de suivi continu.** Le GPS ne sert qu'à s'orienter : téléphone rangé, l'appli ne prévient pas si l'on
  quitte le tracé. Les chiffres du jour viennent des positions prises avec « Me situer », reliées par le tracé, pauses
  comprises : à toucher au départ, de temps en temps et à l'arrivée.
- **Météo** : prévision à 16 jours au plus, au point le plus haut de l'étape ; elle vieillit. Ce n'est pas
  un bulletin d'avalanche.
- **Temps** : sans les pauses ; vitesse à plat plus temps de montée et ralentissement des descentes raides.
- **Variantes** : deux sources peuvent suivre des chemins différents. Sur le GR 107, entre Mérens et L'Hospitalet, OpenStreetMap
  passe par la vallée et la trace de gr-infos.com par la montagne (2 330 m).
- **Itinéraires** : la base IGN contient peu de GR ; ils viennent surtout d'OpenStreetMap.
  Un tracé assemblé automatiquement se vérifie sur la carte.
- **Repli** : l'abri le plus proche est cherché le long du tracé seulement.
- **Échappatoires** : sentiers et routes de la BD TOPO à moins de 2,5 km environ du tracé, 2 h 30 de marche au plus. État du terrain, neige,
  fermetures et difficulté inconnus.
- **Carnet** : photos réduites à 1600 pixels, gardées sur ce téléphone seulement ; la page exportée les contient, avec le tracé.
  Une photo sans position est placée d'après son heure et la trace marchée. « Gardé » ne dit pas si le gardien est là en cette saison.
- **Sauvegarde** : sans les cartes, à retélécharger. Le fichier est relu dès sa création. Restaurer ajoute ce qui manque (suite d’une trace marchée comprise) et ne remplace aucune rando ; une partie abîmée est signalée, le reste est repris.
  Il n'est pas chiffré et contient vos positions et vos photos.
- **Changement de plan** : un jour de repos est une nuit de plus au même refuge (5 nuits au plus). L'appli ne connaît pas les places libres.
- **Zones réglementées** : limites officielles du Patrinat (parcs, réserves naturelles, biologiques et de faune, biotopes) ; règles de sept parcs nationaux résumées à la main dans `src/lib/reglementation.ts`,
  à relire chaque année. Ailleurs, l'appli renvoie à la fiche officielle. Ni arrêtés municipaux, ni Natura 2000, ni parcs régionaux.
- **Vigilance** : par département, pour aujourd'hui et demain seulement. Relue toutes les heures par `.github/workflows/bulletins.yml`, qui l'écrit sur la branche `bulletins` ;
  GitHub suspend cette tâche après 60 jours sans activité sur le dépôt, et l'appli dit alors que la carte est ancienne.
- **Avalanche** : sans clé, l'archive publique de Météo-France n'ouvre qu'un jour après ; l'appli montre alors la tendance annoncée la veille ou l'avant-veille, en le disant.
  Pour le bulletin du jour : créer une clé gratuite sur portail-api.meteofrance.fr (API « Bulletin Avalanche ») et l'enregistrer dans **Settings → Secrets → Actions**, sous le nom `METEOFRANCE_API_KEY`.
- **Incendie** : aucune source nationale à jour ; l'appli renvoie aux préfectures.
- **Alpages** : pâtures de plus de 10 ha déclarées par les éleveurs. Ni la présence du troupeau ni celle des chiens ne sont connues.
- **Parkings** : ceux d'OpenStreetMap ; prix et durée souvent absents.
- **Relief LiDAR** : l'IGN n'a pas encore tout couvert (centre de la Bretagne, par exemple) ; la carte y reste sans ombre. Rien hors de France.
- **Pentes raides** : calculées à 35 m près, un couloir étroit peut manquer. « Au-dessus » : à moins de 600 m, vue à plus de 25°, sans crête entre les deux.
  Ne tient compte ni de la neige, ni de la forêt : ce n'est pas un avis sur le risque d'avalanche.
- **Sentiers balisés hors ligne** (`src/lib/sources/balises.ts`) : tracés d'OpenStreetMap, parfois incomplets ou sans nom ; environ 100 Ko pour une journée. Plus loin que 2 km, images de Waymarked Trails, avec réseau.
- **Difficulté et passages délicats** (`src/lib/sources/sentiers.ts`) : d'après OpenStreetMap, incomplet. La part non renseignée est toujours écrite :
  elle ne veut pas dire « facile ». L'état du jour (neige, câble arraché, crue) n'est pas connu.
- **Réservations** (`src/lib/reservations.ts`) : l'appli ne réserve rien. Notes gardées sur le téléphone et dans la sauvegarde, jamais dans un partage.
- **Mes GR en plusieurs fois** (`src/lib/mesGr.ts`) : traces reconnues à 150 m du tracé près ; le reste s'ajoute à la main. Itinéraires de plus de 40 km.
- **Boucles** : sentiers, chemins et petites routes de la BD TOPO ; ni leur état, ni les propriétés privées, ni les troupeaux. Les passages dits difficiles sont évités. France seulement, 8 h de marche au plus.
- **Rivières** : une mesure sert de repère, pas de feu vert ; un petit torrent monte bien plus vite. Certaines stations ne donnent que la hauteur.
- **Boussole** (`src/lib/boussole.ts`) : précise à 10 ou 20° près, moins près du métal. L'iPhone demande une autorisation. Carte tournée, on ne la déplace pas au doigt :
  la toucher remet le nord en haut.
- **Sac** : une aide-mémoire, pas un avis de sécurité.
- **Rejoindre le tracé** : par les sentiers IGN à moins de 2,5 km environ du parcours, gardés avec les données ; en France seulement. Neige, fermetures et passages exposés inconnus. Rien n’est proposé à plus de 300 m d’un sentier.
- **Difficulté d'une journée** : effort en kilomètres à plat (100 m de montée = 1 km), seuils 12, 20 et 30 ; un T3, une échelle ou un câble la porte au moins à « difficile », un T4 ou une via ferrata à « très difficile ». Repère de l'appli, pas une cotation officielle.
- **OpenHikingMap** : fond avec réseau seulement. Son [règlement](https://openmaps.fr/tile-usage-policy.html) interdit le téléchargement en masse et le préchargement ; service payé par des [dons](https://openmaps.fr/donate).
- **Fiche à imprimer** : sur une très longue rando, les listes sont raccourcies ou passent sur une deuxième page.
- **Soleil** : ombre du relief seulement, à 35 m près ; ni nuages, ni forêt, ni bâtiments.
- **Panorama** : relief seul, à 150 m près au loin ; un sommet tout juste caché peut être nommé. Sommets de la BD TOPO, donc français : pas de noms suisses, italiens ou espagnols. Il tourne avec le téléphone si la boussole répond ; sinon, le chemin, le soleil et les points cardinaux servent de repères.
- **Lieux IGN** : France seulement ; beaucoup de fiches datent de 2018-2019. La photo aérienne en 3D demande du réseau.
- **Relief fin de la 3D** : 10 m par point à moins de 500 m du tracé, en France ; lu à la première ouverture de la vue 3D avec du réseau, hors du mode « En rando », puis gardé. Ailleurs, 35 m.
- **Secours** : appels et SMS demandent du réseau mobile. L'appli dit toujours d'où vient la position : GPS, dernière position connue et son âge, indiquée sur la carte, ou inconnue. Elle ne donne jamais le départ pour la position.
- **Aller-retour et boucles** : la position est cherchée à 1 km en avant et en arrière de la précédente. Faire demi-tour à moins de 30 m
  du bout du parcours est pris pour l'arrivée au bout.
- **Refuges et eau** : refuges.info pour les refuges ; refuges.info, l'IGN et OpenStreetMap pour l'eau. Seul OpenStreetMap dit si elle se boit ; ouverture, débit et potabilité non garantis. Quantité à porter : un demi-litre par heure de marche, le double dès 25 °C annoncés (`src/lib/eau.ts`).
- **Météo** : Open-Meteo, 16 jours au plus. Heures d'orage, nuit de 20 h à 8 h ramenée à l'altitude du lieu, vent et pluie au pire de l'étape. Relue d'office en marche quand le réseau revient (`src/hooks/useMeteoFraiche.ts`) ; l'appli dit si elle est vieille ou lointaine. Ne remplace ni la vigilance ni le bulletin d'avalanche de Météo-France.
- **Temps de marche** : distance, plus montée, plus les descentes raides (500 m par heure pour 400 m en montée, `src/lib/temps.ts`), sans les pauses.
  Une fontaine signalée tarie est grisée sur la carte et ne compte plus.
- **Ravitaillement** : OpenStreetMap, à moins de 1 km à vol d'oiseau. Horaires et téléphones souvent absents, fiches parfois anciennes.
  Les serveurs publics (Overpass) sont souvent débordés : l'appli réessaie, puis garde l'ancienne liste.
  « Revérifier ici » relit un seul village, une fois par jour au plus. « Signaler une erreur » garde la remarque hors ligne,
  puis ouvre la page de signalement d'OpenStreetMap : l'appli n'envoie rien elle-même.
- **Sous la tente** : campings et bivouacs proposés d'abord (`src/lib/bivouac.ts`), hors interdictions, villages et pentes,
  et près de l'eau si possible. Règles relevées dans les textes officiels (`src/lib/reglementation.ts`), à relire chaque année.
  Les sites classés, captages d'eau et arrêtés communaux ne sont pas connus : l'appli le dit et ne promet jamais une autorisation.
- **Venir en train** : gares de l'IGN près des deux bouts, distance à pied par le calcul d'itinéraire de la Géoplateforme,
  arrêts de car d'OpenStreetMap. À l'étranger, gares et embarcadères d'OpenStreetMap, sans distance à pied. Nombre de trains par jour
  et heure du dernier, d'après les horaires SNCF (ODbL) réunis dans `src/donnees/gares.json` : à refaire à chaque changement d'horaires (`npm run gares`, mode d'emploi
  en tête de `scripts/gares.ts`). Gares d'Île-de-France sans nombre de trains.
- **Tracer mon parcours, faire une variante** : on touche la carte, l'appli relie les points par le chemin à pied le plus court de l'IGN
  (`src/lib/dessin.ts`, `src/hooks/useDessin.ts`). Un point à plus de 300 m d'un chemin est refusé ; « Hors chemin » relie en ligne droite.
  Une variante remplace la partie du parcours entre l'endroit où on le quitte et celui où on le rejoint. Le brouillon est gardé. France seulement.
- **Bivouac en Belledonne et dans le Morvan** : arrêtés locaux et leurs contours (`src/lib/reglesLocales.ts`), à relire une fois par an.
- **Nourriture à porter** : repas à acheter à chaque épicerie et poids du sac chaque matin (`src/lib/nourriture.ts`).
- **Aller-retour** : refuges, eau et commerces comptés à chaque passage (`src/lib/passages.ts`).
- **Comparer deux randos** : distance, montée, nuits, eau, épiceries, terrain raide, gares, règles pour la tente (`src/lib/comparer.ts`).
  Une donnée pas encore lue est dite telle, jamais comptée comme zéro.
- **Marcher depuis la gare** : crée une copie de la rando avec le chemin à pied le plus court (IGN) entre la gare et le départ,
  et entre l'arrivée et la gare (`src/lib/gareAGare.ts`). Souvent au bord d'une route : à regarder sur la carte.
- **Durée** : la recherche montre d'abord les randos sur plusieurs jours, d'après leur balisage.
- **Loin de la France** (île de Skye) : l'appli dessine la carte avec les données d'OpenFreeMap (3 000 tuiles au plus par
  téléchargement, conservation hors ligne permise) et le relief Terrain Tiles (AWS). Altitudes à 30 m près environ.
  Hébergements, eau et lieux à voir : OpenStreetMap. Ni échappatoires, ni zones réglementées.
- **Où partir ?** : un mois, un nombre de jours, et les itinéraires des massifs sont classés (`src/lib/ouPartir.ts`),
  même sans réseau. Le relief, les accès, les règles et le climat sont préparés à l'avance dans `src/donnees/catalogue.json` :
  `npm run catalogue` le refait (long : beaucoup de lectures, gardées dans `node_modules/.catalogue-cache`).
  La neige au sol est estimée (chute, puis fonte de 4 mm d'eau par degré et par jour) : un ordre de grandeur, pas un bulletin.
- **Découper un grand itinéraire** : en morceaux de quelques jours, de gare à gare d'abord, d'un arrêt de car sinon.
- **Idées par massif** : `src/lib/massifs.ts`, identifiants OpenStreetMap contrôlés un par un.
- **Gîtes et campings** : IGN, à moins de 1 km, sans téléphone ni ouverture. OpenStreetMap complète
  quand le nom ou l'endroit correspond (`src/lib/sources/contacts.ts`), en montrant le nom trouvé ; à appeler avant d'y compter. Les refuges non gardés connus du seul IGN
  sont laissés de côté. Un camping n'est jamais proposé d'office ni donné comme abri de secours.
- **Cartes** : France (IGN), Espagne et Andorre (IGN espagnol). En Suisse, la carte nationale (swisstopo) s'affiche avec du réseau seulement : ses conditions ne confirment pas le droit de la garder ; sans réseau, l'appli dessine la sienne. Seul ce plan marche hors ligne ; les autres fonds demandent du réseau.
  Niveaux 9 à 17, 12 000 images au plus.
- Le navigateur peut effacer les données d'un site peu utilisé ou si le téléphone manque de place.

## Fond de carte personnalisé

Copier `.env.example` en `.env`. Deux précautions :

- toute variable `VITE_` finit dans le site publié, clé comprise ;
- ne mettre `VITE_TUILES_HORS_LIGNE=oui` que si le fournisseur l'autorise. Les serveurs de tuiles
  d'OpenStreetMap l'interdisent, et les conditions de MapTiler Cloud excluent le téléchargement en masse.

## Organisation

| Chemin | Rôle |
|---|---|
| `src/App.tsx`, `src/main.tsx`, `src/types.ts` | Démarrage, écrans et types communs |
| `src/components/` | Ce qui s'affiche : `Preparation.tsx` avant de partir, `Navigation.tsx` en marche, `Map.tsx` pour la carte, et un fichier par partie |
| `src/hooks/` | Ce qui vit pendant l'affichage : position GPS (`useSuivi.ts`), alertes du jour, météo relue en marche, mises à jour |
| `src/lib/` | Calculs et stockage : tracés (`geo.ts`), temps (`temps.ts`), nuits (`etapes.ts`), GPS (`gps.ts`), base du téléphone (`db.ts`), cartes hors ligne (`tiles.ts`)… |
| `src/lib/sources/` | Lecture des services extérieurs : IGN, OpenStreetMap, refuges.info, zones protégées… |
| `src/lib/*.worker.ts` | Travaux longs, hors du fil principal |
| `src/donnees/` | Données préparées à l'avance par `scripts/` |
| `src/sw.js` | Service worker (liste des fichiers injectée à la construction) |
| `scripts/` | Bulletins du jour, catalogue, gares, contours |
| `tests/`, `e2e/` | Vitest et Testing Library ; Playwright sur le site construit |

Pour voir le rôle de chaque fichier : `head -1 src/lib/*.ts src/components/*.tsx`.

**Règles** : `src/lib/` ne dépend ni de React, ni des hooks, ni des composants (vérifié par un test). Les hooks orchestrent,
les composants affichent. Chaque fichier commence par un commentaire qui dit à quoi il sert.

## Version précédente

La première version (JavaScript sans dépendances) reste dans l'historique, au commit `e8bf6f0`.
Ses randos préparées ne sont pas reprises par la v2 : il faut les recréer.

## Données

- [Géoplateforme IGN](https://geoservices.ign.fr) : Plan IGN, photos aériennes, altitudes (RGE ALTI), itinéraires, lieux, sentiers et routes
  de la BD TOPO (Licence Ouverte).
- [Waymarked Trails](https://hiking.waymarkedtrails.org) et les contributeurs
  [OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL).
- [refuges.info](https://www.refuges.info) : refuges et points d'eau, © les contributeurs (CC BY-SA).
- [Open-Meteo](https://open-meteo.com) : météo (CC BY 4.0). Gratuit pour un usage non commercial seulement,
  avec un quota par adresse IP.
- [Météo-France](https://www.data.gouv.fr/organizations/meteo-france) : vigilance, bulletins d'avalanche et massifs (Licence Ouverte 2.0).
- Registre parcellaire graphique (IGN, ASP) et limites des départements (IGN) : Licence Ouverte. Contours simplifiés dans `src/donnees/contours.json` (`npm run contours`).
- [gr-infos.com](https://www.gr-infos.com) : lien seulement, aucun contenu recopié.

## Licence

Code sous licence [MIT](LICENSE). Les données gardent la licence de leur producteur, indiquée ci-dessus :
Licence Ouverte pour l'IGN, ODbL pour OpenStreetMap, CC BY-SA pour refuges.info et OpenTopoMap, OpenHikingMap (openmaps.fr), CC BY 4.0 pour l'IGN espagnol, CC BY 4.0 pour Open-Meteo.
