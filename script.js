// Illustrative ratings, prices and inventory. Each order line uses one supplier.
const CATALOG = [];
const suppliers = ["North Grid", "Arc Supply", "Panel Works"];

function addPart(id, name, category, supply, maxV, ampCapacity, price, rating, stock = [5, 3, 8]) {
  const offers = suppliers.map((supplier, index) => ({
    supplier, stock: stock[index], price: price + [0, 4, 9][index]
  }));
  const best = offers.find(o => o.stock > 0) || offers[0];
  CATALOG.push({ id, name, category, supply, maxV, ampCapacity, rating, offers,
    price: best.price, supplier: best.supplier, stock: best.stock });
}

addPart("BRK-DC160", "2P DC MCCB Breaker", "breaker", "DC", 250, 160, 145, "160 A / 250 V DC", [2, 4, 6]);
addPart("BRK-DC125", "2P Compact DC Breaker", "breaker", "DC", 250, 125, 88, "125 A / 250 V DC");
addPart("BUS-CU150", "Tinned Copper Busbar Kit", "busbar", "DC", 250, 150, 110, "150 A / 250 V DC");
addPart("BUS-CU100", "Copper Distribution Bar", "busbar", "DC", 250, 100, 68, "100 A / 250 V DC");
addPart("BUS-CU200", "Copper Busbar Kit", "busbar", "DC", 250, 200, 135, "200 A / 250 V DC", [0, 3, 6]);
addPart("SPD-1000V", "DC Surge Protection Device", "protection", "DC", 1000, null, 75, "40 kA / 1000 V DC");
addPart("FUSE-160A", "NH00 gPV Solar Fuse Link", "protection", "DC", 1000, 160, 54, "160 A / 1000 V DC");
addPart("ENC-IP65", "Weatherproof Steel Enclosure", "enclosure", "any", null, null, 165, "IP65 / DIN Rail");

for (const [mode, volts, poles] of [["1P", 250, 2], ["3P", 415, 4]]) {
  for (const amps of [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160]) {
    addPart(`BRK-${mode}-${amps}`, `${poles}-pole AC breaker`, "breaker", mode, volts,
      amps, poles * 12 + amps, `${amps} A / ${volts} V AC`);
  }
  const busbarRatings = mode === "1P" ? [32, 40, 63, 100, 160, 200] : [63, 100, 160, 200];
  for (const amps of busbarRatings) {
    const stock = amps === 32 ? [5, 0, 4] : [0, 4, 8];
    addPart(`BUS-${mode}-${amps}`, "AC distribution busbar", "busbar", mode, volts,
      amps, poles * 10 + Math.ceil(amps / 2), `${amps} A / ${volts} V AC`, stock);
  }
  addPart(`SPD-${mode}`, "AC surge protection device", "protection", mode, volts,
    null, 48 + poles * 8, `40 kA / ${volts} V AC`, [0, 0, 5]);
}

const state = {
  loadKw: 5, busVolt: 48, ambientTemp: 40, budgetUsd: 800,
  supply: "DC", pf: 0.9, calc: null,
  bom: [],
  config: {}
};

const byId = id => document.getElementById(id);
const { computeProtection, withinTolerance, standardAmps } = globalThis.VoltCalc;
let lastClaim = "";
let voltageEdited = false;
const defaultVolts = { DC: 48, "1P": 230, "3P": 400 };

function updateSupplyControls() {
  const supply = byId("supply").value;
  byId("pf").disabled = supply === "DC";
  if (byId("voltageLabel")) byId("voltageLabel").textContent = supply === "3P" ? "Voltage (V, line-to-line)" : "Voltage (V)";
}

function setClaim(text) {
  lastClaim = text;
  byId("verifyBtn").disabled = !text.trim();
}

const localActions = {
  website_calculate_protection: calculateWithTrace,
  website_add_to_bom: addToBom,
  website_swap_bom_item: (oldId, newId, reason = "Optimized") => swapBomItem(oldId, newId, reason),
  website_search_catalog: (category = "", maxPrice = Infinity) =>
    CATALOG.filter(item => (!category || item.category === category) && item.price <= Number(maxPrice)),
  website_get_bom_summary: () => ({
    calculation: state.calc, budgetUsd: state.budgetUsd, totalUsd: getBomTotal(), items: state.bom
  })
};

function getAction(name) {
  return typeof window[name] === "function" ? window[name] : localActions[name];
}

function calculateProtection(kw, volt, temp, supply = state.supply, pf = state.pf) {
  startRun(kw, volt, supply, state.budgetUsd);
  kw = Number(kw);
  volt = Number(volt);
  temp = Number(temp);
  pf = supply === "DC" ? state.pf : Number(pf);
  const calc = computeProtection(kw, volt, temp, supply, pf);
  Object.assign(state, { loadKw: kw, busVolt: volt, ambientTemp: temp, supply, pf });
  state.calc = calc;

  byId("calcError").textContent = "";
  byId("sizing").hidden = false;
  renderCalculator();
  return state.calc;
}

function breakerRating(items) {
  return items.reduce((rating, p) => p.category === "breaker"
    ? Math.max(rating, p.ampCapacity) : rating, state.calc.nextBreakerA || 0);
}

function matchesSupply(part) {
  return part.supply === "any" ||
    (part.supply === state.supply && state.busVolt <= part.maxV);
}

function isCompatible(part, items = state.bom) {
  if (!part || !matchesSupply(part)) return false;
  // Enclosures and surge devices have no continuous-load ampacity in this demo.
  if (part.ampCapacity === null) return true;
  if (!state.calc?.nextBreakerA) return false;
  const needed = part.category === "busbar" ? breakerRating(items) : state.calc.nextBreakerA;
  return part.ampCapacity >= needed;
}

function refreshMargin() {
  const breakers = state.bom.filter(p => p.category === "breaker");
  let status = "Pending \u2014 select a breaker in the BOM";
  if (breakers.length) {
    if (state.bom.some(p => !matchesSupply(p))) status = "Incompatible supply or voltage";
    else if (breakers.some(p => !isCompatible(p))) status = "Rejected \u2014 undersized breaker";
    else if (state.bom.some(p => p.category === "busbar" && !isCompatible(p)))
      status = "Rejected - busbar rated below breaker";
    else if (state.bom.some(p => !isCompatible(p))) status = "Rejected \u2014 undersized protection";
    else if (!state.bom.some(p => p.category === "busbar")) status = "Pending \u2014 select a matching busbar";
    else status = "Current margin met \u2014 check conductor coordination";
  }
  state.calc.safetyStatus = status;
  byId("outSafety").textContent = status;
}

