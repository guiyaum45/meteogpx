/* Graphiques Chart.js : configuration, séries, légende et rendu */

function buildAreaGradient(ctx, chartArea, topColor, bottomColor) {
  if (!chartArea) return topColor;
  const grad = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  grad.addColorStop(0, topColor);
  grad.addColorStop(1, bottomColor);
  return grad;
}

// Pas d'infobulles sur Android
function areChartTooltipsEnabled() {
  return !isAndroidDevice();
}

// Info-bulle "Point de rosée" : s'ouvre / se ferme au clic, se ferme aussi en cliquant ailleurs ou avec Échap
const dewInfoBtn = document.getElementById("dewInfoBtn");

const dewInfoEl = document.getElementById("dewInfo");

function setDewInfoOpen(open) {
  dewInfoEl.hidden = !open;
  dewInfoBtn.setAttribute("aria-expanded", String(open));
}

function areaDataset(label, data, [borderColor, topColor, bottomColor], order, extra) {
  return {
    label,
    data,
    borderColor,
    backgroundColor: (context) => {
      const { ctx, chartArea } = context.chart;
      return buildAreaGradient(ctx, chartArea, topColor, bottomColor);
    },
    borderWidth: 2.5,
    pointRadius: 0,
    pointHoverRadius: 4,
    fill: true,
    tension: 0.42,
    order,
    ...extra
  };
}

function tooltipOptions(palette, enabled, callbacks) {
  return {
    enabled,
    displayColors: false,
    backgroundColor: palette.surface,
    titleColor: palette.text,
    bodyColor: palette.text,
    borderColor: palette.border,
    borderWidth: 1,
    callbacks
  };
}

function axisOptions(palette, title, extra) {
  return {
    ...extra,
    ...(title && { title: { display: true, text: title, color: palette.muted } }),
    ticks: { color: palette.muted },
    grid: { color: palette.gridColor }
  };
}

function distanceAxis(palette) {
  return {
    ticks: { color: palette.muted, maxTicksLimit: 12 },
    grid: { color: palette.gridColor }
  };
}

// Zone de tap élargie pour les légendes (sur tactile, les cibles par défaut de Chart.js font ~14 px de haut) :
// un tap près d'un libellé, hors de sa zone exacte, bascule la série la plus proche
const legendTapPlugin = {
  id: "legendTap",
  afterEvent(chart, args) {
    const event = args.event;
    const legend = chart.legend;
    if (event.type !== "click" || !legend || !legend.legendHitBoxes.length) return;
    const margin = 14;
    const { x, y } = event;
    if (y < legend.top - margin || y > legend.bottom + margin) return;
    let best = -1;
    let bestDist = Infinity;
    for (let i = 0; i < legend.legendHitBoxes.length; i++) {
      const h = legend.legendHitBoxes[i];
      const dx = Math.max(h.left - x, 0, x - (h.left + h.width));
      const dy = Math.max(h.top - y, 0, y - (h.top + h.height));
      if (dx === 0 && dy === 0) return; // tap pile sur un libellé : Chart.js le gère déjà
      const dist = Math.hypot(dx, dy);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    if (best < 0 || bestDist > margin) return;
    const item = legend.legendItems[best];
    legend.options.onClick.call(legend, event.native, item, legend);
  }
};

function replaceChart(previous, canvasId, config) {
  if (previous) previous.destroy();
  return new Chart(document.getElementById(canvasId).getContext("2d"), config);
}

// Graphique en aires commun à la température, au vent et aux précipitations
function areaChartConfig(palette, tooltipsEnabled, labels, datasets, formatLabel, yScales) {
  return {
    type: "line",
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      // Sans infobulles (Android) : on garde "click" pour que la légende reste cliquable
      events: tooltipsEnabled
          ? ["mousemove", "mouseout", "click", "touchstart", "touchmove"]
          : ["click"],
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          labels: {
            color: palette.text,
            usePointStyle: true,
            pointStyle: "line",
            generateLabels: (chart) =>
                Chart.defaults.plugins.legend.labels.generateLabels(chart).map((item) => {
                  const dataset = chart.data.datasets[item.datasetIndex];
                  const off = !chart.isDatasetVisible(item.datasetIndex);
                  return {
                    ...item,
                    lineDash: dataset.borderDash || [], // la légende reprend les pointillés de la courbe
                    // série masquée : libellé et trait assombris au lieu d'être barrés
                    hidden: false, // sinon Chart.js barre le libellé
                    fontColor: off ? palette.muted + "80" : palette.text,
                    strokeStyle: off ? palette.muted + "80" : item.strokeStyle
                  };
                })
          }
        },
        tooltip: tooltipOptions(palette, tooltipsEnabled, { label: formatLabel })
      },
      scales: { x: distanceAxis(palette), ...yScales }
    }
  };
}

