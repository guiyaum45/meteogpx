/* État partagé : données de l'itinéraire, graphiques instanciés, caches */

let gpxFileName = "";
let gpxText = "";
let routePoints = [];
let checkpointRows = [];
let smooth5KmRows = [];
let lastWindAlongRoute = [];
let tempFeelsChart = null;
let elevationChart = null;
let windGustChart = null;
let relWindChart = null;
let precipCloudChart = null;
let slopeChart = null;

const placeCache = new Map();
const forecastCache = new Map();
