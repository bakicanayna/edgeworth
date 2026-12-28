"use strict";

// Recognize max(a*x,b*y) in either order. Multiple pure terms on the
// same axis reduce to the largest positive coefficient on that axis.
function maxDemandSide(R) {
  for (const [i, source] of [R.input.a, R.input.b].entries()) {
    const t = strip(parse(source));
    if (t[0] !== 'max') continue;
    const weights = [Z, Z];
    function visit(node) {
      if (node[0] === 'max') return visit(node[1]) && visit(node[2]);
      const pieces = branches(node, unit(0), unit(1));
      if (pieces.length !== 1) return false;
      const {g, f} = pieces[0];
      const axis = sg(f[0]) ? 0 : 1;
      if (g.length || sg(f[4]) || sg(f[1 - axis]) || sg(f[axis]) <= 0) return false;
      if (cmp(f[axis], weights[axis]) > 0) weights[axis] = f[axis];
      return true;
    }
    try {
      if (visit(t) && weights.every(sg)) return {i, weights};
    } catch {
      // Nonlinear or over the branch limit. The other consumer may qualify.
    }
  }
  return null;
}

function hasMaxDemand(R) {
  return !!maxDemandSide(R);
}

// At positive prices this consumer chooses a corner even at a tie. For
// r = px/py, x-only demand is e + f/r with r <= a/b. Its minimum is
// e + f*b/a. The y-only argument is symmetric. Free goods are unbounded.
function checkMaxDemand(R, wx, wy, {i, weights}) {
  const {X, Y} = R;
  const [name, other] = i ? ['B', 'A'] : ['A', 'B'];
  const w = [[wx, wy], [sub(X, wx), sub(Y, wy)]];
  const utility = parse(i ? R.input.a : R.input.b);
  const unresolved = {
    status: 'unresolved',
    message: `${name} chooses only x or only y. The demand bounds leave at least one case unresolved.`
  };
  const reasons = [];
  for (const [k, good] of ['x', 'y'].entries()) {
    const total = [X, Y][k];
    const demand = add(w[i][k], mul(w[i][1 - k], div(weights[1 - k], weights[k])));
    const cap = sub(total, demand);
    if (sg(cap) < 0) {
      reasons.push(`Buying only ${good} requires at least ${str(demand)} units, above the supply of ${str(total)}.`);
      continue;
    }
    const remaining = [interval(X), interval(Y)];
    remaining[k] = [0n, interval(cap)[1]];
    try {
      const endowment = enclose(utility, ...w[1 - i].map(interval));
      if (enclose(utility, ...remaining)[1] >= endowment[0]) return unresolved;
    } catch {
      return unresolved;
    }
    reasons.push(`Buying only ${good} leaves ${other} with ${good} ≤ ${str(cap)}, so ${other} prefers the endowment.`);
  }
  return {
    status: 'none',
    message: `No competitive equilibrium. ${name} spends the entire budget on one good. ${reasons.join(' ')}`
  };
}

