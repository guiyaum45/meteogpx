/* Fonctions utilitaires génériques (temps, nombres, XML, séries) */

function isAndroidDevice() {
  return /Android/i.test(navigator.userAgent || "");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runWithConcurrency(items, limit, gapMs, workerFn) {
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runner() {
    while (true) {
      const idx = nextIndex++;
      if (idx >= items.length) break;
      if (idx > 0 && gapMs > 0) {
        await sleep(gapMs);
      }
      results[idx] = await workerFn(items[idx], idx);
    }
  }

  const workersCount = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: workersCount }, () => runner()));
  return results;
}

function parsePositiveNumber(raw) {
  if (!raw) return null;
  const n = parseFloat(raw.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function formatDuration(hours) {
  const totalMinutes = Math.round(hours * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${h}h ${String(m).padStart(2, "0")}min`;
}

function formatTimeHM(dateObj) {
  return dateObj.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}

// Plus grande (Math.max) ou plus petite (Math.min) valeur d'une série, null si aucune
function extremum(rows, key, fn) {
  const values = rows.map((r) => r[key]).filter(Number.isFinite);
  return values.length ? fn(...values) : null;
}

// Valeur horaire facultative, avec repli si elle est absente
function hourlyOr(series, index, fallback) {
  return Array.isArray(series) && series[index] != null ? series[index] : fallback;
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
