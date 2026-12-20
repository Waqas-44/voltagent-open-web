import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

const fields = {};
const field = id => fields[id] ??= { value: "", dataset: {} };
let accept = false, message = "";
const ctx = vm.createContext({
  URL, location: {origin: "https://example.org"},
  document: {getElementById: field, addEventListener() {}},
  window: {addEventListener() {}, confirm(text) { message = text; return accept; }}
});
const run = code => vm.runInContext(code, ctx);
for (const file of ["calc-core.js", "script.js"])
  run(readFileSync(new URL("../" + file, import.meta.url), "utf8"));
field("provider").value = "Groq";
run("configureProviders()");
function save(token) {
  field("apiKey").value = token;
  field("apiKey").oninput();
  field("provider").onchange();
  field("saveConfigBtn").onclick();
  assert.equal(field("apiKey").value, "");
  return !!run("state.config.apiKey");
}
function select(name) {
  field("provider").value = name;
  field("provider").onchange();
  assert.ok(!run("state.config.apiKey"));
}
const keys = {Groq:"gsk_test", OpenAI:"sk-proj-test", OpenRouter:"sk-or-v1-test",
  Otari:"otk_test", "Otari EU":"otk_v1_eu_test"};
for (const name of Object.keys(keys)) {
  select(name);
  for (const [owner, token] of Object.entries(keys)) assert.equal(save(token), owner === name);
  assert.ok(save(keys[name]));
}
select("Custom");
field("modelName").value = "test";
field("apiUrl").value = "https://custom.example/test";
assert.ok(!save("example-token"));
assert.match(message, /custom\.example/);
accept = true;
assert.ok(save("example-token"));
field("apiUrl").oninput();
assert.ok(!run("state.config.apiKey"));
assert.ok(!save(keys.Groq));
for (const endpoint of ["http://custom.example", "https://user@custom.example", "https://custom.example/?q=x", "https://api.groq.com"]) {
  field("apiUrl").value = endpoint;
  assert.ok(!save("example-token"));
}
run("state.calc = {nextBreakerA:160}");
const add = 'approveBomChange("website_add_to_bom",{partId:"BRK-DC125"}';
assert.ok(run(add + ',"",false)'));
assert.match(message, /incompatible parts: BRK-DC125/);
accept = false;
assert.ok(!run(add + ',"",false)'));
assert.ok(run(add + ',"add BRK-DC125",true)'));
assert.ok(!run(add + ',"explain add BRK-DC125",true)'));
console.log("Security tests passed");
