/* Orchestration : calcul complet des prévisions, tracé seul, copyright */

// Étape d'affichage : "empty" (aucun GPX), "route" (GPX chargé), "forecast" (prévisions calculées)
function setStage(stage) {
  document.body.dataset.stage = stage;
}

function renderRouteOnly() {
  if (routePoints.length < 2) return;
  const totalDist = routePoints[routePoints.length - 1].distKm;

  checkpointRows = [];
  smooth5KmRows = [];

  setStage("route");
  updateSummary(totalDist, getEffectiveSpeedKmh(), "—");
  hideAirResults();
  renderMap(routePoints, [], []);
  renderCharts(routePoints);
  renderTable([]);
}

async function recomputeAll() {
  if (routePoints.length < 2) return;

  const speedKmh = getEffectiveSpeedKmh();
  const stepKm = getStepKm();
  const startDate = new Date(startDateEl.value);
  if (Number.isNaN(startDate.getTime())) {
    setStatus("Date et heure de départ invalides.", true);
    return;
  }

  setStatus("Récupération des prévisions météo et des secteurs...");

  try {
    const totalDist = routePoints[routePoints.length - 1].distKm;
    const cps = buildCheckpoints(routePoints, stepKm);
    const smooth5KmPts = buildCheckpoints(routePoints, 5);

    const windSamplePts = getWindArrowDistances(totalDist).map((d) =>
      interpolateAtDistance(routePoints, d)
    );

    const allForecasts = await fetchForecastsForPoints(
      [...cps, ...smooth5KmPts, ...windSamplePts],
      (done, total) => {
        statusMsgEl.textContent = `Récupération des prévisions météo (${done}/${total} zones)...`;
      }
    );
    const smoothStart = cps.length;
    const windStart = smoothStart + smooth5KmPts.length;

    const sectors = await runWithConcurrency(cps, 2, 120, (p) =>
      resolveEstimatedSector(p.lat, p.lon)
    );

    setStatus("Récupération de la qualité de l'air...");
    const airData = await fetchAirForPoints([...cps, ...smooth5KmPts]);
    const etaAt = (pt) => new Date(startDate.getTime() + (pt.distKm / speedKmh) * 3600 * 1000);

    // Heure de passage et prévision horaire la plus proche pour un point
    const forecastAt = (pt, forecastIdx) => {
      const eta = new Date(startDate.getTime() + (pt.distKm / speedKmh) * 3600 * 1000);
      const hourly = allForecasts[forecastIdx].hourly;
      return { eta, hourly, i: closestHourIndex(hourly.time, eta), data: allForecasts[forecastIdx] };
    };

    let maxWind = 0;
    const enrichedCps = cps.map((cp, idx) => {
      const { eta, hourly, i, data } = forecastAt(cp, idx);
      const weather = readCommonWeather(hourly, i);
      if (weather.windSpeed > maxWind) maxWind = weather.windSpeed;

      return {
        ...cp,
        ...weather,
        ...getRelativeWind(weather.windSpeed, weather.windDir, getRouteHeading(routePoints, cp.distKm)),
        sector: sectors[idx],
        eta,
        night: isNightAt(data, eta, i),
        precip: Number(hourly.precipitation[i]) || 0,
        precipProb: Number(hourlyOr(hourly.precipitation_probability, i, 0)),
        windArrow: windDegToSectorAndArrow(hourly.wind_direction_10m[i]).arrow,
        weatherText: wmoToFrench(hourly.weather_code[i]),
        air: airAt(airData[idx], eta)
      };
    });

    const enrichedSmooth5Km = smooth5KmPts.map((pt, idx) => {
      const { eta, hourly, i, data } = forecastAt(pt, smoothStart + idx);
      const weather = readCommonWeather(hourly, i);
      const relative = getRelativeWind(weather.windSpeed, weather.windDir, getRouteHeading(routePoints, pt.distKm));
      return {
        distKm: pt.distKm,
        ...weather,
        ...relative,
        precipMm: Number(hourly.precipitation[i]) || 0,
        precipProb: Number(hourlyOr(hourly.precipitation_probability, i, 0)),
        cloudCover: Number(hourlyOr(hourly.cloud_cover, i, 0)),
        humidity: hourlyOr(hourly.relative_humidity_2m, i, null),
        uv: hourlyOr(hourly.uv_index, i, null),
        cape: hourlyOr(hourly.cape, i, null),
        visibility: hourlyOr(hourly.visibility, i, null),
        night: isNightAt(data, eta, i)
      };
    });

    const enrichedWindRoute = windSamplePts.map((p, idx) => {
      const { hourly, i } = forecastAt(p, windStart + idx);
      return {
        lat: p.lat,
        lon: p.lon,
        distKm: p.distKm,
        windSpeed: hourly.wind_speed_10m[i],
        arrow: windDegToSectorAndArrow(hourly.wind_direction_10m[i]).arrow
      };
    });

    checkpointRows = enrichedCps;
    smooth5KmRows = enrichedSmooth5Km;

    const uvMax = extremum(enrichedSmooth5Km, "uv", Math.max);
    const capeMax = extremum(enrichedSmooth5Km, "cape", Math.max);
    const visMin = extremum(enrichedSmooth5Km, "visibility", Math.min);
    setStage("forecast");
    updateSummary(totalDist, speedKmh, `${maxWind.toFixed(1)} km/h`, {
      uv: formatUv(uvMax),
      storm: formatStorm(capeMax),
      visibility: formatVisibility(visMin),
      dots: { storm: riskColor(STORM_LEVELS, capeMax), visibility: visibilityColor(visMin) }
    });
    const airSamples = smooth5KmPts.map((pt, idx) => airAt(airData[cps.length + idx], etaAt(pt)));
    renderAirPanel(airSamples, smooth5KmPts);
    renderPollenCard(airSamples);
    renderMap(routePoints, enrichedCps, enrichedWindRoute);
    renderCharts(routePoints);
    renderTable(enrichedCps);

    setStatus(`Prévisions mises à jour (${enrichedCps.length} points de passage).`);
    saveRecent(totalDist);
  } catch (err) {
    setStatus(err.message || "Erreur lors du calcul des prévisions.", true);
  }
}

