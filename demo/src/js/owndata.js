// Your own data (move 3 of docs/specs/2026-12-21-playground-alive/plan.md): drop a CSV
// anywhere on the page, pick one with the "+ csv" button by the data tab, or paste one
// into the data tab. The file is read here, in this tab; nothing is uploaded.
//
// What a chart needs is the entry's `roles` in catalog.yaml (carried into the manifest by
// buildlib/entries.py, with `roles.script`: the pattern's template block as is). This file
// is a generic interpreter of roles; it names no entry. For the open chart it
//   1. parses the CSV (quotes, BOM, comma, semicolon, tab or pipe, decimal comma) and
//      types each column the way pandas will read it: number, date, text;
//   2. maps the file's columns onto the template's fields (by type, levels and name
//      hints), showing a one-row mapper only when a field has more than one candidate;
//   3. writes the mapping as a visible "# --- your data ---" block at the top of the
//      template, with every step in pandas (aggregation is an explicit groupby with a
//      comment, never silent), fills titles and labels from the column names, and runs it.
// The data tab holds the file exactly as dropped (BOM and CR removed). Patterns that cannot
// draw the file are dimmed in the strip (.npz charts always); when the open chart cannot,
// the page moves to the best fit (a file dropped on the Atlas opens the pattern that draws
// it). Plates take no file: they stay bright and open on their own data, and while a file
// is in use the open plate says so beside its name (.od-sample, "sample data"). The mapper
// row's "×" button (.od-stop, named "Stop using <file>") ends the file's use, as Reset
// does: the open chart gets its sample texts back now, every other chart when next opened.
//
// Where a file opens is land() in the core: the open chart, else a chart of its group, else
// best() (a chart of the names first when the only categories are names, then one that
// draws a date column, then most columns used, strip order on ties), the same before Python
// starts and after. A line chart's optional series is left out when the dates alone tell
// every row apart (one row per date), and its rows go in date order.
// A whole-number column with a different value in every row, or in most rows (more values
// than half its rows), is a measure, never a category or a series. A file of one number
// column draws a histogram; one of one text column says no chart can draw it.
//
// window.OwnData exposes the pure core (parse, profile, plan, best, land, build) for tests; under Node
// the same object is module.exports when the file is evaluated as a CommonJS script.
"use strict";