function conductorText() {
  // The old conductor size table was only a placeholder.
  return "Ampacity must be at least the breaker rating. Engineer to specify.";
}

function renderSteps() {
  const c = state.calc;
  const terms = { DC: "", "1P": " \u00d7 " + state.pf, "3P": " \u00d7 " + state.pf + " \u00d7 \u221a3" };
  const steps = [
    state.supply + " current = " + state.loadKw * 1000 + " W \u00f7 (" + state.busVolt + " V" + terms[state.supply] + ") = " + c.currentA + " A",
    "Continuous margin = " + c.currentA + " \u00d7 1.25 = " + c.marginA + " A",
    "Simplified derating adds 0.6% per \u00b0C above 35 \u00b0C. At " + state.ambientTemp + " \u00b0C, factor \u2248 " + c.factor.toFixed(5) + ". Adjusted target = " + c.marginA + " \u00f7 factor = " + c.breakerTargetA + " A",
    "Next standard breaker \u2014 " + (c.nextBreakerA ? c.nextBreakerA + " A" : "outside listed range"),
    "Conductor: " + conductorText()
  ];
  byId("steps").replaceChildren(...steps.map(text => {
    const item = document.createElement("li");
    item.textContent = text;
    return item;
  }));
}

function verifyClaim(claim = lastClaim) {
  const c = state.calc;
  const checks = [
    ["breakerA", "Breaker", c.nextBreakerA, /breaker(?: rating)?\s*(?:is|of|:|=)?\s*(-?\d+(?:\.\d+)?)\s*A\b|(-?\d+(?:\.\d+)?)\s*A(?:mps?)?\s+(?:DC |AC )?breaker\b/i],
    ["marginA", "Continuous margin", c.marginA, /margin\s*(?:is|of|:|=)?\s*(-?\d+(?:\.\d+)?)\s*A\b/i],
    ["currentA", "Current", c.currentA, /current\s*(?:is|of|:|=)?\s*(-?\d+(?:\.\d+)?)\s*A\b/i],
    ["totalUsd", "BOM total", getBomTotal(), /(?:BOM total|total(?: cost)?|BOM cost)\s*(?:is|of|:|=)?\s*(?:USD|\$)?\s*(-?\d+(?:\.\d+)?)/i],
    ["budgetUsd", "Budget", state.budgetUsd, /budget\s*(?:is|of|:|=)?\s*(?:USD|\$)?\s*(-?\d+(?:\.\d+)?)/i]
  ];
  const text = typeof claim === "string" ? claim.replace(/[*_~\x60]|,(?=\d{3}\b)/g, "") : "";
  const lines = [], corrections = [];
  for (const [key, label, expected, pattern] of checks) {
    const match = text.match(pattern);
    const actual = match ? Number(match[1] ?? match[2]) :
      claim?.[key] ?? (key === "totalUsd" ? claim?.bomTotalUsd : undefined);
    if (actual === undefined) continue;
    const format = n => !Number.isFinite(n) ? "unavailable" :
      key.endsWith("Usd") ? "$" + n.toFixed(2) : n + " A";
    const ok = withinTolerance(actual, expected, key === "breakerA" ? 0 : 0.005);
    lines.push(label + ": " + format(actual) + (ok ? " (match)" : " (rejected)"));
    if (!ok) corrections.push(label + " " + (expected === null ? "outside listed range" : format(expected)));
  }
  const rejected = corrections.length > 0;
  if (rejected) lines.unshift("Rejected");
  if (rejected) lines.push("Corrected: " + corrections.join(", "));
  const result = lines.join("\n") || "No recognizable claims to check.";
  byId("correctedBadge").hidden = !rejected;
  byId("verdict").className = rejected ? "status-bad" : "";
  byId("verdict").textContent = result;
  renderSummary(rejected ? "Corrected" : lines.length ? "Matched" : "No claim checked");
  trace("Verifier", result);
  return result;
}

function quote(part, qty = 1) {
  if (!part || !Number.isSafeInteger(qty) || qty < 1) return null;
  const offer = part.offers.filter(o => o.stock >= qty).sort((a, b) => a.price - b.price)[0];
  return offer ? { ...part, ...offer, qty } : null;
}

function stockFailure(id) {
  const error = "Insufficient mock stock for " + id + ". BOM unchanged.";
  trace("Stock", error);
  return { ok: false, error };
}

function addToBom(partId, qty = 1) {
  if (!Number.isSafeInteger(qty) || qty < 1) return { ok: false };
  const existing = state.bom.find(p => p.id === partId);
  const line = quote(CATALOG.find(p => p.id === partId), (existing?.qty || 0) + qty);
  if (!line) return stockFailure(partId);
  if (existing) Object.assign(existing, line);
  else state.bom.push(line);
  trace("BOM", "Add " + qty + " \u00d7 " + partId + " \u00b7 " + line.supplier);
  renderBom();
  return { ok: true, total: getBomTotal() };
}

function swapBomItem(oldId, newId, reason = "Negotiated") {
  const old = state.bom.find(p => p.id === oldId);
  if (!old || oldId === newId) return { ok: false };
  const existing = state.bom.find(p => p.id === newId);
  const line = quote(CATALOG.find(p => p.id === newId), old.qty + (existing?.qty || 0));
  if (!line) return stockFailure(newId);
  state.bom = state.bom.filter(p => p.id !== newId).map(p => p === old ? line : p);
  trace("BOM", oldId + " \u2192 " + newId + " \u00b7 " + reason);
  renderBom();
  return { ok: true, total: getBomTotal() };
}

function removeBomItem(partId) {
  trace("BOM", "Remove " + partId);
  state.bom = state.bom.filter((i) => i.id !== partId);
  renderBom();
}

function getBomTotal() {
  return Number(state.bom.reduce((s, i) => s + i.price * i.qty, 0).toFixed(2));
}