// Position fractionnaire sur l'axe catégoriel pour une distance donnée
function kmToAxisIndex(axisKm, km) {
  const last = axisKm.length - 1;
  if (km <= axisKm[0]) return 0;
  if (km >= axisKm[last]) return last;
  let i = 1;
  while (axisKm[i] < km) i++;
  return i - 1 + (km - axisKm[i - 1]) / (axisKm[i] - axisKm[i - 1]);
}

// Fines lignes verticales pointillées aux points de passage, dessinées derrière les courbes
function checkpointLinesPlugin(checkpointKm, axisKm, color) {
  return {
    id: "checkpointLines",
    beforeDatasetsDraw(chart) {
      if (!checkpointKm.length || axisKm.length < 2) return;
      const { ctx, chartArea, scales } = chart;
      const xs = [];
      checkpointKm.forEach((km) => {
        const x = scales.x.getPixelForValue(kmToAxisIndex(axisKm, km));
        if (x - (xs[xs.length - 1] ?? -Infinity) >= 10) xs.push(x); // évite l'effet de grille
      });

      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      xs.forEach((x) => {
        ctx.beginPath();
        ctx.moveTo(x, chartArea.top);
        ctx.lineTo(x, chartArea.bottom);
        ctx.stroke();
      });
      ctx.restore();
    }
  };
}

