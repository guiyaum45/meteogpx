/* Géographie : distances, cap, lecture du GPX, points de passage, profil d'altitude et pente */

const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function bearingDeg(lat1, lon1, lat2, lon2) {
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function parseGpxText(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  if (doc.querySelector("parsererror")) {
    throw new Error("Fichier GPX invalide.");
  }

  let rawPts = Array.from(doc.querySelectorAll("trkpt"));
  if (rawPts.length === 0) {
    rawPts = Array.from(doc.querySelectorAll("rtept"));
  }
  if (rawPts.length < 2) {
    throw new Error("Le GPX doit contenir au moins 2 points (trkpt ou rtept).");
  }

  const pts = [];
  let cumDist = 0;
  let dPlus = 0;

  for (let i = 0; i < rawPts.length; i++) {
    const el = rawPts[i];
    const lat = parseFloat(el.getAttribute("lat"));
    const lon = parseFloat(el.getAttribute("lon"));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const eleNode = el.querySelector("ele");
    const eleVal = eleNode ? parseFloat(eleNode.textContent) : null;
    const ele = Number.isFinite(eleVal) ? eleVal : null;

    if (pts.length > 0) {
      const prev = pts[pts.length - 1];
      const segDist = haversineKm(prev.lat, prev.lon, lat, lon);
      cumDist += segDist;
      if (prev.ele !== null && ele !== null && ele > prev.ele) {
        dPlus += ele - prev.ele;
      }
    }

    pts.push({ lat, lon, ele, distKm: cumDist });
  }

  if (pts.length < 2) {
    throw new Error("Coordonnées GPX insuffisantes.");
  }

  return { pts, dPlus };
}

function interpolateAtDistance(pts, targetKm) {
  if (targetKm <= 0) return { ...pts[0], distKm: 0 };
  const last = pts[pts.length - 1];
  if (!(targetKm < last.distKm)) return { ...last };

  // Recherche dichotomique : les distances cumulées sont croissantes
  let lo = 1;
  let hi = pts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (pts[mid].distKm >= targetKm) hi = mid;
    else lo = mid + 1;
  }

  const a = pts[lo - 1];
  const b = pts[lo];
  const span = b.distKm - a.distKm || 1e-9;
  const t = (targetKm - a.distKm) / span;
  const lat = a.lat + (b.lat - a.lat) * t;
  const lon = a.lon + (b.lon - a.lon) * t;
  const ele =
    a.ele !== null && b.ele !== null ? a.ele + (b.ele - a.ele) * t : a.ele ?? b.ele;
  return { lat, lon, ele, distKm: targetKm };
}

function buildCheckpoints(pts, stepKm) {
  const totalDist = pts[pts.length - 1].distKm;
  const distances = [];
  for (let d = 0; d < totalDist; d += stepKm) {
    distances.push(Number(d.toFixed(4)));
  }
  if (distances.length === 0 || totalDist - distances[distances.length - 1] > 0.01) {
    distances.push(Number(totalDist.toFixed(4)));
  }
  return distances.map((d) => interpolateAtDistance(pts, d));
}

function intermediateCheckpoints(checkpoints, totalDist) {
  return checkpoints.filter((cp) => cp.distKm > 0.01 && totalDist - cp.distKm > 0.01);
}

// Profil allégé et lissé : ~80 points répartis sur la distance,
// puis moyenne glissante sur 3 points
function getSmoothedProfile(pts, count = 80) {
  const totalDist = pts[pts.length - 1].distKm;
  const sampled = Array.from({ length: count }, (_, i) =>
    interpolateAtDistance(pts, (totalDist * i) / (count - 1))
  );
  return sampled.map((p, i) => {
    const near = [sampled[i - 1], p, sampled[i + 1]].filter((q) => q && q.ele !== null);
    const ele = near.length ? near.reduce((sum, q) => sum + q.ele, 0) / near.length : null;
    return { distKm: p.distKm, ele };
  });
}

// Gain d'altitude cumulé (m), calculé comme le D+ sur la trace complète puis relevé
// aux distances du profil : la dernière valeur correspond au D+ affiché
function getElevationGainSeries(pts, profilePts) {
  const cumGain = [0];
  for (let i = 1; i < pts.length; i++) {
    const gain =
      pts[i].ele !== null && pts[i - 1].ele !== null && pts[i].ele > pts[i - 1].ele
        ? pts[i].ele - pts[i - 1].ele
        : 0;
    cumGain.push(cumGain[i - 1] + gain);
  }

  let j = 1;
  return profilePts.map((p) => {
    while (j < pts.length - 1 && pts[j].distKm < p.distKm) j++;
    const span = pts[j].distKm - pts[j - 1].distKm;
    const t = span > 0 ? Math.min(1, Math.max(0, (p.distKm - pts[j - 1].distKm) / span)) : 1;
    return Math.round(cumGain[j - 1] + (cumGain[j] - cumGain[j - 1]) * t);
  });
}

// Pente (%) en chaque point du profil lissé : différence centrée sur les deux voisins
function getSlopeSeries(profilePts) {
  return profilePts.map((p, i) => {
    const a = profilePts[Math.max(0, i - 1)];
    const b = profilePts[Math.min(profilePts.length - 1, i + 1)];
    if (a.ele === null || b.ele === null || b.distKm <= a.distKm) return null;
    return ((b.ele - a.ele) / ((b.distKm - a.distKm) * 1000)) * 100;
  });
}

// Cap de la trace autour d'une distance (±1 km) : lisse les virages
function getRouteHeading(pts, km, halfWindowKm = 1) {
  const total = pts[pts.length - 1].distKm;
  const a = interpolateAtDistance(pts, Math.max(0, km - halfWindowKm));
  const b = interpolateAtDistance(pts, Math.min(total, km + halfWindowKm));
  return bearingDeg(a.lat, a.lon, b.lat, b.lon);
}
