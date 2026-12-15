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

  // arrows / ends = the usual round for that face (you can change both on screen).
  const FACES = [
    { id: "40-3spot", short: "40 cm 3-spot", name: "40 cm 3-spot (indoor, 10 to 6)", scale: rings(6), arrows: 3, ends: 10 },
    { id: "40-full", short: "40 cm full face", name: "40 cm full face (10 to 1)", scale: rings(1), arrows: 3, ends: 10 },
    { id: "60-3spot", short: "60 cm 3-spot", name: "60 cm 3-spot (indoor, 10 to 6)", scale: rings(6), arrows: 3, ends: 10 },
    { id: "60-full", short: "60 cm full face", name: "60 cm full face (10 to 1)", scale: rings(1), arrows: 3, ends: 10 },
    { id: "80-6ring", short: "80 cm 6-ring", name: "80 cm 6-ring (outdoor compound, 10 to 5)", scale: rings(5), arrows: 6, ends: 6 },
    { id: "80-full", short: "80 cm full face", name: "80 cm full face (10 to 1)", scale: rings(1), arrows: 6, ends: 6 },
    { id: "122-full", short: "122 cm full face", name: "122 cm full face (10 to 1)", scale: rings(1), arrows: 6, ends: 6 },
    { id: "nfaa-5spot", short: "NFAA 5-spot", name: "NFAA 5-spot (indoor, 5 and 4)",
      scale: [["X", 5], ["5", 5], ["4", 4], ["M", 0]], arrows: 5, ends: 12 },
  ];
  FACES.forEach((f) => { f.pts = Object.fromEntries(f.scale); }); // label -> points
  const FACE_BY_ID = Object.fromEntries(FACES.map((f) => [f.id, f]));
  const face = (id) => FACE_BY_ID[id] || FACES[0];

  const DISTANCES = [
    { group: "Indoor", items: ["18 m", "20 yd", "25 m", "25 yd"] },
    { group: "Outdoor (metres)", items: ["20 m", "30 m", "40 m", "50 m", "60 m", "70 m", "90 m"] },
    { group: "Outdoor (yards)", items: ["30 yd", "40 yd", "50 yd", "60 yd", "70 yd", "80 yd", "100 yd"] },
  ];

  // ---------- Scoring ----------
  const total = (arrows, faceId) => {
    const f = face(faceId);
    return arrows.reduce((sum, a) => sum + (f.pts[a] ?? 0), 0);
  };
  const maxPoints = (faceId) => Math.max(...face(faceId).scale.map((s) => s[1]));

  // Split a flat list of arrows into ends: [[X,9,8],[10,10,9],...]
  function endsOf(arrows, perEnd) {
    const out = [];
    for (let i = 0; i < arrows.length; i += perEnd) out.push(arrows.slice(i, i + perEnd));
    return out;
  }

  // ---------- Statistics for the Progress tab ----------
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const groupKey = (r) => r.distance + "|" + r.face;

  // Distinct distance + face combinations, most recently shot first.
  function groups(history) {
    const seen = new Map();
    history.forEach((r) => {
      const key = groupKey(r);
      if (!seen.has(key)) seen.set(key, { key, label: r.distance + " · " + face(r.face).short, count: 0 });
      seen.get(key).count++;
    });
    return [...seen.values()];
  }

  // Rounds of one combination, oldest first (history itself is newest first).
  const roundsInGroup = (history, key) => history.filter((r) => groupKey(r) === key).reverse();

  function summary(rounds) {
    const totals = rounds.map((r) => total(r.arrows, r.face));
    return { count: totals.length, best: Math.max(...totals), average: mean(totals),
             last5: mean(totals.slice(-5)), totals };
  }

  // Average points per arrow for each end number, across all those rounds.
  function perEndAverages(rounds) {
    const sums = [], counts = [];
    rounds.forEach((r) => {
      endsOf(r.arrows, r.arrowsPerEnd).forEach((end, i) => {
        if (end.length < r.arrowsPerEnd) return; // ignore a partial end
        sums[i] = (sums[i] || 0) + total(end, r.face) / end.length;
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
    const out = Object.assign({ distance: "18 m", face: "40-3spot", arrowsPerEnd: 3 }, r);
    if (!FACE_BY_ID[out.face]) out.face = "40-3spot";
    if (!Array.isArray(out.arrows)) out.arrows = [];
    if (!out.ends) out.ends = Math.max(1, Math.round(out.arrows.length / out.arrowsPerEnd)) || 10;
    return out;
  }

  const loadHistory = () => load(KEY_HISTORY, []).map(normalize);
  const loadCurrent = () => normalize(load(KEY_CURRENT, { ends: 10 }));
  const saveCurrent = (current) => store(KEY_CURRENT, current);

  // Add a finished round to the front of the history (newest first).
  function saveRound(current) {
    const history = loadHistory();
    history.unshift({ shotAt: new Date().toISOString(), distance: current.distance, face: current.face,
                      arrowsPerEnd: current.arrowsPerEnd, ends: current.ends, arrows: current.arrows.slice() });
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

  return { FACES, DISTANCES, face, total, maxPoints, endsOf, groups, roundsInGroup, summary,
           perEndAverages, breakdown, loadHistory, loadCurrent, saveCurrent, saveRound,
           deleteRound, isValidBackup, replaceHistory };
})();

if (typeof module !== "undefined") module.exports = Scoring; // lets Node test it
