// Scoring rules, round setup options, statistics and storage.
// No screen code in this file.
const Scoring = (() => {
  // ---------- Target faces ----------
  // Makes the button list for a face: X, 10, 9 ... down to `lowest`, then M (miss).
  // Each entry is [button label, points]. X counts as 10 but is tallied separately.
  function rings(lowest) {
    const out = [["X", 10]];
    for (let p = 10; p >= lowest; p--) out.push([String(p), p]);
    out.push(["M", 0]);
    return out;
  }

  const BOTH = ["compound", "recurve"];
  const BOW_NAMES = { compound: "Compound", recurve: "Recurve" };

  // bows = who normally shoots it,
  // arrows / ends = the usual round (you can change both on screen), blurb = plain-English help.
  const FACES = [
    { id: "40-3spot", short: "40 cm 3-spot", name: "40 cm 3-spot (indoor, X to 6)", scale: rings(6), arrows: 3, ends: 10,
      bows: BOTH,
      blurb: "Three small targets stacked in a column. This is the Vegas target. Shoot one arrow at each spot." },
    { id: "nfaa-5spot-x8", short: "NFAA 5-spot (X-8)", name: "NFAA 5-spot (indoor, X to 8)", scale: rings(8), arrows: 5, ends: 12,
      bows: BOTH,
      blurb: "Five small targets arranged like the five on a die. Scored X, 10, 9 and 8, a common league format." },
    { id: "nfaa-5spot", short: "NFAA 5-spot (5-4)", name: "NFAA 5-spot, official 5-4 scoring (indoor)", scale: [["X", 5], ["5", 5], ["4", 4], ["M", 0]], arrows: 5, ends: 12,
      bows: BOTH,
      blurb: "The official NFAA indoor target. Five spots with only two scoring rings: 5 in the middle and 4 around it. A perfect round is 300." },
    { id: "60-3spot", short: "60 cm 3-spot", name: "60 cm 3-spot (indoor, X to 6)", scale: rings(6), arrows: 3, ends: 10,
      bows: BOTH,
      blurb: "A larger version of the 3-spot, used for 25 m indoor shooting." },
    { id: "80-6ring", short: "80 cm 6-ring", name: "80 cm 6-ring (outdoor compound, X to 5)", scale: rings(5), arrows: 6, ends: 6,
      bows: ["compound"],
      blurb: "The outdoor compound target. Only the inner six rings score." },
    { id: "40-full", short: "40 cm full face", name: "40 cm full face (indoor, X to 1)", scale: rings(1), arrows: 3, ends: 10,
      bows: ["recurve"],
      blurb: "One 40 cm target with rings from 10 down to 1." },
    { id: "60-full", short: "60 cm full face", name: "60 cm full face (indoor, X to 1)", scale: rings(1), arrows: 3, ends: 10,
      bows: ["recurve"],
      blurb: "One larger target with rings from 10 down to 1, used at 25 m indoors." },
    { id: "80-full", short: "80 cm full face", name: "80 cm full face (outdoor, X to 1)", scale: rings(1), arrows: 6, ends: 6,
      bows: ["recurve"],
      blurb: "Outdoor target with rings from 10 down to 1, used at medium distances." },
    { id: "122-full", short: "122 cm full face", name: "122 cm full face (outdoor, X to 1)", scale: rings(1), arrows: 6, ends: 6,
      bows: ["recurve"],
      blurb: "The big outdoor target for long distances. It's the Olympic target." },
  ];
  FACES.forEach((f) => { f.pts = Object.fromEntries(f.scale); }); // label -> points
  const FACE_BY_ID = Object.fromEntries(FACES.map((f) => [f.id, f]));
  const face = (id) => FACE_BY_ID[id] || FACES[0];
  const facesFor = (bow) => FACES.filter((f) => f.bows.includes(bow));

  const DISTANCES = [
    { group: "Indoor", items: ["18 m", "20 yd", "25 m", "25 yd"] },
    { group: "Outdoor (metres)", items: ["20 m", "30 m", "40 m", "50 m", "60 m", "70 m", "90 m"] },
    { group: "Outdoor (yards)", items: ["30 yd", "40 yd", "50 yd", "60 yd", "70 yd", "80 yd", "100 yd"] },
  ];

  // ---------- Scoring ----------
  // Points for one arrow. xValue is 10 normally, or 11 if your league scores an X as 11.
  // Only targets where X normally counts 10 are affected (the NFAA 5-4 target stays as it is).
  function valueOf(faceId, label, xValue = 10) {
    const base = face(faceId).pts[label] ?? 0;
    return label === "X" && base === 10 && xValue === 11 ? 11 : base;
  }
  const total = (arrows, faceId, xValue = 10) => arrows.reduce((sum, a) => sum + valueOf(faceId, a, xValue), 0);
  // Best possible points for one arrow on this target.
  const maxPoints = (faceId, xValue = 10) => Math.max(...face(faceId).scale.map(([label]) => valueOf(faceId, label, xValue)));

  // Split a flat list of arrows into ends: [[X,9,8],[10,10,9],...]
  function endsOf(arrows, perEnd) {
    const out = [];
    for (let i = 0; i < arrows.length; i += perEnd) out.push(arrows.slice(i, i + perEnd));
    return out;
  }

  // ---------- Statistics for the Progress tab ----------
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const groupKey = (r) => [r.bow, r.distance, r.face, r.xValue].join("|");

  // Distinct distance + face combinations, most recently shot first.
  function groups(history) {
    const manyBows = new Set(history.map((r) => r.bow)).size > 1; // only mention the bow if you use both
    const manyX = new Set(history.map((r) => r.xValue)).size > 1; // only mention X = 11 if you've used both
    const seen = new Map();
    history.forEach((r) => {
      const key = groupKey(r);
      if (!seen.has(key)) {
        const label = (manyBows ? BOW_NAMES[r.bow] + " · " : "") + r.distance + " · " + face(r.face).short +
                      (manyX ? (r.xValue === 11 ? " · X = 11" : " · X = 10") : "");
        seen.set(key, { key, label, count: 0 });
      }
      seen.get(key).count++;
    });
    return [...seen.values()];
  }

  // ---------- Dates: compare by month and year ----------
  const monthKey = (iso) => {
    const d = new Date(iso);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); // e.g. "2026-12"
  };
  // The distinct months (newest first) that have rounds.
  const monthKeys = (rounds) => [...new Set(rounds.map((r) => monthKey(r.shotAt)))].sort().reverse();
  // period is "all", "year" (this calendar year), "12m" (the last 12 months) or a month like "2026-11".
  function inPeriod(round, period, now = new Date()) {
    if (period === "all") return true;
    const d = new Date(round.shotAt);
    if (period === "year") return d.getFullYear() === now.getFullYear();
    if (period === "12m") {
      const from = new Date(now);
      from.setFullYear(from.getFullYear() - 1);
      return d >= from;
    }
    return monthKey(round.shotAt) === period;
  }
  // Average and best for each month (oldest first). If your rounds had different arrow counts, the
  // numbers are points per arrow so they stay comparable. vsLastYear = change from the same month a year earlier.
  function monthlyStats(rounds) {
    const sameLength = rounds.every((r) => r.arrows.length === rounds[0].arrows.length);
    const byMonth = new Map();
    rounds.forEach((r) => {
      const t = total(r.arrows, r.face, r.xValue);
      const key = monthKey(r.shotAt);
      if (!byMonth.has(key)) byMonth.set(key, []);
      byMonth.get(key).push(sameLength ? t : t / r.arrows.length);
    });
    const months = [...byMonth.keys()].sort().map((key) => {
      const v = byMonth.get(key);
      return { key, count: v.length, avg: mean(v), best: Math.max(...v) };
    });
    months.forEach((m) => {
      const [year, month] = m.key.split("-");
      const earlier = months.find((p) => p.key === (Number(year) - 1) + "-" + month);
      // Compare the numbers as they are displayed (whole points, or 2 decimals per arrow), so the maths adds up on screen.
      const shown = (v) => (sameLength ? Math.round(v) : Math.round(v * 100) / 100);
      m.vsLastYear = earlier ? shown(m.avg) - shown(earlier.avg) : null;
    });
    return { sameLength, months };
  }

  // Rounds of one combination, oldest first (history itself is newest first).
  const roundsInGroup = (history, key) => history.filter((r) => groupKey(r) === key).reverse();

  function summary(rounds) {
    const totals = rounds.map((r) => total(r.arrows, r.face, r.xValue));
    return { count: totals.length, best: Math.max(...totals), average: mean(totals),
             last5: mean(totals.slice(-5)), totals };
  }

  // Average points per arrow for each end number, across all those rounds.
  function perEndAverages(rounds) {
    const sums = [], counts = [];
    rounds.forEach((r) => {
      endsOf(r.arrows, r.arrowsPerEnd).forEach((end, i) => {
        if (end.length < r.arrowsPerEnd) return; // ignore a partial end
        sums[i] = (sums[i] || 0) + total(end, r.face, r.xValue) / end.length;
        counts[i] = (counts[i] || 0) + 1;
      });
    });
    return sums.map((s, i) => ({ end: i + 1, avg: s / counts[i] }));
  }

  // How many of each button (X, 10, 9 ...) were shot.
  function breakdown(rounds, faceId) {
    const f = face(faceId);
    const counts = Object.fromEntries(f.scale.map(([label]) => [label, 0]));
    let all = 0;
    rounds.forEach((r) => r.arrows.forEach((a) => { if (a in counts) { counts[a]++; all++; } }));
    return f.scale.map(([label]) => ({ label, count: counts[label], pct: all ? (counts[label] / all) * 100 : 0 }));
  }

  // ---------- Storage: the browser's localStorage, saved as JSON text ----------
  const KEY_HISTORY = "archery.history";
  const KEY_CURRENT = "archery.current";

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback; // storage blocked or empty: start fresh instead of crashing
    }
  }
  function store(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* app still works */ }
  }

  // Fills in anything missing. This keeps rounds saved by the first version working.
  function normalize(r) {
    const out = Object.assign({ bow: "compound", distance: "18 m", face: "40-3spot", arrowsPerEnd: 3, xValue: 10 }, r);
    if (out.xValue !== 11) out.xValue = 10;
    if (!BOW_NAMES[out.bow]) out.bow = "compound";
    if (!FACE_BY_ID[out.face]) out.face = "40-3spot";
    if (!Array.isArray(out.arrows)) out.arrows = [];
    if (!out.ends) out.ends = Math.max(1, Math.round(out.arrows.length / out.arrowsPerEnd)) || 10;
    return out;
  }

  // Has the "How this works" box been dismissed with "Got it"?
  const helpSeen = () => load("archery.helpSeen", false) === true;
  const markHelpSeen = () => store("archery.helpSeen", true);

  const loadHistory = () => load(KEY_HISTORY, []).map(normalize);
  // Phones set to US English start on yards, everything else on metres (you can change it).
  const defaultDistance = () =>
    typeof navigator !== "undefined" && /^en-US/i.test(navigator.language || "") ? "20 yd" : "18 m";
