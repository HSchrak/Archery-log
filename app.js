// Screen code. Every tap changes the data, then render() redraws the page.
let current = Scoring.loadCurrent(); // the round in progress - survives closing the app
let history = Scoring.loadHistory(); // saved rounds, newest first
const APP_VERSION = "v6.6";            // shown in Settings, so you can tell which version is on your phone
let tab = "log";                     // which screen is showing: log, progress, history or settings
let lastTab = "log";                 // where the cog takes you back to
let chartGroup = null;               // which distance + face the Progress tab is showing
let chartPeriod = "all";             // time period filter on the Progress tab
let setupOpen = current.arrows.length === 0; // is the "round setup" panel expanded?
let menuOpen = false;                // the three-dot menu on the History tab
let selectMode = false;              // History: picking rounds to delete
let selected = new Set();            // which rounds (by position in History) are ticked
let editIndex = null;                // which arrow of the round in progress is being corrected (null = none)
let pendingScroll = null;            // after a redraw, scroll this into view (so a tapped arrow and the keypad stay together)
let helpOpen = !Scoring.helpSeen() && history.length === 0 && current.arrows.length === 0; // the "How this works" box

const app = document.getElementById("app");

// ---------- Small helpers ----------
// esc() makes text safe to put inside HTML (needed because you can type a custom distance).
const esc = (s) => String(s).replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const option = (value, label, selected) =>
  `<option value="${esc(value)}"${selected ? " selected" : ""}>${esc(label)}</option>`;
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
// "Oct 20", or "Oct 20 ’25" when the charts cover more than one year.
const shortDate = (iso, withYear) => new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" })
  + (withYear ? " ’" + String(new Date(iso).getFullYear()).slice(2) : "");
// Month labels from a key like "2026-12": "Dec" / "Dec ’26" for charts, "Dec 2026" for the table.
const monthLabel = (key, withYear) => {
  const [y, m] = key.split("-").map(Number);
  const name = new Date(y, m - 1, 1).toLocaleDateString([], { month: "short" });
  return withYear ? name + " ’" + String(y).slice(2) : name;
};
const monthLong = (key) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString([], { month: "long", year: "numeric" });
};

// ---------- Charts (drawn as SVG pictures) ----------
// A line chart: one dot per value, joined by a line.
function lineChart(values, xlabels, fmt, cap, description, maxLabels = 6) { // maxLabels = how many date labels fit along the bottom
  const W = 340, H = 180, L = 46, R = 14, T = 20, B = 26;
  const iw = W - L - R, ih = H - T - B;
  let lo = Math.min(...values), hi = Math.max(...values);
  const span = hi - lo || 1;
  lo = Math.max(0, lo - span * 0.25);          // a little breathing room, never below 0
  hi = hi + span * 0.25;
  if (cap != null) hi = Math.min(hi, cap);     // never draw above the best possible score
  if (hi - lo < 1e-9) { lo = Math.max(0, lo - 1); hi = hi + 1; }
  const n = values.length;
  const x = (i) => L + (n === 1 ? iw / 2 : 14 + (i * (iw - 28)) / (n - 1)); // first and last points sit slightly inside the axis
  const y = (v) => T + ih - ((v - lo) / (hi - lo)) * ih;

  // Pick round-number gridlines (for example 150, 200, 250, 300) instead of odd in-between values.
  const rough = (hi - lo) / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const tickStep = [1, 2, 5, 10].map((m) => m * mag).find((t) => t >= rough);
  const ticks = [];
  for (let t = Math.ceil(lo / tickStep - 1e-9) * tickStep; t <= hi + 1e-9; t += tickStep) ticks.push(t);
  if (ticks.length < 2) ticks.push(lo, hi);
  const grid = ticks.map((t) =>
    `<line x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="grid"/>` +
    `<text x="${L - 6}" y="${(y(t) + 4).toFixed(1)}" class="axis" text-anchor="end">${fmt(t)}</text>`).join("");
  const line = n > 1
    ? `<polyline class="line" points="${values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>` : "";
  const dots = values.map((v, i) =>
    `<circle class="dot" cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.5"><title>${esc(xlabels[i])}: ${fmt(v)}</title></circle>`).join("");
  const vals = n <= 10 ? values.map((v, i) =>
    `<text class="val" x="${x(i).toFixed(1)}" y="${(y(v) - 8).toFixed(1)}" text-anchor="middle">${fmt(v)}</text>`).join("") : "";
  const step = Math.ceil(n / maxLabels);
  const xl = xlabels.map((t, i) => (i === n - 1 || (i % step === 0 && n - 1 - i >= step))
    ? `<text class="axis" x="${x(i).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(t)}</text>` : "").join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(description)}">${grid}${line}${dots}${vals}${xl}</svg>`;
}

