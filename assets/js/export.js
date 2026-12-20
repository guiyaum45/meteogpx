/* Export de l'image PNG des résultats */

function getExportPngFilename() {
  if (!gpxFileName) return "previsions-trace-gpx.png";
  const baseName = gpxFileName.replace(/\.[^.]+$/, "") || "previsions-trace-gpx";
  return `${baseName}.png`;
}

// Carte invisible à la taille exacte de son emplacement dans l'image exportée
async function createExportMap(width, height) {
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;`;
  document.body.appendChild(host);

  const exportMap = L.map(host, {
    maxZoom: 19,
    zoomControl: false,
    attributionControl: false,
    fadeAnimation: false,
    zoomAnimation: false,
    markerZoomAnimation: false
  });
  const bounds = L.latLngBounds(routePoints.map((p) => [p.lat, p.lon]));
  exportMap.setView(bounds.getCenter(), 10, { animate: false });
  const optimal = getOptimalRouteZoomAndCenter(bounds, [12, 12], exportMap);
  setFittedView(exportMap, optimal.center, optimal.zoom);

  const spec = getActiveTileSpec();
  const tiles = L.tileLayer(spec.url, spec.options);
  const tilesLoaded = new Promise((resolve) => {
    tiles.once("load", resolve);
    setTimeout(resolve, 8000);
  });
  tiles.addTo(exportMap);
  await tilesLoaded;

  return { map: exportMap, host };
}

async function captureOptimalMapDataUrl(width, height) {
  const exportMap = await createExportMap(width, height);
  try {
    return await drawMapCapture(exportMap.map, exportMap.host, width, height);
  } finally {
    exportMap.map.remove();
    exportMap.host.remove();
  }
}

async function drawMapCapture(m, mapEl, maxBoxW, maxBoxH) {
  const palette = getThemePalette();
  const rect = mapEl.getBoundingClientRect();
  const mapW = Math.max(300, Math.round(rect.width || 900));
  const mapH = Math.max(200, Math.round(rect.height || 450));

  const offCanvas = document.createElement("canvas");
  offCanvas.width = mapW;
  offCanvas.height = mapH;
  const ctx = offCanvas.getContext("2d");
  ctx.fillStyle = palette.mapPlaceholder;
  ctx.fillRect(0, 0, mapW, mapH);

  const tileImgs = Array.from(mapEl.querySelectorAll(".leaflet-tile-pane img"));
  await Promise.all(
    tileImgs.map(
      (img) =>
        new Promise((resolve) => {
          if (!img.src) return resolve();
          const copy = new Image();
          copy.crossOrigin = "anonymous";
          copy.onload = () => {
            const imgRect = img.getBoundingClientRect();
            const dx = imgRect.left - rect.left;
            const dy = imgRect.top - rect.top;
            const dw = imgRect.width || 256;
            const dh = imgRect.height || 256;
            ctx.save();
            if (palette.isDark && !document.body.classList.contains("carto-tiles")) {
              ctx.filter = "brightness(0.78) contrast(1.08) saturate(0.88)";
            }
            ctx.drawImage(copy, dx, dy, dw, dh);
            ctx.restore();
            resolve();
          };
          copy.onerror = () => resolve();
          copy.src = img.src;
        })
    )
  );

  if (routePoints.length > 1) {
    ctx.save();
    ctx.strokeStyle = appConfig.routeTraceColor;
    ctx.lineWidth = 6;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    splitRouteByLight(routePoints, smooth5KmRows).forEach((part) => {
      ctx.globalAlpha = part.night ? ROUTE_OPACITY_NIGHT : 1;
      ctx.beginPath();
      part.points.forEach((p, idx) => {
        const pt = m.latLngToContainerPoint([p.lat, p.lon]);
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
    });
    ctx.restore();

    const routeLen = routePoints[routePoints.length - 1].distKm;
    getDirectionArrowDistances(routePoints, checkpointRows.map((cp) => cp.distKm)).forEach((d) => {
      const p1 = interpolateAtDistance(routePoints, d);
      const p2 = interpolateAtDistance(routePoints, Math.min(routeLen, d + 0.08));
      const pt = m.latLngToContainerPoint([p1.lat, p1.lon]);
      ctx.save();
      ctx.translate(pt.x, pt.y);
      ctx.rotate((bearingDeg(p1.lat, p1.lon, p2.lat, p2.lon) * Math.PI) / 180);
      ctx.translate(-8, -8);
      ctx.beginPath();
      ctx.moveTo(8, 1);
      ctx.lineTo(14, 14);
      ctx.lineTo(8, 10.5);
      ctx.lineTo(2, 14);
      ctx.closePath();
      ctx.fillStyle = appConfig.checkpointColor;
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.lineJoin = "round";
      ctx.strokeStyle = OUTLINE_BLACK;
      ctx.stroke();
      ctx.restore();
    });
  }

  const totalDist = routePoints.length > 0 ? routePoints[routePoints.length - 1].distKm : 0;
  const drawDot = (pt, color) => {
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = OUTLINE_BLACK;
    ctx.stroke();
  };

  intermediateCheckpoints(checkpointRows, totalDist).forEach((cp) => {
    drawDot(m.latLngToContainerPoint([cp.lat, cp.lon]), appConfig.checkpointColor);
  });

  if (routePoints.length > 1) {
    getEndpoints(routePoints).forEach(({ pt, color }) => {
      drawDot(m.latLngToContainerPoint([pt.lat, pt.lon]), color);
    });
  }

  forEachWindArrow(lastWindAlongRoute, (w, path, angle, width) => {
    const pt = m.latLngToContainerPoint([w.lat, w.lon]);
    const shape = new Path2D(path);
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate((angle * Math.PI) / 180);
    ctx.shadowColor = "rgba(15, 23, 42, 0.75)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 1;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = WIND_ARROW_COLOR;
    ctx.stroke(shape);
    ctx.restore();
  }, m);

  const ratio = mapW / mapH;
  let drawW = maxBoxW;
  let drawH = drawW / ratio;
  if (drawH > maxBoxH) {
    drawH = maxBoxH;
    drawW = drawH * ratio;
  }

  return {
    dataUrl: offCanvas.toDataURL("image/png"),
    drawW: Math.round(drawW),
    drawH: Math.round(drawH)
  };
}

// Cellule « Air (AQI) » de l'export : pastille colorée avec la valeur, puis le niveau
function airCellSvg(air, x, ry, palette) {
  const f = 'font-family="system-ui, sans-serif"';
  if (!air) return `<text x="${x}" y="${ry + 4}" ${f} font-size="12.5" fill="${palette.muted}">—</text>`;
  const [, name, bg, fg] = airLevelOf(air.aqi);
  const level = name === "Extrêmement mauvais" ? "Extrême" : name;
  return `<rect x="${x}" y="${ry - 9}" width="30" height="18" rx="9" fill="${bg}"/>
    <text x="${x + 15}" y="${ry + 4}" text-anchor="middle" ${f} font-size="12" font-weight="700" fill="${fg}">${Math.round(air.aqi)}</text>
    <text x="${x + 37}" y="${ry + 4}" ${f} font-size="12.5" fill="${palette.text}">${escapeXml(level)}</text>`;
}

// Rasterise le SVG (à l'échelle donnée) et déclenche le téléchargement du PNG
function downloadSvgAsPng(svgDoc, width, height, scale, background) {
  const svgBlob = new Blob([svgDoc], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(svgBlob);
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(svgUrl);

    canvas.toBlob((pngBlob) => {
      if (!pngBlob) return;
      const pngUrl = URL.createObjectURL(pngBlob);
      const filename = getExportPngFilename();
      const a = document.createElement("a");
      a.href = pngUrl;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(pngUrl);
      setStatus(`Image exportée : ${filename}`);
    }, "image/png");
  };
  img.src = svgUrl;
}

// Éléments de la synthèse exportée : [icône, libellé, id de la valeur, id de la pastille, valeur fixe]
function buildSummaryItems() {
  const start = startDateEl.value; // AAAA-MM-JJThh:mm
  const startText = start ? `${start.slice(8, 10)}/${start.slice(5, 7)} ${start.slice(11, 16)}` : "—";
  const speedItem = metricModeEl.value === "pace" ? ["speed", "ALLURE (min/km)"] : ["speed", "VITESSE MOYENNE (km/h)"];
  return [
    ["dist", "DISTANCE", "sumDistance"],
    ["up", "DÉNIVELÉ +", "sumElevation"],
    ["start", "DÉPART", null, null, startText],
    ["time", "DURÉE ESTIMÉE", "sumDuration"],
    [...speedItem, null, null, metricValueEl.value.trim() || "—"],
    ["wind", "VENT MAXIMAL", "sumMaxWind"],
    ["uv", "INDICE UV", "sumUv"],
    ["storm", "RISQUE D'ORAGE", "sumStorm", "sumStormDot"],
    ["vis", "VISIBILITÉ MIN.", "sumVisibility", "sumVisibilityDot"],
    ["pollen", "POLLENS", "sumPollen", "sumPollenDot"]
  ];
}

// Valeur d'un élément de la synthèse : pastille UV (couleur + valeur), pastille de risque ou texte seul
function summaryValueSvg([, , id, dotId, fixed], tx, baseY, size, palette, maxW = Infinity) {
  const f = 'font-family="system-ui, sans-serif"';
  const el = id ? document.getElementById(id) : null;
  const badge = el?.querySelector(".aqi-badge");
  if (badge) {
    const level = el.textContent.replace(badge.textContent, "").trim();
    const ph = Math.round(size * 1.25);
    const pw = Math.round(size * 2.1);
    const py = baseY - ph + 5;
    return `<rect x="${tx}" y="${py}" width="${pw}" height="${ph}" rx="${ph / 2}" fill="${badge.style.background}"/>
      <text x="${tx + pw / 2}" y="${baseY}" text-anchor="middle" ${f} font-size="${Math.round(size * 0.78)}" font-weight="700" fill="${badge.style.color}">${escapeXml(badge.textContent)}</text>
      <text x="${tx + pw + 8}" y="${baseY}" ${f} font-size="${size}" font-weight="700" fill="${palette.text}">${escapeXml(level)}</text>`;
  }
  const dot = dotId ? document.getElementById(dotId) : null;
  const dotColor = dot && !dot.hidden ? dot.style.background : null;
  let text = fixed ?? el?.textContent ?? "—";
  // Texte trop long pour la colonne : on réduit la police (12 px minimum), puis on tronque
  const room = maxW - (dotColor ? 16 : 0);
  const fit = Math.max(12, Math.min(size, room / (text.length * 0.56)));
  const maxChars = Math.floor(room / (fit * 0.56));
  if (text.length > maxChars) text = `${text.slice(0, maxChars - 1)}…`;
  size = Math.round(fit * 10) / 10;
  return `${dotColor ? `<circle cx="${tx + 5}" cy="${baseY - size * 0.35}" r="5" fill="${dotColor}"/>` : ""}
    <text x="${tx + (dotColor ? 16 : 0)}" y="${baseY}" ${f} font-size="${size}" font-weight="700" fill="${palette.text}">${escapeXml(text)}</text>`;
}

// Export pour téléphone : image de 420 px de large (la largeur d'un écran Android), texte de taille
// comparable à celui de l'écran, rasterisée à une échelle plus fine pour rester nette
async function exportResultsAsImageMobile() {
  const palette = getThemePalette();
  const accent = getComputedStyle(document.body).getPropertyValue("--accent").trim() || "#6d28d9";
  const f = 'font-family="system-ui, sans-serif"';
  const W = 420;
  const P = 16; // marge extérieure
  const PW = W - 2 * P; // largeur d'un panneau
  const IN = PW - 28; // largeur utile dans un panneau
  const X = P + 14; // abscisse du contenu d'un panneau
  const mapH = 270;
  const chartH = 220;

  let y = P;
  let svg = "";
  const panel = (h) => `<rect x="${P}" y="${y}" width="${PW}" height="${h}" rx="12" fill="${palette.surface}" stroke="${palette.border}"/>`;
  const title = (t) => `<text x="${X}" y="${y + 26}" ${f} font-size="17" font-weight="700" fill="${palette.text}">${escapeXml(t)}</text>`;
  const trunc = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

  // --- Synthèse : 2 colonnes
  const items = buildSummaryItems().map((it) => (it[1].startsWith("VITESSE") ? [it[0], "VITESSE (km/h)", ...it.slice(2)] : it));
  const sumRowH = 60;
  const sumH = Math.ceil(items.length / 2) * sumRowH + 16;
  svg += panel(sumH);
  items.forEach((item, i) => {
    const [icon, label] = item;
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = X + col * (IN / 2);
    const cy = y + 8 + row * sumRowH + sumRowH / 2;
    if (row > 0 && col === 0) svg += `<line x1="${X}" y1="${cy - sumRowH / 2}" x2="${X + IN}" y2="${cy - sumRowH / 2}" stroke="${palette.border}"/>`;
    const tx = x + 48;
    svg += `
      <rect x="${x}" y="${cy - 18}" width="36" height="36" rx="10" fill="${accent}" fill-opacity="0.16"/>
      <path d="${SUMMARY_ICON_PATHS[icon]}" transform="translate(${x + 8} ${cy - 10}) scale(0.8333)" fill="${accent}"/>
      <text x="${tx}" y="${cy - 4}" ${f} font-size="10.5" font-weight="600" letter-spacing="0.4" fill="${palette.muted}">${escapeXml(label)}</text>
      ${summaryValueSvg(item, tx, cy + 16, 15, palette, IN / 2 - 48)}`;
  });
  y += sumH + 14;

  // --- Carte
  const mapCapture = await captureOptimalMapDataUrl(IN, mapH - 44);
  const mapImgY = y + 34 + Math.round((mapH - 44 - mapCapture.drawH) / 2);
  svg += `${panel(mapH)}${title("Carte")}<image href="${mapCapture.dataUrl}" x="${X + Math.round((IN - mapCapture.drawW) / 2)}" y="${mapImgY}" width="${mapCapture.drawW}" height="${mapCapture.drawH}"/>`;
  y += mapH + 14;

  // --- Graphiques
  const exportCharts = renderExportChartImages(IN, chartH);
  [
    ["Température", "tempFeelsChart"],
    ["Vent", "windGustChart"],
    ["Vent relatif", "relWindChart"],
    ["Précipitations et nuages", "precipCloudChart"],
    ["Pente", "slopeChart"],
    ["Profil altimétrique", "elevationChart"]
  ].forEach(([t, id]) => {
    if (!exportCharts[id]) return;
    svg += `${panel(chartH + 46)}${title(t)}<image href="${exportCharts[id]}" x="${X}" y="${y + 36}" width="${IN}" height="${chartH}"/>`;
    y += chartH + 46 + 14;
  });

  // --- Qualité de l'air
  if (lastAirPanel) {
    const A = lastAirPanel;
    const airH = 306;
    svg += `${panel(airH)}${title("Qualité de l'air")}`;
    const box = (bx, by, w, label) => {
      svg += `<rect x="${bx}" y="${by}" width="${w}" height="74" rx="12" fill="${palette.surface}" stroke="${palette.border}"/>
        <text x="${bx + 12}" y="${by + 20}" ${f} font-size="10.5" font-weight="600" letter-spacing="0.4" fill="${palette.muted}">${label}</text>`;
    };
    const pill = (bx, by, v, bg, fg) => {
      svg += `<rect x="${bx + 12}" y="${by + 32}" width="54" height="34" rx="10" fill="${bg}"/>
        <text x="${bx + 39}" y="${by + 56}" text-anchor="middle" ${f} font-size="22" font-weight="800" fill="${fg}">${v}</text>`;
    };
    const by1 = y + 40;
    box(X, by1, IN, "AQI MAXIMAL");
    pill(X, by1, A.max.value, A.max.bg, A.max.fg);
    svg += `<text x="${X + 78}" y="${by1 + 49}" ${f} font-size="18" font-weight="700" fill="${palette.text}">${escapeXml(A.max.level)}</text>
      <text x="${X + 78}" y="${by1 + 66}" ${f} font-size="12.5" fill="${palette.muted}">à ${A.max.time} · km ${A.max.km}</text>`;
    const by2 = by1 + 84;
    const hw = (IN - 10) / 2;
    box(X, by2, hw, "AQI MOYEN");
    pill(X, by2, A.mean.value, A.mean.bg, A.mean.fg);
    svg += `<text x="${X + 76}" y="${by2 + 55}" ${f} font-size="15" font-weight="700" fill="${palette.text}">${escapeXml(A.mean.level === "Extrêmement mauvais" ? "Extrême" : A.mean.level)}</text>`;
    box(X + hw + 10, by2, hw, "POLLUANT PRINCIPAL");
    svg += `<text x="${X + hw + 22}" y="${by2 + 52}" ${f} font-size="20" font-weight="700" fill="${palette.text}">${escapeXml(A.main?.symbol ?? "—")}</text>
      <text x="${X + hw + 22}" y="${by2 + 68}" ${f} font-size="11.5" fill="${palette.muted}">${escapeXml(A.main?.name ?? "")}</text>`;
    const barY = by2 + 74 + 48;
    const cw = IN / A.cells.length;
    svg += `<text x="${X}" y="${barY - 24}" ${f} font-size="11.5" fill="${palette.muted}">Évolution de l'AQI pendant la sortie</text>
      <clipPath id="airClipM"><rect x="${X}" y="${barY}" width="${IN}" height="16" rx="8"/></clipPath>
      <g clip-path="url(#airClipM)">${A.cells.map((c, i) => `<rect x="${X + i * cw}" y="${barY}" width="${cw - 1}" height="16" fill="${c || palette.border}"/>`).join("")}</g>
      <text x="${X + (A.maxIdx + 0.5) * cw}" y="${barY - 6}" text-anchor="middle" ${f} font-size="11" font-weight="700" fill="${palette.text}">${A.max.value}</text>
      <text x="${X}" y="${barY + 32}" ${f} font-size="11.5" fill="${palette.muted}">${A.first}</text>
      <text x="${X + IN}" y="${barY + 32}" text-anchor="end" ${f} font-size="11.5" fill="${palette.muted}">${A.last}</text>`;
    y += airH + 14;
  }

  // --- Points de passage : une carte par point
  const withAir = checkpointRows.some((r) => r.air);
  const cardH = withAir ? 246 : 192;
  const cardGap = 10;
  const rows = checkpointRows;
  const tableH = 44 + Math.max(1, rows.length) * (cardH + cardGap);
  svg += `${panel(tableH)}${title("Points de passage")}`;
  if (!rows.length) {
    svg += `<text x="${X}" y="${y + 56}" ${f} font-size="13" fill="${palette.muted}">Aucune prévision calculée.</text>`;
  }
  const cellW = IN / 3;
  rows.forEach((r, i) => {
    const cx = X;
    const cy = y + 40 + i * (cardH + cardGap);
    const v = getRowCells(r); // distance, secteur, heure, altitude, météo, temp, ressenti, vent, rafale, pluie
    const cell = (col, rowIdx, label, value) => {
      const x = cx + 14 + col * ((IN - 28) / 3);
      const top = cy + 116 + rowIdx * 40;
      return `<text x="${x}" y="${top}" ${f} font-size="10" font-weight="600" letter-spacing="0.4" fill="${palette.muted}">${label}</text>
        <text x="${x}" y="${top + 18}" ${f} font-size="14.5" fill="${palette.text}">${escapeXml(value)}</text>`;
    };
    svg += `
      <rect x="${cx}" y="${cy}" width="${IN}" height="${cardH}" rx="12" fill="${palette.surfaceAlt}" stroke="${palette.border}"/>
      <text x="${cx + 14}" y="${cy + 30}" ${f} font-size="19" font-weight="700" fill="${palette.text}">${escapeXml(v[0])}</text>
      <text x="${cx + IN - 14}" y="${cy + 30}" text-anchor="end" ${f} font-size="19" font-weight="700" fill="${palette.text}">${escapeXml(v[2])}</text>
      <text x="${cx + 14}" y="${cy + 52}" ${f} font-size="13" fill="${palette.muted}">${escapeXml(trunc(v[1], 46))}</text>
      <line x1="${cx + 14}" y1="${cy + 64}" x2="${cx + IN - 14}" y2="${cy + 64}" stroke="${palette.border}"/>
      <text x="${cx + 14}" y="${cy + 90}" ${f} font-size="15" font-weight="600" fill="${palette.text}">${escapeXml(v[4])}</text>
      <line x1="${cx + 14}" y1="${cy + 102}" x2="${cx + IN - 14}" y2="${cy + 102}" stroke="${palette.border}"/>
      ${cell(0, 0, "TEMPÉRATURE", v[5])}${cell(1, 0, "RESSENTI", v[6])}${cell(2, 0, "VENT", v[7])}
      ${cell(0, 1, "RAFALE", v[8])}${cell(1, 1, "PLUIE", v[9])}${cell(2, 1, "ALTITUDE", v[3])}`;
    if (withAir) {
      svg += `<text x="${cx + 14}" y="${cy + 200}" ${f} font-size="10" font-weight="600" letter-spacing="0.4" fill="${palette.muted}">AIR (AQI)</text>
        ${airCellSvg(r.air, cx + 14, cy + 222, palette)}`;
    }
  });
  y += tableH + P;

  const totalHeight = y;
  const svgDoc = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${totalHeight}" viewBox="0 0 ${W} ${totalHeight}">
      <rect width="100%" height="100%" fill="${palette.bg}"/>
      ${svg}
    </svg>`;

  // Échelle la plus fine possible sans dépasser les limites d'un canvas mobile
  const scale = Math.min(3, 15000 / totalHeight);
  downloadSvgAsPng(svgDoc, W, totalHeight, scale, palette.bg);
}