function buildChartConfigs(pts, tooltipsEnabled) {
  const palette = getThemePalette();
  const profilePts = getSmoothedProfile(pts);
  const labels = profilePts.map((p) => Number(p.distKm.toFixed(1)));
  const elevations = profilePts.map((p) => (p.ele !== null ? Number(p.ele.toFixed(1)) : null));

  const gains = getElevationGainSeries(pts, profilePts);

  const elevationConfig = {
    type: "line",
    data: {
      labels,
      datasets: [
        areaDataset("Altitude", elevations, COLORS_ORANGE, 1),
        areaDataset("Gain d'altitude (m)", gains, COLORS_VIOLET, 2, { yAxisID: "yGain" })
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      // Sans infobulles (Android) : on garde "click" pour que la légende reste cliquable
      events: tooltipsEnabled
          ? ["mousemove", "mouseout", "click", "touchstart", "touchmove"]
          : ["click"],
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          labels: { color: palette.text, usePointStyle: true, pointStyle: "line" }
        },
        tooltip: tooltipOptions(palette, tooltipsEnabled, {
          title: (items) => (items.length ? `${labels[items[0].dataIndex]} km` : ""),
          label: (ctx) => {
            if (ctx.datasetIndex !== 0) return [];
            const idx = ctx.dataIndex;
            const altText =
              elevations[idx] !== null ? `Altitude : ${elevations[idx].toFixed(1)} m` : "Altitude : —";
            return [altText, `Gain d'altitude : ${gains[idx]} m`];
          }
        })
      },
      scales: {
        x: {
          title: { display: true, text: "Distance (km)", color: palette.muted },
          ...distanceAxis(palette)
        },
        y: axisOptions(palette, "Altitude (m)"),
        yGain: {
          ...axisOptions(palette, "Gain d'altitude (m)", {
            type: "linear",
            position: "right",
            beginAtZero: true
          }),
          grid: { drawOnChartArea: false, color: palette.gridColor }
        }
      }
    }
  };

  const smoothLabels = smooth5KmRows.map((r) => `${r.distKm.toFixed(1)} km`);
  const series = (field, digits = 1) =>
    smooth5KmRows.map((r) => (r[field] === null ? null : Number(r[field].toFixed(digits))));

  const tempFeelsChartConfig = areaChartConfig(
    palette,
    tooltipsEnabled,
    smoothLabels,
    [
      areaDataset("Ressenti", series("feelsLike"), COLORS_ORANGE, 2),
      areaDataset("Température", series("temp"), COLORS_VIOLET, 1),
      areaDataset("Point de rosée", series("dewPoint"), COLORS_CYAN, 0, { fill: false, borderWidth: 2, borderDash: [6, 4] })
    ],
    (ctx) => {
      if (ctx.dataset.label === "Point de rosée") {
        // Infobulle : écart avec la température plutôt que la valeur du point de rosée
        const r = smooth5KmRows[ctx.dataIndex];
        return r.dewPoint === null ? "Point de rosée : —" : `Écart point de rosée : ${(r.temp - r.dewPoint).toFixed(1)} °C`;
      }
      return `${ctx.dataset.label} : ${Number(ctx.parsed.y).toFixed(1)} °C`;
    },
    { y: axisOptions(palette, "Température (°C)") }
  );

  // Légende de l'export : Température, Ressenti, Point de rosée
  const tempLegendRank = { "Température": 0, "Ressenti": 1, "Point de rosée": 2 };
  tempFeelsChartConfig.options.plugins.legend.labels.sort = (a, b) => tempLegendRank[a.text] - tempLegendRank[b.text];

  const windGustChartConfig = areaChartConfig(
    palette,
    tooltipsEnabled,
    smoothLabels,
    [
      areaDataset("Rafale de vent", series("windGust"), COLORS_ORANGE, 2),
      areaDataset("Vent", series("windSpeed"), COLORS_VIOLET, 1)
    ],
    (ctx) => `${ctx.dataset.label} : ${Number(ctx.parsed.y).toFixed(1)} km/h`,
    { y: axisOptions(palette, "Vitesse (km/h)", { beginAtZero: true }) }
  );

  const precipCloudChartConfig = areaChartConfig(
    palette,
    tooltipsEnabled,
    smoothLabels,
    [
      areaDataset("Couverture nuageuse (%)", series("cloudCover", 0), COLORS_GRAY, 3, { yAxisID: "yPct" }),
      areaDataset("Intensité (mm)", series("precipMm"), COLORS_ORANGE, 2, { yAxisID: "yMm" }),
      areaDataset("Probabilité (%)", series("precipProb", 0), COLORS_VIOLET, 1, { yAxisID: "yPct" }),
      areaDataset("Humidité (%)", series("humidity", 0), COLORS_CYAN, 0, {
        yAxisID: "yPct",
        fill: false,
        borderWidth: 2,
        borderDash: [6, 4],
        hidden: true // affichée en cliquant sur sa légende
      })
    ],
    (ctx) =>
      ctx.dataset.yAxisID === "yMm"
        ? `Intensité : ${Number(ctx.parsed.y).toFixed(1)} mm`
        : `${ctx.dataset.label} : ${Math.round(Number(ctx.parsed.y))} %`,
    {
      yPct: axisOptions(palette, "Pourcentage (%)", {
        type: "linear",
        position: "left",
        min: 0,
        max: 100
      }),
      yMm: {
        ...axisOptions(palette, "Intensité (mm)", {
          type: "linear",
          position: "right",
          beginAtZero: true,
          suggestedMax: 5
        }),
        grid: { drawOnChartArea: false, color: palette.gridColor }
      }
    }
  );

  // Vent relatif : orange au-dessus de zéro (face), violet en dessous (dos)
  const headwinds = series("headwind");
  const windLimit = Math.max(10, Math.ceil(Math.max(0, ...headwinds.map(Math.abs)) / 5) * 5);
  const relWindY = axisOptions(palette, "Vent relatif (km/h)", { min: -windLimit, max: windLimit });
  relWindY.ticks.callback = (v) => (v > 0 ? `${v}` : `${-v}`);
  relWindY.grid = { color: (c) => (c.tick.value === 0 ? palette.muted : palette.gridColor) };

  const relWindChartConfig = areaChartConfig(
    palette,
    tooltipsEnabled,
    smoothLabels,
    [
      areaDataset("Vent de face", headwinds.map((v) => Math.max(v, 0)), COLORS_ORANGE, 2, {
        fill: "origin",
        cubicInterpolationMode: "monotone"
      }),
      areaDataset(
        "Vent de dos",
        headwinds.map((v) => Math.min(v, 0)),
        [COLORS_VIOLET[0], COLORS_VIOLET[2], COLORS_VIOLET[1]], // dégradé inversé : plus dense vers le bas
        1,
        { fill: "origin", cubicInterpolationMode: "monotone" }
      )
    ],
    (ctx) => {
      if (ctx.datasetIndex !== 0) return []; // une seule infobulle pour les deux séries
      const r = smooth5KmRows[ctx.dataIndex];
      const side = Math.round(Math.abs(r.crosswind));
      return [
        `${r.headwind >= 0 ? "Vent de face" : "Vent de dos"} : ${Math.round(Math.abs(r.headwind))} km/h`,
        `Vent de côté : ${side} km/h${side ? (r.crosswind > 0 ? " (de droite)" : " (de gauche)") : ""}`
      ];
    },
    { y: relWindY }
  );

  // Pente : orange au-dessus de zéro (montée), violet en dessous (descente)
  const slopes = getSlopeSeries(profilePts);
  const slopeLimit = Math.max(5, Math.ceil(Math.max(0, ...slopes.filter((v) => v !== null).map(Math.abs)) / 5) * 5);
  const slopeY = axisOptions(palette, "Pente (%)", { min: -slopeLimit, max: slopeLimit });
  slopeY.grid = { color: (c) => (c.tick.value === 0 ? palette.muted : palette.gridColor) };

  const slopeChartConfig = areaChartConfig(
    palette,
    tooltipsEnabled,
    profilePts.map((p) => `${p.distKm.toFixed(1)} km`),
    [
      areaDataset("Pente positive", slopes.map((v) => (v === null ? null : Math.max(v, 0))), COLORS_ORANGE, 2, {
        fill: "origin",
        cubicInterpolationMode: "monotone"
      }),
      areaDataset(
        "Pente négative",
        slopes.map((v) => (v === null ? null : Math.min(v, 0))),
        [COLORS_VIOLET[0], COLORS_VIOLET[2], COLORS_VIOLET[1]], // dégradé inversé : plus dense vers le bas
        1,
        { fill: "origin", cubicInterpolationMode: "monotone" }
      )
    ],
    (ctx) => {
      if (ctx.datasetIndex !== 0) return []; // une seule infobulle pour les deux séries
      const v = slopes[ctx.dataIndex];
      return v === null ? "Pente : —" : `Pente : ${v > 0 ? "+" : ""}${v.toFixed(1)} %`;
    },
    { y: slopeY }
  );

  const checkpointKm = intermediateCheckpoints(checkpointRows, pts[pts.length - 1].distKm).map((cp) => cp.distKm);
  const smoothKm = smooth5KmRows.map((r) => r.distKm);
  const withCheckpointLines = (config, axisKm) => {
    config.plugins = [checkpointLinesPlugin(checkpointKm, axisKm, appConfig.checkpointColor), legendTapPlugin];
    return config;
  };

  return {
    slopeChart: withCheckpointLines(slopeChartConfig, profilePts.map((p) => p.distKm)),
    elevationChart: withCheckpointLines(elevationConfig, profilePts.map((p) => p.distKm)),
    tempFeelsChart: withCheckpointLines(tempFeelsChartConfig, smoothKm),
    windGustChart: withCheckpointLines(windGustChartConfig, smoothKm),
    relWindChart: withCheckpointLines(relWindChartConfig, smoothKm),
    precipCloudChart: withCheckpointLines(precipCloudChartConfig, smoothKm)
  };
}

