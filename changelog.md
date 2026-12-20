# Changelog
# Added : nouvelles fonctionnalités.
# Changed : modifications de fonctionnalités existantes.
# Deprecated : fonctionnalités bientôt supprimées.
# Removed : fonctionnalités retirées dans cette version.
# Fixed : corrections de bugs.
# Security : correctifs liés à des vulnérabilités.

Toutes les modifications notables de ce projet sont documentées dans ce fichier.
Le format s'inspire de [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et ce projet adhère au [Semantic Versioning](https://semver.org/).

## [1.12] - 2026-12-19

### Added
- Ajout de "Qualité de l'air" avec AQI Max, AQI Moyen et Polluant principal
- Colonne "Air (AQI)" dans le tableau
- Ajout de la pastille "Pollens"
- Ajout de la pastille "Départ" en export.

### Fixed
- Les pastilles du sommaire ont été retravaillées.

## [1.11] - 2026-12-18

### Added
- Ajout de "Récents" pour le choix du fichier permettant de recharger une sélection récente avec les critères.
- Purge automatique de ces entrées si la date est dépassée.

### Fixed
- Le calendrier affiche une plage de date entre aujourd'hui et 16 jours après qui est la prévision maximale de Open-Météo.
- Les heures et minutes ont le look d'un 'numeric stepper' pour pouvoir facilement ajuster sans saisie.

## [1.10] - 2026-12-14

### Fixed
- Composants du paramétrage et des réglages mise à jour.
- "Double touch" sur la carte pour se déplacer et zoomer.

## [1.09] - 2026-12-09

### Changed
- Le champ 'Départ' est obtenu depuis la librairie flatpickr est n'est plus un champ date.
- Le champ 'Vitesse moyenne/Allure moyenne' est un toggle button.
- Le champ 'Prévision tous les kms' est un slider.

### Fixed
- Le tableau s'affiche sous forme de vignette sous Android.

## [1.08] - 2026-12-06

### Added
- Ajout du graphe 'Pente'.
- Ajout d'une icône lune à côté de l'heure dans les points de passage si on est pas de jour.
- Ajout de la courbe 'Point de rosée' sur le graphe 'Température'.

### Changed
- La trace est plus opaque sur les portions on est pas de jour.

### Fixed
- Libellés des ordonnées pour 'Pente' et 'Vent relatif'.

## [1.07] - 2026-12-05

### Added
- Ajout de l'écran de réglage des préférences utilisateurs.
- Ajout du graphe 'Vent relatif'.
- Ajout de la donnée 'Indice UV'.
- Ajout de la donnée 'Risque d'orage'.
- Ajout de la donnée 'Visibilité'.

### Changed
- Optimisation des chevrons de direction en fonction des croisements sur la trace.

## [1.06] - 2026-12-03

### Changed
- Changement visuel pour les flèches indiquant la direction du vent.
- Les intervalles de point de passage sont différents pour vitesse et allure.
- Changement visuel pour le départ et l'arrivée.
- Optimisation du zoom initial de la carte sur Android.

### Removed
- Le bouton Zoom a disparu, le mode 'Version ordinateur' est recalculé pour être utilisé lors de l'export de l'image.

## [1.05] - 2026-12-02

### Added
- Ajout d'une série 'Gain d'altitude' sur le graphe de Profil altimétrique.

### Changed
- Numeric Stepper pour la valeur de vitesse moyenne / allure.
- Optimisation des pas pour l'affichage des chevrons des directions et des flèches pour le vent.
- La série Altitude du Profil altimétrique devient monochrome. Elle est lissée.

## [1.04] - 2026-12-01

### Added
- En mode sombre, utlisation de CartoDB, avec ajout de la clé API dans la config.

### Fixed
- Pour android, le tootip sur les graphes a été optimisé (bindPopup plutôt que bindTooltip)

## [1.03] - 2026-11-30

### Added
- Ajout du bouton Zoom pour élargir les graphes (passage en mode ordinateur) pour optimiser l'export en image.

## [1.02] - 2026-11-30

### Changed
- Déplacement du Profil altimétrique au dessus des Points de passage.

### Fixed
- Pour android, plus de tooltip sur les graphes si la vue n'est pas élargie (Zoom)