function renderCalculator() {
  document.getElementById("loadKw").value = state.loadKw;
  document.getElementById("busVolt").value = state.busVolt;
  document.getElementById("ambientTemp").value = state.ambientTemp;
  document.getElementById("budgetUsd").value = state.budgetUsd;
  document.getElementById("outCurrent").textContent = `${state.calc.currentA} A`;
  document.getElementById("outBreaker").textContent = `${state.calc.breakerTargetA} A`;
  byId("outCable").textContent = conductorText();
  byId("phaseHint").hidden = !(state.supply === "1P" && state.calc.currentA > 100);
  if (byId("demoBudget")) byId("demoBudget").textContent = state.budgetUsd;
  byId("supply").value = state.supply;
  byId("pf").value = state.pf;
  updateSupplyControls();
  renderSteps();
  renderBom();
}

function calculateWithTrace(...args) {
  const result = calculateProtection(...args);
  trace("Sizing", state.supply + " \u00b7 target " + state.calc.breakerTargetA + " A \u00b7 " + (state.calc.nextBreakerA ? state.calc.nextBreakerA + " A standard" : "outside range"));
  return result;
}

let runNumber = 0;
// Manual calculations invalidate pending replies without counting as workflows.
let calculationVersion = 0;
let nestedRun = false;

function runHeader(kw, volt, supply, budget) {
  return "Run " + runNumber + " | " + kw + " kW, " + volt + " V, " +
    supply + ", budget $" + budget;
}

function startRun(kw, volt, supply, budget) {
  if (!nestedRun) {
    invalidateRequest();
    showMode("Local calculator only");
  }
  const header = document.createElement("li");
  header.textContent = runHeader(kw, volt, supply, budget);
  byId("trace").replaceChildren(header);
  setClaim("");
  byId("verdict").textContent = "";
  byId("correctedBadge").hidden = true;
}

// Only synchronous tool dispatch can reuse the caller's run number.
function inCurrentRun(action) {
  const previous = nestedRun;
  nestedRun = true;
  try {
    return action();
  } finally {
    nestedRun = previous;
  }
}

function trace(actor, message) {
  const list = byId("trace");
  const item = document.createElement("li");
  item.textContent = actor + " | " + message;
  list.append(item);
  while (list.children.length > 30) list.children[1].remove();
  list.scrollTop = list.scrollHeight;
  console.info("[VoltAgent]", item.textContent);
}

function exchangeRate() {
  const rate = byId("rate").valueAsNumber;
  return byId("pkr").checked && Number.isFinite(rate) && rate > 0 ? rate : null;
}

function money(usd) {
  const rate = exchangeRate();
  return "$" + usd.toFixed(2) + (rate ? " / PKR " + (usd * rate).toLocaleString("en-US", { maximumFractionDigits: 2 }) : "");
}

function bestPart(category, items = [], parts = CATALOG) {
  return parts.filter(p => p.category === category && isCompatible(p, items))
    .map(p => quote(p)).filter(Boolean)
    .sort((a, b) => a.ampCapacity - b.ampCapacity || a.price - b.price)[0];
}

function recommendedBreaker() {
  return bestPart("breaker");
}

function ratingTag(part, recommended) {
  if (!matchesSupply(part)) return "Incompatible supply or voltage";
  if (!isCompatible(part)) return "Rated below required current";
  if (part.id === recommended?.id) return "Recommended in catalog";
  return "";
}

function renderCatalog() {
  const recommended = recommendedBreaker();
  const scroll = byId("catalogList").scrollTop;
  const order = ["breaker", "busbar", "protection", "enclosure"];
  const showAll = byId("showAllParts").checked;
  const parts = CATALOG.filter(p => showAll || isCompatible(p))
    .sort((a,b) => order.indexOf(a.category) - order.indexOf(b.category) ||
      (a.ampCapacity ?? 0) - (b.ampCapacity ?? 0));
  byId("catalogList").innerHTML = parts.map(item => {
    const tag = ratingTag(item, recommended);
    return `<div class="catalog-item"><div><strong>${item.name}</strong> (${item.id})
      <small>${item.supply === "any" ? "All supplies" : item.supply} \u00b7 ${item.rating} \u00b7 ${money(item.price)}</small>
      <small>Mock supplier: ${item.supplier} \u00b7 Stock: ${item.stock}</small>
      <small class="${isCompatible(item) ? "status-ok" : "rating-muted"}">${tag}</small></div>
      <button type="button" class="secondary-btn" data-add="${item.id}" ${item.stock ? "" : "disabled"}>+ Add</button></div>`;
  }).join("");
  byId("catalogList").scrollTop = scroll;
}

function incompleteBudget(items) {
  const missing = ["breaker", "busbar"].filter(category =>
    !items.some(item => item.category === category && item.qty > 0));
  return missing.length
    ? "Budget cannot be evaluated: BOM incomplete (missing: " + missing.join(", ") + ")"
    : "";
}

function renderBom() {
  if (typeof clearSupplierQuote === "function") clearSupplierQuote();
  byId("correctedBadge").hidden = true;
  byId("verdict").textContent = "";
  refreshMargin();
  renderSummary();
  renderCatalog();
  const incompatible = state.bom.filter(p => !isCompatible(p));
  const note = byId("negotiationNote");
  note.classList.toggle("status-bad", incompatible.length > 0);
  note.textContent = incompatible.length
    ? "BOM no longer matches this load. Click 'Load sample BOM' to rebuild it."
    : "BOM compatibility pending";

  byId("bomBody").innerHTML = state.bom.map(item => {
    const bad = incompatible.includes(item);
    return `<tr class="${bad ? "incompatible" : ""}">
      <td><strong>${item.name}</strong><br><small>${item.id} \u00b7 ${item.supplier}</small>
      ${bad ? '<strong class="status-bad">Incompatible</strong>' : ""}</td>
      <td>${item.rating}</td><td>${item.qty}</td><td>${money(item.price * item.qty)}</td>
      <td><button type="button" aria-label="Remove ${item.id}" data-remove="${item.id}">\u2715</button></td></tr>`;
  }).join("") || '<tr><td colspan="5">No items in BOM yet.</td></tr>';
  const total = getBomTotal();
  const gap = total - state.budgetUsd;
  byId("bomTotal").textContent = money(total);
  const missing = ["breaker", "busbar", "protection", "enclosure"].filter(
    category => !state.bom.some(item => item.category === category)
  );
  if (!incompatible.length && missing.length) note.textContent += ". Missing: " + missing.join(", ") + ".";
  if (!incompatible.length && !missing.length) note.textContent = "BOM compatible with this load.";
  const el = byId("budgetStatus");
  const incomplete = incompleteBudget(state.bom);
  if (incomplete) {
    el.textContent = incomplete;
    el.className = "status-bad";
    return;
  }
  const budget = gap > 0 ? `Over $${state.budgetUsd} budget by $${gap.toFixed(2)}` : `Within $${state.budgetUsd} budget`;
  el.textContent = budget + (incompatible.length ? ", but BOM is not compatible" : "");
  if (!incompatible.length && missing.length) el.textContent += " \u00b7 Incomplete BOM";
  el.className = gap > 0 || incompatible.length || missing.length ? "status-bad" : "status-ok";
}

