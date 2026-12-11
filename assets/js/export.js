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

async function exportResultsAsImage() {
  if (!routePoints.length) {
    setStatus("Aucune donnée à exporter en image.", true);
    return;
  }

  setStatus("Génération de l'image...");

  const palette = getThemePalette();
  const padding = 28;
  const colXOffsets = [16, 100, 355, 425, 495, 670, 750, 830, 930, 1005];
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
    "Pluie"
  ];
  const tableWidth = 1144;
  const width = tableWidth + padding * 2;
  const panelInnerW = tableWidth - 32;

  const cardsPerRow = 4;
  const cardRowsCount = Math.ceil(8 / cardsPerRow); // 8 cartes : 2 rangées
  const cardsBlockH = cardRowsCount * 94 + 10;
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
  const cards = [
    ["DISTANCE TOTALE", "sumDistance"],
    ["DÉNIVELÉ POSITIF (D+)", "sumElevation"],
    metricModeEl.value === "pace" ? ["ALLURE (min/km)"] : ["VITESSE MOYENNE (km/h)"],
    ["DURÉE ESTIMÉE", "sumDuration"],
    ["VENT MAXIMAL", "sumMaxWind"],
    ["INDICE UV", "sumUv"],
    ["RISQUE D'ORAGE", "sumStorm"],
    ["VISIBILITÉ", "sumVisibility"]
  ].map(([label, id]) => ({
    label,
    val: id ? document.getElementById(id).textContent : metricValueEl.value.trim() || "—"
  }));

  const svgPanel = (height) =>
    `<rect x="${padding}" y="${yCursor}" width="${tableWidth}" height="${height}" rx="12" fill="${palette.surface}" stroke="${palette.border}"/>`;
  const svgTitle = (title, dy) =>
    `<text x="${padding + 16}" y="${yCursor + dy}" font-family="system-ui, sans-serif" font-size="16" fill="${palette.text}" font-weight="700">${title}</text>`;

  const cardW = (tableWidth - 12 * (cardsPerRow - 1)) / cardsPerRow;
  let cardsSvg = "";
  cards.forEach((c, i) => {
    const cx = padding + (i % cardsPerRow) * (cardW + 12);
    const cy = yCursor + Math.floor(i / cardsPerRow) * 94;
    cardsSvg += `
      <rect x="${cx}" y="${cy}" width="${cardW}" height="82" rx="10" fill="${palette.surface}" stroke="${palette.border}"/>
      <text x="${cx + 14}" y="${cy + 26}" font-family="system-ui, sans-serif" font-size="12" fill="${palette.muted}" font-weight="600">${escapeXml(c.label)}</text>
      <text x="${cx + 14}" y="${cy + 58}" font-family="system-ui, sans-serif" font-size="22" fill="${palette.text}" font-weight="700">${escapeXml(c.val)}</text>
    `;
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
        tableSvg += `<text x="${padding + colXOffsets[cIdx]}" y="${ry + 4}" font-family="system-ui, sans-serif" font-size="12.5" fill="${palette.text}">${escapeXml(v)}</text>`;
      });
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
      ${tableSvg}
    </svg>
  `;

  const svgBlob = new Blob([svgDoc], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(svgBlob);
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = totalHeight;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, width, totalHeight);
    ctx.drawImage(img, 0, 0);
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
