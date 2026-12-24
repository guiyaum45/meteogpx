/* Prévisions Open-Meteo, vent relatif, jour / nuit, secteur estimé (Nominatim) */

function getForecastCacheKey(pt) {
  return `${Number(pt.lat).toFixed(2)},${Number(pt.lon).toFixed(2)}`;
}

// Les horodatages d'une prévision ne sont convertis qu'une seule fois
const timestampCache = new WeakMap();

function closestHourIndex(timesIso, targetDate) {
  let times = timestampCache.get(timesIso);
  if (!times) {
    times = timesIso.map((t) => new Date(t).getTime());
    timestampCache.set(timesIso, times);
  }
  const targetMs = targetDate.getTime();
  let bestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < times.length; i++) {
    const diff = Math.abs(times[i] - targetMs);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function wmoToFrench(code) {
  return WMO_LABELS[code] || `Code ${code} 🌡️`;
}

function windDegToSectorAndArrow(deg) {
  const norm = ((Number(deg) % 360) + 360) % 360;
  return WIND_SECTORS[Math.round(norm / 45) % 8];
}

async function fetchForecastForPoint(pt) {
  const cacheKey = getForecastCacheKey(pt);
  const cached = forecastCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < FORECAST_CACHE_TTL_MS) {
    return cached.data;
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${pt.lat.toFixed(5)}&longitude=${pt.lon.toFixed(5)}` +
    `&hourly=temperature_2m,apparent_temperature,dew_point_2m,precipitation,precipitation_probability,cloud_cover,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,uv_index,cape,visibility,is_day` +
    `&daily=sunrise,sunset` +
    `&forecast_days=${FORECAST_DAYS}&timezone=auto`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Erreur Open-Meteo (${res.status})`);
  }
  const data = await res.json();
  forecastCache.set(cacheKey, { ts: Date.now(), data });
  return data;
}

async function fetchForecastsForPoints(points, onProgress) {
  const keys = points.map(getForecastCacheKey);
  const uniquePts = [];
  const keyToIndex = new Map();

  keys.forEach((key, i) => {
    if (!keyToIndex.has(key)) {
      keyToIndex.set(key, uniquePts.length);
      uniquePts.push(points[i]);
    }
  });

  let completed = 0;
  const uniqueResults = await runWithConcurrency(
    uniquePts,
    MAX_CONCURRENT_FORECAST_REQUESTS,
    FORECAST_REQUEST_GAP_MS,
    async (pt) => {
      const data = await fetchForecastForPoint(pt);
      onProgress?.(++completed, uniquePts.length);
      return data;
    }
  );

  return keys.map((key) => uniqueResults[keyToIndex.get(key)]);
}

async function resolveEstimatedSector(lat, lon) {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (placeCache.has(key)) return placeCache.get(key);

  const fallback = `Zone ${lat.toFixed(2)}°, ${lon.toFixed(2)}°`;
  let label;
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&zoom=14&addressdetails=1`;
    const res = await fetch(url, {
      headers: { Accept: "application/json" }
    });
    if (!res.ok) throw new Error("reverse geocoding failed");
    const data = await res.json();
    const addr = data.address || {};
    const locality =
      addr.hamlet ||
      addr.suburb ||
      addr.village ||
      addr.town ||
      addr.city ||
      addr.municipality ||
      "";
    const road = addr.road || addr.footway || addr.path || addr.cycleway || "";
    label = locality && road ? `${locality} (${road})` : locality || road || fallback;
  } catch {
    label = fallback;
  }
  placeCache.set(key, label);
  return label;
}

// windDir = direction d'où VIENT le vent. headwind > 0 : vent de face, < 0 : vent de dos.
// crosswind > 0 : vent venant de la droite, < 0 : de la gauche.
function getRelativeWind(windSpeed, windDir, heading) {
  const angle = (((windDir - heading + 540) % 360) - 180) * (Math.PI / 180);
  return { headwind: windSpeed * Math.cos(angle), crosswind: windSpeed * Math.sin(angle) };
}

// Nuit à l'heure de passage : lever / coucher du jour concerné, sinon `is_day` horaire
function isNightAt(data, eta, hourIdx) {
  const daily = data.daily;
  const dayKey = String(data.hourly.time[hourIdx]).slice(0, 10);
  const k = daily?.time ? daily.time.indexOf(dayKey) : -1;
  const sunrise = k >= 0 ? new Date(daily.sunrise?.[k]).getTime() : NaN;
  const sunset = k >= 0 ? new Date(daily.sunset?.[k]).getTime() : NaN;
  if (Number.isFinite(sunrise) && Number.isFinite(sunset)) {
    return eta.getTime() < sunrise || eta.getTime() > sunset;
  }
  return data.hourly.is_day?.[hourIdx] === 0;
}

function readCommonWeather(hourly, i) {
  const temp = hourly.temperature_2m[i];
  const windSpeed = hourly.wind_speed_10m[i];
  return {
    temp,
    feelsLike: hourlyOr(hourly.apparent_temperature, i, temp),
    dewPoint: hourlyOr(hourly.dew_point_2m, i, null),
    windSpeed,
    windDir: hourlyOr(hourly.wind_direction_10m, i, 0),
    windGust: hourlyOr(hourly.wind_gusts_10m, i, windSpeed)
  };
}