// Version de l'application : constante VERSION de sw.js (la même que celle du cache)
async function loadAppVersion() {
  try {
    const response = await fetch("./sw.js", { cache: "no-cache" });
    const match = (await response.text()).match(/const\s+VERSION\s*=\s*["']([^"']+)["']/);
    return match ? match[1] : "";
  } catch {
    return "";
  }
}

// copyright.md : une ligne = un bloc. Marqueurs remplacés au chargement :
// [?] → bouton « ? » ouvrant les crédits (credits.md), [version] → VERSION de sw.js
async function loadCopyright() {
  try {
    const response = await fetch(COPYRIGHT_URL, { cache: "no-cache" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    const lines = (await response.text()).trim().split(/\r?\n/);
    const [credits, version] = await Promise.all([loadCredits().catch(() => null), loadAppVersion()]);

    let buttonPlaced = false;
    const divs = lines.map((line) => {
      const div = document.createElement("div");
      const text = line.trim().replace(/^<div>|<\/div>$/g, "");
      text.split(/(\[\?\]|\[version\])/).forEach((part) => {
        if (part === "[version]") {
          div.append(version);
        } else if (part === "[?]") {
          if (credits) {
            div.append(credits.createButton());
            buttonPlaced = true;
          }
        } else {
          div.append(part);
        }
      });
      return div;
    });
    // Sans marqueur [?] dans le fichier, le bouton va à la fin de la première ligne
    if (credits && !buttonPlaced && divs[0]) divs[0].append(" ", credits.createButton());

    document.getElementById("copyright").replaceChildren(...divs, ...(credits ? [credits.bubble] : []));
  } catch (error) {
    console.error(error);  // le bloc reste vide
  }
}