const loadCurrent = () => {
    // A brand-new install starts with the beginner guide on; existing installs keep it off until you turn it on.
    const c = normalize(load(KEY_CURRENT, { ends: 10, distance: defaultDistance(), guide: true }));
    if (typeof c.guide !== "boolean") c.guide = false;
    return c;
  };
  const saveCurrent = (current) => store(KEY_CURRENT, current);

  // Add a finished round to the front of the history (newest first).
  function saveRound(current) {
    const history = loadHistory();
    history.unshift({ shotAt: new Date().toISOString(), bow: current.bow, xValue: current.xValue, distance: current.distance, face: current.face,
                      arrowsPerEnd: current.arrowsPerEnd, ends: current.ends, arrows: current.arrows.slice(),
                      notes: String(current.notes || "").trim().slice(0, 500) });
    store(KEY_HISTORY, history);
    return history;
  }
  // Spreadsheet export: one row per arrow, oldest round first. Opens in Excel, Google Sheets or Numbers.
  function toCsv(rounds) {
    const cell = (v) => {
      let t = String(v == null ? "" : v);
      if (/^[=+\-@]/.test(t)) t = "'" + t;          // stops a spreadsheet treating text as a formula
      return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    const rows = [["round", "date", "bow", "distance", "target", "x_counts_as", "end", "arrow_in_end", "arrow", "points", "round_notes"]];
    rounds.slice().reverse().forEach((r, i) => {
      const per = r.arrowsPerEnd || 3;
      r.arrows.forEach((a, n) => {
        rows.push([i + 1, r.shotAt, BOW_NAMES[r.bow], r.distance, face(r.face).name, r.xValue,
                   Math.floor(n / per) + 1, (n % per) + 1, a, valueOf(r.face, a, r.xValue), r.notes || ""]);
      });
    });
    return "\ufeff" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
  }
  // Delete several saved rounds at once (indexes into the history list).
  function deleteRounds(indexes) {
    const drop = new Set(indexes);
    const history = loadHistory().filter((_, i) => !drop.has(i));
    store(KEY_HISTORY, history);
    return history;
  }
  function deleteRound(index) {
    const history = loadHistory();
    history.splice(index, 1);
    store(KEY_HISTORY, history);
    return history;
  }

  // Backup restore: check the file looks right, then replace the history.
  const isValidBackup = (list) => Array.isArray(list) && list.length > 0 &&
    list.every((r) => r && Array.isArray(r.arrows) && r.arrows.every((a) => typeof a === "string"));
  function replaceHistory(list) {
    const clean = list.map((r) => normalize(Object.assign({ shotAt: new Date().toISOString() }, r)));
    store(KEY_HISTORY, clean);
    return clean;
  }

  return { FACES, DISTANCES, BOW_NAMES, face, facesFor, valueOf, total, maxPoints, endsOf, groups, roundsInGroup, summary,
           monthKey, monthKeys, inPeriod, monthlyStats,
           perEndAverages, breakdown, loadHistory, loadCurrent, saveCurrent, saveRound,
           deleteRound, deleteRounds, toCsv, isValidBackup, replaceHistory, helpSeen, markHelpSeen };
})();

if (typeof module !== "undefined") module.exports = Scoring; // lets Node test it
