import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const fields = {};
const ctx = vm.createContext({byId:id=>fields[id]??={}, register(){}, isCompatible:p=>p.rating==="160 A",money:String});
vm.runInContext(readFileSync(new URL("../supplier.js",import.meta.url),"utf8"),ctx);
const part={id:"A",qty:2,price:110,rating:"160 A"};
function offer(change={}) {
  return ctx.compareSupplier({currency:"USD",illustrative:true,items:[{...part,price:95,stock:4,...change}]},[part]);
}
assert.equal(offer().total,190);
assert.equal(offer({stock:1}).total,220);
assert.equal(offer({price:111}).total,220);
for (const change of [{price:0},{price:NaN},{qty:1},{id:"B"},{rating:"125 A"},{stock:-1}])
  assert.throws(()=>offer(change));
assert.equal(part.price,110);
console.log("Supplier tests passed");