function appendMessage(role, text) {
  const log = document.getElementById("chatLog");
  const div = document.createElement("div");
  div.className = `msg ${role === "user" ? "user" : "agent"}`;
  if (role === "agent") {
    const label = document.createElement("strong");
    label.textContent = "volt_concierge: ";
    div.append(label);
  }
  div.append(document.createTextNode(text));
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
}

function negotiateBom() {
  // A fuse cannot substitute for surge protection in the sample.
  const sampleParts = CATALOG.filter(p => p.category !== "protection" || p.id.startsWith("SPD-"));
  // Compare complete in-stock plans because the breaker determines busbar size.
  const complete = sampleParts.filter(p => p.category === "breaker" && isCompatible(p, []))
    .map(p => quote(p)).filter(Boolean).map(b => [b, ...["busbar", "protection", "enclosure"].map(
      category => sampleParts.filter(p => p.category === category && isCompatible(p, [b]))
        .map(p => quote(p)).filter(Boolean).sort((a,b) => a.price - b.price)[0]
    )]).filter(lines => lines.every(Boolean));
  const cost = lines => lines.reduce((sum, p) => sum + p.price, 0);
  complete.sort((a,b) => cost(a) - cost(b));
  // Plan from scratch so an old incompatible breaker cannot drive the new busbar choice.
  const items = complete[0] || [];
  const missing = [];
  if (!complete.length) for (const category of ["breaker", "busbar", "protection", "enclosure"]) {
    const line = bestPart(category, items, sampleParts);
    if (line) items.push(line);
    else missing.push(category);
  }
  const total = items.reduce((sum, p) => sum + p.price * p.qty, 0);
  const incomplete = incompleteBudget(items);
  if (incomplete) return { items, missing, total, shortfall: null, message: incomplete };
  const shortfall = Number(Math.max(0, total - state.budgetUsd).toFixed(2));
  const message = shortfall && !missing.length
    ? "Cannot meet $" + state.budgetUsd.toFixed(2) + " with the required ratings. Lowest compliant total: $" + total.toFixed(2)
    : [
    missing.length ? "Incomplete BOM. No compatible stock for " + missing.join(", ") + "." : "Sample BOM.",
    "Mock quotes total " + money(total) + ".",
    shortfall ? (missing.length ? "Minimum budget shortfall " : "Budget shortfall ") + money(shortfall) + ". Ratings retained." :
      missing.length ? "Only available parts are priced." : "Within budget."
  ].join(" ");
  return { items, missing, total, shortfall, message };
}

function buildSampleBom() {
  const plan = negotiateBom();
  state.bom = plan.items;
  renderBom();
  for (const p of plan.items) trace("Quote", p.id + " \u00b7 " + p.supplier + " \u00b7 " + money(p.price));
  byId("negotiationNote").textContent += " " + plan.message;
  trace("Budget", plan.message);
  return plan;
}

function clearChat() {
  const log = byId("chatLog");
  const welcome = byId("demoBudget").closest(".msg");
  log.replaceChildren(welcome);
  log.scrollTop = 0;
}

function tryTightBudget() {
  runNumber++;
  clearChat();
  byId("calcBtn").click();
  if (byId("sizing").hidden) return;
  const sample = negotiateBom();
  if (sample.missing.length) return chatText("agent", buildSampleBom().message);
  state.budgetUsd = Math.round(sample.total * 0.6);
  byId("budgetUsd").value = state.budgetUsd;
  byId("demoBudget").textContent = state.budgetUsd;
  byId("trace").firstElementChild.textContent = runHeader(state.loadKw, state.busVolt, state.supply, state.budgetUsd);
  trace("Planner", "Trying 60% of " + money(sample.total));
  const plan = buildSampleBom();
  chatText("agent", plan.message);
}

function prepareWorkflow(promptText) {
  const power = promptText.match(/([+-]?(?:\d*\.)?\d+)\s*(kw|w)\b/i);
  const voltage = promptText.match(/([+-]?(?:\d*\.)?\d+)\s*v(?:olts?)?\b/i);
  const price = promptText.match(/(?:\$|\b(?:budget|under|max)\s*[:=]?)\s*([+-]?\d+(?:\.\d+)?)\b(?!\s*(?:kw|w|v|volts?)\b)/i)
    || promptText.match(/([+-]?\d+(?:\.\d+)?)\s*usd\b/i);
  const mode = promptText.match(/\b(three|3|single|1)[ -]?phase\b|\b(DC|1P|3P)\b/i);
  const pfMatch = promptText.match(/(?:pf|power factor)\s*[:=]?\s*([+-]?(?:\d*\.)?\d+)/i);
  const temperature = promptText.match(/([+-]?(?:\d*\.)?\d+)\s*\u00b0?\s*C\b/i);
  const supply = mode ? (mode[2]?.toUpperCase() || (/^(three|3)$/i.test(mode[1]) ? "3P" : "1P"))
    : byId("supply").value;
  const defaults = [];
  function input(id, label, fallback) {
    const value = byId(id).valueAsNumber;
    const current = Number.isFinite(value) && (id !== "budgetUsd" || value >= 0) ? value : fallback;
    defaults.push(label + " " + current);
    return current;
  }
  const kw = power ? Number(power[1]) / (power[2].toLowerCase() === "w" ? 1000 : 1)
    : input("loadKw", "load (kW)", state.loadKw);
  const volt = voltage ? Number(voltage[1]) : input("busVolt", "voltage (V)", state.busVolt);
  if (!mode) defaults.push("supply " + supply);
  const budget = price ? Number(price[1]) : input("budgetUsd", "budget $", state.budgetUsd);
  const temp = temperature ? Number(temperature[1]) : input("ambientTemp", "temperature (\u00b0C)", state.ambientTemp);
  const pf = supply === "DC" ? state.pf : pfMatch ? Number(pfMatch[1]) : input("pf", "power factor", state.pf);
  if (!Number.isFinite(budget) || budget < 0) {
    startRun(kw, volt, supply, budget);
    chatText("agent", "Invalid budget.");
    return;
  }
  chatText("agent", "Parsed: " + kw + " kW, " + volt + " V, " + supply + ", budget $" + budget + "." +
    (defaults.length ? " Defaults used: " + defaults.join(", ") + "." : ""));
  const previousBudget = state.budgetUsd;
  state.budgetUsd = budget;
  let calc;
  try {
    calc = getAction("website_calculate_protection")(kw, volt, temp, supply, pf);
  } catch (error) {
    state.budgetUsd = previousBudget;
    chatText("agent", error.message);
    return;
  }
  return calc;
}

