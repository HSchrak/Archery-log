// Screen code. Every tap changes the data, then render() redraws the page.
let current = Scoring.loadCurrent(); // the round in progress - survives closing the app
let history = Scoring.loadHistory(); // saved rounds, newest first
const APP_VERSION = "v4";            // shown in Settings, so you can tell which version is on your phone
let tab = "log";                     // which screen is showing: log, progress, history or settings
let lastTab = "log";                 // where the cog takes you back to
let chartGroup = null;               // which distance + face the Progress tab is showing
let setupOpen = current.arrows.length === 0; // is the "round setup" panel expanded?
let helpOpen = !Scoring.helpSeen() && history.length === 0 && current.arrows.length === 0; // the "How this works" box

const app = document.getElementById("app");

// ---------- Small helpers ----------
// esc() makes text safe to put inside HTML (needed because you can type a custom distance).
const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const option = (value, label, selected) =>
  `<option value="${esc(value)}"${selected ? " selected" : ""}>${esc(label)}</option>`;
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const shortDate = (iso) => new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });

// ---------- Charts (drawn as SVG pictures) ----------
// A line chart: one dot per value, joined by a line.
function lineChart(values, xlabels, fmt, cap, description) {
  const W = 340, H = 180, L = 46, R = 14, T = 20, B = 26;
  const iw = W - L - R, ih = H - T - B;
  let lo = Math.min(...values), hi = Math.max(...values);
  const span = hi - lo || 1;
  lo = Math.max(0, lo - span * 0.25);          // a little breathing room, never below 0
  hi = hi + span * 0.25;
  if (cap != null) hi = Math.min(hi, cap);     // never draw above the best possible score
  if (hi - lo < 1e-9) { lo = Math.max(0, lo - 1); hi = hi + 1; }
  const n = values.length;
  const x = (i) => L + (n === 1 ? iw / 2 : (i * iw) / (n - 1));
  const y = (v) => T + ih - ((v - lo) / (hi - lo)) * ih;

  const grid = [lo, (lo + hi) / 2, hi].map((t) =>
    `<line x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="grid"/>` +
    `<text x="${L - 6}" y="${(y(t) + 4).toFixed(1)}" class="axis" text-anchor="end">${fmt(t)}</text>`).join("");
  const line = n > 1
    ? `<polyline class="line" points="${values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>` : "";
  const dots = values.map((v, i) =>
    `<circle class="dot" cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.5"><title>${esc(xlabels[i])}: ${fmt(v)}</title></circle>`).join("");
  const vals = n <= 10 ? values.map((v, i) =>
    `<text class="val" x="${x(i).toFixed(1)}" y="${(y(v) - 8).toFixed(1)}" text-anchor="middle">${fmt(v)}</text>`).join("") : "";
  const step = Math.ceil(n / 6);
  const xl = xlabels.map((t, i) => (i === n - 1 || (i % step === 0 && n - 1 - i >= Math.ceil(step / 2)))
    ? `<text class="axis" x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(t)}</text>` : "").join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(description)}">${grid}${line}${dots}${vals}${xl}</svg>`;
}

// ---------- The three tabs ----------
// The distance dropdown. Distances that are standard for the chosen target go in a starred group at the top.
function distanceOptions(face) {
  const std = face.standard;
  const known = Scoring.DISTANCES.flatMap((g) => g.items);
  const starred = `<optgroup label="★ Standard for this target">${std.map((d) => option(d, "★ " + d, d === current.distance)).join("")}</optgroup>`;
  const others = Scoring.DISTANCES
    .map((g) => ({ group: g.group, items: g.items.filter((d) => !std.includes(d)) }))
    .filter((g) => g.items.length)
    .map((g) => `<optgroup label="${g.group}">${g.items.map((d) => option(d, d, d === current.distance)).join("")}</optgroup>`).join("");
  const own = (!known.includes(current.distance) && !std.includes(current.distance)) // a distance you typed in yourself
    ? `<optgroup label="Your own">${option(current.distance, current.distance, true)}</optgroup>` : "";
  return own + starred + others + `<optgroup label="More">${option("__other", "Other…", false)}</optgroup>`;
}

