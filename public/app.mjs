import { DEFAULT_GLOBAL, MAX_TYPES, defaultType, normalize, simulate } from "./model.mjs";
import { ConcentrationChart } from "./chart.mjs";

const renewalFields = [
  { key: "R0", label: "Baseline level", symbol: "R₀", min: 0.0001, max: 3 },
  { key: "Alpha", label: "Radiosensitive fraction", symbol: "α", min: 0, max: 1 },
  { key: "kRadR", label: "Rad. depletion", description: "Radiation-induced depletion rate in the replenishment compartment", symbol: "kRadR", min: 0, max: 3 },
];

const typeFields = [
  { key: "LS0", label: "Lymphatic baseline", description: "Baseline level in the lymphatic system", symbol: "LS₀", min: 0.0001, max: 2 },
  { key: "Bl0", label: "Blood baseline", description: "Baseline level in blood", symbol: "Bl₀", min: 0, max: 1 },
  { key: "kRadLS", label: "Rad. depletion", description: "Radiation-induced depletion rate in the lymphatic system", symbol: "kRadLS", min: 0, max: 3 },
  { key: "kRadBl", label: "Rad. depletion", description: "Radiation-induced depletion rate in blood", symbol: "kRadBl", min: 0, max: 3 },
  { key: "kNatL", label: "Natural depletion", description: "Natural depletion rate", symbol: "kNatL", min: 0, max: 3 },
  { key: "w", label: "Recirculation", description: "Recirculation rate from blood to the lymphatic system", symbol: "w", min: 0, max: 20 },
];

const compartments = [
  { key: "renewal", label: "Replenishment" },
  { key: "lymph", label: "Lymphatic system" },
  { key: "blood", label: "Blood" },
];

function formatAmount(value, relative, precise = false) {
  if (value !== 0 && Math.abs(value) < (relative ? 0.001 : 0.0001)) {
    return value.toExponential(2);
  }
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: relative ? 2 : 0,
    maximumFractionDigits: relative ? (precise ? 4 : 2) : (precise ? 6 : 4),
  }).format(value);
}

const $ = id => document.getElementById(id);
const countInput = $("type-count");
const editSelect = $("edit-type");
const plotSelect = $("plot-population");
const chart = new ConcentrationChart($("chart"), $("tooltip"), $("chart-reading"), formatAmount);
let globals = { ...DEFAULT_GLOBAL };
let typeCount = 2;
const overrides = new Map();
let relative = true;
let result;
let pendingFrame;

function getType(index) {
  return { ...defaultType(typeCount), ...overrides.get(index) };
}

function createFields(container, definitions, values, onChange) {
  const note = document.createElement("p");
  note.id = `${container.id}-note`;
  note.className = "field-note error";
  note.setAttribute("role", "status");
  note.hidden = true;
  const fields = definitions.map(({ key, label, description, symbol, min, max }) => {
    const group = document.createElement("div");
    group.className = "field";
    const name = document.createElement("label");
    const parameter = document.createElement("span");
    parameter.className = "symbol";
    parameter.textContent = symbol;
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "decimal";
    input.id = `param-${key}`;
    input.required = true;
    input.value = Number(values[key].toPrecision(8));
    input.setAttribute("aria-describedby", note.id);
    if (description) {
      name.title = description;
      input.setAttribute("aria-label", `${description} (${symbol})`);
    }
    name.htmlFor = input.id;
    name.append(label, parameter);
    input.addEventListener("input", () => {
      const decimal = input.value.trim().replace(",", ".");
      const value = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(decimal) ? Number(decimal) : NaN;
      const valid = value >= min && value <= max;
      input.setAttribute("aria-invalid", String(!valid));
      const invalid = container.querySelector('input[aria-invalid="true"]');
      note.hidden = !invalid;
      if (invalid) {
        const bounds = definitions.find(field => `param-${field.key}` === invalid.id);
        note.textContent = `Enter a value between ${formatAmount(bounds.min, false)} and ${formatAmount(bounds.max, false)} for ${bounds.symbol}.`;
      }
      if (valid) {
        onChange(key, value);
        scheduleSimulation();
      }
    });
    input.addEventListener("blur", () => {
      if (input.getAttribute("aria-invalid") === "false") input.value = input.value.trim().replace(",", ".");
    });
    group.append(name, input);
    return group;
  });
  container.replaceChildren(...fields, note);
}

function renderSettings() {
  createFields($("renewal-fields"), renewalFields, globals, (key, value) => { globals[key] = value; });
  renderTypeEditor();
}

function renderTypeEditor() {
  const index = Number(editSelect.value);
  createFields($("type-fields"), typeFields, getType(index), (key, value) => {
    overrides.set(index, { ...overrides.get(index), [key]: value });
  });
}

function updateTypeOptions() {
  const editing = Number(editSelect.value);
  const plotting = plotSelect.value;
  editSelect.replaceChildren();
  plotSelect.replaceChildren(new Option("All types (sum)", "all"));
  for (let index = 0; index < typeCount; index++) {
    const label = `Type ${index + 1}`;
    editSelect.add(new Option(label, index));
    plotSelect.add(new Option(label, index));
  }
  editSelect.value = String(Math.min(editing, typeCount - 1));
  plotSelect.value = plotting !== "" && plotting !== "all" && Number(plotting) < typeCount ? plotting : "all";
  countInput.value = typeCount;
  countInput.setAttribute("aria-invalid", "false");
  $("count-note").hidden = true;
  $("remove-type").disabled = typeCount === 1;
  $("add-type").disabled = typeCount === MAX_TYPES;
}

