/* Point d'entrée : initialisation de l'application */

document.documentElement.style.setProperty("--legend-violet", COLORS_VIOLET[0]);

document.documentElement.style.setProperty("--legend-orange", COLORS_ORANGE[0]);

document.documentElement.style.setProperty("--dew-color", COLORS_CYAN[0]);

initDefaultDateTime();

applyConfigToUi();

loadExternalProperties();
loadCopyright();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
}
