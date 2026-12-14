// Scoring rules and storage. No screen code in this file.
// (Same idea as scoring.py in the Flet version.)
const Scoring = (() => {
  // Button label -> points. X is worth 10 but is also counted separately.
  const POINTS = { X: 10, "10": 10, "9": 9, "8": 8, "7": 7, "6": 6, M: 0 };
  // Button order. (JS objects sort number-like keys first, so order is set here.)
  const ORDER = ["X", "10", "9", "8", "7", "6", "M"];
  const ARROWS_PER_END = 3;
  const ENDS = 10;
  const FULL = ARROWS_PER_END * ENDS; // 30 arrows = a full Vegas round

  const total = (arrows) => arrows.reduce((sum, a) => sum + POINTS[a], 0);

  // Split a flat list of arrows into ends: [[X,9,8],[10,10,9],...]
  function endsOf(arrows) {
    const out = [];
    for (let i = 0; i < arrows.length; i += ARROWS_PER_END) {
      out.push(arrows.slice(i, i + ARROWS_PER_END));
    }
    return out;
  }

  // --- Storage: the browser's localStorage, saved as JSON text ---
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
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      /* storage unavailable; the app still works, it just won't remember */
    }
  }

  const loadHistory = () => load(KEY_HISTORY, []);
  const loadCurrent = () => load(KEY_CURRENT, { distance: "18 m", arrows: [] });
  const saveCurrent = (current) => store(KEY_CURRENT, current);

  // Add a finished round to the front of the history (newest first).
  function saveRound(distance, arrows) {
    const history = loadHistory();
    history.unshift({ shotAt: new Date().toISOString(), distance, arrows });
    store(KEY_HISTORY, history);
    return history;
  }

  function deleteRound(index) {
    const history = loadHistory();
    history.splice(index, 1);
    store(KEY_HISTORY, history);
    return history;
  }

  return { POINTS, ORDER, ARROWS_PER_END, ENDS, FULL, total, endsOf,
           loadHistory, loadCurrent, saveCurrent, saveRound, deleteRound };
})();

if (typeof module !== "undefined") module.exports = Scoring; // lets Node test it
