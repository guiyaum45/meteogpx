/* Crédits : bouton « ? » à côté du copyright, qui ouvre une info-bulle lue dans credits.md */

const CREDITS_URL = "./assets/content/credits.md";

// Texte en ligne : **gras** et [libellé](https://lien) → nœuds DOM (jamais d'innerHTML)
function appendInlineMarkdown(parent, text) {
  const pattern = /\*\*(.+?)\*\*|\[(.+?)\]\((https?:\/\/[^\s)]+)\)/g;
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    parent.append(text.slice(last, m.index));
    if (m[1] !== undefined) {
      const strong = document.createElement("strong");
      strong.textContent = m[1];
      parent.append(strong);
    } else {
      const a = document.createElement("a");
      a.href = m[3];
      a.textContent = m[2];
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      parent.append(a);
    }
    last = m.index + m[0].length;
  }
  parent.append(text.slice(last));
}

// « ## Titre » → <h3>, « - élément » → <li>, autre ligne → <p>
function buildCreditsContent(markdown) {
  const nodes = [];
  let list = null;
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("## ")) {
      list = null;
      const h = document.createElement("h3");
      appendInlineMarkdown(h, line.slice(3));
      nodes.push(h);
    } else if (line.startsWith("- ")) {
      if (!list) {
        list = document.createElement("ul");
        nodes.push(list);
      }
      const li = document.createElement("li");
      appendInlineMarkdown(li, line.slice(2));
      list.append(li);
    } else {
      list = null;
      const p = document.createElement("p");
      appendInlineMarkdown(p, line);
      nodes.push(p);
    }
  }
  return nodes;
}

// Ajoute le « ? » à la fin de `line` et l'info-bulle sous forme de frère de la zone de copyright
async function attachCredits(line) {
  const response = await fetch(CREDITS_URL, { cache: "no-cache" });
  if (!response.ok) return; // pas de fichier : pas de bouton

  const box = line.parentElement;
  const bubble = document.createElement("div");
  bubble.className = "info-bubble credits-bubble";
  bubble.id = "creditsInfo";
  bubble.setAttribute("role", "dialog");
  bubble.setAttribute("aria-label", "Crédits");
  bubble.hidden = true;
  bubble.append(...buildCreditsContent(await response.text()));

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "legend-help credits-help";
  btn.textContent = "?";
  btn.setAttribute("aria-label", "Crédits et licences");
  btn.setAttribute("aria-haspopup", "dialog");
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-controls", "creditsInfo");
  line.append(" ", btn);
  box.append(bubble);

  const setOpen = (open) => {
    bubble.hidden = !open;
    btn.setAttribute("aria-expanded", String(open));
  };
  btn.addEventListener("click", () => setOpen(bubble.hidden));
  document.addEventListener("click", (e) => {
    if (!bubble.hidden && !bubble.contains(e.target) && !btn.contains(e.target)) setOpen(false);
  });
  // Échap ferme d'abord l'info-bulle (sans fermer l'écran Réglages qui est derrière)
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && !bubble.hidden) {
        setOpen(false);
        e.stopImmediatePropagation();
      }
    },
    true
  );
}
