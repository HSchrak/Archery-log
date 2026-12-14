// Screen code. Every tap changes `current`, then render() redraws the page.
let current = Scoring.loadCurrent(); // { distance, arrows } - survives closing the app
let history = Scoring.loadHistory();

const app = document.getElementById("app");

function render() {
  const arrows = current.arrows;
  const done = arrows.length === Scoring.FULL;

  // The score buttons (X, 10, 9, ...). Disabled once the round is full.
  const keypad = Scoring.ORDER
    .map((k) => `<button class="key k${k}" data-action="add" data-value="${k}" ${done ? "disabled" : ""}>${k}</button>`)
    .join("");

  // One row per end: arrows, end total, running total.
  let running = 0;
  const ends = Scoring.endsOf(arrows).map((end, i) => {
    const sub = Scoring.total(end);
    running += sub;
    return `<tr><td>End ${i + 1}</td><td class="arrows">${end.join("  ")}</td><td>${sub}</td><td>${running}</td></tr>`;
  }).join("");

  const rounds = history.map((r, i) => {
    const t = Scoring.total(r.arrows);
    const when = new Date(r.shotAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
    return `<li>
      <div><strong>${t}</strong>/${r.arrows.length * 10} &middot; ${r.arrows.filter((a) => a === "X").length}X
        &middot; ${(t / r.arrows.length).toFixed(2)}/arrow</div>
      <div class="muted">${when} &middot; ${r.distance}
        <button class="link" data-action="delete" data-index="${i}">delete</button></div>
    </li>`;
  }).join("");

  app.innerHTML = `
    <div class="seg">
      ${["18 m", "20 yd"].map((d) =>
        `<button data-action="distance" data-value="${d}" class="${d === current.distance ? "on" : ""}">${d}</button>`).join("")}
    </div>
    <div class="score">${Scoring.total(arrows)}<span class="x">${arrows.filter((a) => a === "X").length}X</span></div>
    <div class="muted">Arrow ${arrows.length} of ${Scoring.FULL}</div>
    <div class="keypad">${keypad}</div>
    <div class="row">
      <button data-action="undo" ${arrows.length ? "" : "disabled"}>Undo</button>
      <button data-action="clear" ${arrows.length ? "" : "disabled"}>Clear round</button>
    </div>
    ${done ? `<button class="save" data-action="save">Save round</button>` : ""}
    <table>${ends}</table>
    <h2>History</h2>
    <ul class="history">${rounds || `<li class="muted">No saved rounds yet.</li>`}</ul>
    <button data-action="export" ${history.length ? "" : "disabled"}>Export backup</button>`;
}

// One click listener for the whole page; data-action says which button was tapped.
app.addEventListener("click", (event) => {
  const btn = event.target.closest("button");
  if (!btn || btn.disabled) return;
  const { action, value, index } = btn.dataset;

  if (action === "add" && current.arrows.length < Scoring.FULL) current.arrows.push(value);
  else if (action === "undo") current.arrows.pop();
  else if (action === "distance") current.distance = value;
  else if (action === "clear") { if (confirm("Clear this round?")) current.arrows = []; }
  else if (action === "save") {
    history = Scoring.saveRound(current.distance, current.arrows);
    current.arrows = [];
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

render();

// Register the service worker: this is what makes the app work offline.
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
