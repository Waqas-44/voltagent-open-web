# VoltAgent

**Size electrical protection, build a bill of materials and compare supplier quotes with explicit consent.**

[Launch VoltAgent](https://waqas-44.github.io/voltagent-open-web/) · [View VoltSupplier inventory](https://taupe-druid-a8e1ea.netlify.app/) · [Agent manifest](https://waqas-44.github.io/voltagent-open-web/agent-manifest.json) · [Run locally](#run-locally)

A 5 kW solar load at 48 V draws 104.17 A. Would a cheaper 125 A breaker work? Under this demo's assumptions, the continuous-load margin and temperature adjustment raise the target to **134.12 A**. VoltAgent selects a **160 A breaker** and finds savings by comparing prices for the same parts.

![VoltAgent calculator showing the 160 A selection beside the four-item sample BOM](docs/volt/overview.png)

> [!IMPORTANT]
> This educational prototype uses simplified sizing assumptions and illustrative prices and stock. A licensed engineer must verify conductor ampacity, fault ratings, coordination, equipment selection and applicable codes before purchase or installation.

## Try the demo without a key

1. Open [VoltAgent](https://waqas-44.github.io/voltagent-open-web/) and select **Load sample BOM** with the default 5 kW, 48 V DC load at 40 °C. Inspect the 160 A breaker and 200 A busbar.
2. In the network console, select **Request supplier quote**. Decline once to see the no-contact path. Request again and review the destination, part IDs and quantities before approving.
3. Compare the prices. The proposed total leaves the bill of materials (BOM) unchanged until you select **Apply savings to BOM**. Applying updates the local estimate only. No order is placed or stock reserved.
4. Export the BOM as CSV or JSON. Try **Catch AI Mistake** to see a simulated sizing claim corrected, or **Incompatible BOM** to see how a change of supply affects existing parts.

### Worked example

In the published demo run, VoltSupplier offered lower prices on three items. Its enclosure cost $182, so VoltAgent kept the existing $165 enclosure.

| Part | Original | VoltSupplier | Selected |
|---|---:|---:|---:|
| DC breaker, 160 A | $145 | $127 | $127 |
| Copper busbar, 200 A | $139 | $121 | $121 |
| Surge protection | $75 | $66 | $66 |
| Enclosure | $165 | $182 | $165 |
| **Total** | **$524** | **$496** | **$479** |

**Savings of $45 (8.59%)** reflect this sample inventory. The comparison checks the part ID, rating, quantity, currency, stock and price before selecting a lower offer. A pending quote expires after five minutes or when the BOM changes.

| Before approval to apply | After applying savings |
|---|---|
| ![VoltSupplier quote showing three switches and one retained offer](docs/volt/quote.png) | ![Updated bill of materials totaling 479 dollars](docs/volt/applied.png) |

## Architecture

```mermaid
flowchart TD
  U["Visitor"] --> V["VoltAgent · GitHub Pages"]
  V --> A["voltagent_assistant"]
  A <-->|Optional live requests| M["Visitor's model provider"]
  A --> T["Five website tools"]
  V --> C["Local calculator and BOM planner"]
  T --> C
  C --> B["Current BOM"]
  A --> Q{"Allow supplier request?"}
  B --> Q
  Q -->|Decline| D["No supplier contact"]
  Q -->|Approve IDs and quantities| S["VoltSupplier · Netlify"]
  S --> R["Read-only quote_parts action"]
  R --> K["Validate quote and compare prices"]
  K --> P{"Apply savings?"}
  P -->|Yes| B
  P -->|No| H["Keep original BOM"]
```

The [manifest](agent-manifest.json) declares the allowed supplier origin. The [network](voltagent.network.json) exposes the partner alongside five local tools. The **Request supplier quote** button and the chat command **supplier quote** use the same consent flow. After approval, [supplier.js](supplier.js) reads the partner's published network and calls its single read action through the browser action bridge. The supplier runs on a separate origin with synthetic inventory. This fixed lookup requires no second model. The **Simulated external call** button is a separate local demonstration.

| Local tool | Responsibility |
|---|---|
| `website_calculate_protection` | Compute current, continuous-load margin, adjusted target and breaker rating |
| `website_search_catalog` | Filter catalog items by category and maximum price |
| `website_get_bom_summary` | Read the current calculation, parts, total and budget |
| `website_add_to_bom` | Add an available part and quantity |
| `website_swap_bom_item` | Replace a part while retaining quantity |

### Sizing and verification

[calc-core.js](calc-core.js) uses power in watts, voltage in volts and power factor (PF) for AC.

| Supply | Current |
|---|---|
| DC | P / V |
| Single-phase AC | P / (V × PF) |
| Balanced three-phase AC | P / (√3 × line-to-line V × PF) |

The demo applies a 1.25 continuous-load multiplier and increases the target by 0.6% per degree above 35 °C. The verifier checks selected numerical claims against the calculation and BOM. It cannot certify electrical safety. **Tight Budget** tests 60% of the proposed total and reports a shortfall when available compatible options exceed the budget.

## Privacy and model access

The keyless demo uses a scripted endpoint on the Node server or a browser fallback on GitHub Pages. For live chat, select a supported provider, check the destination and model, enter your own key and select **Save**. Custom HTTPS endpoints need browser CORS support and OpenAI-compatible tool calling.

- The tab keeps the key in memory. Clear it with **Clear Key**, reload, or change the provider or endpoint. Never commit keys.
- Live requests send prompts, instructions, tool definitions and results to the chosen provider. The model can see quote summaries. Live model proposals to add or swap parts require confirmation.
- The supplier receives part IDs and quantities plus normal connection metadata. The quote payload excludes the chat and model key. Avoid confidential input. See [security guidance](SECURITY.md).

## Run locally

Use Node.js 22 or newer and a current browser. The server uses built-in modules.

```sh
git clone https://github.com/Waqas-44/voltagent-open-web.git
cd voltagent-open-web
node server.mjs
```

Open [localhost](http://127.0.0.1:8081/). The supplier bridge allows the published GitHub Pages origin. Use the [public demo](https://waqas-44.github.io/voltagent-open-web/) for approved quotes. Localhost can exercise the decline path.

## Tests and conformance

From the project root, run the four test suites in another terminal.

```sh
node tests/calc.test.mjs
node tests/demo.test.mjs
node tests/security.test.mjs
node tests/supplier.test.mjs
```

Place the [Agentic Web repository](https://github.com/cognizant-ai-labs/agentic-web) alongside this project as `../agentic-web`. Use the challenge's applicable specification version.

```sh
node ../agentic-web/skills/agentify-website/scripts/build_network.mjs voltagent.hocon --manifest agent-manifest.json --check
node ../agentic-web/conformance/check_site.mjs http://127.0.0.1:8081 --local-site --scripted-only
node ../agentic-web/conformance/check_site.mjs https://waqas-44.github.io/voltagent-open-web/
```

The published Stage 1 run passed with Groq returning HTTP 200 for P2. P5 confirmed that declining consent sent nothing to VoltSupplier. The approved quotation was tested separately. To repeat live P2, set `CONFORMANCE_GROQ_API_KEY` privately in the checker shell. A scripted run skips live model acceptance.

## Commercial roadmap

The current demo exports CSV and JSON and uses illustrative supplier prices. Future work would help electrical contractors turn a bill of quantities (BOQ) into a customer estimate.

1. Import project quantities and dated supplier CSV price lists. Match manufacturer part numbers, ratings and units. Flag duplicate, missing and expired prices for review.
2. Compare authorized supplier feeds by currency, stock, delivery cost and quote validity. Record each price source and timestamp.
3. Show materials, labour, taxes and markup separately. Require estimator approval before issuing a customer quotation.

## Deployment and attribution

GitHub Pages serves the repository root from `main`. VoltSupplier is deployed separately on Netlify. Moving the demo requires updating the supplier's caller allowlist and framing policy. Moving the supplier also requires updating VoltAgent's partner URL, allowed origin and frame policy.

After changing [voltagent.hocon](voltagent.hocon) or the manifest, regenerate outputs with the builder above without `--check`, then check again. Preserve generated bridge and runtime files. For optional Node hosting, see [render.yaml](render.yaml).

The bundled Cognizant Agentic Web runtime includes nsdeploy code. See [runtime provenance](runtime/README.md) and the [Apache 2.0 license](runtime/LICENSE.txt) for those components. Third-party model providers have their own terms.