// Légende HTML du graphe de température : un clic affiche / masque la série (libellé assombri si masquée)
function toggleTempSeries(toggle) {
  const index = tempFeelsChart?.data.datasets.findIndex((d) => d.label === toggle.dataset.series);
  if (index === undefined || index < 0) return;
  const visible = !tempFeelsChart.isDatasetVisible(index);
  tempFeelsChart.setDatasetVisibility(index, visible);
  tempFeelsChart.update();
  toggle.setAttribute("aria-pressed", String(visible));
}

const tempLegendEl = document.getElementById("tempLegend");
tempLegendEl.addEventListener("click", (e) => {
  const toggle = e.target.closest(".legend-toggle");
  if (toggle) toggleTempSeries(toggle);
});
tempLegendEl.addEventListener("keydown", (e) => {
  const toggle = e.target.closest(".legend-toggle");
  if (toggle && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    toggleTempSeries(toggle);
  }
});

function renderCharts(pts) {
  const configs = buildChartConfigs(pts, areChartTooltipsEnabled());
  // À l'écran, la légende du graphe de température est en HTML (avec l'info-bulle du point de rosée)
  configs.tempFeelsChart.options.plugins.legend.display = false;
  // Légende visible dès que les graphes sont affichés
  tempLegendEl.hidden = false;
  tempLegendEl.querySelectorAll(".legend-toggle").forEach((t) => t.setAttribute("aria-pressed", "true")); // séries de nouveau toutes visibles
  slopeChart = replaceChart(slopeChart, "slopeChart", configs.slopeChart);
  elevationChart = replaceChart(elevationChart, "elevationChart", configs.elevationChart);
  tempFeelsChart = replaceChart(tempFeelsChart, "tempFeelsChart", configs.tempFeelsChart);
  windGustChart = replaceChart(windGustChart, "windGustChart", configs.windGustChart);
  relWindChart = replaceChart(relWindChart, "relWindChart", configs.relWindChart);
  precipCloudChart = replaceChart(precipCloudChart, "precipCloudChart", configs.precipCloudChart);
}

