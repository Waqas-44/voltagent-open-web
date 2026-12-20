// Support pages still running the earlier calculator script.
Object.assign(window, typeof localActions !== "undefined" ? localActions : {
  website_calculate_protection: (kw, voltage, ambientTemp, supply, pf) =>
    calculateProtection(kw, voltage, ambientTemp, supply, pf),
  website_search_catalog: (category = "", maxPrice = Infinity) =>
    CATALOG.filter(p => (!category || p.category === category) && p.price <= Number(maxPrice)),
  website_add_to_bom: (partId, qty = 1) => addToBom(partId, qty),
  website_swap_bom_item: (oldId, newId, reason = "Optimized") =>
    swapBomItem(oldId, newId, reason),
  website_get_bom_summary: () => ({
    calculation: state.calc, budgetUsd: state.budgetUsd, totalUsd: getBomTotal(), items: state.bom
  })
});

export function registerActions(registry) {
  for (const [name, action] of actions) {
    if (!name.startsWith("website_")) continue;
    const { description, parameters } = action.definition.function;
    registry.register({
      name: name.slice("website_".length),
      description,
      inputSchema: parameters,
      effect: ["website_search_catalog", "website_get_bom_summary"].includes(name) ? "read" : "write",
      execute: action.run
    });
  }
}