(() => {
  // ================================================================== pure core
  const MAX_BYTES = 2 * 1024 * 1024;
  // pandas' default NA strings (read_csv na_values): these cells are missing, not text.
  const NA = new Set(["", "#N/A", "#N/A N/A", "#NA", "-1.#IND", "-1.#QNAN", "-NaN", "-nan", "1.#IND",
    "1.#QNAN", "<NA>", "N/A", "NA", "NULL", "NaN", "None", "n/a", "nan", "null"]);
  const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const NUM_COMMA = /^[+-]?(\d+,?\d*|,\d+)([eE][+-]?\d+)?$/;
  const BOOL = /^(True|False|TRUE|FALSE|true|false)$/;
  const ISO_DATE = /^\d{4}-\d{1,2}(-\d{1,2})?([ T]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
  const OTHER_DATE = [
    /^\d{4}\/\d{1,2}\/\d{1,2}$/,                                   // 2020/01/31
    /^\d{1,2}\/\d{1,2}\/\d{2,4}$/,                                 // 01/31/2020 (month first, pandas' default)
    /^[A-Za-z]{3,9}\.? \d{1,2},? \d{4}$/,                          // Jan 1 2000, January 1, 2000
    /^\d{1,2} [A-Za-z]{3,9}\.? \d{4}$/,                            // 1 Jan 2000
    /^[A-Za-z]{3,9}\.?[ -]\d{4}$/,                                 // Jan 2000, Jan-2000
  ];
  const MONTHS = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;

  // --- CSV ------------------------------------------------------------------
  function sniffSep(text) {
    // The separator is the candidate that splits the first line (outside quotes) most.
    const line = text.slice(0, (text.indexOf("\n") + 1 || text.length + 1) - 1);
    const counts = { ",": 0, ";": 0, "\t": 0, "|": 0 };
    let q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (!q && ch in counts) counts[ch]++;
    }
    let best = ",";
    for (const s of [";", "\t", "|"]) if (counts[s] > counts[best]) best = s;
    return best;
  }
  function splitCSV(text, sep) {
    const rows = [];
    let row = [], cell = "", q = false, i = 0;
    const n = text.length;
    while (i < n) {
      const ch = text[i];
      if (q) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cell += '"'; i += 2; continue; }
          q = false; i++; continue;
        }
        cell += ch; i++; continue;
      }
      if (ch === '"' && cell === "") { q = true; i++; continue; }
      if (ch === sep) { row.push(cell); cell = ""; i++; continue; }
      if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; i++; continue; }
      cell += ch; i++;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => !(r.length === 1 && r[0] === ""));   // pandas skips blank lines
  }
  // pandas renames empty headers ("Unnamed: 3") and repeated ones (x, x.1, x.2).
  function headerNames(raw) {
    const seen = new Map();
    return raw.map((h, k) => {
      let name = h === "" ? `Unnamed: ${k}` : h;
      if (seen.has(name)) {
        let j = seen.get(name);
        while (seen.has(`${name}.${j}`)) j++;
        seen.set(name, j + 1);
        name = `${name}.${j}`;
      }
      seen.set(name, seen.get(name) || 1);
      return name;
    });
  }

  // Parse a CSV the way pd.read_csv will read it. Returns { error } or a table:
  // { text, sep, decimal, names, cols: [{ name, values }], rows }.
  function parse(input) {
    if (typeof input !== "string") return { error: "unreadable" };
    if (input.length > MAX_BYTES) return { error: "large" };
    const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    if (/\u0000/.test(text.slice(0, 4096))) return { error: "junk" };
    const sep = sniffSep(text);
    const rows = splitCSV(text, sep);
    if (rows.length < 2 || rows[0].length < 1) return { error: "junk" };
    const names = headerNames(rows[0]);
    const width = names.length;
    const body = rows.slice(1);
    // Rows with more cells than the header: pandas fails; so does this.
    if (body.some((r) => r.length > width)) return { error: "ragged" };
    const cols = names.map((name, k) => ({ name, values: body.map((r) => (k < r.length ? r[k] : "")) }));
    // Decimal comma: only with a non-comma separator, and only if no number has a point.
    let decimal = ".";
    if (sep !== ",") {
      let comma = 0, point = 0;
      for (const c of cols) for (const v of c.values.slice(0, 200)) {
        const t = v.trim();
        if (/^[+-]?\d+,\d+$/.test(t)) comma++;
        else if (/^[+-]?\d+\.\d+$/.test(t)) point++;
      }
      if (comma > 0 && point === 0) decimal = ",";
    }
    const table = { text, sep, decimal, names, cols, rows: body.length };
    // A file with no values is junk. A single column of free text (names, prose) has a
    // header and rows, but no chart can draw it: said as such, not as junk. (A single
    // column of numbers is a histogram.)
    table.profile = profile(table);
    if (!table.profile.some((p) => p.type !== "empty")) return { error: "junk" };
    if (width === 1 && table.profile[0].type === "text" && table.profile[0].levels > 0.9 * body.length) return { error: "nochart" };
    return table;
  }

  // --- column types -----------------------------------------------------------
  const toNum = (v, decimal) => Number(decimal === "," ? v.replace(",", ".") : v);
  function isDate(v) {
    if (ISO_DATE.test(v)) {
      const m = v.match(/^\d{4}-(\d{1,2})(?:-(\d{1,2}))?/);
      return +m[1] >= 1 && +m[1] <= 12 && (!m[2] || (+m[2] >= 1 && +m[2] <= 31));
    }
    if (OTHER_DATE.some((re) => re.test(v))) return !/[A-Za-z]/.test(v) || MONTHS.test(v.replace(/^\d{1,2} /, ""));
    return false;
  }
  // One record per column: type (number, date, text, bool, empty), missing, levels (distinct
  // non-missing values), clean (every non-missing cell parses exactly as its type), and for
  // numbers min, max, integer, year (integers 1000..2200), binary (0/1), unit (0..1).
  function profile(table) {
    return table.cols.map((c) => {
      const vals = [];
      let missing = 0;
      for (const v of c.values) {
        if (NA.has(v) || NA.has(v.trim())) missing++;
        else vals.push(v);
      }
      const p = { name: c.name, missing, rows: c.values.length, type: "empty", levels: 0, clean: true };
      if (!vals.length) return p;
      const distinct = new Set(vals);
      p.levels = distinct.size;
      // A loop, not Math.max(...values): spreading 100,000+ distinct values as arguments
      // overflows the call stack (an id column of a big file).
      p.chars = 0;
      for (const v of distinct) { const k = v.trim().length; if (k > p.chars) p.chars = k; }
      const numRe = table.decimal === "," ? NUM_COMMA : NUM;
      let nums = 0, dates = 0, bools = 0, spaced = 0;
      for (const v of vals) {
        const t = v.trim();
        if (t !== v) spaced++;
        if (numRe.test(t)) nums++;
        else if (BOOL.test(t)) bools++;
        else if (isDate(t)) dates++;
      }
      const n = vals.length;
      if (bools === n) { p.type = "bool"; p.levels = new Set(vals.map((v) => v.trim().toLowerCase())).size; return p; }
      if (nums >= 0.95 * n && nums > 0) {
        p.type = "number";
        p.clean = nums === n && spaced === 0;
        let min = Infinity, max = -Infinity, integer = true;
        for (const v of vals) {
          const t = v.trim();
          if (!numRe.test(t)) continue;
          const x = toNum(t, table.decimal);
          if (x < min) min = x;
          if (x > max) max = x;
          if (!Number.isInteger(x)) integer = false;
        }
        Object.assign(p, { min, max, integer });
        // Years: whole numbers 1000..2200, named as years or close together (a measure
        // such as visitors 1200, 1800, 2000 is spread wide for its few values).
        p.year = integer && min >= 1000 && max <= 2200 && (/year|yr|season/i.test(c.name) || max - min + 1 <= 10 * p.levels);
        p.binary = integer && min >= 0 && max <= 1 && p.levels <= 2;
        p.unit = min >= 0 && max <= 1;
        // An id: integers counting up by one, row after row, or a column called id/index.
        // The count needs another column for the id to name: a file of one column is its
        // own data (a histogram of 1..n draws; nothing else would).
        let steps = 0;
        if (integer && p.levels === n && n > 5 && table.cols.length > 1) {
          for (let k = 1; k < n; k++) if (toNum(vals[k].trim(), table.decimal) - toNum(vals[k - 1].trim(), table.decimal) === 1) steps++;
        }
        p.id = steps >= 0.95 * (n - 1) && n > 5 || /^(id|index|unnamed: \d+|row|#)$/i.test(c.name);
        return p;
      }
      if (dates >= 0.95 * n && dates > 0) {
        p.type = "date";
        p.clean = dates === n;
        p.iso = vals.every((v) => ISO_DATE.test(v.trim()));
        p.years = new Set(vals.map((v) => (v.match(/\d{4}/) || [""])[0])).size;
        return p;
      }
      p.type = "text";
      return p;
    });
  }

  // Every present value differs from the others: one row per value.
  const distinct = (p) => p.levels >= p.rows - p.missing;
  // A whole-number code (cylinders, a class, 0/1): its values repeat, at most one value
  // per two rows (two values always pass), and its name has no unit. Mostly distinct, or
  // named with a unit (rain_mm, price_usd), it is a measure that happens to be whole.
  const isCode = (p) => p.type === "number" && p.integer && !p.id && !UNIT.test(p.name) &&
    p.levels <= Math.max(2, 0.5 * (p.rows - p.missing));
  // Does column profile p satisfy one type word of a field?
  function typeOk(word, p) {
    switch (word) {
      case "number": return p.type === "number" && !p.id;
      // A whole-number column is a category only when it is a code (above): all or
      // mostly distinct, it is a measure, not a name or a series. (Year fields take
      // years by their own word.)
      case "label": return p.type === "text" || p.type === "bool" || isCode(p);
      case "year": return p.type === "number" && p.year;
      // step: an integer axis the rows share (days, sizes, ranks): values repeat.
      case "step": return p.type === "number" && p.integer && !p.id && p.levels >= 3 && p.levels <= 0.5 * (p.rows - p.missing);
      case "date": return p.type === "date";
      case "binary": return (p.type === "number" && p.binary) || p.type === "bool";
      case "prob": return p.type === "number" && p.unit && !p.binary;
      default: return false;
    }
  }
  const levelsRange = (spec) => {
    const l = spec.levels;
    if (l == null) return [1, Infinity];
    return Array.isArray(l) ? [l[0], l[1]] : [1, l];
  };
  // How well column p fits a field: higher is better; -1 when it cannot.
  function score(spec, p) {
    const words = String(spec.type).split("|");
    const at = words.findIndex((w) => typeOk(w, p));
    if (at < 0) return -1;
    const [lo, hi] = levelsRange(spec);
    // A date going into a year field (year|date) counts its years, not its days.
    const lv = p.type === "date" && words[0] !== "date" ? p.years : p.levels;
    if (lv < lo || lv > hi) return -1;
    if (spec.ge != null && p.type === "number" && p.min < spec.ge) return -1;
    if (spec.chars != null && p.chars > spec.chars) return -1;   // labels along x must fit
    let s = 100 - 10 * at;                             // the earlier type word, the better
    if (spec.hint && new RegExp(spec.hint, "i").test(p.name)) s += 1000;
    const word = words[at];
    if (word === "label") {
      if (p.type === "number") s -= 40;                // text names before integer codes
      // More categories make a better chart, up to the cap; a column of all-distinct
      // free text is a name column, which a label wants too.
      s += Math.min(p.levels, 30);
    }
    if (word === "number") {
      if (p.year) s -= 60;                             // a year is rarely the value
      if (p.binary) s -= 30;
      if (p.levels <= 2) s -= 20;
      else if (p.integer && p.levels <= 12 && !distinct(p)) s -= 25;   // a code (cylinders, class), not a measure
    }
    s -= p.missing / Math.max(1, p.rows) * 10;
    return s;
  }

  const fieldsOf = (roles) => Object.entries(roles.fields || {});

  // Rows of the table as objects of the mapped columns (raw strings), for checks.
  function mappedRows(table, pick) {
    const idx = {};
    for (const [f, col] of Object.entries(pick)) if (col != null && col !== "count") idx[f] = table.names.indexOf(col);
    const out = [];
    for (let r = 0; r < table.rows; r++) {
      const o = {};
      let ok = true;
      for (const [f, k] of Object.entries(idx)) {
        const v = table.cols[k].values[r];
        if (NA.has(v) || NA.has(v.trim())) { ok = false; break; }
        o[f] = v.trim();
      }
      if (ok) out.push(o);
    }
    return out;
  }
  const keyOf = (o, by) => by.map((f) => o[f] ?? "").join("\u0001");

  // Plan one roles object against a table. Returns
  //   { ok, reason, roles, fields: { f: { spec, cands: [col], col } }, pick, facts }
  // facts carry what the script and the labels need (repeats, first/last period, ...).
  // prefs: { field: column | null | "count" } the visitor chose in the mapper; a choice
  // that is still a candidate holds (its column is reserved before the other fields
  // pick), and null ("none") or "count" ("row count") hold for an optional field.
  function planOne(roles, table, prefs = {}) {
    const prof = table.profile;
    const fields = {};
    let reason = null;
    const candsOf = (spec) => {
      const ranked = prof
        .map((p) => ({ p, s: score(spec, p) }))
        .filter((x) => x.s >= 0)
        .sort((a, b) => b.s - a.s || prof.indexOf(a.p) - prof.indexOf(b.p))
        .map((x) => x.p.name);
      // named: only columns whose name matches the hint (P5's min, max and avg).
      return spec.named ? ranked.filter((c) => new RegExp(spec.hint, "i").test(c)) : ranked;
    };
    const extraOf = (spec) => (spec.optional ? [spec.optional === "count" ? "count" : null] : []);
    const all = fieldsOf(roles).map(([f, spec]) => ({ f, spec, cands: spec.many ? null : candsOf(spec) }));
    // A choice holds when the field still offers it.
    const held = (x) => Object.prototype.hasOwnProperty.call(prefs, x.f) && x.cands &&
      [...x.cands, ...extraOf(x.spec)].includes(prefs[x.f]);
    const used = new Set(all.filter((x) => held(x) && prefs[x.f] != null && prefs[x.f] !== "count").map((x) => prefs[x.f]));
    // An optional grouping (a line per series) where the other keys of the groupby, picked
    // already, tell every row apart (one row per date) splits nothing: it is left out
    // unless chosen in the mapper.
    const splits = (f, spec) => {
      if (!spec.optional || !roles.agg || !roles.agg.by.includes(f)) return true;
      const others = roles.agg.by.filter((g) => g !== f && fields[g] && fields[g].col != null && fields[g].col !== "count");
      if (!others.length) return true;
      const rows = mappedRows(table, Object.fromEntries(others.map((g) => [g, fields[g].col])));
      return new Set(rows.map((o) => keyOf(o, others))).size < rows.length;
    };
    for (const { f, spec, cands } of all) {
      if (spec.many) {
        const cols = prof.filter((p) => score(spec, p) >= 0 && !p.year).map((p) => p.name);
        const [lo, hi] = spec.many;
        fields[f] = { spec, cands: cols, col: cols.slice(0, hi), many: true };
        if (cols.length < lo) reason = reason || `needs ${lo}+ number columns`;
        continue;
      }
      let col;
      if (held({ f, spec, cands })) col = prefs[f];
      else {
        col = splits(f, spec) ? cands.find((c) => !used.has(c)) ?? null : null;
        if (col == null && spec.optional) col = spec.optional === "count" ? "count" : null;
        if (col != null && col !== "count") used.add(col);
      }
      if (col == null && !spec.optional) reason = reason || need(spec, f);
      fields[f] = { spec, cands: [...cands, ...extraOf(spec)], col };
    }
    const pick = Object.fromEntries(Object.entries(fields).map(([f, x]) => [f, x.col]));
    const facts = {};
    if (!reason) reason = checkSteps(roles, table, pick, facts);
    return { ok: !reason, reason, roles, fields, pick, facts };
  }
  function need(spec, f) {
    const w = String(spec.type).split("|");
    const [lo, hi] = levelsRange(spec);
    const lv = hi < Infinity ? (lo > 1 && lo === hi ? ` with ${lo} values` : ` with ${lo > 1 ? `${lo} to ` : "at most "}${hi} values`) : "";
    const short = spec.chars != null ? `${lv ? "," : ""} short names` : "";
    const kind = w.includes("label") ? `a category column${lv}${short}`
      : w.includes("step") ? "a year or whole-number column"
      : w.includes("date") || w.includes("year") ? `a date or year column${lo > 1 ? ` with ${lo}+ years` : ""}`
      : w[0] === "binary" ? "a 0/1 column"
      : w[0] === "prob" ? "a 0 to 1 probability column"
      : "a number column";
    return `needs ${kind}`;
  }

  // The data checks and the facts the script needs. Returns a reason or null.
  function checkSteps(roles, table, pick, facts) {
    const many = fieldsOf(roles).some(([, s]) => s.many);
    if (many) return null;
    const rows = mappedRows(table, pick);
    facts.rows = rows.length;
    if (rows.length < 2) return "needs 2+ complete rows";
    const fieldNames = Object.keys(pick).filter((f) => pick[f] != null && pick[f] !== "count");
    if (roles.same) {
      const [a, b] = roles.same;
      const A = new Set(rows.map((o) => o[a])), B = new Set(rows.map((o) => o[b]));
      const both = [...A].filter((v) => B.has(v)).length;
      if (both < Math.max(2, 0.5 * Math.max(A.size, B.size))) return "needs two columns with the same classes";
    }
    // Repeats: several rows per key (a violin per category, a band per x).
    if (roles.repeats) {
      const by = roles.repeats.by.filter((f) => pick[f] != null);
      const counts = new Map();
      for (const o of rows) { const k = keyOf(o, by); counts.set(k, (counts.get(k) || 0) + 1); }
      const ok = [...counts.values()].filter((c) => c >= roles.repeats.min).length;
      if (ok < Math.max(1, 0.5 * counts.size)) return `needs ${roles.repeats.min}+ rows per ${by.join(" and ")}`;
    }
    // Aggregation: do keys repeat? (facts.mean: the template shows means, not values)
    if (roles.agg) {
      const by = roles.agg.by.filter((f) => pick[f] != null);
      const keys = new Set(rows.map((o) => keyOf(o, by)));
      facts.groups = keys.size;
      facts.repeat = keys.size < rows.length;
      const fn = Object.entries(roles.agg).find(([k]) => !["by", "always", "where"].includes(k));
      facts.mean = (facts.repeat || roles.agg.always) && fn && (fn[1] === "mean" || (Array.isArray(fn[1]) && fn[1][1] === "mean"));
    }
    if (roles.ends) {
      const f = roles.ends;
      const vals = [...new Set(rows.map((o) => o[f]))];
      const numeric = vals.every((v) => NUM.test(v));
      vals.sort(numeric ? (a, b) => Number(a) - Number(b) : undefined);
      if (vals.length < 2) return `needs 2+ values of ${f}`;
      facts.first = { [f]: vals[0] };
      facts.last = { [f]: vals[vals.length - 1] };
      const item = fieldNames.find((x) => x !== f && x !== "value");
      const at = new Map();
      for (const o of rows) {
        if (o[f] !== vals[0] && o[f] !== vals[vals.length - 1]) continue;
        const s = at.get(o[item]) || new Set();
        s.add(o[f]); at.set(o[item], s);
      }
      if ([...at.values()].filter((s) => s.size === 2).length < 2) return `needs 2+ ${item}s in the first and last ${f}`;
    }
    for (const f of fieldNames) {
      const p = table.profile.find((x) => x.name === pick[f]);
      facts[f] = p;
    }
    return null;
  }

  // Plan an entry: its roles, then its alt roles. Always returns a plan (ok or not).
  function plan(rec, table, prefs) {
    const roles = rec && rec.roles;
    if (!roles) return { ok: false, reason: rec && rec.data_kind === "npz" ? "draws its own binary data" : "has no data mapping" };
    const a = planOne(roles, table, prefs);
    if (a.ok || !roles.alt) return a;
    const b = planOne({ ...roles.alt, script: roles.script }, table, prefs);
    return b.ok ? b : a;
  }

  // --- where a file lands -----------------------------------------------------------
  const groupOf = (rec) => rec.group || String(rec.pattern_file || "").replace(/\.md$/, "");
  // The best chart for the file (fits: entry id -> plan): the one using the most of its
  // columns, strip order on ties. An optional grouping (the scatter's colour, a line per
  // series) on a column with one row per value groups nothing, so it does not count: a
  // name column and numbers make ranked bars, not one colour per point. And when the
  // file's only categories are names (text, one row per value: cities, models), a chart
  // that draws the names comes first: they are what the reader will look for, and a
  // correlation heatmap of the numbers would drop them. Then a chart that draws a date
  // column along its axis: a file with dates is read over time (a band of temperature
  // against whole millimetres of rain would drop them).
  function best(entries, fits, table) {
    const prof = (c) => table.profile.find((p) => p.name === c);
    const names = new Set(table.profile.filter((p) => p.type === "text" && distinct(p)).map((p) => p.name));
    const byName = names.size > 0 && !table.profile.some((p) => typeOk("label", p) && !distinct(p));
    let top = null, topScore = -1;
    entries.forEach((e, k) => {
      const pl = fits.get(e.id);
      if (!pl || !pl.ok) return;
      let used = 0, named = false, dated = false;
      for (const x of Object.values(pl.fields)) {
        if (x.many) { used += x.col.length; continue; }
        if (x.col == null || x.col === "count") continue;
        const p = prof(x.col);
        if (x.spec.optional && String(x.spec.type).split("|").includes("label") && p && distinct(p)) continue;
        if (names.has(x.col)) named = true;
        if (p && p.type === "date") dated = true;
        used++;
      }
      const s = (byName && named ? 100000 : 0) + (dated ? 50000 : 0) + used * 100 - k;
      if (s > topScore) { topScore = s; top = e; }
    });
    return top;
  }
  // Where a file opens from the open entry rec: rec when it can draw the file, else the
  // first entry of rec's group that can, else best(). The same answer before Python
  // starts and after: nothing here depends on it. null: no chart can draw the file.
  function land(entries, fits, table, rec) {
    const here = rec && fits.get(rec.id);
    if (here && here.ok) return rec;
    return (rec && entries.find((e) => groupOf(e) === groupOf(rec) && fits.get(e.id) && fits.get(e.id).ok)) || best(entries, fits, table);
  }

  // --- script -----------------------------------------------------------------
  const py = (s) => JSON.stringify(String(s));
  // A label from a column name: snake, kebab and camel case become words.
  function words(name) {
    return String(name).replace(/[{}]/g, "").replace(/([a-z])([A-Z])(?=[a-z])/g, (m, x, y) => `${x} ${y.toLowerCase()}`).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();
  }
  const SMALL = new Set(["a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "per", "the", "to", "vs"]);
  // A unit at the end of a name (bill_length_mm, price_usd): axis labels show it in
  // brackets, titles leave it out.
  const UNIT = /^(.+?)[ _-](mm|cm|m|km|g|kg|mg|lb|lbs|oz|s|sec|ms|min|h|hr|hrs|usd|eur|gbp|pct|kwh|mwh|gwh|mph|kmh|ppm)$/i;
  const unitOf = (name) => {
    const m = String(name).match(UNIT);
    return m ? [m[1], m[2].toLowerCase() === "pct" ? "%" : /^(usd|eur|gbp)$/i.test(m[2]) ? m[2].toUpperCase() : m[2]] : [name, ""];
  };
  const sentence = (name) => {
    const [base, unit] = unitOf(name);
    const w = words(base);
    return w.charAt(0).toUpperCase() + w.slice(1) + (unit ? ` (${unit})` : "");
  };
  const titled = (name) => words(unitOf(name)[0]).split(" ").map((w, k) =>
    (k && SMALL.has(w.toLowerCase()) ? w.toLowerCase() : /^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
  // Text going into a Python string literal: backslashes, quotes, every control
  // character (a raw \r ends the line, as \n does), and $ (two $ in one label would
  // switch on mathtext; \$ draws a plain dollar sign).
  const lit = (s) => String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\x00-\x1f\x7f\x85\u2028\u2029]/g, " ").replace(/\$/g, "\\\\$");
  const fmtFor = (p) => (!p || p.type !== "number" ? ".1f" : p.unit && !p.binary ? ".0%" : Math.max(Math.abs(p.min), Math.abs(p.max)) < 10 ? ".2f" : Math.max(Math.abs(p.min), Math.abs(p.max)) < 100 ? ".1f" : ",.0f");
  const PCT = /(%|pct|percent|share|rate)/i;

  // Fill the <tokens> of a replace's `new` text.
  function fill(text, pl, table, fileName) {
    return text.replace(/<([A-Za-z_]+)(?: ([A-Za-z_]+))?>/g, (all, a, b) => {
      const col = (f) => {
        const c = pl.pick[f];
        if (c === "count") return "Rows";
        if (c == null) return f;
        return c;
      };
      if (a === "Mean" || a === "mean") return pl.facts.mean ? (a === "Mean" ? "Average " : "average ") : "";
      if (a === "file") return lit(fileName || "your file");
      if (a === "fmt") return fmtFor(pl.facts[b]);
      if (a === "pct") { const c = pl.pick[b]; return c && PCT.test(c) && !(pl.facts[b] && pl.facts[b].unit) ? "%" : ""; }
      if (a === "first" || a === "last") return lit(pl.facts[a] ? pl.facts[a][b] : b);
      const f = Object.keys(pl.fields).find((k) => k.toLowerCase() === a.toLowerCase());
      if (!f) return all;
      return lit(a[0] === a[0].toUpperCase() && a[0] !== a[0].toLowerCase() ? titled(col(f)) : sentence(col(f)));
    });
  }

  // The "# --- your data ---" block: pandas that reads the file and hands the template
  // exactly what its sample adapter did.
  function adapter(pl, table, rec, fileName) {
    const r = pl.roles;
    const L = [];
    const dataAs = rec.data_as || "data.csv";
    const opts = [];
    if (table.sep !== ",") opts.push(`sep=${table.sep === "\t" ? '"\\t"' : py(table.sep)}`);
    if (table.decimal !== ".") opts.push(`decimal=${py(table.decimal)}`);
    L.push(`# --- your data: ${(fileName || "pasted").replace(/[\x00-\x1f\x7f\x85\u2028\u2029]/g, " ")}, ${table.rows.toLocaleString("en-US")} rows; read in this tab, never uploaded ---`);
    L.push(`src = pd.read_csv(${py(dataAs)}${opts.length ? ", " + opts.join(", ") : ""})`);
    const prof = (c) => table.profile.find((p) => p.name === c);
    const colExpr = (f, c, spec) => {
      const p = prof(c);
      const words_ = String(spec.type).split("|");
      const s = `src[${py(c)}]`;
      if (p.type === "date") {
        const dt = `pd.to_datetime(${s}${p.iso ? "" : ', format="mixed"'}, errors="coerce")`;
        return words_[0] === "date" ? dt : `${dt}.dt.year`;  // year|date: the year of each date
      }
      // Years where the template wants dates (the line chart): January 1 of each year.
      if (p.type === "number" && p.year && words_[0] === "date") return `pd.to_datetime(${s}.astype("Int64").astype(str), format="%Y", errors="coerce")`;
      if (p.type === "number" && !p.clean && !words_.includes("label")) return `pd.to_numeric(${s}, errors="coerce")`;
      // True/False read as booleans; as categories they become names that survive the
      // CSV round trip (a pivot on booleans would select rows instead of columns).
      if (p.type === "bool" && words_.includes("label")) {
        const w = words(unitOf(c)[0]).toLowerCase();
        return `${s}.map({True: ${py(w.charAt(0).toUpperCase() + w.slice(1))}, False: ${py("Not " + w)}})`;
      }
      return s;
    };
    // --- the frame of mapped columns
    const many = Object.values(pl.fields).find((x) => x.many);
    if (r.hand === "corr") {
      const cols = many.col;
      L.push(`# The number columns of your file${many.cands.length > cols.length ? ` (the first ${cols.length} of ${many.cands.length})` : ""}.`);
      L.push(`df = src[[${cols.map(py).join(", ")}]].apply(pd.to_numeric, errors="coerce")`);
      L.push("df = df.loc[:, df.nunique() > 1]  # a constant column has no correlation");
      L.push(`df.corr().to_csv(${py(dataAs)})  # the template reads a correlation matrix`);
      return L;
    }
    const parts = [];
    const fills = [];
    for (const [f, x] of Object.entries(pl.fields)) {
      if (x.col == null) fills.push(`df[${py(f)}] = ${py(sentence(pl.pick.value || pl.pick.y || "all"))}  # no ${f} column chosen: one ${f}`);
      else if (x.col === "count") fills.push(`df[${py(f)}] = 1  # no ${f} column chosen: each row counts once`);
      else parts.push(`${py(f)}: ${colExpr(f, x.col, x.spec)}`);
    }
    const one = parts.join(", ");
    if (one.length < 70) L.push(`df = pd.DataFrame({${one}}).dropna()`);
    else { L.push("df = pd.DataFrame({"); for (const p of parts) L.push(`    ${p},`); L.push("}).dropna()"); }
    L.push(...fills);
    // --- steps
    if (r.keep) {
      for (const [f, n] of Object.entries(r.keep)) {
        const lv = pl.facts[f] ? pl.facts[f].levels : 0;
        if (lv > n) L.push(`df = df[df[${py(f)}].isin(df[${py(f)}].value_counts().index[:${n}])]  # the ${n} ${f}s with the most rows, of ${lv}`);
      }
    }
    if (r.ends) {
      const f = r.ends;
      L.push(`periods = sorted(df[${py(f)}].unique())`);
      L.push(`p0, p1 = periods[0], periods[-1]`);
      L.push(`df = df[df[${py(f)}].isin([p0, p1])]  # the first and last ${f}`);
    }
    let grouped = false;
    if (r.agg) {
      const by = r.agg.by.filter((f) => pl.pick[f] != null || pl.fields[f]);
      const outs = Object.entries(r.agg).filter(([k]) => !["by", "always", "where"].includes(k));
      const fn = (v) => (Array.isArray(v) ? v[1] : v);
      const what = by.join(" and ");
      const ALT = { mean: '"median" or "sum"', sum: '"mean"', median: '"mean"' };
      if (r.agg.where === "template") {
        if (pl.facts.repeat) L.push(`# Several rows per ${what}: the template takes the ${fn(outs[0][1])} of each.`);
      } else if (pl.facts.repeat || r.agg.always) {
        const named = outs.map(([o, v]) => (Array.isArray(v) ? `${o}=(${py(v[0])}, ${py(v[1])})` : `${o}=(${py(o)}, ${py(v)})`)).join(", ");
        L.push(outs.length > 1
          ? `# Several rows per ${what}: the ${outs.map(([, v]) => fn(v)).join(", ").replace(/, ([^,]*)$/, " and $1")} of each.`
          : `# Several rows per ${what}: the ${fn(outs[0][1])} of each (or ${ALT[fn(outs[0][1])] || '"mean"'}).`);
        L.push(`df = df.groupby(${by.length > 1 ? `[${by.map(py).join(", ")}]` : py(by[0])}, as_index=False).agg(${named})`);
        grouped = true;
      }
    }
    // A line joins its rows in file order: rows the groupby did not sort (one per time, as
    // taxi rides are) go in date order.
    const dated = Object.entries(pl.fields).find(([, x]) => !x.many && x.col != null && x.col !== "count" && String(x.spec.type).split("|")[0] === "date");
    if (dated && !grouped) L.push(`df = df.sort_values(${py(dated[0])})  # in date order: a line joins its rows as they come`);
    if (r.wide) {
      const item = Object.keys(pl.fields).find((f) => f !== r.ends && f !== "value");
      L.push(`df = df.pivot(index=${py(item)}, columns=${py(r.ends)}, values="value").dropna().reset_index()`);
      L.push(`df.columns = [${[item, ...r.wide].map(py).join(", ")}]`);
    }
    if (r.top) {
      const t = r.top;
      const item = Object.keys(pl.fields).find((f) => f !== r.ends && String(pl.fields[f].spec.type).split("|").includes("label"));
      const items = item && pl.facts[item] ? pl.facts[item].levels : 0;
      if (items > t.n) {
        if (r.ends && !r.wide) {
          L.push(`top = df[df[${py(r.ends)}] == p1].nlargest(${t.n}, ${py(t.by)})[${py(item)}]`);
          L.push(`df = df[df[${py(item)}].isin(top)]  # the ${t.n} largest at the last ${r.ends}, of ${items}`);
        } else {
          L.push(`df = df.nlargest(${t.n}, ${py(t.by)})  # the ${t.n} largest, of ${items}`);
        }
      }
    }
    if (r.rolling) {
      const g = r.rolling;
      L.push(`df[${py("rolling")}] = df[${py(g.of)}].rolling(${g.window}, min_periods=${g.min}).mean()  # the legend's ${g.window}-point rolling mean`);
    }
    if (r.hand === "df" || r.hand === "raw") {
      if (r.hand === "raw") L.push("raw = df");
    } else {
      L.push(`df.to_csv(${py(dataAs)}, index=False)  # the template reads ${dataAs}`);
    }
    return L;
  }

  // The whole script for a plan: header, the your-data block, the template with its
  // replaces. Returns { code, marks } (marks: 1-based lines that differ from the template).
  function build(pl, table, rec, template, fileName) {
    const head = [
      `# ${rec.pattern} template from skills/matplotlib/patterns/${rec.pattern_file} (block ${rec.block}),`,
      `# run on your file. Lines marked '# your data:' and the block below are the only changes.`,
    ];
    const block = adapter(pl, table, rec, fileName);
    block.push("# --- end of your data ---", "");
    // The template, line by line; a replace may span lines, and all of them are marked.
    let body = (template.replace(/\s+$/, "") + "\n").split("\n").map((text) => ({ text, changed: false }));
    for (const rep of pl.roles.replace || []) {
      const nu = fill(rep.new, pl, table, fileName);
      body = body.flatMap((l) => {
        if (!l.text.includes(rep.old)) return [l];
        const parts = l.text.split(rep.old).join(nu).split("\n"); // split/join: no $-patterns
        parts[parts.length - 1] += `  # your data: ${rep.note}`;
        return parts.map((text) => ({ text, changed: true }));
      });
    }
    const lines = [...head, ...block].map((text, k) => ({ text, changed: k >= head.length && k < head.length + block.length - 1 })).concat(body);
    const marks = [];
    lines.forEach((l, k) => { if (l.changed) marks.push(k + 1); });
    return { code: lines.map((l) => l.text).join("\n"), marks };
  }

  // The mapper's choices held in a script's "your data" block (build() writes them):
  // { field: column | "count" | null }.
  function prefsFromCode(code) {
    const prefs = {};
    const lines = String(code || "").split("\n");
    const a = lines.findIndex((l) => l.startsWith("# --- your data"));
    const b = lines.findIndex((l) => l.startsWith("# --- end of your data"));
    if (a < 0 || b < a) return prefs;
    for (const l of lines.slice(a + 1, b)) {
      let m = /^\s*(?:df = pd\.DataFrame\(\{)?(.*)$/.exec(l);
      for (const part of (m ? m[1] : "").matchAll(/"(\w+)": [^,]*?src\[("(?:[^"\\]|\\.)*")\]/g)) {
        try { prefs[part[1]] = JSON.parse(part[2]); } catch { /* not ours */ }
      }
      if ((m = /^df\["(\w+)"\] = 1 {2}# no \w+ column chosen/.exec(l))) prefs[m[1]] = "count";
      else if ((m = /^df\["(\w+)"\] = .*# no \w+ column chosen: one/.exec(l))) prefs[m[1]] = null;
    }
    return prefs;
  }
  const core = { MAX_BYTES, parse, profile, plan, best, land, build, prefsFromCode, titled, sentence };
  if (typeof window === "undefined") { if (typeof module !== "undefined") module.exports = core; return; }
  window.OwnData = core;

  // ================================================================== page
  const P = window.Playground;
  if (!P) return;
  const $ = (id) => document.getElementById(id);
  const section = $("playground");
  if (!section) return;

  const own = {
    table: null,       // parsed file (null: sample data)
    name: "",          // file name as dropped
    prefs: {},         // field -> column the visitor chose in the mapper
    touched: new Map(),// entry id -> { skill, data } before own data was applied
    templates: new Map(), // roles.script -> template text
    applying: false,   // our own setText calls are in flight
    plan: null,        // the open entry's plan
    lastHeader: null,  // header line of the data text we last wrote or saw
    version: 0,        // bumps with each file
    applied: new Map(),// entry id -> "version|mapping" its texts were written for
    moving: null,      // entry id this file opens without app.js drawing it (drawn here)
  };

  // --- DOM: the drop overlay, the "+ csv" button, the mapper row ---------------
  const drop = document.createElement("div");
  drop.className = "od-drop";
  drop.hidden = true;
  drop.setAttribute("aria-hidden", "true");
  const dropBox = document.createElement("div");
  dropBox.className = "od-drop-box";
  const dropHead = document.createElement("p");
  dropHead.className = "od-drop-head";
  dropHead.textContent = "Drop a CSV";
  const dropSub = document.createElement("p");
  dropSub.className = "od-drop-sub";
  dropSub.textContent = "read here, never uploaded";
  dropBox.append(dropHead, dropSub);
  drop.append(dropBox);
  document.body.append(drop);

  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = ".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain";
  picker.className = "od-input";
  picker.tabIndex = -1;
  picker.setAttribute("aria-hidden", "true");
  const pick = document.createElement("button");
  pick.type = "button";
  pick.id = "od-pick";
  pick.className = "od-pick";
  // One visible word (the page's word budget); the name says the rest.
  pick.textContent = "csv";
  pick.setAttribute("aria-label", "Your CSV: chart your own file (or drop one anywhere); it stays in this tab");
  pick.title = "Chart your own CSV, or drop one anywhere. It stays in this tab.";
  const tabs = section.querySelector(".pg-strip .tabs");
  if (tabs) tabs.after(pick, picker);

  const row = document.createElement("div");
  row.id = "od-map";
  row.className = "od-map";
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", "Your data");
  row.hidden = true;
  const chip = document.createElement("span");
  chip.className = "od-file";
  // Beside the file's name, the way to stop using it (named in nameStop()).
  const stop = document.createElement("button");
  stop.type = "button";
  stop.className = "od-stop";
  stop.textContent = "×";
  stop.hidden = true;
  const roleBox = document.createElement("span");
  roleBox.className = "od-roles";
  const msg = document.createElement("span");
  msg.className = "od-msg";
  msg.setAttribute("role", "status");
  row.append(chip, stop, roleBox, msg);
  const foot = section.querySelector(".code-foot");
  if (foot) foot.prepend(row);
  // A plate open while a file is in use: two quiet words after its name under the chart
  // (on phones the mapper row is below the code, far from the picture).
  const sampleTag = document.createElement("span");
  sampleTag.className = "od-sample";
  sampleTag.textContent = "sample data";
  sampleTag.hidden = true;
  const formName = section.querySelector(".pg-form");
  if (formName) formName.after(sampleTag);

  // --- helpers ---------------------------------------------------------------------
  const entries = () => (P.manifest() ? P.manifest().entries.filter((e) => e.playground !== false) : []);
  const headerLine = (text) => String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0];
  const isPlate = (rec) => !!rec && rec.kind === "plate";
  function say(text) {
    msg.textContent = text || "";
    msg.hidden = !text;
    row.hidden = !own.table && !text;
    // The stop button shows only while a file is in use (a refused file has none to stop),
    // and the sample tag only on a plate opened meanwhile.
    stop.hidden = !own.table;
    if (own.table) {
      stop.setAttribute("aria-label", `Stop using ${own.name}`);
      stop.title = `Stop using ${own.name}: every chart goes back to its sample data`;
    }
    sampleTag.hidden = !own.table || !isPlate(P.entry());
    sampleTag.title = own.table ? `This chart draws its own data, not ${own.name}` : "";
  }
  const ERRORS = {
    large: "Over 2 MB: try a smaller file.",
    junk: "No header and rows found.",
    nochart: "No chart here can draw this file.",   // the words land() failing says
    ragged: "Some rows have more cells than the header.",
    unreadable: "Could not read that file.",
  };

  async function templateOf(rec) {
    const rel = rec.roles && rec.roles.script;
    if (!rel) return null;
    if (!own.templates.has(rel)) {
      const r = await fetch(rel);
      if (!r.ok) throw new Error(`${rel}: HTTP ${r.status}`);
      own.templates.set(rel, await r.text());
    }
    return own.templates.get(rel);
  }
  // Every template, once, so applying to an entry never waits on the network.
  const prefetch = () => Promise.all(entries().filter((e) => e.roles).map(templateOf));

  // --- strip: dim what cannot draw the file ------------------------------------------
  let fits = new Map(); // entry id -> plan
  function planAll() {
    fits = new Map(entries().map((e) => [e.id, plan(e, own.table, own.prefs)]));
  }
  const groupFits = (g) => entries().filter((e) => groupOf(e) === g && fits.get(e.id).ok);
  // Only patterns dim: they are the charts that take a file, so a dimmed one says "not
  // this file". A plate never takes one; dimming the whole Atlas would say nothing more.
  function dimStrip() {
    for (const b of section.querySelectorAll("#pg-pattern .thumb[data-group]")) {
      if (b.dataset.shelf === "atlas") continue;
      const on = !own.table || groupFits(b.dataset.group).length > 0;
      b.classList.toggle("od-off", !on);
      if (!on) {
        const first = entries().find((e) => groupOf(e) === b.dataset.group);
        b.title = `Your file: ${(first && fits.get(first.id).reason) || "does not fit"}`;
      } else b.removeAttribute("title");
    }
    relabelEntries();
  }
  // The dataset menu names sample datasets; under your data its entries differ only by
  // template, so it lists each chart that can draw the file once, by its roles.chart
  // name, and hides when there is one. Without your data it is the build's again.
  function relabelEntries() {
    const sel = $("pg-entry");
    if (!sel) return;
    const byId = new Map(entries().map((e) => [e.id, e]));
    const seen = new Set();
    let shown = 0;
    for (const o of sel.options) {
      if (o.dataset.label == null) o.dataset.label = o.textContent;
      const e = byId.get(o.value);
      const pl = fits.get(o.value);
      if (!own.table || !e) {
        o.textContent = o.dataset.label; o.hidden = false; o.disabled = false;
        continue;
      }
      const key = e.roles ? e.roles.script : e.id;
      const ok = !!(pl && pl.ok) && !seen.has(key);
      if (pl && pl.ok) seen.add(key);
      o.textContent = (e.roles && e.roles.chart) || o.dataset.label;
      o.hidden = !ok && o.value !== sel.value;
      o.disabled = !ok && o.value !== sel.value;
      if (ok) shown++;
    }
    const many = sel.options.length > 1;
    if (!own.table) sel.hidden = !many;
    else sel.hidden = shown < 2;
  }

  // --- the mapper row ---------------------------------------------------------------
  // The prefs a choice makes: this field takes c; a field that held c gives it up.
  function prefsWith(f, c) {
    const next = { ...own.prefs, [f]: c };
    if (c != null && c !== "count") for (const g of Object.keys(next)) if (g !== f && next[g] === c) delete next[g];
    return next;
  }
  // A select lists only the columns that keep the chart drawable.
  function showMapper(pl, rec) {
    chip.textContent = `${own.name} · ${own.table.rows.toLocaleString("en-US")} rows`;
    roleBox.replaceChildren();
    if (pl && pl.ok) {
      for (const [f, x] of Object.entries(pl.fields)) {
        if (x.many || x.cands.length < 2) continue;
        const usable = x.cands.filter((c) => c === x.col || (() => {
          const alt = plan(rec, own.table, prefsWith(f, c));
          return alt.ok && alt.pick[f] === c;
        })());
        if (usable.length < 2) continue;
        const lab = document.createElement("label");
        lab.className = "od-role";
        const name = document.createElement("span");
        name.className = "od-role-name";
        name.textContent = f.replace(/_/g, " ");
        const sel = document.createElement("select");
        sel.className = "od-sel";
        sel.dataset.field = f;
        for (const c of usable) {
          const label = c == null ? "none" : c === "count" ? "row count" : c;
          sel.append(new Option(label, c == null ? "" : c));
        }
        sel.value = x.col == null ? "" : x.col;
        lab.append(name, sel);
        roleBox.append(lab);
      }
      say("");
    } else if (isPlate(rec)) {
      say(""); // the sample tag beside the plate's name says it all
    } else if (pl) {
      say(`This chart ${pl.reason}.`);
    }
    row.hidden = false;
  }
  roleBox.addEventListener("change", (e) => {
    const sel = e.target.closest(".od-sel");
    if (!sel) return;
    own.prefs = prefsWith(sel.dataset.field, sel.value === "" ? null : sel.value);
    planAll();
    dimStrip();
    applyTo(P.entry(), { run: true });
  });

  // --- applying the file to the open entry --------------------------------------------
  function applyTo(rec, { run }) {
    if (!own.table || !rec || !rec.id) return false;
    const pl = fits.get(rec.id) || plan(rec, own.table, own.prefs);
    own.plan = pl;
    showMapper(pl, rec);
    hideSampleChrome(pl.ok);
    if (!pl.ok) { restore(rec.id, { run }); return false; }
    const template = own.templates.get(rec.roles.script);
    if (template == null) return false;
    // Back on a chart already written for this file and mapping: its texts (and any
    // edits made to them) stay, and so does its chart.
    const sig = `${own.version}|${JSON.stringify(pl.pick)}`;
    if (own.applied.get(rec.id) === sig && own.touched.has(rec.id)) return true;
    if (!own.touched.has(rec.id)) own.touched.set(rec.id, { skill: P.text("skill"), data: P.text("data") });
    own.applied.set(rec.id, sig);
    const { code, marks } = build(pl, own.table, rec, template, own.name);
    // The visitor's own file (dropped, picked, or pasted onto cleared text) and the code
    // written for it are theirs (app.js put, origin "visitor"); a file that came in a link
    // is not until Run has drawn it.
    const origin = own.mine || P.cleared("data", own.table.text) ? "visitor" : "none";
    own.applying = true;
    try {
      P.setText("data", own.table.text, { source: "owndata", origin });
      own.lastHeader = headerLine(own.table.text);
      const done = P.setText("skill", code, { mark: marks, run, source: "owndata", reason: "api", origin });
      if (run) $("out").classList.add("od-wait");
      if (P.file() === "skill" && marks.length) P.editor.reveal(1);
      return done;
    } finally { own.applying = false; }
  }
  // Put an entry's sample texts back (when it cannot draw the file, or after Reset).
  function restore(id, { run } = {}) {
    const saved = own.touched.get(id);
    if (!saved || P.entry().id !== id) return;
    own.touched.delete(id);
    own.applied.delete(id);
    own.applying = true;
    try {
      // What was on the bench before the file, put back as it was: cleared only if it
      // already was (a link's code under the file still waits for Run).
      P.setText("data", saved.data, { source: "owndata", origin: "none" });
      own.lastHeader = headerLine(saved.data);
      P.setText("skill", saved.skill, { source: "owndata", run: !!run, reason: "api", origin: "none" });
    } finally { own.applying = false; }
  }
  // Under your data, plain.py (sample-only), the switch and the "Try" presets do not apply.
  function hideSampleChrome(hide) {
    const rec = P.entry();
    const before = !!(rec && rec.variants && rec.variants.before);
    for (const id of ["tab-before", "switch"]) { const el = $(id); if (el) el.hidden = hide || !before; }
    const presets = section.querySelector(".presets");
    if (presets) presets.hidden = hide || !(rec && rec.presets && rec.presets.length);
    if (hide && P.file() === "before") P.showFile("skill");
  }

  // --- reading a file ------------------------------------------------------------------
  // mine: the text is the visitor's own (a dropped or picked file; a paste onto text that
  // was itself cleared).
  async function useText(text, name, mine = true) {
    let table;
    try { table = parse(text); } catch { table = { error: "unreadable" }; } // never silently
    if (table.error) {
      if (!own.table) { chip.textContent = name || ""; roleBox.replaceChildren(); }
      say(ERRORS[table.error] || ERRORS.unreadable);
      row.hidden = false;
      return false;
    }
    if (!(await P.ready())) return false;
    try { await prefetch(); } catch (err) { say(`Could not load the templates: ${err.message}`); return false; }
    own.table = table;
    own.name = name || "pasted.csv";
    own.mine = !!mine;
    own.prefs = {};
    own.version++;
    planAll();
    dimStrip();
    document.documentElement.dataset.owndata = "1";
    // A file is a request to see it drawn: Python starts here (on phones too); the
    // live start draws the open entry's texts, which by then are yours.
    if (!P.isLive()) $("out").classList.add("od-wait");
    P.ensureLive("owndata").then(() => { if (!P.isLive()) $("out").classList.remove("od-wait"); });
    const rec = P.entry();
    // The open chart, else a sibling in its group, else the best fit (land() in the core):
    // the same choice whether Python has started or not.
    const to = land(entries(), fits, own.table, rec);
    if (to && to.id === rec.id) { applyTo(rec, { run: true }); return true; }
    if (to) await moveTo(to.id); // the "entry" listener applies and draws it
    else { showMapper(fits.get(rec.id), rec); say("No chart here can draw this file."); }
    return true;
  }
  async function useFile(file) {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      if (!own.table) { chip.textContent = file.name; roleBox.replaceChildren(); } // the file in use stays named
      say(ERRORS.large); row.hidden = false; return;
    }
    let text;
    try { text = await file.text(); } catch { say(ERRORS.unreadable); row.hidden = false; return; }
    await useText(text, file.name);
  }

  // Back to the sample data everywhere (Reset).
  function clearOwn() {
    own.table = null;
    own.applied.clear();
    own.plan = null;
    own.prefs = {};
    fits = new Map();
    delete document.documentElement.dataset.owndata;
    dimStrip();
    roleBox.replaceChildren();
    say("");
    row.hidden = true;
    hideSampleChrome(false);
    $("out").classList.remove("od-wait");
  }

  // The "×" beside the file's name: the open chart's sample texts back now (drawn when
  // Python is live), every other chart's when it is next opened (own.touched keeps them).
  stop.addEventListener("click", () => {
    if (!own.table) return;
    restore(P.entry().id, { run: P.isLive() });
    clearOwn();
    // The button is gone: focus goes to the "+ csv" button (not shown on the Atlas), else
    // to the open chart's thumbnail.
    const pickShown = pick.isConnected && pick.getClientRects().length > 0;
    const thumb = [...section.querySelectorAll('#pg-pattern .thumb[aria-pressed="true"]')].find((t) => t.getClientRects().length > 0);
    (pickShown ? pick : thumb || $("code")).focus();
  });

  // Open another entry for this file: app.js opens it without drawing (its sample chart
  // would be thrown away), and the "entry" listener writes your texts and draws them.
  function moveTo(id) {
    own.moving = id;
    return P.selectEntry(id, { autoRun: false }).finally(() => { if (own.moving === id) own.moving = null; });
  }

  // --- events ----------------------------------------------------------------------------
  // selectEntry draws an entry itself only the first time it is opened live (an entry
  // with no live result yet); a later visit keeps its last chart, so the texts set here
  // need their own run. drawn: entries with a live skill.py result.
  const drawn = new Set();
  const needsRun = (id) => P.isLive() && drawn.has(id);
  P.on("entry", ({ id, rec }) => {
    // The dim belongs to the chart it was set for: a chart drawn from its own code (or
    // showing its sample with its sample code) is not dimmed.
    $("out").classList.remove("od-wait");
    if (own.table) {
      const pl = fits.get(id);
      // A strip click opened a chart that cannot draw the file, but a sibling can.
      if (pl && !pl.ok) {
        const sib = groupFits(groupOf(rec))[0];
        if (sib && sib.id !== id) { moveTo(sib.id); return; }
      }
      applyTo(rec, { run: needsRun(id) || (own.moving === id && P.isLive()) });
      // Before Python: your code, but the sample's pre-render beside it.
      if (pl && pl.ok && !P.isLive()) $("out").classList.add("od-wait");
      dimStrip();
    } else if (own.touched.has(id)) {
      restore(id, { run: needsRun(id) });
    }
  });
  // A reload (share.js keeps edits in sessionStorage) or a share link can bring a chart's
  // texts, your file and its code included. A data text whose header is not the sample's
  // is your file again: the strip, the mapper and Reset follow it, and the code stays as
  // it came. The mapper's choices are read back from the code's "your data" block, so
  // its selects show the mapping the code holds. Several charts can come back with the
  // same file (each one kept): they share one table. With another file already in use, a
  // link brings its file (the newer ask); a kept text from an earlier visit does not, and
  // the file in use is written to that chart instead.
  // Mark what differs from the template, as a drop does: the "your data" block and the
  // lines it filled, plus any edit since (a line diff against the sample would mark
  // nearly the whole file). Same line count: line by line; else what lies between the
  // common first and last lines.
  function markOwn(pl, rec, code) {
    const template = pl && pl.ok && own.templates.get(rec.roles.script);
    if (!template || P.file() !== "skill" || P.text("skill") !== code) return;
    const built = build(pl, own.table, rec, template, own.name);
    const a = built.code.split("\n"), b = String(code).split("\n");
    const marks = new Set(built.marks);
    if (a.length === b.length) a.forEach((l, k) => { if (l !== b[k]) marks.add(k + 1); });
    else {
      let i = 0;
      while (i < a.length && i < b.length && a[i] === b[i]) i++;
      let j = 0;
      while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
      for (let k = i; k < b.length - j; k++) marks.add(k + 1);
    }
    P.editor.mark([...marks].sort((x, y) => x - y), "changed");
  }
  async function adopt(entryId, value, source, skillText) {
    const rec = entries().find((e) => e.id === entryId);
    if (!rec || !rec.roles) return;
    const same = () => !!own.table && own.table.text === value;
    try {
      const orig = await P.originals(entryId);
      if (!orig) return;
      if (headerLine(orig.data) === headerLine(value)) {
        // The sample, edited. A link that brings the sample data (its file did not fit, or
        // it had none) ends the file in use: what it opens runs on the sample.
        if (source === "link" && own.table) { clearOwn(); own.touched.delete(entryId); }
        return;
      }
      if (own.table && !same() && source !== "link") {
        if (P.entry().id === entryId) { own.applied.delete(entryId); applyTo(rec, { run: P.isLive() }); }
        return;
      }
      if (!same()) {
        const table = parse(value);
        if (table.error) return;
        await prefetch();
        if (!same()) {
          own.table = table;
          own.name = "your file";
          // From a link: not the visitor's until Run draws it; a kept copy: as it was kept.
          own.mine = P.cleared("data", value);
          own.prefs = prefsFromCode(skillText);
          own.version++;
          own.lastHeader = headerLine(value);
          document.documentElement.dataset.owndata = "1";
        }
      }
      planAll();
      dimStrip();
      const pl = fits.get(entryId);
      own.touched.set(entryId, { skill: orig.skill, data: orig.data });
      if (pl && pl.ok) own.applied.set(entryId, `${own.version}|${JSON.stringify(pl.pick)}`);
      if (P.entry().id === entryId) {
        showMapper(pl, rec);
        hideSampleChrome(!!(pl && pl.ok));
        markOwn(pl, rec, skillText);
        // The chart shown is the sample's pre-render until your code runs: dim it.
        if (!P.isLive() && pl && pl.ok) $("out").classList.add("od-wait");
      }
    } catch { /* offline or gone: the texts still run as they came */ }
  }

  P.on("text", ({ entry, file, value, source }) => {
    if ((source === "session" || source === "link") && file === "data" && typeof value === "string") { adopt(entry, value, source, P.text("skill")); return; }
    if (own.applying || source === "owndata") return;
    if (source === "reset") {
      if (own.table) clearOwn();
      own.touched.delete(P.entry().id);
      own.lastHeader = headerLine(P.text("data"));
      return;
    }
    if (file === "data" && source === "edit" && own.table) {
      // Edits to the data keep the mapping, and the table follows the text, so a later
      // re-map or chart switch keeps them (parsed after a pause: a file can be 2 MB).
      clearTimeout(own.editTimer);
      own.editTimer = setTimeout(() => {
        const text = P.text("data");
        if (!own.table || headerLine(text) !== own.lastHeader) return;
        const t = parse(text);
        if (!t.error) own.table = t;
      }, 400);
    }
  });
  P.on("result", (r) => { if (r.script === "skill") { drawn.add(r.entry); $("out").classList.remove("od-wait"); } });
  P.on("error", (r) => { if (r.script === "skill") $("out").classList.remove("od-wait"); });

  // Pasting a CSV with a new header into the data tab makes it your data.
  const code = $("code");
  code.addEventListener("paste", () => {
    if (P.file() !== "data") return;
    const before = headerLine(P.text("data"));
    setTimeout(() => {
      const text = P.text("data");
      if (headerLine(text) === before && own.table) return;
      if (headerLine(text) !== before) useText(text, "pasted.csv", P.cleared("data", text));
    }, 0);
  });

  pick.addEventListener("click", () => picker.click());
  picker.addEventListener("change", () => { const f = picker.files && picker.files[0]; picker.value = ""; useFile(f); });

  // The page-wide drop target: a calm overlay while a file is dragged over the window.
  let depth = 0;
  const hasFiles = (e) => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes("Files");
  const showDrop = (on) => {
    drop.hidden = !on;
    document.documentElement.classList.toggle("od-dragging", on);
  };
  window.addEventListener("dragenter", (e) => { if (!hasFiles(e)) return; depth++; showDrop(true); });
  window.addEventListener("dragover", (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; });
  window.addEventListener("dragleave", (e) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth || !e.relatedTarget) showDrop(false); });
  window.addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    showDrop(false);
    useFile(e.dataTransfer.files && e.dataTransfer.files[0]);
  });
  window.addEventListener("keydown", (e) => { if (e.key === "Escape" && !drop.hidden) { depth = 0; showDrop(false); } });

  window.OwnData = Object.assign(core, { useText, state: own, fits: () => fits });
})();