// Load after engine.js. All prices, bundles and comparisons here are rational.
function findEquilibrium(R, wx, wy) {
  const {X, Y} = R;
  const found = (x, y, p) => ({status: 'found', x, y, p});
  const unresolved = {
    status: 'unresolved',
    message: 'No equilibrium was verified at the prices tested. Other prices may work.'
  };
  if (sg(wx) < 0 || sg(wy) < 0 || cmp(wx, X) > 0 || cmp(wy, Y) > 0) {
    return {status: 'unresolved', message: 'Choose an endowment inside the box.'};
  }
  if (R.kind === 'cobb') {
    const z = candidate(R, wx, wy);
    if (z) return found(...z);
    return {status: 'none', message: 'A consumer with zero wealth cannot afford a bundle in the log utility domain.'};
  }
  if (R.kind !== 'linear') {
    const side = maxDemandSide(R);
    if (side) return checkMaxDemand(R, wx, wy, side);
    return {status: 'unsupported', message: 'Equilibrium search supports piecewise-linear and Cobb–Douglas preferences.'};
  }

  const A = parse(R.input.a), B = parse(R.input.b);
  const parts = [A, B].map(t => branches(strip(t), unit(0), unit(1)));
  const endowments = [[wx, wy], [sub(X, wx), sub(Y, wy)]];
  const half = Q(1, 2);
  const priceAt = (dx, dy) => cmp(dx, dy) ? div(dy, sub(dy, dx)) : null;

  // Maximize over the full budget, even when a free good makes it unbounded.
  // Use the supremum of every feasible piece. Open boundaries cannot create
  // spurious solutions because the chosen allocation must attain the bound.
  function supremum(pieces, budget) {
    let best = null;
    for (const {f, g} of pieces) {
      const limits = project([...g, test(unit(0)), test(unit(1)), test(budget),
        test(diff(f, unit(2)))], [0, 1]);
      if (!limits) continue;
      const upper = limits.find(h => sg(h.f[2]) < 0);
      if (!upper) return null;
      const u = div(upper.f[4], neg(upper.f[2]));
      if (!best || cmp(u, best) > 0) best = u;
    }
    return best;
  }

  // Market clearing forces both budgets to bind. Parameterize A's consumption
  // as (wx + q*t, wy - p*t), then intersect all the guards as intervals in t.
  function witness(constraints, p, q) {
    let low = null, high = null;
    for (const {f, strict} of constraints) {
      const slope = sub(mul(f[0], q), mul(f[1], p));
      const intercept = val(f, wx, wy);
      if (!sg(slope)) {
        if (sg(intercept) < (strict ? 1 : 0)) return null;
        continue;
      }
      const t = div(neg(intercept), slope);
      if (sg(slope) > 0) {
        if (!low || cmp(t, low) > 0) low = t;
      } else if (!high || cmp(t, high) < 0) high = t;
    }
    if (!low || !high || cmp(low, high) > 0) return null;
    const t = mul(half, add(low, high));
    const x = add(wx, mul(q, t)), y = sub(wy, mul(p, t));
    return inside(constraints, x, y) ? [x, y] : null;
  }

  function atPrice(p) {
    const q = sub(O, p);
    const cost = sum(scale(unit(0), p), scale(unit(1), q));
    const [a, b] = parts.map((pieces, i) => {
      const m = val(cost, ...endowments[i]);
      return supremum(pieces, diff(K(m), cost));
    });
    if (!a || !b) return null;
    for (const s of R.current) {
      const g = [...s.g, test(diff(s.a, K(a))), test(diff(s.b, K(b)))];
      const z = witness(g, p, q);
      if (z && checkLinear(R, A, B, ...z, wx, wy, p).eq) return found(...z, p);
    }
    return null;
  }

  const prices = new Map();
  function consider(p) {
    if (p && sg(p) >= 0 && cmp(p, O) <= 0) prices.set(str(p), p);
  }
  consider(half);
  const lines = parts.map(pieces => {
    const unique = new Map();
    for (const {f, g} of pieces) {
      consider(priceAt(f[1], neg(f[0]))); // slope of this indifference line
      for (const {f: [a, b, , , c]} of [...g, test(unit(0)), test(unit(1))]) {
        if (!sg(a) && !sg(b)) continue;
        const normalized = scale([a, b, c], div(O, sg(a) ? a : b));
        unique.set(normalized.map(str).join(','), normalized);
      }
    }
    return [...unique.values()];
  });

  // For continuous piecewise-linear preferences homogeneous up to an additive
  // constant, a positive-wealth consumer spends on a ray maximizing gain per
  // dollar. Between guard rays that ratio is monotone or constant. Its rankings
  // can change only at pairwise ties, including ties between disjoint optima.
  const continuous = t => t[0] === 'c' || (t[0] !== 'where' && t.slice(1).every(continuous));
  const homogeneous = [A, B].every((t, i) =>
    continuous(strip(t))
    && lines[i].every(([, , c]) => !sg(c))
    && parts[i].every(({f}) => !cmp(f[4], parts[i][0].f[4])));
  for (const [i, edges] of lines.entries()) {
    const rays = [];
    for (const [a, b, c] of edges) {
      consider(priceAt(b, neg(a)));
      if (sg(c) || sg(a) * sg(b) > 0) continue;
      const x = sg(b) ? O : Z, y = sg(b) ? div(neg(a), b) : O;
      const piece = parts[i].find(({g}) => inside(g, x, y));
      if (!piece) continue;
      const gain = sub(val(piece.f, x, y), piece.f[4]);
      for (const [u, v, w] of rays) {
        consider(priceAt(sub(mul(x, w), mul(u, gain)), sub(mul(y, w), mul(v, gain))));
      }
      rays.push([x, y, gain]);
    }
  }

  // If both spend on fixed rays, their bundles must intersect in A's box.
  // The ordering of their budget-line intersections changes only when the
  // budget passes through one of these crossings. Coincident rays allow a
  // whole price interval, so test one interior point of every interval too.
  for (const [a, b, c] of lines[0]) {
    for (const [d, e, f] of lines[1]) {
      const det = sub(mul(a, e), mul(b, d));
      if (!sg(det)) continue;
      const h = add(f, add(mul(d, X), mul(e, Y)));
      const x = div(neg(add(mul(c, e), mul(b, h))), det);
      const y = div(add(mul(a, h), mul(c, d)), det);
      if (sg(x) < 0 || sg(y) < 0 || cmp(x, X) > 0 || cmp(y, Y) > 0) continue;
      consider(priceAt(sub(x, wx), sub(y, wy)));
    }
  }
  consider(Z);
  consider(O);
  const cuts = [...prices.values()].sort(cmp);
  for (let i = 1; i < cuts.length; i++) consider(mul(half, add(cuts[i - 1], cuts[i])));

  let complete = homogeneous;
  for (const p of prices.values()) {
    try {
      const result = atPrice(p);
      if (result) return result;
    } catch (e) {
      if (e.message !== 'Projection limit') throw e;
      complete = false;
    }
  }
  const side = maxDemandSide(R);
  if (side) {
    const result = checkMaxDemand(R, wx, wy, side);
    if (result.status === 'none' || !complete) return result;
  }
  return complete ? {
    status: 'none',
    message: 'No competitive equilibrium exists for these preferences and endowments. The two demands cannot clear both markets at any price.'
  } : unresolved;
}
