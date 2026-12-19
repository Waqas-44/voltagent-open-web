(function () {
  "use strict";
  const standardAmps = Object.freeze([6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630]);

  // Simplified demo thresholds, not code tables.
  function cableEstimate(a) {
    if (a === null) return null;
    if (!Number.isFinite(a) || a <= 0) throw new RangeError("Invalid breaker rating.");
    if (a > 250) return null;
    return a > 140 ? 70 : a > 105 ? 50 : a > 75 ? 35 : a > 50 ? 25 : 16;
  }

  function withinTolerance(actual, expected, tolerance = 0.005) {
    return [actual, expected, tolerance].every(Number.isFinite) && tolerance >= 0 &&
      Math.abs(actual - expected) <= tolerance;
  }

  function computeProtection(kw, volt, temp, supply = "DC", pf = 1) {
    if (![kw, volt, temp, pf].every(Number.isFinite) || kw <= 0 || volt <= 0 ||
        !["DC", "1P", "3P"].includes(supply) || pf <= 0 || pf > 1) {
      throw new RangeError("Use positive power and voltage, a temperature and 0 < pf \u2264 1.");
    }

    const watts = kw * 1000;
    const divisor = volt * (supply === "3P" ? Math.sqrt(3) : 1) * (supply === "DC" ? 1 : pf);
    const round = n => Number(n.toFixed(2));
    const currentA = round(watts / divisor);
    const marginA = round(currentA * 1.25);
    // Retain the existing 0.6% uplift per degree above 35\u00b0C.
    const factor = 1 / (1 + Math.max(0, temp - 35) * 0.006);
    const target = marginA / factor;
    if (!Number.isFinite(target) || !target) throw new RangeError("Load outside calculation range.");
    const breakerTargetA = round(target);
    // Do not round down across a standard-rating boundary.
    const selectionTarget = Math.max(target, watts / divisor * 1.25 / factor);
    const nextBreakerA = standardAmps.find(a => a >= selectionTarget) ?? null;
    return { supply, pf: supply === "DC" ? null : pf, currentA, marginA, factor,
      breakerTargetA, nextBreakerA, cableMm2: cableEstimate(nextBreakerA) };
  }

  const api = Object.freeze({ computeProtection, cableEstimate, withinTolerance, standardAmps });
  if (typeof module !== "undefined") module.exports = api;
  else globalThis.VoltCalc = api;
})();