function changeTypeCount(count) {
  typeCount = count;
  updateTypeOptions();
  renderTypeEditor();
  scheduleSimulation();
}

function updateTimeControls() {
  for (const key of ["T", "Tmax"]) {
    const input = $(`time-${key}`);
    input.value = globals[key];
    $(`value-${key}`).value = globals[key];
    const min = Number(input.min);
    const fraction = (globals[key] - min) / (Number(input.max) - min);
    input.style.setProperty("--progress", `${fraction * 100}%`);
  }
  $("duration-note").hidden = globals.T < globals.Tmax;
}

function renderStats(series, end) {
  const cards = series.map(item => {
    const article = document.createElement("article");
    article.className = `stat ${item.key}`;
    const name = document.createElement("div");
    name.className = "stat-name";
    const dot = document.createElement("span");
    dot.className = "legend-dot";
    name.append(dot, item.label);
    const value = document.createElement("div");
    value.className = "stat-value";
    const units = document.createElement("small");
    const final = item.values?.at(-1);
    if (final === undefined) {
      value.textContent = "—";
      units.textContent = "zero baseline";
    } else {
      value.textContent = formatAmount(final, relative);
      units.textContent = relative ? "rel." : "model units";
    }
    value.append(" ", units);
    article.append(name, value);
    return article;
  });
  $("stats").replaceChildren(...cards);
  $("summary-time").textContent = `t = ${end}`;
  $("summary-title").parentElement.parentElement.hidden = cards.length === 0;
}

function renderResults() {
  if (!result) return;
  const selected = plotSelect.value;
  const population = selected === "all" ? result.combined : result.populations[Number(selected)];
  if (!population) return;
  const absolute = { renewal: result.renewal, ...population };
  const chosen = compartments
    .filter(({ key }) => $(`show-${key}`).checked)
    .map(item => ({
      ...item,
      values: relative ? normalize(absolute[item.key]) : absolute[item.key],
    }));
  const visible = chosen.filter(item => item.values !== null);
  const zero = chosen.filter(item => item.values === null);
  const end = result.times.at(-1);
  $("relative").setAttribute("aria-pressed", String(relative));
  $("absolute").setAttribute("aria-pressed", String(!relative));
  $("units-description").textContent = relative ? "1 = 100% of baseline" : "Values in model units";
  $("radiation-duration").textContent = `0–${Math.min(globals.T, end)}`;
  $("zero-note").hidden = zero.length === 0;
  $("zero-note").textContent = zero.length
    ? `${zero.map(item => item.label).join(", ")} has a zero baseline. Use absolute units to view its values.`
    : "";
  $("empty-chart").hidden = visible.length > 0;
  $("empty-chart").textContent = chosen.length ? "Switch to absolute units" : "Select compartments to plot";
  chart.setData({ times: result.times, series: visible, T: globals.T, relative });
  renderStats(chosen, end);
}

function scheduleSimulation() {
  if (pendingFrame !== undefined) return;
  pendingFrame = requestAnimationFrame(() => {
    pendingFrame = undefined;
    result = simulate(globals, Array.from({ length: typeCount }, (_, index) => getType(index)));
    renderResults();
  });
}

for (const key of ["T", "Tmax"]) {
  $(`time-${key}`).addEventListener("input", event => {
    globals[key] = event.currentTarget.valueAsNumber;
    updateTimeControls();
    scheduleSimulation();
  });
}

countInput.max = MAX_TYPES;
countInput.required = true;
$("count-note").textContent = `Enter a whole number from 1 to ${MAX_TYPES}.`;
countInput.addEventListener("blur", () => {
  const valid = countInput.validity.valid;
  countInput.setAttribute("aria-invalid", String(!valid));
  $("count-note").hidden = valid;
  if (valid && countInput.valueAsNumber !== typeCount) changeTypeCount(countInput.valueAsNumber);
});
countInput.addEventListener("keydown", event => {
  if (event.key === "Enter") countInput.blur();
});
$("remove-type").addEventListener("click", () => changeTypeCount(typeCount - 1));
$("add-type").addEventListener("click", () => changeTypeCount(typeCount + 1));
editSelect.addEventListener("change", renderTypeEditor);
plotSelect.addEventListener("change", renderResults);

for (const { key } of compartments) $(`show-${key}`).addEventListener("change", renderResults);
for (const id of ["relative", "absolute"]) {
  $(id).addEventListener("click", () => {
    relative = id === "relative";
    renderResults();
  });
}

$("reset").addEventListener("click", () => {
  globals = { ...DEFAULT_GLOBAL };
  overrides.clear();
  typeCount = 2;
  updateTimeControls();
  updateTypeOptions();
  renderSettings();
  scheduleSimulation();
});

$("about-button").addEventListener("click", () => $("about").showModal());

updateTimeControls();
updateTypeOptions();
renderSettings();
scheduleSimulation();