function runNegotiatedWorkflow(promptText, calc = prepareWorkflow(promptText)) {
  if (!calc) return;
  const plan = buildSampleBom();
  chatText("agent", "circuit_guard: " + calc.currentA + " A load, " + calc.breakerTargetA +
    " A target. Conductor: " + conductorText());
  chatText("agent", "bom_negotiator: " + plan.message);
}

const partIdSchema = { type: "string", enum: CATALOG.map(p => p.id) };
const actions = new Map();

function register(name, description, properties, required, run) {
  const parameters = { type: "object", properties, required, additionalProperties: false };
  actions.set(name, { definition: { type: "function", function: { name, description, parameters } }, run });
}

register("website_calculate_protection", "Calculate protection in kW, V and degrees Celsius. Omitted values use current inputs.", {
  kw: { type: "number", minimum: 0.1 },
  voltage: { type: "number", minimum: 12 },
  ambientTemp: { type: "number" },
  supply: { type: "string", enum: ["DC", "1P", "3P"] },
  pf: { type: "number", minimum: 0.01, maximum: 1 }
}, [], ({ kw = state.loadKw, voltage = state.busVolt, ambientTemp = state.ambientTemp, supply, pf }) => {
  if (!Number.isFinite(kw * 1000 * Math.max(1, ambientTemp))) throw Error();
  return getAction("website_calculate_protection")(kw, voltage, ambientTemp, supply, pf);
});

register("website_search_catalog", "Filter available parts by category and maximum USD price.", {
  category: { type: "string", enum: ["", ...new Set(CATALOG.map(p => p.category))] },
  maxPrice: { type: "number", minimum: 0 }
}, [], a => getAction("website_search_catalog")(a.category, a.maxPrice));

register("website_get_bom_summary", "Read calculation, budget, total and BOM items.",
  {}, [], () => getAction("website_get_bom_summary")());

register("website_add_to_bom", "Add a requested catalog part. Quantity defaults to one.", {
  partId: partIdSchema, qty: { type: "integer", minimum: 1, maximum: 10000 }
}, ["partId"], a => getAction("website_add_to_bom")(a.partId, a.qty));

register("website_swap_bom_item", "Replace a requested BOM part and keep its quantity.", {
  oldId: partIdSchema, newId: partIdSchema, reason: { type: "string" }
}, ["oldId", "newId"], a => getAction("website_swap_bom_item")(a.oldId, a.newId, a.reason));

function approveBomChange(name, args, prompt, scripted) {
  const swap = name === "website_swap_bom_item";
  const id = swap ? args.newId : args.partId;
  const part = CATALOG.find(p => p.id === id);
  const old = swap && state.bom.find(p => p.id === args.oldId);
  if (!part || (swap && (!old || old.id === id))) return false;
  const qty = swap ? old.qty : (args.qty ?? 1);
  if (scripted) {
    const command = prompt.trim().replace(/^please\s+/i, "").replace(/[.!]$/, "").replace(/\s+/g, " ").toUpperCase();
    return swap ? ["FOR", "WITH", "TO"].some(word => command === "SWAP " + old.id + " " + word + " " + id)
      : qty === 1 && command === "ADD " + id;
  }
  const remaining = state.bom.filter(p => p.id !== id && p.id !== old?.id);
  const existing = state.bom.find(p => p.id === id);
  const line = quote(part, qty + (existing?.qty || 0));
  if (!line) return false;
  const proposed = [...remaining, line];
  const incompatible = proposed.filter(p => !isCompatible(p, proposed)).map(p => p.id);
  const total = proposed.reduce((sum, p) => sum + p.qty * p.price, 0);
  const detail = swap ? "Replace " + old.id + " with " + id : "Add " + id;
  const warning = incompatible.length ? "\nWarning: incompatible parts: " + incompatible.join(", ") : "";
  return window.confirm("Review a model-proposed BOM change\n\n" + detail + "\nQuantity: " + qty +
    "\nRating: " + part.rating + "\nNew BOM total: " + money(total) + warning +
    "\n\nOK applies this change. Cancel keeps the current BOM.");
}

async function executeAction(call, tools, prompt = "", scripted = false) {
  try {
    const fn = call.function;
    const action = actions.get(fn.name);
    if (call.type !== "function" || !action || !tools.includes(action.definition)) throw Error();
    const args = JSON.parse(fn.arguments);
    const { properties, required } = action.definition.function.parameters;
    if (!args || typeof args !== "object" || Array.isArray(args) ||
        required.some(k => !Object.hasOwn(args, k))) throw Error();
    for (const [key, value] of Object.entries(args)) {
      if (!Object.hasOwn(properties, key)) throw Error();
      const s = properties[key];
      if (s.type === "string" ? typeof value !== "string" : !Number.isFinite(value)) throw Error();
      if ((s.enum && !s.enum.includes(value)) || (s.type === "integer" && !Number.isSafeInteger(value)) ||
          value < s.minimum || value > s.maximum) throw Error();
    }
    if (["website_add_to_bom", "website_swap_bom_item"].includes(fn.name) &&
        !approveBomChange(fn.name, args, prompt, scripted)) {
      trace("BOM", "Change declined or unavailable. No change applied.");
      chatText("agent", "BOM change declined or unavailable. No change applied.");
      return JSON.stringify({ ok: false, error: "Change not approved or unavailable. Do not retry." });
    }
    const result = await action.run(args);
    if (fn.name !== "website_calculate_protection") {
      trace("Tool", fn.name + (result?.ok === false ? " failed" : " completed"));
    }
    return JSON.stringify(result);
  } catch {
    trace("Tool", "Action rejected or failed");
    return JSON.stringify({ error: "Unsupported action, invalid arguments or failed execution" });
  }
}

