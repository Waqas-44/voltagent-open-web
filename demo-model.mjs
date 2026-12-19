// A small rule-based chat model. Only the browser executes site actions.
export function complete({ messages, tools, model }) {
  const instructions = messages.filter(m => m.role === "system").map(m => m.content).join("\n");
  const start = messages.findLastIndex(m => m.role === "user");
  if (start < 0 || !instructions.trim()) throw Error("Missing agent context");
  const prompt = messages[start].content.trim();
  const offered = new Map(tools.map(t => [t.function.name, t.function.parameters]));
  const results = new Map();
  for (const m of messages.slice(start + 1)) {
    if (m.role === "tool") results.set(m.name, JSON.parse(m.content));
  }
  const reply = (content, calls) => ({
    id: "chatcmpl-local-" + messages.length, object: "chat.completion",
    created: Math.floor(Date.now() / 1000), model,
    choices: [{ index: 0, finish_reason: calls ? "tool_calls" : "stop",
      message: { role: "assistant", content, ...(calls ? { tool_calls: calls } : {}) } }]
  });
  function request(name, args = {}) {
    if (!offered.has(name) || !instructions.includes(name.slice(8))) {
      return reply("The published assistant does not offer this action.");
    }
    return reply(null, [{ id: "call_" + messages.length, type: "function",
      function: { name, arguments: JSON.stringify(args) } }]);
  }

  const summary = "website_get_bom_summary";
  const calculate = "website_calculate_protection";
  const search = "website_search_catalog";
  const add = "website_add_to_bom";
  const swap = "website_swap_bom_item";
  const change = prompt.match(/^(?:please\s+)?(add|swap)\s+([\w-]+)(?:\s+(?:with|for|to)\s+([\w-]+))?[.!]?$/i);
  const catalog = /\b(search|catalog|find|list|show parts)\b/i.test(prompt);
  const sizing = /\b(size|calculate|sizing|build|design|protection|load)\b|\d\s*(?:kw|w|volts?|v)\b/i.test(prompt);
  if (change) {
    const editing = change[1].toLowerCase() === "swap";
    const name = editing ? swap : add;
    const id = change[2].toUpperCase();
    const args = editing ? { oldId: id, newId: change[3]?.toUpperCase() } : { partId: id };
    if (editing && !args.newId) return reply("Use swap OLD-ID for NEW-ID.");
    if (!results.has(name)) return request(name, args);
    if (!results.get(name)?.ok) return reply("No change. Check part IDs and stock.");
  } else if (catalog) {
    const category = prompt.toLowerCase().match(/\b(breaker|busbar|protection|enclosure)s?\b/)?.[1] || "";
    const limit = prompt.match(/(?:under|max|below)\s*\$?(\d+(?:\.\d+)?)/i);
    if (!results.has(search)) return request(search, { category, ...(limit ? { maxPrice: Number(limit[1]) } : {}) });
    const parts = results.get(search);
    if (!Array.isArray(parts)) return reply("Catalog lookup failed.");
    return reply(parts.slice(0, 8).map(p => p.id + " - " + p.rating + " - $" + p.price).join("\n") ||
      "No matching catalog parts.");
  } else if (sizing) {
    // The page stages the parsed inputs before dispatch. Omitted fields use those inputs.
    if (!results.has(calculate)) return request(calculate);
    const c = results.get(calculate);
    if (!Number.isFinite(c?.currentA)) return reply("Check load inputs.");
  } else if (!/\b(bom|bill of materials|budget|summary|total)\b/i.test(prompt)) {
    return reply("I can size protection, search the catalog, summarize the BOM, add PART-ID or swap OLD-ID for NEW-ID.");
  }
  if (!results.has(summary)) return request(summary);
  const bom = results.get(summary);
  if (!Array.isArray(bom?.items)) return reply("BOM unavailable.");
  const c = results.get(calculate);
  const lines = [];
  if (c) {
    lines.push("Current: " + c.currentA + " A. Continuous margin: " + c.marginA + " A.");
    lines.push(c.nextBreakerA ? "Breaker: " + c.nextBreakerA + " A." : "Breaker outside listed range.");
    lines.push("Conductor: Ampacity must be at least the breaker rating. Engineer to specify.");
  }
  const missing = ["breaker", "busbar"].filter(k => !bom.items.some(p => p.category === k));
  lines.push(missing.length ? "Budget cannot be evaluated: BOM incomplete (missing: " + missing.join(", ") + ")" :
    "BOM total: $" + bom.totalUsd.toFixed(2) + ". Budget: $" + bom.budgetUsd.toFixed(2) + ".");
  return reply(lines.join("\n"));
}
