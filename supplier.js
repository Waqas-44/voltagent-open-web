// The published supplier has one read action. Run this fixed route without
// sending any free-form model text or allowing remote code in the host page.
const supplierOrigin = "https://taupe-druid-a8e1ea.netlify.app";
const resultNode = byId("supplierResult");
let pendingQuote, busySupplier = false, supplierGeneration = 0;

function clearSupplierQuote() {
  supplierGeneration++;
  pendingQuote = null;
  byId("useSupplier").hidden = true;
  resultNode.textContent = "";
}

function supplierSnapshot() {
  return JSON.stringify([state.calc,state.supply,state.busVolt,state.loadKw,state.bom]);
}

async function readSupplier(lines) {
  const {ActionBridgeClient} = await import("./runtime/action-transport.js");
  const client = new ActionBridgeClient(supplierOrigin + "/bridge/action-bridge.html","VoltSupplier");
  const abort = new AbortController();
  const timer = setTimeout(() => { abort.abort(); client.dispose(); },20000);
  async function read(path) {
    const r = await fetch(supplierOrigin + path,{credentials:"omit",redirect:"error",signal:abort.signal,cache:"no-store"});
    if (!r.ok) throw Error();
    return r.json();
  }
  try {
    const manifest = await read("/agent-manifest.json");
    const site = manifest.networks.find(n=>n.name==="voltsupplier");
    if (site.hocon!=="./voltsupplier.network.json" || manifest.actions.bridge!=="./bridge/action-bridge.html" ||
        !manifest.actions.agentTools.includes("quote_parts")) throw Error();
    const network = await read("/voltsupplier.network.json");
    const agent = network.tools.find(t=>t.name===site.front_man);
    if (agent.tools.length!==1 || agent.tools[0]!=="website_quote_parts") throw Error();
    await client.connect();
    const catalog = await client.request("catalog");
    const name = agent.tools[0].slice("website_".length);
    if (!catalog.some(a=>a.name===name && a.effect==="read")) throw Error();
    return await client.request("execute",{name,args:{lines},requestId:crypto.randomUUID(),slyData:{}});
  } finally {clearTimeout(timer); client.dispose();}
}

function compareSupplier(data,items) {
  if (data.currency!=="USD" || data.illustrative!==true || !Array.isArray(data.items) ||
      data.items.length!==items.length) throw Error();
  const details = [];
  const rows = items.map((p,i)=>{
    const q=data.items[i];
    if (q.id!==p.id || q.qty!==p.qty || q.rating!==p.rating ||
        !Number.isSafeInteger(q.price) || q.price<1 || q.price>1000000 ||
        !Number.isSafeInteger(q.stock) || q.stock<0 || q.stock>1000000) throw Error();
    const use = q.stock>=p.qty && q.price<p.price;
    details.push(p.id+" x "+p.qty+" | "+money(q.price)+" each | "+q.stock+" available | "+
      (use?"switch":q.stock<p.qty?"insufficient stock":"keep current"));
    return use ? {...p,supplier:"VoltSupplier",price:q.price,stock:q.stock} : p;
  });
  if (rows.some(p=>!isCompatible(p,rows))) throw Error();
  const total = rows.reduce((sum,p)=>sum+p.price*p.qty,0);
  return {rows,total,details};
}

async function requestSupplier() {
  const reply=(message,ok=false)=>{resultNode.textContent=message;return {ok,message};};
  if (busySupplier) return {ok:false,message:"Quote already in progress."};
  clearSupplierQuote();
  if (!state.bom.length || incompleteBudget(state.bom) || state.bom.some(p=>!isCompatible(p)))
    return reply("Load a complete, compatible BOM before requesting prices.");
  const lines=state.bom.map(({id,qty})=>({id,qty}));
  if (!confirm("Allow one read-only quote from VoltSupplier?\n"+supplierOrigin+
    "\nSend only part IDs and quantities. No key, chat or order. Illustrative prices.\n\n"+
    lines.map(p=>p.id+" x "+p.qty).join("\n"))) return reply("Declined. No supplier contacted.");
  const snapshot=supplierSnapshot(), generation=supplierGeneration;
  busySupplier=true;
  byId("askSupplier").disabled=true;
  resultNode.textContent="Checking VoltSupplier inventory...";
  try {
    const data=await readSupplier(lines);
    if (generation!==supplierGeneration || snapshot!==supplierSnapshot()) return reply("BOM changed. Request a fresh quote.");
    const offer=compareSupplier(data,state.bom);
    const savings=getBomTotal()-offer.total;
    if (savings>0) {
      pendingQuote={...offer,snapshot,expires:Date.now()+300000};
      byId("useSupplier").hidden=false;
    }
    const summary="VoltSupplier | Illustrative USD quote\n"+offer.details.join("\n")+
      "\nCurrent "+money(getBomTotal())+" | Best "+money(offer.total)+" | Save "+money(savings);
    trace("VoltSupplier","Verified quote. Potential savings "+money(savings));
    return reply(summary,true);
  } catch {
    return reply("Supplier unavailable or quote invalid. BOM unchanged.");
  } finally {busySupplier=false; byId("askSupplier").disabled=false;}
}
byId("askSupplier").onclick=()=>requestSupplier();
byId("useSupplier").onclick=()=>{
  const q=pendingQuote;
  if (!q || q.snapshot!==supplierSnapshot() || Date.now()>q.expires) {
    clearSupplierQuote();
    resultNode.textContent="Quote expired or BOM changed. Request again.";
    return;
  }
  invalidateRequest();
  state.bom=q.rows;
  renderBom();
  resultNode.textContent="Applied VoltSupplier prices. Total "+money(getBomTotal())+". No purchase made.";
  trace("VoltSupplier",resultNode.textContent);
};
register("voltsupplier","Request an illustrative quote for the current BOM after consent. Do not include private data.",
  {request:{type:"string"}},["request"],()=>requestSupplier());
