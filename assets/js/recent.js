/* Écran « Récents » : historique des prévisions calculées (IndexedDB, purge automatique) */

const RECENT_DB = "meteo-gpx";
const RECENT_STORE = "recents";
const recentScreenEl = document.getElementById("recentScreen");
const recentListEl = document.getElementById("recentList");
const TRASH_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>';

let recentDbPromise = null;

function recentDb() {
  recentDbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(RECENT_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(RECENT_STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return recentDbPromise;
}

async function recentTx(mode, work) {
  const db = await recentDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(RECENT_STORE, mode);
    const result = work(tx.objectStore(RECENT_STORE));
    tx.oncomplete = () => resolve(result.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

const recentGetAll = () => recentTx("readonly", (st) => st.getAll());
const recentPut = (entry) => recentTx("readwrite", (st) => st.put(entry));
const recentDelete = (id) => recentTx("readwrite", (st) => st.delete(id));

// Empreinte du contenu : deux fichiers de même nom mais différents restent distincts
async function recentHash(text) {
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
    return `${text.length}-${h}`;
  }
}

function localDateKey(date) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

// Date de départ + 1 jour (heures ignorées) atteinte : l'entrée est supprimée à minuit
async function purgeRecents(entries) {
  const today = localDateKey(new Date());
  const kept = [];
  for (const entry of entries) {
    if (entry.start.slice(0, 10) < today) await recentDelete(entry.id);
    else kept.push(entry);
  }
  return kept;
}

// Appelée après chaque « Actualiser les prévisions » réussi
async function saveRecent(totalDist) {
  if (!gpxText || !startDateEl.value) return;
  try {
    const entry = {
      id: `${await recentHash(gpxText)}|${startDateEl.value}`,
      name: gpxFileName,
      text: gpxText,
      dist: totalDist,
      dplus: routePoints._dPlus || 0,
      mode: metricModeEl.value,
      metric: metricValueEl.value,
      start: startDateEl.value,
      savedAt: Date.now()
    };
    await recentPut(entry);
    navigator.storage?.persist?.();

    // Au-delà du maximum, on retire les entrées enregistrées le moins récemment
    const all = (await purgeRecents(await recentGetAll())).sort((a, b) => b.savedAt - a.savedAt);
    for (const old of all.slice(appConfig.recentMaxEntries)) await recentDelete(old.id);
  } catch (err) {
    console.warn("Récents : enregistrement impossible", err);
  }
}

const frNumber = (n, digits) => n.toLocaleString("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

function formatRecentStart(start) {
  const d = new Date(start);
  const day = d.toLocaleDateString("fr-FR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });
  return `${day} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

function buildRecentItem(entry) {
  const li = document.createElement("li");
  li.className = "recent-item";

  const info = document.createElement("button");
  info.type = "button";
  info.className = "recent-info";
  [
    ["recent-name", entry.name || "Sans nom"],
    ["recent-meta", `${frNumber(entry.dist, 1)} km / D+ ${frNumber(Math.round(entry.dplus), 0)} m`],
    ["recent-meta", `Départ : ${formatRecentStart(entry.start)}`]
  ].forEach(([cls, text]) => {
    const div = document.createElement("div");
    div.className = cls;
    div.textContent = text;
    info.appendChild(div);
  });
  info.addEventListener("click", () => loadRecent(entry));

  const del = document.createElement("button");
  del.type = "button";
  del.className = "recent-del";
  del.setAttribute("aria-label", `Supprimer ${entry.name}`);
  del.innerHTML = TRASH_SVG;
  del.addEventListener("click", async () => {
    await recentDelete(entry.id).catch(() => {});
    li.remove();
    if (!recentListEl.children.length) renderRecentEmpty();
  });

  li.append(info, del);
  return li;
}

function renderRecentEmpty(message = "Aucun fichier récent. Les prévisions que vous actualisez apparaîtront ici.") {
  const li = document.createElement("li");
  li.className = "recent-empty";
  li.textContent = message;
  recentListEl.replaceChildren(li);
}

async function openRecent() {
  recentScreenEl.hidden = false;
  document.body.classList.add("settings-open");
  try {
    const entries = (await purgeRecents(await recentGetAll())).sort((a, b) => a.start.localeCompare(b.start));
    if (entries.length) recentListEl.replaceChildren(...entries.map(buildRecentItem));
    else renderRecentEmpty();
  } catch {
    renderRecentEmpty("Historique indisponible sur ce navigateur.");
  }
}

function closeRecent() {
  recentScreenEl.hidden = true;
  document.body.classList.remove("settings-open");
}

// Charge fichier, départ et vitesse / allure, sans recalculer les prévisions
function loadRecent(entry) {
  try {
    const { pts, dPlus } = parseGpxText(entry.text);
    pts._dPlus = dPlus;
    routePoints = pts;
    gpxFileName = entry.name;
    gpxText = entry.text;
    gpxFileEl.value = "";
    document.getElementById("gpxFileName").value = gpxFileName;

    if (metricModeEl.value !== entry.mode) {
      metricModeEl.value = entry.mode;
      metricModeEl.dispatchEvent(new Event("change"));
    }
    metricValueEl.value = entry.metric;
    startDatePicker.setDate(entry.start, false);
    startDateEl.value = entry.start;

    closeRecent();
    renderRouteOnly();
    setStatus(`Fichier « ${gpxFileName} » chargé. Cliquez sur « Actualiser les prévisions ».`);
  } catch (err) {
    closeRecent();
    setStatus(err.message || "Impossible de lire le fichier GPX.", true);
  }
}

document.getElementById("gpxRecentBtn").addEventListener("click", openRecent);
document.getElementById("recentCloseBtn").addEventListener("click", closeRecent);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !recentScreenEl.hidden) closeRecent();
});