function logTab() {
  const face = Scoring.face(current.face);
  const per = current.arrowsPerEnd;
  const full = per * current.ends;
  const arrows = current.arrows;
  const done = arrows.length >= full;
  const score = (list) => Scoring.total(list, face.id);
  const bowName = Scoring.BOW_NAMES[current.bow];

  // One button per scoring value on this face. Disabled once the round is full.
  const keypad = face.scale.map(([label]) =>
    `<button class="key" data-action="add" data-value="${label}" ${done ? "disabled" : ""}>${label}</button>`).join("");
  const legend = ("X" in face.pts ? `X = the tiny centre ring (counts ${face.pts.X}, and is also tallied separately) · ` : "") + "M = miss (0 points)";

  // One row per end: arrows, end total, running total.
  let running = 0;
  const endRows = Scoring.endsOf(arrows, per).map((end, i) => {
    const sub = score(end);
    running += sub;
    return `<tr><td>End ${i + 1}</td><td class="arrows">${end.join("  ")}</td><td>${sub}</td><td>${running}</td></tr>`;
  }).join("");

  // A short how-to. It hides when you tap "Got it", start shooting, or save a round.
  const firstRun = helpOpen
    ? `<div class="help"><strong>How this works</strong><br>
         1. Pick your bow, target and distance below.<br>
         2. Tap each arrow's score as you shoot.<br>
         3. When the round is full, tap Save round.<br>
         <button class="gotit" data-action="hidehelp">Got it</button></div>` : "";

  return `
    ${firstRun}
    <details id="setup" ${setupOpen ? "open" : ""}>
      <summary>${bowName} · ${esc(current.distance)} · ${face.short} · ${per} × ${current.ends}</summary>
      <div class="setup">
        <label class="wide">Bow type
          <select data-field="bow">${Object.keys(Scoring.BOW_NAMES).map((b) => option(b, Scoring.BOW_NAMES[b], b === current.bow)).join("")}</select>
          <span class="hint">Only targets used by this bow type are listed.</span></label>
        <label class="wide">Target face
          <select data-field="face">${Scoring.facesFor(current.bow).map((f) => option(f.id, f.name, f.id === face.id)).join("")}</select>
          <span class="hint">${esc(face.blurb)}</span></label>
        <label class="wide">Distance
          <select data-field="distance">${distanceOptions(face)}</select>
          <span class="hint">${face.standard.includes(current.distance)
            ? "★ A standard distance for this target."
            : "Not the usual distance for this target, which is fine for practice."}</span></label>
        <label>Arrows per end
          <select data-field="arrowsPerEnd">${range(1, 6).map((n) => option(n, n, n === per)).join("")}</select></label>
        <label>Ends
          <select data-field="ends">${range(1, 24).map((n) => option(n, n, n === current.ends)).join("")}</select></label>
        <div class="hint wide">An "end" is one set of arrows you shoot before walking up to score them.
          ${per} arrows × ${current.ends} ends = ${full} arrows.</div>
      </div>
    </details>
    <div class="score">${score(arrows)}<span class="x">${arrows.filter((a) => a === "X").length}X</span></div>
    <div class="muted">Arrow ${arrows.length} of ${full} · best possible ${full * Scoring.maxPoints(face.id)}</div>
    <div class="keypad">${keypad}</div>
    <div class="hint">${legend}</div>
    <div class="row">
      <button data-action="undo" ${arrows.length ? "" : "disabled"}>Undo</button>
      <button data-action="clear" ${arrows.length ? "" : "disabled"}>Clear round</button>
    </div>
    ${done ? `<button class="save" data-action="save">Save round</button>` : ""}
    <table>${endRows}</table>`;
}

function progressTab() {
  const groups = Scoring.groups(history);
  if (!groups.length) return `<p class="muted">Save a round and your progress charts will show up here.</p>`;
  if (!groups.some((g) => g.key === chartGroup)) chartGroup = groups[0].key; // default: most recent

  const rounds = Scoring.roundsInGroup(history, chartGroup); // oldest first
  const faceId = rounds[0].face;
  const maxPerArrow = Scoring.maxPoints(faceId);
  const s = Scoring.summary(rounds);

  // Chart 1: score for each round. If rounds had different arrow counts, compare per-arrow averages instead.
  const sameLength = rounds.every((r) => r.arrows.length === rounds[0].arrows.length);
  const recent = rounds.slice(-30);
  const values = recent.map((r) => sameLength ? Scoring.total(r.arrows, r.face) : Scoring.total(r.arrows, r.face) / r.arrows.length);
  const fmt1 = sameLength ? (v) => String(Math.round(v)) : (v) => v.toFixed(2);
  const chart1 = lineChart(values, recent.map((r) => shortDate(r.shotAt)), fmt1,
    sameLength ? rounds[0].arrows.length * maxPerArrow : maxPerArrow,
    "Score of each round over time");

  // Chart 2: average points per arrow for each end - shows whether you fade (or warm up).
  const ends = Scoring.perEndAverages(rounds);
  const chart2 = lineChart(ends.map((e) => e.avg), ends.map((e) => String(e.end)), (v) => v.toFixed(1),
    maxPerArrow, "Average points per arrow for each end of the round");
  let endNote = "";
  if (ends.length >= 3) {
    const best = ends.reduce((a, b) => (b.avg > a.avg ? b : a));
    const worst = ends.reduce((a, b) => (b.avg < a.avg ? b : a));
    endNote = `Strongest end: ${best.end} (${best.avg.toFixed(1)}) · Weakest end: ${worst.end} (${worst.avg.toFixed(1)})`;
  }

  // Chart 3: how many of each arrow value.
  const bars = Scoring.breakdown(rounds, faceId).map((b) =>
    `<div class="bar"><span class="name">${b.label}</span>
       <span class="track"><span class="fill" style="width:${b.pct.toFixed(1)}%"></span></span>
       <span class="num">${b.count} · ${Math.round(b.pct)}%</span></div>`).join("");

  return `
    <label>Showing
      <select id="chart-group">${groups.map((g) => option(g.key, `${g.label} (${g.count})`, g.key === chartGroup)).join("")}</select></label>
    <div class="stats">
      <div class="stat"><b>${s.count}</b>rounds</div>
      <div class="stat"><b>${Math.round(s.best)}</b>best</div>
      <div class="stat"><b>${Math.round(s.average)}</b>average</div>
      <div class="stat"><b>${Math.round(s.last5)}</b>last 5</div>
    </div>
    <div class="card"><h3>${sameLength ? "Score per round" : "Average per arrow, per round"}</h3>${chart1}</div>
    <div class="card"><h3>Average per arrow, by end</h3>${chart2}
      <div class="muted">${endNote}${rounds.length < 3 ? " More rounds will make this more reliable." : ""}</div></div>
    <div class="card"><h3>Arrow values</h3>${bars}</div>`;
}