let assistantConfig;
async function loadAssistant(signal) {
  if (assistantConfig) return assistantConfig;
  let demoUrl = null;
  let networkPath = "./voltagent.network.json";
  try {
    const manifest = await fetch("./agent-manifest.json", { cache: "no-store", signal });
    if (manifest.ok) {
      const descriptor = await manifest.json();
      if (manifest.headers.get("X-VoltAgent-Demo") === "1" && descriptor.llm_router?.mock) {
        const base = new URL(descriptor.llm_router.base_url, manifest.url);
        if (base.origin === location.origin) demoUrl = base.href + "/chat/completions";
      }
      const entry = descriptor.networks?.find(n => n.front_man === "voltagent_assistant");
      if (entry?.hocon) {
        const url = new URL(entry.hocon, manifest.url);
        if (url.origin === location.origin) networkPath = url.href;
      }
    }
  } catch (error) {
    if (signal.aborted) throw error;
  }
  const res = await fetch(networkPath, { cache: "no-store", signal });
  if (!res.ok) throw new Error("API error " + res.status);
  const network = await res.json();
  const agent = network.tools.find(t => t.name === "voltagent_assistant");
  const replacements = network.commondefs.replacement_strings;
  const instructions = agent.instructions.replace(/\{(\w+)\}/g, (token, key) =>
    Object.hasOwn(replacements, key) ? replacements[key] : token).trim();
  const tools = agent.tools.map(name => name === supplierOrigin + "/voltsupplier" ? "voltsupplier" : name).filter(name => actions.has(name)).map(name => actions.get(name).definition);
  if (!instructions || !tools.length) throw Error();
  assistantConfig = { instructions, tools, demoUrl };
  return assistantConfig;
}

function chatText(role, text) {
  appendMessage(role, text);
}

const providers = {
  Groq: ["https://api.groq.com/openai/v1/chat/completions", "openai/gpt-oss-120b"],
  "Otari EU": ["https://eu.api.otari.ai/api/v1/chat/completions", "alibaba/qwen3.8-flash"],
  OpenRouter: ["https://openrouter.ai/api/v1/chat/completions", "openai/gpt-oss-120b"],
  Otari: ["https://api.otari.ai/api/v1/chat/completions", "alibaba/qwen3.8-flash"],
  OpenAI: ["https://api.openai.com/v1/chat/completions", "gpt-4o-mini"],
  Custom: ["", ""]
};
let activeRequest;
function invalidateRequest() {
  calculationVersion++;
  activeRequest?.abort();
}

// Routing guard only. Providers authenticate credentials.
function keyProvider(token) {
  if (/^otk_v1_eu_/i.test(token)) return "Otari EU";
  if (/^otk_/i.test(token)) return "Otari";
  if (/^gsk_/i.test(token)) return "Groq";
  if (/^sk-or-/i.test(token)) return "OpenRouter";
  if (/^sk-ant-/i.test(token)) return "Anthropic";
  if (/^sk-/i.test(token)) return "OpenAI";
  if (/^AIza/.test(token)) return "Google";
  if (/^hf_/i.test(token)) return "Hugging Face";
  return "Custom";
}

function configureProviders() {
  const provider = byId("provider"), url = byId("apiUrl"), key = byId("apiKey");
  const model = byId("modelName"), status = byId("configStatus");
  try {
    for (const field of ["key", "url", "model"]) localStorage.removeItem("voltagent_api_" + field);
    localStorage.removeItem("voltagent_model");
  } catch { /* Browser storage can be disabled. */ }
  function destination() {
    let host = "";
    try {
      const target = new URL(url.value.trim());
      if (target.protocol === "https:" && !target.username && !target.password &&
          !target.search && !target.hash && target.origin !== location.origin) host = target.host;
    } catch { /* The visitor may still be typing. */ }
    byId("destination").textContent = host ? "Key destination: " + host : "Enter a trusted HTTPS endpoint.";
  }
  function forget() {
    destination();
    invalidateRequest();
    state.config = {};
    key.value = "";
    showMode("Local calculator only");
    status.textContent = "Key cleared. Scripted demo available.";
  }
  let selectedProvider;
  function selectProvider() {
    if (selectedProvider === provider.value) return;
    selectedProvider = provider.value;
    forget();
    [url.value, model.value] = providers[provider.value];
    url.readOnly = provider.value !== "Custom";
    destination();
    status.textContent = url.readOnly ? "Save a key for live requests or run without one." :
      "Use a trusted HTTPS chat completions URL. Your key goes to that endpoint.";
  }
  provider.onchange = selectProvider;
  url.oninput = forget;
  key.oninput = () => {
    invalidateRequest();
    state.config = {};
    status.textContent = "Press Save to apply this key.";
  };
  model.oninput = () => {
    invalidateRequest();
    status.textContent = "Press Save to apply the model.";
  };
  byId("clearKey").onclick = forget;
  window.addEventListener("pagehide", forget);
  byId("saveConfigBtn").onclick = () => {
    const token = key.value.trim() || state.config.apiKey;
    const name = model.value.trim();
    if (!token) return forget();
    if (state.config.apiKey && (url.value.trim() !== state.config.apiUrl ||
        provider.value !== state.config.provider)) return forget();
    let endpoint;
    try {
      endpoint = new URL(url.value.trim());
      const preset = providers[provider.value][0];
      if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password ||
          endpoint.hash || endpoint.search || endpoint.origin === location.origin ||
          (preset && endpoint.href !== preset) || !name || /\s/.test(token) ||
          name.includes(token) || endpoint.href.includes(token)) throw Error();
      if (!/^[!-~]+$/.test(token) || keyProvider(token) !== provider.value) throw Error();
      if (!preset && Object.values(providers).some(([route]) =>
        route && new URL(route).origin === endpoint.origin)) throw Error();
      if (!preset && !window.confirm("Trust this custom provider?\n\n" + endpoint.origin +
          "\n\nThis host will receive your key, prompts and tool results. Only approve a key issued for this service.")) {
        return forget();
      }
    } catch {
      forget();
      status.textContent = "Check the provider, region, HTTPS endpoint and key type. Key cleared.";
      return;
    }
    invalidateRequest();
    state.config = { apiUrl: endpoint.href, apiKey: token, model: name, provider: provider.value };
    key.value = "";
    url.value = endpoint.href;
    destination();
    status.textContent = "Live requests enabled for " + endpoint.host + " in this tab.";
  };
  selectProvider();
}

