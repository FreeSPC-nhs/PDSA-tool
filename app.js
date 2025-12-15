// ---------- storage ----------
const STORAGE_KEY = "pdsa_ramps_v1";

function loadAll() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? []; }
  catch { return []; }
}
function saveAll(ramps) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(ramps));
}
function uid() {
  return "ramp-" + crypto.getRandomValues(new Uint32Array(2)).join("-");
}

// ---------- state ----------
let ramps = loadAll();
let currentId = ramps[0]?.id ?? null;

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);

const rampList = $("rampList");
const rTitle = $("rTitle");
const rHypothesis = $("rHypothesis");
const rPrediction = $("rPrediction");
const rMeasures = $("rMeasures");
const cycleList = $("cycleList");
const vizWrap = $("vizWrap");

$("btnNewRamp").onclick = () => {
  const ramp = {
    id: uid(),
    title: "New PDSA ramp",
    hypothesis: "",
    prediction: "",
    measures: [],
    cycles: [],
    updatedAt: new Date().toISOString()
  };
  ramps.unshift(ramp);
  currentId = ramp.id;
  persistAndRender();
};

$("btnClear").onclick = () => {
  if (!confirm("Clear all PDSA ramps from this browser?")) return;
  ramps = [];
  currentId = null;
  saveAll(ramps);
  render();
};

$("btnExport").onclick = () => {
  const data = JSON.stringify(ramps, null, 2);
  const blob = new Blob([data], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "pdsa-ramps.json";
  a.click();
  URL.revokeObjectURL(a.href);
};

$("fileImport").onchange = async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const txt = await file.text();
  const imported = JSON.parse(txt);
  if (!Array.isArray(imported)) {
    alert("Import file must be an array of ramps.");
    return;
  }
  // merge by id (imported takes precedence)
  const byId = new Map(ramps.map(r => [r.id, r]));
  for (const r of imported) byId.set(r.id, r);
  ramps = Array.from(byId.values()).sort((a,b) => (b.updatedAt||"").localeCompare(a.updatedAt||""));
  currentId = ramps[0]?.id ?? null;
  persistAndRender();
  e.target.value = "";
};

$("btnAddCycle").onclick = () => {
  const ramp = currentRamp();
  if (!ramp) return;

  const last = ramp.cycles[ramp.cycles.length - 1];
  const n = (last?.n ?? 0) + 1;

  // simple carry-forward rules:
  // - new PLAN defaults to last ACT (common) or last PLAN if no ACT
  const seedPlan = last?.act?.trim() ? last.act : (last?.plan ?? "");

  ramp.cycles.push({
    n,
    plan: seedPlan,
    do: "",
    study: "",
    act: ""
  });
  touch(ramp);
  persistAndRender();
};

$("btnRender").onclick = () => {
  const ramp = currentRamp();
  if (!ramp) return;
  vizWrap.innerHTML = "";
  vizWrap.appendChild(renderRampSvg(ramp));
};