// Graphiques de l'export : rendus hors écran à la taille exacte de leur emplacement dans
// l'image, sans infobulles et sans toucher aux graphiques affichés
function renderExportChartImages(width, height) {
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;`;
  document.body.appendChild(host);
  try {
    return Object.fromEntries(
      Object.entries(buildChartConfigs(routePoints, false)).map(([id, config]) => {
        const box = document.createElement("div");
        box.style.cssText = `position:relative;width:100%;height:${height}px;`;
        const canvas = document.createElement("canvas");
        box.appendChild(canvas);
        host.appendChild(box);

        // Reprend les séries masquées à l'écran ; elles disparaissent aussi de la légende de l'export
        const live = { slopeChart, elevationChart, tempFeelsChart, windGustChart, relWindChart, precipCloudChart }[id];
        if (live) {
          config.data.datasets.forEach((dataset) => {
            const index = live.data.datasets.findIndex((d) => d.label === dataset.label);
            if (index >= 0) dataset.hidden = !live.isDatasetVisible(index);
          });
        }
        config.options = { ...config.options, animation: false, devicePixelRatio: 2, events: [] };
        const legendLabels = config.options.plugins.legend.labels;
        legendLabels.filter = (item, data) => !data.datasets[item.datasetIndex].hidden;
        const chart = new Chart(canvas, config);
        const src = chart.toBase64Image("image/png", 1);
        chart.destroy();
        return [id, src];
      })
    );
  } finally {
    host.remove();
  }
}