function historyTab() {
  const rounds = history.map((r, i) => {
    const f = Scoring.face(r.face);
    const t = Scoring.total(r.arrows, r.face);
    const when = new Date(r.shotAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    return `<li>
      <div><strong>${t}</strong>/${r.arrows.length * Scoring.maxPoints(r.face)} &middot; ${r.arrows.filter((a) => a === "X").length}X
        &middot; ${(t / r.arrows.length).toFixed(2)}/arrow</div>
      <div class="muted">${when} &middot; ${Scoring.BOW_NAMES[r.bow]} &middot; ${esc(r.distance)} &middot; ${f.short}
        <button class="link" data-action="delete" data-index="${i}">delete</button></div>
    </li>`;
  }).join("");
  return `
    <ul class="history">${rounds || `<li class="muted">No saved rounds yet.</li>`}</ul>
    <div class="hint">Backup and restore are in Settings (the cog at the top right).</div>`;
}

function settingsTab() {
  return `
    <h2 class="first">Settings</h2>
    <div class="card"><h3>My setup</h3>
      <label>My bow
        <select data-field="bow">${Object.keys(Scoring.BOW_NAMES).map((b) => option(b, Scoring.BOW_NAMES[b], b === current.bow)).join("")}</select>
        <span class="hint">Only targets used by this bow are listed. You can also change it on the Log tab.</span></label>
      <label style="margin-top:12px">Distance units
        <select data-field="unit">${option("yd", "Yards", current.unit === "yd")}${option("m", "Metres", current.unit === "m")}</select>
        <span class="hint">Picks the standard distance (like 20 yd or 18 m) when you choose a target.</span></label>
    </div>
    <div class="card"><h3>Help</h3>
      <button data-action="showhelp">Show "How this works"</button></div>
    <div class="card"><h3>Backup</h3>
      <div class="hint" style="margin:0 0 10px">Your scores are stored on this phone only. Save a backup file now and then, and use Restore to put it back (for example on a new phone).</div>
      <div class="row" style="margin-bottom:0">
        <button data-action="export" ${history.length ? "" : "disabled"}>Export backup</button>
        <label class="filebtn">Restore backup<input type="file" accept=".json,application/json" hidden></label>
      </div></div>
    <div class="card"><h3>About</h3>
      <div>Archery Log ${APP_VERSION}</div>
      <div class="hint">If the app looks out of date after an update, close it completely and open it again while you have a signal.</div></div>`;
}

const COG = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;

function render() {
  const tabs = [["log", "Log"], ["progress", "Progress"], ["history", "History"]];
  const body = { log: logTab, progress: progressTab, history: historyTab, settings: settingsTab }[tab]();
  app.innerHTML = `
    <div class="topbar">
      <div class="seg tabs">${tabs.map(([id, name]) =>
        `<button data-action="tab" data-value="${id}" class="${id === tab ? "on" : ""}">${name}</button>`).join("")}</div>
      <button class="cog ${tab === "settings" ? "on" : ""}" data-action="settings" aria-label="Settings">${COG}</button>
    </div>
    ${body}`;
}

// ---------- Reacting to taps ----------
// Before reacting to any tap, note whether the setup panel is really open right now.
function syncSetup() {
  const panel = document.getElementById("setup");
  if (panel) setupOpen = panel.open;
}

// One click listener for the whole page; data-action says which button was tapped.
app.addEventListener("click", (event) => {
  syncSetup();
  const btn = event.target.closest("button");
  if (!btn || btn.disabled) return;
  const { action, value, index } = btn.dataset;
  const full = current.arrowsPerEnd * current.ends;

  if (action === "tab") { tab = value; lastTab = value; }
  else if (action === "settings") tab = tab === "settings" ? lastTab : "settings";
  else if (action === "hidehelp") { helpOpen = false; Scoring.markHelpSeen(); }
  else if (action === "showhelp") { helpOpen = true; tab = "log"; lastTab = "log"; }
  else if (action === "add" && current.arrows.length < full) {
    current.arrows.push(value);
    if (current.arrows.length === 1) { setupOpen = false; helpOpen = false; } // tuck the setup and help away once you start shooting
  } else if (action === "undo") current.arrows.pop();
  else if (action === "clear") {
    if (confirm("Clear this round?")) { current.arrows = []; setupOpen = true; }
  } else if (action === "save") {
    history = Scoring.saveRound(current);
    current.arrows = [];
    setupOpen = true;
    helpOpen = false;
  } else if (action === "delete") {
    if (confirm("Delete this round?")) history = Scoring.deleteRound(Number(index));
  } else if (action === "export") {
    // Download the history as a file so a backup exists outside the browser.
    const blob = new Blob([JSON.stringify(history, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "archery-backup.json";
    link.click();
  }
  Scoring.saveCurrent(current);
  render();
});

// Dropdown menus and the backup file picker fire "change" instead of "click".
app.addEventListener("change", (event) => {
  syncSetup();
  const el = event.target;
  if (el.type === "file") return importBackup(el.files[0]);
  if (el.id === "chart-group") { chartGroup = el.value; return render(); }
  if (el.dataset.field) {
    changeSetting(el.dataset.field, el.value);
    Scoring.saveCurrent(current);
    render(); // also resets the dropdown if the change was cancelled
  }
});

// Remember whether the setup panel is open (the "toggle" event doesn't bubble, so listen while it travels down).
app.addEventListener("toggle", (event) => {
  if (event.target.id === "setup") setupOpen = event.target.open;
}, true);

// Switch to a target: load its usual arrows and ends, pick a standard distance, and clear the round.
function applyFace(f) {
  Object.assign(current, { face: f.id, arrowsPerEnd: f.arrows, ends: f.ends, arrows: [],
                           distance: Scoring.standardFor(f, current.distance, current.unit) });
}

function changeSetting(field, value) {
  const hasArrows = current.arrows.length > 0;
  if (field === "bow") {
    if (value === current.bow) return;
    if (Scoring.face(current.face).bows.includes(value)) {
      current.bow = value;                     // the current target works for this bow too
    } else {
      if (hasArrows && !confirm("That bow doesn't use this target, so the round in progress will be cleared. Continue?")) return;
      current.bow = value;
      applyFace(Scoring.facesFor(value)[0]);   // jump to the first target for the new bow
    }
  } else if (field === "distance") {
    if (value === "__other") {
      const typed = (prompt("Distance (for example 45 m or 35 yd):") || "").trim().slice(0, 20);
      if (typed) current.distance = typed;
    } else current.distance = value;
    current.unit = current.distance.endsWith("yd") ? "yd" : "m"; // remember yards or metres for next time
  } else if (field === "face") {
    if (hasArrows && !confirm("Changing the target face clears the round in progress. Continue?")) return;
    applyFace(Scoring.face(value));
  } else if (field === "unit") {
    current.unit = value;
    const f = Scoring.face(current.face);
    if (f.standard.includes(current.distance)) { // only move a standard distance; leave one you typed in alone
      current.distance = f.standard.find((d) => d.endsWith(value)) || current.distance;
    }
  } else if (field === "arrowsPerEnd") {
    if (hasArrows && !confirm("Changing arrows per end clears the round in progress. Continue?")) return;
    Object.assign(current, { arrowsPerEnd: Number(value), arrows: [] });
  } else if (field === "ends") {
    if (Number(value) * current.arrowsPerEnd < current.arrows.length) {
      alert("You've already scored more arrows than that. Undo some first.");
      return;
    }
    current.ends = Number(value);
  }
}

function importBackup(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const list = JSON.parse(reader.result);
      if (!Scoring.isValidBackup(list)) throw new Error("bad file");
      if (confirm(`Replace the ${history.length} rounds on this phone with the ${list.length} in this file?`)) {
        history = Scoring.replaceHistory(list);
        render();
      }
    } catch (e) {
      alert("That file doesn't look like an Archery Log backup.");
    }
  };
  reader.readAsText(file);
}

render();

// Register the service worker: this is what makes the app work offline.
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