$("btnDownloadSvg").onclick = () => {
  const svg = vizWrap.querySelector("svg");
  if (!svg) { alert("Render the ramp first."); return; }
  const blob = new Blob([svg.outerHTML], { type: "image/svg+xml" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "pdsa-ramp.svg";
  a.click();
  URL.revokeObjectURL(a.href);
};

// ---------- helpers ----------
function currentRamp() {
  return ramps.find(r => r.id === currentId) ?? null;
}
function touch(ramp) {
  ramp.updatedAt = new Date().toISOString();
}
function persistAndRender() {
  saveAll(ramps);
  render();
}

function parseMeasures(text) {
  return text
    .split("\n")
    .map(l => l.trim())
    .filter(Boolean)
    .map(line => {
      const [name="", definition="", target=""] = line.split("|").map(s => s.trim());
      return { name, definition, target };
    });
}

function measuresToText(measures) {
  return (measures ?? [])
    .map(m => `${m.name ?? ""} | ${m.definition ?? ""} | ${m.target ?? ""}`.trim())
    .join("\n");
}

// ---------- render UI ----------
function render() {
  // ramp list
  rampList.innerHTML = "";
  for (const r of ramps) {
    const li = document.createElement("li");
    li.textContent = r.title || "(untitled)";
    li.className = (r.id === currentId) ? "active" : "";
    li.onclick = () => { currentId = r.id; render(); };
    rampList.appendChild(li);
  }

  const ramp = currentRamp();
  const disabled = !ramp;
  [rTitle, rHypothesis, rPrediction, rMeasures].forEach(el => el.disabled = disabled);
  $("btnAddCycle").disabled = disabled;
  $("btnRender").disabled = disabled;

  if (!ramp) {
    rTitle.value = "";
    rHypothesis.value = "";
    rPrediction.value = "";
    rMeasures.value = "";
    cycleList.innerHTML = "";
    vizWrap.innerHTML = "<div class='small'>Create a ramp to begin.</div>";
    return;
  }

  // fields
  rTitle.value = ramp.title ?? "";
  rHypothesis.value = ramp.hypothesis ?? "";
  rPrediction.value = ramp.prediction ?? "";
  rMeasures.value = measuresToText(ramp.measures);

  // field listeners (overwrite each render safely)
  rTitle.oninput = () => { ramp.title = rTitle.value; touch(ramp); persistAndRender(); };
  rHypothesis.oninput = () => { ramp.hypothesis = rHypothesis.value; touch(ramp); persistAndRender(); };
  rPrediction.oninput = () => { ramp.prediction = rPrediction.value; touch(ramp); persistAndRender(); };
  rMeasures.oninput = () => { ramp.measures = parseMeasures(rMeasures.value); touch(ramp); persistAndRender(); };

  // cycles
  cycleList.innerHTML = "";
  for (const c of ramp.cycles) {
    const card = document.createElement("div");
    card.className = "cycle-card";
    card.innerHTML = `
      <header>
        <h3>Cycle ${c.n}</h3>
        <button data-del="${c.n}">Delete</button>
      </header>
      <label>PLAN<textarea data-k="plan">${escapeHtml(c.plan ?? "")}</textarea></label>
      <label>DO<textarea data-k="do">${escapeHtml(c.do ?? "")}</textarea></label>
      <label>STUDY<textarea data-k="study">${escapeHtml(c.study ?? "")}</textarea></label>
      <label>ACT<textarea data-k="act">${escapeHtml(c.act ?? "")}</textarea></label>
      <div class="small">Tip: ACT often becomes the starting PLAN for the next cycle.</div>
    `;
    // wire inputs
    card.querySelectorAll("textarea").forEach(t => {
      t.addEventListener("input", () => {
        const k = t.dataset.k;
        c[k] = t.value;
        touch(ramp);
        saveAll(ramps);
      });
    });
    // delete
    card.querySelector("button[data-del]").onclick = () => {
      ramp.cycles = ramp.cycles.filter(x => x.n !== c.n);
      // re-number
      ramp.cycles.forEach((x, i) => x.n = i + 1);
      touch(ramp);
      persistAndRender();
    };

    cycleList.appendChild(card);
  }

  if (ramp.cycles.length === 0) {
    cycleList.innerHTML = "<div class='small'>No cycles yet. Click “Add next cycle”.</div>";
  }
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;");
}

// ---------- SVG visual ----------
function renderRampSvg(ramp) {
  const padding = 20;
  const cardW = 320;
  const cardH = 160;
  const gap = 30;

  const n = Math.max(1, ramp.cycles.length);
  const width = padding * 2 + cardW + (n - 1) * (cardW * 0.15 + gap);
  const height = padding * 2 + cardH + (n - 1) * 60 + 80;

  const svg = el("svg", { width, height, viewBox: `0 0 ${width} ${height}` });
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");

  // title
  svg.appendChild(textEl(20, 26, ramp.title || "PDSA Ramp", 18, true));
  svg.appendChild(textEl(20, 48, `Hypothesis: ${short(ramp.hypothesis, 120)}`, 12));
  svg.appendChild(textEl(20, 66, `Prediction: ${short(ramp.prediction, 120)}`, 12));

  // ramp line
  const startX = padding;
  const startY = height - padding - 10;
  const endX = width - padding;
  const endY = padding + 80;
  svg.appendChild(el("line", {
    x1: startX, y1: startY, x2: endX, y2: endY,
    stroke: "#999", "stroke-width": 2
  }));

  // cards stepping up along line
  ramp.cycles.forEach((c, i) => {
    const x = padding + i * (cardW * 0.15 + gap);
    const y = (height - padding - cardH - 20) - i * 60;

    svg.appendChild(el("rect", {
      x, y, width: cardW, height: cardH, rx: 14, ry: 14,
      fill: "#fff", stroke: "#ccc"
    }));

    svg.appendChild(textEl(x + 14, y + 26, `Cycle ${c.n}`, 14, true));
    svg.appendChild(textEl(x + 14, y + 48, `PLAN: ${short(c.plan, 90)}`, 12));
    svg.appendChild(textEl(x + 14, y + 68, `DO: ${short(c.do, 90)}`, 12));
    svg.appendChild(textEl(x + 14, y + 88, `STUDY: ${short(c.study, 90)}`, 12));
    svg.appendChild(textEl(x + 14, y + 108, `ACT: ${short(c.act, 90)}`, 12));
  });

  return svg;
}

function short(s, max) {
  const t = (s || "").replace(/\s+/g, " ").trim();
  if (!t) return "(blank)";
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}
function el(tag, attrs) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}
function textEl(x, y, content, size = 12, bold = false) {
  const t = el("text", { x, y, "font-size": size, fill: "#111" });
  if (bold) t.setAttribute("font-weight", "700");
  t.textContent = content;
  return t;
}

// boot
render();
