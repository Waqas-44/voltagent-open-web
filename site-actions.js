// =====================================================
// VOLTAGENT SITE ACTIONS
// =====================================================

Object.assign(window, localActions);

// Register the same actions with the Agentic Web runtime.

export function registerActions(registry) {
  for (const [name, action] of actions) {
    const {
      description,
      parameters
    } = action.definition.function;

    registry.register({
      name: name.slice("website_".length),

      description,

      inputSchema: parameters,

      effect: [
        "website_search_catalog",
        "website_get_bom_summary"
      ].includes(name)
        ? "read"
        : "write",

      execute: action.run
    });
  }
}