// ---------- The three tabs ----------
// The distance dropdown: indoor, outdoor metres, outdoor yards, plus "Other…" for anything else.
function distanceOptions() {
  const known = Scoring.DISTANCES.flatMap((g) => g.items);
  const groups = Scoring.DISTANCES.map((g) =>
    `<optgroup label="${g.group}">${g.items.map((d) => option(d, d, d === current.distance)).join("")}</optgroup>`).join("");
  const own = known.includes(current.distance) // a distance you typed in yourself
    ? "" : `<optgroup label="Your own">${option(current.distance, current.distance, true)}</optgroup>`;
  return own + groups + `<optgroup label="More">${option("__other", "Other…", false)}</optgroup>`;
}

function logTab() {
  const face = Scoring.face(current.face);
  const per = current.arrowsPerEnd;
  const full = per * current.ends;
  const arrows = current.arrows;
  if (editIndex !== null && editIndex >= arrows.length) editIndex = null; // the arrow it pointed at is gone
  const done = arrows.length >= full;
  const xv = current.xValue; // 10, or 11 if X counts as 11
  const score = (list) => Scoring.total(list, face.id, xv);
  const guide = (text) => (current.guide ? `<span class="hint">${text}</span>` : ""); // explanations show only in beginner guide mode
  const bowName = Scoring.BOW_NAMES[current.bow];

  // One button per scoring value on this face. Disabled once the round is full.
  const keypad = face.scale.map(([label]) =>
    `<button class="key" data-action="add" data-value="${label}" ${done && editIndex === null ? "disabled" : ""}>${label}</button>`).join("");
  const legend = ("X" in face.pts ? `X = the tiny centre ring (counts ${Scoring.valueOf(face.id, "X", xv)}, and is also tallied separately) · ` : "") + "M = miss (0 points)";

  // One row per end: arrows, end total, running total.
  let running = 0;
  const endRows = Scoring.endsOf(arrows, per).map((end, i) => {
    const sub = score(end);
    running += sub;
    const chips = end.map((a, j) => {
      const n = i * per + j;
      return `<button class="arrowbtn${n === editIndex ? " sel" : ""}" data-action="edit" data-index="${n}"
        aria-label="End ${i + 1}, arrow ${j + 1}: ${a}. Tap to change it">${a}</button>`;
    }).join("");
    return `<tr><td>End ${i + 1}</td><td><div class="chips">${chips}</div></td><td>${sub}</td><td>${running}</td></tr>`;
  }).join("");
  const editBar = editIndex === null ? "" : `<div class="editbar">
      <span>Fixing <strong>End ${Math.floor(editIndex / per) + 1}, arrow ${(editIndex % per) + 1}</strong> (now ${arrows[editIndex]}). Tap the right score.</span>
      <button data-action="canceledit">Cancel</button></div>`;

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
          ${guide("Only targets used by this bow type are listed.")}</label>
        <label class="wide">Target face
          <select data-field="face">${Scoring.facesFor(current.bow).map((f) => option(f.id, f.name, f.id === face.id)).join("")}</select>
          ${guide(esc(face.blurb))}</label>
        <label class="wide">Distance
          <select data-field="distance">${distanceOptions()}</select></label>
        <label>Arrows per end
          <select data-field="arrowsPerEnd">${range(1, 6).map((n) => option(n, n, n === per)).join("")}</select></label>
        <label>Ends
          <select data-field="ends">${range(1, 24).map((n) => option(n, n, n === current.ends)).join("")}</select></label>
        ${current.guide ? `<div class="hint wide">An "end" is one set of arrows you shoot before walking up to score them.
          ${per} arrows × ${current.ends} ends = ${full} arrows.</div>` : ""}
      </div>
    </details>
    <div class="score">${score(arrows)}<span class="x">${arrows.filter((a) => a === "X").length}X</span></div>
    <div class="muted">Arrow ${arrows.length} of ${full} · best possible ${full * Scoring.maxPoints(face.id, xv)}</div>
    ${editBar}
    <div class="keypad">${keypad}</div>
    ${current.guide ? `<div class="hint">${legend}</div>` : ""}
    <div class="row">
      <button data-action="undo" ${arrows.length ? "" : "disabled"}>Undo</button>
      <button data-action="clear" ${arrows.length ? "" : "disabled"}>Clear round</button>
    </div>
    ${arrows.length ? `<label class="notes">Notes (optional)
      <textarea data-field="notes" rows="2" maxlength="500" placeholder="Sleep, shoulder, new arrows, target panic...">${esc(current.notes || "")}</textarea></label>` : ""}
    ${done ? `<button class="save" data-action="save">Save round</button>` : ""}
    <table>${endRows}</table>
    ${arrows.length && editIndex === null ? `<div class="hint">Made a mistake? Tap any arrow in the table above to fix it.</div>` : ""}`;
}

function progressTab() {
  const groups = Scoring.groups(history);
  if (!groups.length) return `<p class="muted">Save a round and your progress charts will show up here.</p>`;
  if (!groups.some((g) => g.key === chartGroup)) chartGroup = groups[0].key; // default: most recent

  const groupRounds = Scoring.roundsInGroup(history, chartGroup); // every round for this setup, oldest first
  const monthOpts = Scoring.monthKeys(groupRounds);               // months with rounds, newest first
  if (!["all", "year", "12m", ...monthOpts].includes(chartPeriod)) chartPeriod = "all";
  const rounds = groupRounds.filter((r) => Scoring.inPeriod(r, chartPeriod)); // the rounds in the chosen time period

  const picker = `
    <label>Showing
      <select id="chart-group">${groups.map((g) => option(g.key, `${g.label} (${g.count})`, g.key === chartGroup)).join("")}</select></label>
    <label style="margin-top:10px">Time period
      <select id="chart-period">
        ${option("all", "All time", chartPeriod === "all")}
        ${option("year", `This year (${new Date().getFullYear()})`, chartPeriod === "year")}
        ${option("12m", "Last 12 months", chartPeriod === "12m")}
        ${monthOpts.map((k) => option(k, monthLong(k), chartPeriod === k)).join("")}
      </select></label>`;
  if (!rounds.length) return picker + `<p class="muted">No rounds in this time period.</p>`;

  const faceId = rounds[0].face;
  const maxPerArrow = Scoring.maxPoints(faceId, rounds[0].xValue);
  const s = Scoring.summary(rounds);

  // Chart 1: score for each round. If rounds had different arrow counts, compare per-arrow averages instead.
  const sameLength = rounds.every((r) => r.arrows.length === rounds[0].arrows.length);
  const recent = rounds.slice(-30);
  const multiYear = new Set(recent.map((r) => new Date(r.shotAt).getFullYear())).size > 1;
  const values = recent.map((r) => sameLength ? Scoring.total(r.arrows, r.face, r.xValue) : Scoring.total(r.arrows, r.face, r.xValue) / r.arrows.length);
  const fmt1 = sameLength ? (v) => String(Math.round(v)) : (v) => v.toFixed(2);
  const chart1 = lineChart(values, recent.map((r) => shortDate(r.shotAt, multiYear)), fmt1,
    sameLength ? rounds[0].arrows.length * maxPerArrow : maxPerArrow,
    "Score of each round over time", multiYear ? 4 : 6); // labels with a year are wider, so show fewer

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

  // Month by month: always uses every round for this setup, so you can compare months and years.
  const monthly = Scoring.monthlyStats(groupRounds);
  const shownMonths = monthly.months.slice(-24);
  const numFmt = monthly.sameLength ? (v) => String(Math.round(v)) : (v) => v.toFixed(2);
  const signed = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + numFmt(Math.abs(v));
  const monthYears = new Set(shownMonths.map((m) => m.key.slice(0, 4))).size > 1;
  const monthChart = shownMonths.length >= 2
    ? lineChart(shownMonths.map((m) => m.avg), shownMonths.map((m) => monthLabel(m.key, monthYears)), numFmt,
        monthly.sameLength ? groupRounds[0].arrows.length * maxPerArrow : maxPerArrow, "Average score for each month") : "";
  const monthRows = [...shownMonths].reverse().map((m) =>
    `<tr><td>${monthLabel(m.key, false)} ${m.key.slice(0, 4)}</td>
       <td>${m.count}</td><td>${numFmt(m.avg)}</td><td>${numFmt(m.best)}</td>
       <td>${m.vsLastYear === null ? "–" : signed(m.vsLastYear)}</td></tr>`).join("");

  return `
    ${picker}
    <div class="stats">
      <div class="stat"><b>${s.count}</b>rounds</div>
      <div class="stat"><b>${Math.round(s.best)}</b>best</div>
      <div class="stat"><b>${Math.round(s.average)}</b>average</div>
      <div class="stat"><b>${Math.round(s.last5)}</b>last 5</div>
    </div>
    <div class="card"><h3>${sameLength ? "Score per round" : "Average per arrow, per round"}</h3>${chart1}</div>
    <div class="card"><h3>Average per arrow, by end</h3>${chart2}
      <div class="muted">${endNote}${rounds.length < 3 ? " More rounds will make this more reliable." : ""}</div></div>
    <div class="card"><h3>Arrow values</h3>${bars}</div>
    <div class="card"><h3>Month by month</h3>
      <div class="hint" style="margin:0 0 6px">${monthly.sameLength ? "Average score" : "Average points per arrow"} for this setup, using all your rounds. "vs last yr" compares with the same month a year earlier.</div>
      ${monthChart}
      <table class="months"><tr><th>Month</th><th>Rounds</th><th>Avg</th><th>Best</th><th>vs last yr</th></tr>${monthRows}</table>
      <div class="hint">A month with only one or two rounds is less reliable to compare.</div></div>`;
}

// End-by-end table for one saved round: the arrows in each end, the end's score, and the running total.
function endTable(r) {
  let running = 0;
  const rows = Scoring.endsOf(r.arrows, r.arrowsPerEnd).map((end, i) => {
    const sub = Scoring.total(end, r.face, r.xValue);
    running += sub;
    return `<tr><td>End ${i + 1}</td><td class="arrows">${end.join("  ")}</td><td>${sub}</td><td>${running}</td></tr>`;
  }).join("");
  return `<table class="endtable"><thead><tr><th>End</th><th>Arrows</th><th>Score</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table>`;
}

const KEBAB = `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>`;
const TICK = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;

function historyTab() {
  for (const i of [...selected]) if (i >= history.length) selected.delete(i); // a round that no longer exists can't be ticked
  const rounds = history.map((r, i) => {
    const f = Scoring.face(r.face);
    const t = Scoring.total(r.arrows, r.face, r.xValue);
    const when = new Date(r.shotAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    const on = selected.has(i);
    const box = selectMode
      ? `<button class="check${on ? " on" : ""}" role="checkbox" aria-checked="${on}" data-action="toggle" data-index="${i}"
           aria-label="Select the round from ${when}">${on ? TICK : ""}</button>` : "";
    return `<li class="${selectMode ? "picking" : ""}${on ? " picked" : ""}">${box}<div class="roundbody">
      <div><strong>${t}</strong>/${r.arrows.length * Scoring.maxPoints(r.face, r.xValue)} &middot; ${r.arrows.filter((a) => a === "X").length}X
        &middot; ${(t / r.arrows.length).toFixed(2)}/arrow</div>
      ${r.notes ? `<div class="note">${esc(r.notes)}</div>` : ""}
      ${selectMode ? "" : `<details class="ends"><summary>Ends</summary>${endTable(r)}</details>`}
      <div class="muted">${when} &middot; ${Scoring.BOW_NAMES[r.bow]} &middot; ${esc(r.distance)} &middot; ${f.short}</div>
    </div></li>`;
  }).join("");

  const n = selected.size;
  const head = selectMode
    ? `<div class="selbar">
         <div class="muted">${n ? `${n} selected` : "Tick the rounds to delete"}</div>
         <div class="row">
           <button data-action="selectall">${n === history.length ? "Clear all" : "Select all"}</button>
           <button class="danger" data-action="deleteselected" ${n ? "" : "disabled"}>Delete${n ? ` (${n})` : ""}</button>
           <button data-action="cancelselect">Cancel</button>
         </div></div>`
    : `<div class="histhead"><span class="muted">${history.length} round${history.length === 1 ? "" : "s"}</span>
         <div class="menuwrap">
           <button class="kebab" data-action="menu" aria-label="More options" aria-haspopup="menu" aria-expanded="${menuOpen}">${KEBAB}</button>
           ${menuOpen ? `<div class="menu" role="menu"><button role="menuitem" data-action="startselect" ${history.length ? "" : "disabled"}>Delete rounds&hellip;</button></div>` : ""}
         </div></div>`;
  return `
    ${head}
    <ul class="history">${rounds || `<li class="muted">No saved rounds yet.</li>`}</ul>
    <div class="hint">Backup and restore are in Settings (the cog at the top right).</div>`;
}

// A tap-to-toggle switch. `field` says which setting it controls.
const toggle = (label, field, on) =>
  `<label class="switch"><span>${label}</span><input type="checkbox" data-field="${field}" ${on ? "checked" : ""}><span class="slider"></span></label>`;

function settingsTab() {
  return `
    <h2 class="first">Settings</h2>
    <div class="card"><h3>My setup</h3>
      <label>My bow
        <select data-field="bow">${Object.keys(Scoring.BOW_NAMES).map((b) => option(b, Scoring.BOW_NAMES[b], b === current.bow)).join("")}</select>
        ${current.guide ? `<span class="hint">Only targets used by this bow are listed. You can also change it on the Log tab.</span>` : ""}</label>
    </div>
    <div class="card"><h3>Scoring</h3>
      ${toggle("Count X as 11", "xValue", current.xValue === 11)}
      <div class="hint">Some leagues score an X as 11. Totals and best possible scores update to match. Rounds you've already saved keep the scoring they were shot with. The NFAA 5-4 target is not affected.</div></div>
    <div class="card"><h3>Help</h3>
      ${toggle("Beginner guide", "guide", current.guide)}
      <div class="hint">Shows short explanations under the setup menus, plus what X and M mean.</div>
      <button style="margin-top:10px" data-action="showhelp">Show "How this works"</button></div>
    <div class="card"><h3>Backup</h3>
      <div class="hint" style="margin:0 0 10px">Your scores are stored on this phone only. Save a backup file now and then, and use Restore to put it back (for example on a new phone).</div>
      <div class="row" style="margin-bottom:0">
        <button data-action="export" ${history.length ? "" : "disabled"}>Export backup</button>
        <label class="filebtn">Restore backup<input type="file" accept=".json,application/json" hidden></label>
      </div>
      <button style="margin-top:10px;width:100%" data-action="csv" ${history.length ? "" : "disabled"}>Export spreadsheet (CSV)</button>
      <div class="hint">The spreadsheet has one row per arrow, so you can analyse your shooting in Excel, Google Sheets, or send it to anyone. It can't be restored into the app. Use the backup for that.</div></div>
    ${installCard()}
    <div class="card"><h3>Share</h3>
      <div class="hint" style="margin:0 0 10px">Send the app to a friend. Each person's scores stay on their own phone.</div>
      <button data-action="share">Share with a friend</button></div>
    <div class="card"><h3>About</h3>
      <div>Archery Log ${APP_VERSION}</div>
      <div class="hint">If the app looks out of date after an update, close it completely and open it again while you have a signal.</div></div>`;
}

// iPhones can't show an install button, so on an iPhone that is still in Safari we explain the steps.
function isIOS() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
function isInstalled() {
  return navigator.standalone === true || (window.matchMedia && matchMedia("(display-mode: standalone)").matches);
}
function installCard() {
  if (!isIOS() || isInstalled()) return "";
  return `<div class="card"><h3>Add to your Home Screen</h3>
      <div class="hint" style="margin:0">Tap the Share button in Safari (the square with an arrow), then "Add to Home Screen". Do this before you start logging: scores saved in Safari do not carry over to the Home Screen app.</div></div>`;
}
function appLink() { return location.origin + location.pathname.replace(/index\.html$/, ""); }

function shareApp() {
  const url = appLink();
  const data = { title: "Archery Log", text: "Archery score log. Open it and add it to your Home Screen:", url };
  if (navigator.share) {
    navigator.share(data).catch(() => {});   // cancelled share sheets land here; nothing to do
  } else if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(url).then(() => alert("Link copied. Paste it into a message."), () => prompt("Copy this link:", url));
  } else {
    prompt("Copy this link:", url);
  }
}

function exportFile(text, name, type, title) {
  const download = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type }));
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };
  // On an iPhone the share sheet ("Save to Files") is the reliable way to get a file out of an app.
  try {
    const file = new File([text], name, { type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title }).catch((e) => { if (e && e.name !== "AbortError") download(); });
      return;
    }
  } catch (e) { /* fall through to a normal download */ }
  download();
}

function exportBackup() { exportFile(JSON.stringify(history, null, 2), "archery-backup.json", "application/json", "Archery Log backup"); }
function exportCsv() { exportFile(Scoring.toCsv(history), "archery-scores.csv", "text/csv", "Archery Log scores"); }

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
  const wasMenuOpen = menuOpen;
  if (!event.target.closest(".menuwrap")) menuOpen = false;   // tapping anywhere else closes the three-dot menu
  const btn = event.target.closest("button");
  if (!btn || btn.disabled) { if (wasMenuOpen && !menuOpen) render(); return; }
  const { action, value, index } = btn.dataset;
  const full = current.arrowsPerEnd * current.ends;

  if (action === "tab") { tab = value; lastTab = value; editIndex = null; selectMode = false; selected.clear(); }
  else if (action === "settings") { tab = tab === "settings" ? lastTab : "settings"; selectMode = false; selected.clear(); }
  else if (action === "menu") menuOpen = !wasMenuOpen;
  else if (action === "startselect") { selectMode = true; selected.clear(); menuOpen = false; }
  else if (action === "cancelselect") { selectMode = false; selected.clear(); }
  else if (action === "toggle") { const n = Number(index); if (selected.has(n)) selected.delete(n); else selected.add(n); }
  else if (action === "selectall") {
    if (selected.size === history.length) selected.clear(); else history.forEach((_, i) => selected.add(i));
  } else if (action === "deleteselected") {
    const n = selected.size;
    if (n && confirm(`Delete ${n} round${n === 1 ? "" : "s"}? This can't be undone.`)) {
      history = Scoring.deleteRounds([...selected]);
      selectMode = false; selected.clear();
    }
  }
  else if (action === "hidehelp") { helpOpen = false; Scoring.markHelpSeen(); }
  else if (action === "showhelp") { helpOpen = true; tab = "log"; lastTab = "log"; }
  else if (action === "edit") {
    const n = Number(index);
    editIndex = editIndex === n ? null : n;      // tap the same arrow again to cancel
    if (editIndex !== null) pendingScroll = ".keypad";
  } else if (action === "canceledit") { pendingScroll = `.arrowbtn[data-index="${editIndex}"]`; editIndex = null; }
  else if (action === "add" && editIndex !== null) {
    current.arrows[editIndex] = value;           // replace the arrow being fixed instead of adding a new one
    pendingScroll = `.arrowbtn[data-index="${editIndex}"]`;
    editIndex = null;
  } else if (action === "add" && current.arrows.length < full) {
    current.arrows.push(value);
    if (current.arrows.length === 1) { setupOpen = false; helpOpen = false; } // tuck the setup and help away once you start shooting
  } else if (action === "undo") { current.arrows.pop(); editIndex = null; }
  else if (action === "clear") {
    if (confirm("Clear this round?")) { current.arrows = []; setupOpen = true; editIndex = null; }
  } else if (action === "save") {
    history = Scoring.saveRound(current);
    current.arrows = [];
    editIndex = null;
    current.notes = "";
    setupOpen = true;
    helpOpen = false;
  } else if (action === "export") exportBackup();
  else if (action === "csv") exportCsv();
  else if (action === "share") shareApp();
  Scoring.saveCurrent(current);
  render();
  if (pendingScroll) {
    const el = document.querySelector(pendingScroll);
    pendingScroll = null;
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "center", behavior: "smooth" });
  }
});