function showMode(mode, agent = "No model running") {
  byId("mode").textContent = mode;
  byId("mode").dataset.live = String(mode === "Live LLM mode");
  byId("agentName").textContent = agent;
}

function renderSummary(verifier = "No claim checked") {
  const c = state.calc;
  const rating = category => state.bom.filter(p => p.category === category)
    .map(p => p.ampCapacity + " A").join(", ") || "Unselected";
  const values = {
    Current: c.currentA + " A", "Continuous margin": c.marginA + " A",
    "Derated target": c.breakerTargetA + " A", "Next breaker": c.nextBreakerA ? c.nextBreakerA + " A" : "Outside range",
    "BOM breaker": rating("breaker"), Busbar: rating("busbar"),
    "BOM total": money(getBomTotal()), Verifier: verifier
  };
  byId("runSummary").replaceChildren(...Object.entries(values).map(([label,value]) => {
    const box = document.createElement("div");
    const title = document.createElement("small");
    title.textContent = label;
    box.append(title, value);
    return box;
  }));
}

function runScenario(name) {
  const solar = "5 kW 48 V DC 40 C budget $800";
  const motor = "30 kW 400 V 3P pf 0.82 40 C budget $800";
  clearChat();
  voltageEdited = false;
  if (name === "tight") {
    byId("loadKw").value = 5;
    byId("busVolt").value = 48;
    byId("supply").value = "DC";
    byId("ambientTemp").value = 40;
    byId("budgetUsd").value = 800;
    return tryTightBudget();
  }
  runNumber++;
  const prompt = name === "motor" ? motor : solar;
  chatText("user", prompt);
  runNegotiatedWorkflow(prompt);
  if (name === "claim") {
    chatText("agent", "Simulated incorrect claim: 125 A breaker.");
    setClaim("125 A breaker");
    chatText("agent", verifyClaim());
  }
  if (name === "mismatch") {
    inCurrentRun(() => calculateWithTrace(30, 400, 40, "3P", 0.82));
    trace("Demo", "Retained the 48 V DC BOM after switching to three-phase AC.");
    chatText("agent", byId("negotiationNote").textContent);
  }
  if (name === "solar" || name === "motor") {
    const selected = state.bom.find(p => p.category === "breaker");
    verifyClaim({ breakerA: selected?.ampCapacity, currentA: Number(byId("outCurrent").textContent.split(" ")[0]) });
  }
}

