# VoltAgent

VoltAgent helps a designer answer two questions early in an electrical project. What protection rating does the load require under a simplified model? Can a set of compatible catalog parts meet the budget?

For example, a 5 kW DC load at 48 V draws 104.17 A. At 40 °C the demo applies a continuous-load margin and temperature adjustment to reach 134.12 A. The next listed breaker is 160 A. A cheaper 125 A breaker fails the check, even when it would help meet the budget.

**Educational demo.** A licensed engineer must verify equipment selection, conductor ampacity, fault ratings, coordination and applicable codes before procurement or installation. All supplier quotes, inventory and peer interactions are illustrative.

## Run locally

Use Node.js 22 or newer and a current browser. The server uses Node built-ins.

~~~sh
node server.mjs
~~~

Open [VoltAgent on localhost](http://127.0.0.1:8081/). No key is required.

## Try the demo in one minute

1. Choose **Solar DC System**. Compare the sizing steps with the 160 A breaker and 200 A busbar in the bill of materials (BOM).
2. Choose **Tight Budget**. The planner tests 60% of the proposed total and reports the lowest compatible price when it cannot meet the budget.
3. Choose **Catch AI Mistake**. The verifier checks a simulated 125 A claim and shows the correction.
4. Choose **Incompatible BOM**. The load changes to three-phase AC while the DC parts remain visible. Use **Load sample BOM** to rebuild.
5. Choose **Industrial Motor** to inspect a 30 kW, 400 V three-phase example. Export the BOM as CSV or JSON, or print it.

Scenario buttons replace the current sample. The verifier checks selected numerical claims against the current calculation and BOM. It cannot validate every statement or determine installation safety.

## Chat and privacy

Try **Run Agents** with one of these prompts.

- Size 5 kW 48 V DC 40 C under $800
- List breakers under $150
- Show BOM summary
- Add BRK-DC125
- Swap BRK-DC125 for BRK-DC160

The keyless assistant uses a rule-based model at `POST /api/demo/v1/chat/completions`. Static hosting uses a browser fallback. Run the Node server to expose the endpoint to other clients. The calculator and simulated external call run locally.

For live requests, select Groq, Otari, OpenAI or a trusted custom HTTPS chat completions endpoint. Check model access, enter your own key and choose **Save**. Custom endpoints need browser CORS, bearer authentication and OpenAI-compatible tool calling.

The tab holds the key in memory. Clear it with **Clear Key**, reload, or change provider or endpoint. Live requests send prompts, network instructions and tool results directly to the chosen provider. The demo server receives keyless prompts and tool results. Avoid confidential input. Never commit credentials.

## Network and tools

The [manifest](agent-manifest.json) points to the [published network](voltagent.network.json). Its front agent is `voltagent_assistant`. The calculator and planner are local functions. The simulated peer makes no external request.

| Tool | What it does |
| --- | --- |
| `website_calculate_protection` | Computes load current, margin, derating and the next listed breaker |
| `website_search_catalog` | Finds mock parts by category and maximum price |
| `website_get_bom_summary` | Reads the calculation, items, total and budget |
| `website_add_to_bom` | Adds a catalog item subject to stock |
| `website_swap_bom_item` | Replaces a part while retaining quantity |

[calc-core.js](calc-core.js) uses P/V for DC, P/(V × pf) for single-phase AC and P/(√3 × V × pf) for balanced three-phase AC with line-to-line voltage. The continuous multiplier is 1.25. The demo increases the target by 0.6% for each degree above 35 °C. These assumptions are simplified. An engineer must specify the conductor.

## Tests and conformance

Place the [Agentic Web repository](https://github.com/cognizant-ai-labs/agentic-web) beside this project as `../agentic-web`. Run these from the VoltAgent root with the server running in another terminal.

~~~sh
node tests/calc.test.mjs
node tests/demo.test.mjs
node ../agentic-web/skills/agentify-website/scripts/build_network.mjs voltagent.hocon --manifest agent-manifest.json --check
node ../agentic-web/conformance/check_site.mjs http://127.0.0.1:8081 --local-site
~~~

After editing [voltagent.hocon](voltagent.hocon) or the manifest, run the builder without `--check` to regenerate outputs, then repeat the check. Preserve the supplied runtime and generated bridge files.

For live Groq verification, set `CONFORMANCE_GROQ_API_KEY` privately in the test shell. Inspect P2 to see which model endpoint was tested. A scripted pass alone does not establish live provider acceptance.

## Deploy

Use [render.yaml](render.yaml) with a Render Blueprint or create a Node web service with build command `node --check server.mjs`, start command `node server.mjs` and `HOST=0.0.0.0`. The host supplies `PORT`. Serve at the HTTPS origin root. No provider secret is required on the host.

Verify that the public URL serves `/agent-manifest.json` as JSON. Run the same site checker against the public HTTPS URL without `--local-site`.

## Attribution

The bundled browser runtime comes from the Cognizant Agentic Web project and includes nsdeploy code. See the [runtime provenance](runtime/README.md) and [Apache 2.0 license](runtime/LICENSE.txt). That license covers the identified runtime components. Third-party model services have their own terms.

## External quote walkthrough

Load the sample BOM, then select **Request supplier quote** or enter "supplier quote".
Decline to keep everything local. Accept to contact https://taupe-druid-a8e1ea.netlify.app
and request exact IDs and quantities through its read-only action bridge. The
supplier receives normal browser connection metadata. No prompt, model key or
private context is included in the quote payload. In live chat, the model can read
the quote summary. A live model can request this action but cannot approve it.
The button and chat use a fixed dispatch to the supplier agent's sole published
read action. No second model is required. Prices and inventory are synthetic.
Apply savings separately within five minutes. Stock is never reserved.
The simulated external call is a separate local demonstration.