// Typing in the notes box: save as you type, but don't redraw (that would drop the keyboard).
app.addEventListener("input", (event) => {
  if (event.target.dataset && event.target.dataset.field === "notes") {
    current.notes = event.target.value.slice(0, 500);
    Scoring.saveCurrent(current);
  }
});

// Dropdown menus and the backup file picker fire "change" instead of "click".
app.addEventListener("change", (event) => {
  syncSetup();
  const el = event.target;
  if (el.dataset.field === "notes") return;   // notes are saved by the "input" listener above
  if (el.type === "file") return importBackup(el.files[0]);
  if (el.id === "chart-group") { chartGroup = el.value; return render(); }
  if (el.id === "chart-period") { chartPeriod = el.value; return render(); }
  if (el.dataset.field) {
    changeSetting(el.dataset.field, el.type === "checkbox" ? el.checked : el.value);
    Scoring.saveCurrent(current);
    render(); // also resets the dropdown if the change was cancelled
  }
});

// Remember whether the setup panel is open (the "toggle" event doesn't bubble, so listen while it travels down).
app.addEventListener("toggle", (event) => {
  if (event.target.id === "setup") setupOpen = event.target.open;
}, true);

// Switch to a target: load its usual arrows and ends, and clear the round. Your distance stays as it is.
function applyFace(f) {
  Object.assign(current, { face: f.id, arrowsPerEnd: f.arrows, ends: f.ends, arrows: [] });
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
  } else if (field === "face") {
    if (hasArrows && !confirm("Changing the target face clears the round in progress. Continue?")) return;
    applyFace(Scoring.face(value));
  } else if (field === "xValue") {
    current.xValue = value ? 11 : 10;          // scoring for the round in progress and new rounds
  } else if (field === "guide") {
    current.guide = value;                     // beginner guide on/off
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