async function handleUserPrompt(raw) {
  const prompt = raw.trim();
  const send = byId("sendBtn");
  if (!prompt || send.disabled) return;
  if (/^(?:request )?(?:volt)?supplier quote[.!]?$/i.test(prompt)) {
    chatText("user", prompt);
    chatText("agent", (await requestSupplier()).message);
    return;
  }
  const { apiKey, apiUrl, model } = state.config;
  if (apiKey && (byId("provider").value !== state.config.provider ||
      byId("apiUrl").value.trim() !== apiUrl)) {
    byId("clearKey").click();
    return chatText("agent", "Endpoint changed. Save a new key for this provider.");
  }
  if (byId("apiKey").value || (apiKey && model !== byId("modelName").value.trim())) {
    return chatText("agent", "Save your settings or clear the key before running.");
  }
  if (/(?:gsk_|otk_|sk-|hf_|AIza)[A-Za-z0-9_-]{10,}/.test(prompt) || (apiKey && prompt.includes(apiKey))) return chatText("agent", "Remove the API key from the prompt.");
  runNumber++;
  chatText("user", prompt);

  const calc = prepareWorkflow(prompt);
  if (!calc) return;
  const requestRun = calculationVersion;
  send.disabled = true;
  const controller = new AbortController();
  activeRequest = controller;
  const timer = setTimeout(() => controller.abort(), 20000);
  const seen = new Set();
  let changedBom = false;
  try {
    const { instructions, tools, demoUrl } = await loadAssistant(controller.signal);
    if (requestRun !== calculationVersion) return;
    const mode = apiKey ? "Live LLM mode" : "Scripted demo mode";
    showMode(mode, "voltagent_assistant");
    trace("Mode", mode + " | " + (apiKey ? state.config.provider :
      demoUrl ? "Site endpoint" : "Browser script"));
    const messages = [{ role: "system", content: instructions }, { role: "user", content: prompt }];
    for (let round = 0; round <= 4; round++) {
      const body = { model: model || "voltagent-demo", messages, tools,
        tool_choice: round === 4 ? "none" : "auto", max_tokens: 512 };
      let response;
      if (!apiKey && !demoUrl) {
        const { complete } = await import("./demo-model.mjs");
        response = complete(body);
      } else {
        const headers = { "Content-Type": "application/json" };
        if (apiKey) headers.Authorization = "Bearer " + apiKey;
        const res = await fetch(apiKey ? apiUrl : demoUrl, {
          method: "POST", signal: controller.signal, credentials: "omit", redirect: "error",
          referrerPolicy: "no-referrer", headers, body: JSON.stringify(body)
        });
        if (!res.ok) throw new Error("API error " + res.status);
        response = await res.json();
      }
      const msg = response.choices?.[0]?.message;
      if (apiKey && JSON.stringify(msg || {}).includes(apiKey)) throw Error();
      if (requestRun !== calculationVersion) return;
      const calls = msg?.tool_calls;
      if (!calls?.length) {
        if (typeof msg?.content !== "string" || !msg.content.trim()) throw Error();
        setClaim(msg.content);
        chatText("agent", msg.content);
        const verdict = verifyClaim();
        if (verdict.startsWith("Rejected")) chatText("agent", verdict);
        return;
      }
      if (!Array.isArray(calls) || round === 4 || seen.size + calls.length > 16) throw Error();
      for (const call of calls) {
        if (typeof call?.id !== "string" || !call.id || seen.has(call.id)) throw Error();
        seen.add(call.id);
      }
      messages.push({ role: "assistant", content: msg.content || null, tool_calls: calls });
      for (const call of calls) {
        const content = await inCurrentRun(() => executeAction(call, tools, prompt, !apiKey));
        if (apiKey && content.includes(apiKey)) throw Error();
        if (requestRun !== calculationVersion) return;
        const name = call.function.name;
        if (name === "website_calculate_protection") trace("Tool", name + (JSON.parse(content).error ? " failed" : " completed"));
        if (["website_add_to_bom","website_swap_bom_item"].includes(name)) changedBom = true;
        if (!apiKey && name === "website_calculate_protection" && !JSON.parse(content).error) {
          const plan = buildSampleBom();
          trace("Local planner", "Sample assembled from current ratings and mock offers.");
          chatText("agent", plan.message);
          changedBom = true;
        }
        messages.push({ role: "tool", tool_call_id: call.id, content, ...(!apiKey ? { name } : {}) });
      }
    }
  } catch (error) {
    if (requestRun !== calculationVersion) return;
    const reason = controller.signal.aborted ? "API timeout after 20 seconds" :
      /^API error \d+$/.test(error.message) ? error.message : "API error (request failed or invalid response)";
    showMode("Local calculator only");
    trace("Fallback", reason);
    if (changedBom) return chatText("agent", reason + ". Check the current BOM before retrying.");
    chatText("agent", reason + ". Switched to local mode.");
    if (/\b(?:add|swap|summary|catalog|search)\b/i.test(prompt)) {
      return chatText("agent", "BOM preserved. Clear the key to try the scripted assistant.");
    }
    if (apiKey) {
      chatText("agent", "Calculation available. Use Load sample BOM to replace the current BOM.");
      return;
    }
    runNegotiatedWorkflow(prompt, state.calc);
  } finally {
    activeRequest = null;
    clearTimeout(timer);
    send.disabled = false;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  configureProviders();
  byId("catalogList").addEventListener("click", event => {
    const button = event.target.closest("button[data-add]");
    if (button && !button.disabled) addToBom(button.dataset.add);
  });
  byId("bomBody").addEventListener("click", event => {
    const button = event.target.closest("button[data-remove]");
    if (button) removeBomItem(button.dataset.remove);
  });
  for (const button of document.querySelectorAll("[data-demo]")) {
    button.onclick = () => runScenario(button.dataset.demo);
  }
  byId("showAllParts").onchange = renderCatalog;
  byId("tightBtn").onclick = tryTightBudget;
  byId("clearChatBtn").onclick = clearChat;
  byId("sampleBtn").onclick = () => {
    runNumber++;
    clearChat();
    byId("calcBtn").click();
    if (!byId("sizing").hidden) buildSampleBom();
  };
  byId("budgetUsd").oninput = () => {
    const value = byId("budgetUsd").valueAsNumber;
    if (!Number.isFinite(value) || value < 0) return;
    state.budgetUsd = value;
    if (byId("demoBudget")) byId("demoBudget").textContent = value;
    renderBom();
  };
  for (const id of ["pkr", "rate"]) byId(id).oninput = () => {
    byId("rate").disabled = !byId("pkr").checked;
    renderBom();
  };
  byId("busVolt").oninput = () => { voltageEdited = true; };
  byId("supply").onchange = () => {
    if (!voltageEdited) byId("busVolt").value = defaultVolts[byId("supply").value];
    voltageEdited = false;
    updateSupplyControls();
  };
  byId("verifyBtn").onclick = () => verifyClaim();
  byId("testBtn").onclick = () => verifyClaim({ breakerA: standardAmps.filter(a => a < state.calc.nextBreakerA).pop() || 1, marginA: state.calc.currentA });
  document.getElementById("calcBtn").addEventListener("click", () => {
    const previousBudget = state.budgetUsd;
    try {
      const budget = byId("budgetUsd").valueAsNumber;
      if (!Number.isFinite(budget) || budget < 0) {
        startRun(byId("loadKw").value, byId("busVolt").value, byId("supply").value, "invalid");
        throw new RangeError("Enter a non-negative budget.");
      }
      state.budgetUsd = budget;
      calculateWithTrace(byId("loadKw").valueAsNumber, byId("busVolt").valueAsNumber,
        byId("ambientTemp").valueAsNumber, byId("supply").value, byId("pf").valueAsNumber);
    } catch (error) {
      state.budgetUsd = previousBudget;
      byId("sizing").hidden = true;
      byId("calcError").textContent = error.message;
      return;
    }
  });
  byId("sendBtn").onclick = () => {
    if (byId("sendBtn").disabled) return;
    const input = byId("promptInput");
    const prompt = input.value;
    input.value = "";
    handleUserPrompt(prompt);
  };
  byId("promptInput").onkeydown = event => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    if (!event.repeat) byId("sendBtn").click();
  };
  document.getElementById("partnerCallBtn").addEventListener("click", () => {
    runNumber++;
    chatText("agent", "Simulated solar-planner.example request \u00b7 no external call.");
    runNegotiatedWorkflow("3.6 kW 48V DC under $" + byId("budgetUsd").value);
    trace("Simulated peer", "Solar planner \u00b7 local only");
  });
  byId("printBtn").onclick = () => window.print();
  byId("exportBomBtn").onclick = () => downloadBom("json");
  byId("csvBtn").onclick = () => downloadBom("csv");

  calculateProtection(state.loadKw, state.busVolt, state.ambientTemp);
  try {
    buildSampleBom();
  } catch (error) {
    trace("Init", "Sample BOM unavailable: " + error.message);
  }
});

function downloadBom(format) {
  const rate = exchangeRate();
  const summary = getAction("website_get_bom_summary")();
  const rows = [["Part ID", "Name", "Rating", "Quantity", "Unit USD", "Total USD"]];
  if (rate) rows[0].push("Total PKR", "PKR per USD");
  for (const item of summary.items) {
    const amount = item.price * item.qty;
    const row = [item.id, item.name, item.rating, item.qty, item.price, amount.toFixed(2)];
    if (rate) row.push((amount * rate).toFixed(2), rate);
    rows.push(row);
  }
  const csv = rows.map(row => row.map(v => '"' + String(v).replaceAll('"', '""') + '"').join(",")).join("\r\n");
  const json = JSON.stringify({ calc: state.calc, loadKw: state.loadKw, voltage: state.busVolt,
    ambientTemp: state.ambientTemp, budgetUsd: state.budgetUsd, totalUsd: summary.totalUsd,
    pkrPerUsd: rate, bom: summary.items }, null, 2);
  const file = format === "csv" ? new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }) :
    new Blob([json], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = "voltagent-bom." + format;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}