async function exportResultsAsImage() {
  if (!routePoints.length) {
    setStatus("Aucune donnée à exporter en image.", true);
    return;
  }

  setStatus("Génération de l'image...");

  // Écran tactile : image étroite et lisible sur un téléphone
  if (isTouchScreen || window.__forceMobileExport) return exportResultsAsImageMobile();

  const palette = getThemePalette();
  const padding = 28;
  const colXOffsets = [16, 96, 290, 358, 424, 596, 684, 756, 842, 920, 1018];
  const colTitles = [
    "Distance",
    "Secteur",
    "Heure",
    "Altitude",
    "Météo",
    "Température",
    "Ressenti",
    "Vent",
    "Rafale",
    "Pluie",
    "Air (AQI)"
  ];
  const tableWidth = 1144;
  const width = tableWidth + padding * 2;
  const panelInnerW = tableWidth - 32;

  // Synthèse : un cadre, grille de 4 colonnes (icône, libellé, valeur)
  const sumCols = 4;
  const sumItems = buildSummaryItems();
  const sumRowH = 64;
  const sumPanelH = Math.ceil(sumItems.length / sumCols) * sumRowH + 24;
  const cardsBlockH = sumPanelH + 16;
  const airPanelH = lastAirPanel ? 214 : 0;
  const mapBoxH = 380;
  const chartHeight = 250;
  const rowHeight = 32;
  const tableRowsCount = Math.max(1, checkpointRows.length);
  const tableBoxH = 56 + tableRowsCount * rowHeight;
  const totalHeight =
    padding * 2 +
    cardsBlockH +
    (mapBoxH + 52) +
    6 * (chartHeight + 52) +
    tableBoxH +
    (airPanelH ? airPanelH + 16 : 0) +
    20;

  const mapCapture = await captureOptimalMapDataUrl(panelInnerW, mapBoxH - 44);
  const exportCharts = renderExportChartImages(panelInnerW, chartHeight - 10);
  const chartImages = [
    ["Température", "tempFeelsChart"],
    ["Vent", "windGustChart"],
    ["Vent relatif", "relWindChart"],
    ["Précipitations et nuages", "precipCloudChart"],
    ["Pente", "slopeChart"],
    ["Profil altimétrique", "elevationChart"]
  ].map(([title, id]) => ({ title, src: exportCharts[id] }));

  let yCursor = padding;
  const svgPanel = (height) =>
    `<rect x="${padding}" y="${yCursor}" width="${tableWidth}" height="${height}" rx="12" fill="${palette.surface}" stroke="${palette.border}"/>`;
  const svgTitle = (title, dy) =>
    `<text x="${padding + 16}" y="${yCursor + dy}" font-family="system-ui, sans-serif" font-size="16" fill="${palette.text}" font-weight="700">${title}</text>`;

  const accent = getComputedStyle(document.body).getPropertyValue("--accent").trim() || "#6d28d9";
  const colW = (tableWidth - 32) / sumCols;
  let cardsSvg = `<rect x="${padding}" y="${yCursor}" width="${tableWidth}" height="${sumPanelH}" rx="12" fill="${palette.surface}" stroke="${palette.border}"/>`;
  sumItems.forEach((item, i) => {
    const [icon, label] = item;
    const col = i % sumCols;
    const row = Math.floor(i / sumCols);
    const x = padding + 16 + col * colW;
    const y = yCursor + 12 + row * sumRowH;
    if (row > 0 && col === 0) {
      cardsSvg += `<line x1="${padding + 16}" y1="${y}" x2="${padding + tableWidth - 16}" y2="${y}" stroke="${palette.border}"/>`;
    }
    const cy = y + sumRowH / 2 - 6;
    const tx = x + 36 + 12;
    cardsSvg += `
      <rect x="${x}" y="${cy - 18}" width="36" height="36" rx="10" fill="${accent}" fill-opacity="0.16"/>
      <path d="${SUMMARY_ICON_PATHS[icon]}" transform="translate(${x + 8} ${cy - 10}) scale(0.8333)" fill="${accent}"/>
      <text x="${tx}" y="${cy - 5}" font-family="system-ui, sans-serif" font-size="11" fill="${palette.muted}" font-weight="600" letter-spacing="0.5">${escapeXml(label)}</text>
      ${summaryValueSvg(item, tx, cy + 17, 19, palette, colW - 48 - 8)}`;
  });

  yCursor += cardsBlockH;
  const mapImgX = padding + 16 + Math.round((panelInnerW - mapCapture.drawW) / 2);
  const mapImgY = yCursor + 32 + Math.round((mapBoxH - 44 - mapCapture.drawH) / 2);
  let sectionsSvg = `
    ${svgPanel(mapBoxH)}
    ${svgTitle("Carte", 24)}
    <image href="${mapCapture.dataUrl}" x="${mapImgX}" y="${mapImgY}" width="${mapCapture.drawW}" height="${mapCapture.drawH}"/>
  `;
  yCursor += mapBoxH + 52;

  chartImages.forEach(({ title, src }) => {
    if (!src) return;
    sectionsSvg += `
      ${svgPanel(chartHeight + 36)}
      ${svgTitle(title, 24)}
      <image href="${src}" x="${padding + 16}" y="${yCursor + 32}" width="${panelInnerW}" height="${chartHeight - 10}"/>
    `;
    yCursor += chartHeight + 52;
  });

  let airSvg = "";
  if (lastAirPanel) {
    const A = lastAirPanel;
    const f = 'font-family="system-ui, sans-serif"';
    const bx = padding + 16;
    const boxW = (tableWidth - 32 - 24) / 3;
    const by = yCursor + 40;
    airSvg += `${svgPanel(airPanelH)}${svgTitle("Qualité de l'air", 24)}`;
    const box = (i, label) => {
      const x = bx + i * (boxW + 12);
      airSvg += `<rect x="${x}" y="${by}" width="${boxW}" height="88" rx="12" fill="${palette.surface}" stroke="${palette.border}"/>
        <text x="${x + 14}" y="${by + 24}" ${f} font-size="11" fill="${palette.muted}" font-weight="600" letter-spacing="0.5">${label}</text>`;
      return x + 14;
    };
    const pill = (x, v, bg, fg, level, sub) => {
      airSvg += `<rect x="${x}" y="${by + 36}" width="58" height="38" rx="10" fill="${bg}"/>
        <text x="${x + 29}" y="${by + 63}" text-anchor="middle" ${f} font-size="24" font-weight="800" fill="${fg}">${v}</text>
        <text x="${x + 72}" y="${by + (sub ? 53 : 62)}" ${f} font-size="19" font-weight="700" fill="${palette.text}">${escapeXml(level)}</text>
        ${sub ? `<text x="${x + 72}" y="${by + 71}" ${f} font-size="13" fill="${palette.muted}">${escapeXml(sub)}</text>` : ""}`;
    };
    pill(box(0, "AQI MAXIMAL"), A.max.value, A.max.bg, A.max.fg, A.max.level, `à ${A.max.time} · km ${A.max.km}`);
    pill(box(1, "AQI MOYEN"), A.mean.value, A.mean.bg, A.mean.fg, A.mean.level, "");
    const mx = box(2, "POLLUANT PRINCIPAL");
    airSvg += `<text x="${mx}" y="${by + 58}" ${f} font-size="22" font-weight="700" fill="${palette.text}">${escapeXml(A.main?.symbol ?? "—")}</text>
      <text x="${mx}" y="${by + 77}" ${f} font-size="13" fill="${palette.muted}">${escapeXml(A.main?.name ?? "")}</text>`;

    const barX = bx;
    const barW = tableWidth - 32;
    const barY = yCursor + 172;
    const cellW = barW / A.cells.length;
    airSvg += `<text x="${barX}" y="${yCursor + 152}" ${f} font-size="12" fill="${palette.muted}">Évolution de l'AQI pendant la sortie</text>
      <clipPath id="airClip"><rect x="${barX}" y="${barY}" width="${barW}" height="16" rx="8"/></clipPath>
      <g clip-path="url(#airClip)">${A.cells
        .map((c, i) => `<rect x="${barX + i * cellW}" y="${barY}" width="${cellW - 1}" height="16" fill="${c || palette.border}"/>`)
        .join("")}</g>
      <text x="${barX + (A.maxIdx + 0.5) * cellW}" y="${barY - 8}" text-anchor="middle" ${f} font-size="12" font-weight="700" fill="${palette.text}">${A.max.value}</text>
      <text x="${barX}" y="${barY + 32}" ${f} font-size="12" fill="${palette.muted}">${A.first}</text>
      <text x="${barX + barW}" y="${barY + 32}" text-anchor="end" ${f} font-size="12" fill="${palette.muted}">${A.last}</text>`;
    yCursor += airPanelH + 16;
  }

  let tableSvg = `
    ${svgPanel(tableBoxH)}
    ${svgTitle("Points de passage", 26)}
  `;

  const headY = yCursor + 48;
  colTitles.forEach((t, idx) => {
    tableSvg += `<text x="${padding + colXOffsets[idx]}" y="${headY}" font-family="system-ui, sans-serif" font-size="12" fill="${palette.muted}" font-weight="700">${escapeXml(t)}</text>`;
  });

  if (checkpointRows.length > 0) {
    checkpointRows.forEach((r, idx) => {
      const ry = headY + 22 + idx * rowHeight;
      const vals = getRowCells(r);
      tableSvg += `<line x1="${padding + 14}" y1="${ry - 14}" x2="${padding + tableWidth - 14}" y2="${ry - 14}" stroke="${palette.border}" stroke-width="1"/>`;
      vals.forEach((v, cIdx) => {
        // Le secteur est tronqué pour ne pas empiéter sur la colonne suivante
        const text = cIdx === 1 && v.length > 30 ? `${v.slice(0, 29)}…` : v;
        tableSvg += `<text x="${padding + colXOffsets[cIdx]}" y="${ry + 4}" font-family="system-ui, sans-serif" font-size="12.5" fill="${palette.text}">${escapeXml(text)}</text>`;
      });
      tableSvg += airCellSvg(r.air, padding + colXOffsets[10], ry, palette);
    });
  } else {
    const ry = headY + 22;
    tableSvg += `<text x="${padding + 16}" y="${ry + 4}" font-family="system-ui, sans-serif" font-size="12.5" fill="${palette.muted}">Aucune prévision calculée.</text>`;
  }

  const svgDoc = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${totalHeight}" viewBox="0 0 ${width} ${totalHeight}">
      <rect width="100%" height="100%" fill="${palette.bg}"/>
      ${cardsSvg}
      ${sectionsSvg}
      ${airSvg}
      ${tableSvg}
    </svg>
  `;

  downloadSvgAsPng(svgDoc, width, totalHeight, 1, palette.bg);
}
