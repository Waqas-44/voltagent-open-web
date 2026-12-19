import assert from "node:assert/strict";
import core from "../calc-core.js";
const { computeProtection, cableEstimate, withinTolerance } = core;
for (const [input, expected] of [
  [[5,48,40,"DC"], [104.17,130.21,134.12,160]],
  [[3.6,48,40,"DC"], [75,93.75,96.56,100]],
  [[10,400,40,"3P",0.9], [16.04,20.05,20.65,25]],
  [[30,400,40,"3P",0.82], [52.81,66.01,67.99,80]],
  [[1.84,230,30,"1P",0.8], [10,12.5,12.5,16]]
]) {
  const c = computeProtection(...input);
  assert.deepEqual([c.currentA,c.marginA,c.breakerTargetA,c.nextBreakerA], expected);
}
assert.equal(computeProtection(5,48,30).factor, 1);
for (const input of [[0,48,40],[5,0,40],[5,400,40,"3P",1.2],[5,230,40,"1P",0],
  [5,48,40,"AC"],[NaN,48,40],[5,48,NaN],[5,NaN,40],[5,230,40,"1P",NaN]]) {
  assert.throws(() => computeProtection(...input), RangeError);
}
assert.equal(cableEstimate(160),70);
assert.equal(cableEstimate(250), 70);
assert.equal(cableEstimate(251), null);
assert.equal(computeProtection(10, 48, 40).cableMm2, null);
assert.equal(computeProtection(30, 48, 40).cableMm2, null);
assert.equal(cableEstimate(null),null);
assert(withinTolerance(10.004,10));
assert(!withinTolerance(10.01,10));
assert(!withinTolerance(NaN,10));
console.log("Calculator tests passed");