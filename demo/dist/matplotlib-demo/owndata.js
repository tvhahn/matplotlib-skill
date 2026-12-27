// Commented source: demo/src/js/owndata.js in the matplotlib-skill repository.
"use strict";

(() => {
  const MAX_BYTES = 2 * 1024 * 1024;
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

  function sniffSep(text) {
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
    if (body.some((r) => r.length > width)) return { error: "ragged" };
    const cols = names.map((name, k) => ({ name, values: body.map((r) => (k < r.length ? r[k] : "")) }));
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
    table.profile = profile(table);
    if (!table.profile.some((p) => p.type !== "empty")) return { error: "junk" };
    if (width === 1 && table.profile[0].type === "text" && table.profile[0].levels > 0.9 * body.length) return { error: "nochart" };
    return table;
  }

  const toNum = (v, decimal) => Number(decimal === "," ? v.replace(",", ".") : v);
  function isDate(v) {
    if (ISO_DATE.test(v)) {
      const m = v.match(/^\d{4}-(\d{1,2})(?:-(\d{1,2}))?/);
      return +m[1] >= 1 && +m[1] <= 12 && (!m[2] || (+m[2] >= 1 && +m[2] <= 31));
    }
    if (OTHER_DATE.some((re) => re.test(v))) return !/[A-Za-z]/.test(v) || MONTHS.test(v.replace(/^\d{1,2} /, ""));
    return false;
  }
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
        p.year = integer && min >= 1000 && max <= 2200 && (/year|yr|season/i.test(c.name) || max - min + 1 <= 10 * p.levels);
        p.binary = integer && min >= 0 && max <= 1 && p.levels <= 2;
        p.unit = min >= 0 && max <= 1;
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

  const distinct = (p) => p.levels >= p.rows - p.missing;
  const isCode = (p) => p.type === "number" && p.integer && !p.id && !UNIT.test(p.name) &&
    p.levels <= Math.max(2, 0.5 * (p.rows - p.missing));
  function typeOk(word, p) {
    switch (word) {
      case "number": return p.type === "number" && !p.id;
      case "label": return p.type === "text" || p.type === "bool" || isCode(p);
      case "year": return p.type === "number" && p.year;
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
  function score(spec, p) {
    const words = String(spec.type).split("|");
    const at = words.findIndex((w) => typeOk(w, p));
    if (at < 0) return -1;
    const [lo, hi] = levelsRange(spec);
    const lv = p.type === "date" && words[0] !== "date" ? p.years : p.levels;
    if (lv < lo || lv > hi) return -1;
    if (spec.ge != null && p.type === "number" && p.min < spec.ge) return -1;
    if (spec.chars != null && p.chars > spec.chars) return -1;   // labels along x must fit
    let s = 100 - 10 * at;                             // the earlier type word, the better
    if (spec.hint && new RegExp(spec.hint, "i").test(p.name)) s += 1000;
    const word = words[at];
    if (word === "label") {
      if (p.type === "number") s -= 40;                // text names before integer codes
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
      return spec.named ? ranked.filter((c) => new RegExp(spec.hint, "i").test(c)) : ranked;
    };
    const extraOf = (spec) => (spec.optional ? [spec.optional === "count" ? "count" : null] : []);
    const all = fieldsOf(roles).map(([f, spec]) => ({ f, spec, cands: spec.many ? null : candsOf(spec) }));
    const held = (x) => Object.prototype.hasOwnProperty.call(prefs, x.f) && x.cands &&
      [...x.cands, ...extraOf(x.spec)].includes(prefs[x.f]);
    const used = new Set(all.filter((x) => held(x) && prefs[x.f] != null && prefs[x.f] !== "count").map((x) => prefs[x.f]));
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
    if (roles.repeats) {
      const by = roles.repeats.by.filter((f) => pick[f] != null);
      const counts = new Map();
      for (const o of rows) { const k = keyOf(o, by); counts.set(k, (counts.get(k) || 0) + 1); }
      const ok = [...counts.values()].filter((c) => c >= roles.repeats.min).length;
      if (ok < Math.max(1, 0.5 * counts.size)) return `needs ${roles.repeats.min}+ rows per ${by.join(" and ")}`;
    }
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

  function plan(rec, table, prefs) {
    const roles = rec && rec.roles;
    if (!roles) return { ok: false, reason: rec && rec.data_kind === "npz" ? "draws its own binary data" : "has no data mapping" };
    const a = planOne(roles, table, prefs);
    if (a.ok || !roles.alt) return a;
    const b = planOne({ ...roles.alt, script: roles.script }, table, prefs);
    return b.ok ? b : a;
  }

  const groupOf = (rec) => rec.group || String(rec.pattern_file || "").replace(/\.md$/, "");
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
  function land(entries, fits, table, rec) {
    const here = rec && fits.get(rec.id);
    if (here && here.ok) return rec;
    return (rec && entries.find((e) => groupOf(e) === groupOf(rec) && fits.get(e.id) && fits.get(e.id).ok)) || best(entries, fits, table);
  }

  const py = (s) => JSON.stringify(String(s));
  function words(name) {
    return String(name).replace(/[{}]/g, "").replace(/([a-z])([A-Z])(?=[a-z])/g, (m, x, y) => `${x} ${y.toLowerCase()}`).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();
  }
  const SMALL = new Set(["a", "an", "and", "as", "at", "by", "for", "in", "of", "on", "or", "per", "the", "to", "vs"]);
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
  const lit = (s) => String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\x00-\x1f\x7f\x85\u2028\u2029]/g, " ").replace(/\$/g, "\\\\$");
  const fmtFor = (p) => (!p || p.type !== "number" ? ".1f" : p.unit && !p.binary ? ".0%" : Math.max(Math.abs(p.min), Math.abs(p.max)) < 10 ? ".2f" : Math.max(Math.abs(p.min), Math.abs(p.max)) < 100 ? ".1f" : ",.0f");
  const PCT = /(%|pct|percent|share|rate)/i;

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
      if (p.type === "number" && p.year && words_[0] === "date") return `pd.to_datetime(${s}.astype("Int64").astype(str), format="%Y", errors="coerce")`;
      if (p.type === "number" && !p.clean && !words_.includes("label")) return `pd.to_numeric(${s}, errors="coerce")`;
      if (p.type === "bool" && words_.includes("label")) {
        const w = words(unitOf(c)[0]).toLowerCase();
        return `${s}.map({True: ${py(w.charAt(0).toUpperCase() + w.slice(1))}, False: ${py("Not " + w)}})`;
      }
      return s;
    };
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

  function build(pl, table, rec, template, fileName) {
    const head = [
      `# ${rec.pattern} template from skills/matplotlib/patterns/${rec.pattern_file} (block ${rec.block}),`,
      `# run on your file. Lines marked '# your data:' and the block below are the only changes.`,
    ];
    const block = adapter(pl, table, rec, fileName);
    block.push("# --- end of your data ---", "");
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
  const sampleTag = document.createElement("span");
  sampleTag.className = "od-sample";
  sampleTag.textContent = "sample data";
  sampleTag.hidden = true;
  const formName = section.querySelector(".pg-form");
  if (formName) formName.after(sampleTag);

  const entries = () => (P.manifest() ? P.manifest().entries.filter((e) => e.playground !== false) : []);
  const headerLine = (text) => String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0];
  const isPlate = (rec) => !!rec && rec.kind === "plate";
  function say(text) {
    msg.textContent = text || "";
    msg.hidden = !text;
    row.hidden = !own.table && !text;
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
  const prefetch = () => Promise.all(entries().filter((e) => e.roles).map(templateOf));

  let fits = new Map(); // entry id -> plan
  function planAll() {
    fits = new Map(entries().map((e) => [e.id, plan(e, own.table, own.prefs)]));
  }
  const groupFits = (g) => entries().filter((e) => groupOf(e) === g && fits.get(e.id).ok);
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

  function prefsWith(f, c) {
    const next = { ...own.prefs, [f]: c };
    if (c != null && c !== "count") for (const g of Object.keys(next)) if (g !== f && next[g] === c) delete next[g];
    return next;
  }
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

  function applyTo(rec, { run }) {
    if (!own.table || !rec || !rec.id) return false;
    const pl = fits.get(rec.id) || plan(rec, own.table, own.prefs);
    own.plan = pl;
    showMapper(pl, rec);
    hideSampleChrome(pl.ok);
    if (!pl.ok) { restore(rec.id, { run }); return false; }
    const template = own.templates.get(rec.roles.script);
    if (template == null) return false;
    const sig = `${own.version}|${JSON.stringify(pl.pick)}`;
    if (own.applied.get(rec.id) === sig && own.touched.has(rec.id)) return true;
    if (!own.touched.has(rec.id)) own.touched.set(rec.id, { skill: P.text("skill"), data: P.text("data") });
    own.applied.set(rec.id, sig);
    const { code, marks } = build(pl, own.table, rec, template, own.name);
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
  function restore(id, { run } = {}) {
    const saved = own.touched.get(id);
    if (!saved || P.entry().id !== id) return;
    own.touched.delete(id);
    own.applied.delete(id);
    own.applying = true;
    try {
      P.setText("data", saved.data, { source: "owndata", origin: "none" });
      own.lastHeader = headerLine(saved.data);
      P.setText("skill", saved.skill, { source: "owndata", run: !!run, reason: "api", origin: "none" });
    } finally { own.applying = false; }
  }
  function hideSampleChrome(hide) {
    const rec = P.entry();
    const before = !!(rec && rec.variants && rec.variants.before);
    for (const id of ["tab-before", "switch"]) { const el = $(id); if (el) el.hidden = hide || !before; }
    const presets = section.querySelector(".presets");
    if (presets) presets.hidden = hide || !(rec && rec.presets && rec.presets.length);
    if (hide && P.file() === "before") P.showFile("skill");
  }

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
    if (!P.isLive()) $("out").classList.add("od-wait");
    P.ensureLive("owndata").then(() => { if (!P.isLive()) $("out").classList.remove("od-wait"); });
    const rec = P.entry();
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

  stop.addEventListener("click", () => {
    if (!own.table) return;
    restore(P.entry().id, { run: P.isLive() });
    clearOwn();
    const pickShown = pick.isConnected && pick.getClientRects().length > 0;
    const thumb = [...section.querySelectorAll('#pg-pattern .thumb[aria-pressed="true"]')].find((t) => t.getClientRects().length > 0);
    (pickShown ? pick : thumb || $("code")).focus();
  });

  function moveTo(id) {
    own.moving = id;
    return P.selectEntry(id, { autoRun: false }).finally(() => { if (own.moving === id) own.moving = null; });
  }

  const drawn = new Set();
  const needsRun = (id) => P.isLive() && drawn.has(id);
  P.on("entry", ({ id, rec }) => {
    $("out").classList.remove("od-wait");
    if (own.table) {
      const pl = fits.get(id);
      if (pl && !pl.ok) {
        const sib = groupFits(groupOf(rec))[0];
        if (sib && sib.id !== id) { moveTo(sib.id); return; }
      }
      applyTo(rec, { run: needsRun(id) || (own.moving === id && P.isLive()) });
      if (pl && pl.ok && !P.isLive()) $("out").classList.add("od-wait");
      dimStrip();
    } else if (own.touched.has(id)) {
      restore(id, { run: needsRun(id) });
    }
  });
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
