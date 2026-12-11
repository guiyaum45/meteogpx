/* Chevrons de direction et flèches de vent : nombre, répartition, croisements de la trace */

// Nombre de symboles = 1 + longueur / pas, puis répartition régulière et centrée
function getArrowCount(totalDist, stepKm, fallbackKm) {
  const step = Number(stepKm) > 0 ? Number(stepKm) : fallbackKm;
  return 1 + Math.round(totalDist / step);
}

function getWindArrowDistances(totalDist) {
  const count = getArrowCount(totalDist, appConfig.windArrowStepKm, 7);
  return Array.from({ length: count }, (_, i) => (totalDist * (i + 0.5)) / count);
}

// Chevrons de direction : répartis sur chaque tronçon entre deux croisements
const MIN_SEGMENT_KM = 0.5; // croisements plus proches que ça (bruit GPS) ignorés, tronçons plus courts sans chevron

const crossingsCache = new WeakMap();

function segmentIntersection(p1, p2, p3, p4) {
  const d1x = p2.x - p1.x;
  const d1y = p2.y - p1.y;
  const d2x = p4.x - p3.x;
  const d2y = p4.y - p3.y;
  const den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) < 1e-12) return null; // segments parallèles
  const t = ((p3.x - p1.x) * d2y - (p3.y - p1.y) * d2x) / den;
  const u = ((p3.x - p1.x) * d1y - (p3.y - p1.y) * d1x) / den;
  return t >= 0 && t < 1 && u >= 0 && u < 1 ? { t, u } : null;
}

// Distances (km le long de la trace) auxquelles la trace recoupe un passage antérieur
function findSelfCrossingDistances(pts) {
  const kx = 111.32 * Math.cos((pts[0].lat * Math.PI) / 180);
  const xy = pts.map((p) => ({ x: (p.lon - pts[0].lon) * kx, y: (p.lat - pts[0].lat) * 110.57 }));

  const xs = xy.map((p) => p.x);
  const ys = xy.map((p) => p.y);
  const span = Math.max(
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys)
  );
  const cell = Math.max(0.2, span / 256);

  // Grille spatiale : seuls les segments d'une même cellule sont comparés
  const grid = new Map();
  for (let i = 0; i < pts.length - 1; i++) {
    if (pts[i + 1].distKm - pts[i].distKm < 0.002) continue; // segment quasi nul (arrêt)
    const cx0 = Math.floor(Math.min(xy[i].x, xy[i + 1].x) / cell);
    const cx1 = Math.floor(Math.max(xy[i].x, xy[i + 1].x) / cell);
    const cy0 = Math.floor(Math.min(xy[i].y, xy[i + 1].y) / cell);
    const cy1 = Math.floor(Math.max(xy[i].y, xy[i + 1].y) / cell);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        const key = (cx + 32768) * 65536 + (cy + 32768);
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(i);
      }
    }
  }

  const crossings = [];
  const tested = new Set();
  grid.forEach((list) => {
    for (let m = 0; m < list.length; m++) {
      for (let n = m + 1; n < list.length; n++) {
        const i = list[m]; // list est croissante : i < j
        const j = list[n];
        if (pts[j].distKm - pts[i + 1].distKm < MIN_SEGMENT_KM) continue; // segments voisins
        const pairKey = i * pts.length + j;
        if (tested.has(pairKey)) continue;
        tested.add(pairKey);

        const hit = segmentIntersection(xy[i], xy[i + 1], xy[j], xy[j + 1]);
        if (!hit) continue;
        crossings.push(
          pts[i].distKm + hit.t * (pts[i + 1].distKm - pts[i].distKm),
          pts[j].distKm + hit.u * (pts[j + 1].distKm - pts[j].distKm)
        );
      }
    }
  });
  return crossings;
}

// Score de dégagement d'une position c (km) : distance au plus proche obstacle, exprimée en
// demi-écarts entre obstacles (1 = pile au milieu de deux obstacles, 0 = sur un obstacle)
function getClearance(c, obstacleKm, gapKm) {
  let nearest = Infinity;
  for (const o of obstacleKm) nearest = Math.min(nearest, Math.abs(c - o));
  return nearest / (gapKm / 2);
}

// Décale localement un chevron (sans sortir de son tronçon [lo, hi]) pour qu'il ne chevauche
// ni une flèche de vent ni un point de passage ; sans effet s'il est déjà assez dégagé
function nudgeArrow(d, lo, hi, obstacles) {
  const score = (c) => Math.min(...obstacles.map((o) => getClearance(c, o.km, o.gap)));
  const maxShift = Math.max(...obstacles.map((o) => o.gap)) / 2;
  const initial = score(d);
  if (initial >= 0.5) return d;

  let best = d;
  let bestScore = initial + 0.1; // il faut un vrai gain pour justifier un décalage
  for (let shift = 0.1; shift <= maxShift; shift += 0.1) {
    for (const c of [d - shift, d + shift]) {
      if (c < lo || c > hi) continue;
      const candidateScore = score(c);
      if (candidateScore > bestScore) {
        best = c;
        bestScore = candidateScore;
      }
    }
  }
  return best;
}

// Sur chaque tronçon (entre deux croisements) : un chevron tous les `direction.arrow.step.km`,
// l'ensemble étant centré sur le tronçon (pas de 30 km, tronçon de 50 km : km 10 et km 40).
// `checkpointKm` : distances des points de passage affichés, à éviter comme les flèches de vent
function getDirectionArrowDistances(pts, checkpointKm = []) {
  const step = Number(appConfig.directionArrowStepKm) > 0 ? Number(appConfig.directionArrowStepKm) : 50;
  const totalDist = pts[pts.length - 1].distKm;

  if (!crossingsCache.has(pts)) crossingsCache.set(pts, findSelfCrossingDistances(pts));
  const cuts = [0, ...crossingsCache.get(pts), totalDist].sort((a, b) => a - b);

  const obstacles = [
    {
      km: getWindArrowDistances(totalDist),
      gap: totalDist / getArrowCount(totalDist, appConfig.windArrowStepKm, 7)
    }
  ];
  if (checkpointKm.length > 1) {
    obstacles.push({ km: checkpointKm, gap: checkpointKm[1] - checkpointKm[0] });
  }

  const distances = [];
  for (let k = 1; k < cuts.length; k++) {
    const start = cuts[k - 1];
    const length = cuts[k] - start;
    if (length < MIN_SEGMENT_KM) continue;
    const count = Math.max(1, Math.round(length / step));
    for (let i = 0; i < count; i++) {
      const centered = start + length / 2 + (i - (count - 1) / 2) * step;
      distances.push(nudgeArrow(centered, start, cuts[k], obstacles));
    }
  }
  if (!distances.length) distances.push(totalDist / 2); // trace très courte
  return distances;
}
