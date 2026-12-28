"use strict";

// For one consumer with max(a*x,b*y), holding their utility at least at
// u leaves the other consumer a union of two boxes. In their own coordinates
// the upper corners are (X-u/a,Y) and (X,Y-u/b), when feasible.
function makePointTest(R) {
  if (R.kind !== 'cover') return null;
  const side = maxDemandSide(R);
  if (!side) return null;
  const utility = strip(parse(side.i ? R.input.a : R.input.b));

  // Restrict the grammar to nonnegative, coordinatewise nondecreasing
  // expressions. Bound the size of exact powers, including nested powers.
  function size([k, a, b]) {
    if (k === 'x' || k === 'y' || (k === 'c' && sg(a) >= 0)) return 1;
    if (k === '/' && b[0] === 'c' && sg(b[1]) > 0) return 1 + size(a);
    if (k === '^' && b[1][1] === 1n && sg(b[1]) > 0) return Number(b[1][0]) * size(a);
    if (['+', '*', 'min', 'max'].includes(k)) return size(a) + size(b);
    return Infinity;
  }
  if (size(utility) > 128) return null;

  function build({convert, plus, minus, times, divide, power, compare}) {
    const X = convert(R.X), Y = convert(R.Y), zero = convert(Z);
    const [a, b] = side.weights.map(convert);

    // Each node returns [value, drop mask]. Bits 1 and 2 mean that reducing
    // x or y, respectively, by any sufficiently small positive amount
    // strictly lowers utility. At a tie, min falls if either argument falls,
    // whereas max falls only if both do. This also handles flat kinks.
    function compile([k, l, r]) {
      if (k === 'x') return (x, y) => [x, 1];
      if (k === 'y') return (x, y) => [y, 2];
      if (k === 'c') {
        const value = convert(l);
        return () => [value, 0];
      }
      const left = compile(l);
      if (k === '^' || k === '/') {
        const transform = k === '^' ? v => power(v, r[1][0]) : v => divide(v, convert(r[1]));
        return (x, y) => {
          const [value, mask] = left(x, y);
          return [transform(value), mask];
        };
      }
      const right = compile(r);
      return (x, y) => {
        const u = left(x, y), v = right(x, y);
        if (k === '+') return [plus(u[0], v[0]), u[1] | v[1]];
        if (k === '*') {
          const value = times(u[0], v[0]);
          return [value, compare(value, zero) > 0 ? u[1] | v[1] : 0];
        }
        const order = compare(u[0], v[0]);
        if (order) return (k === 'min' ? order < 0 : order > 0) ? u : v;
        return [u[0], k === 'min' ? u[1] | v[1] : u[1] & v[1]];
      };
    }
    const evaluate = compile(utility);
    return (x, y) => {
      if (!side.i) { x = minus(X, x); y = minus(Y, y); }
      const ax = times(a, minus(X, x)), by = times(b, minus(Y, y));
      const order = compare(ax, by);
      const xCap = order >= 0 ? x : minus(X, divide(by, a));
      const yCap = order <= 0 ? y : minus(Y, divide(ax, b));
      const here = evaluate(x, y)[0];
      // The corner maximizes the monotone utility over this box. If it ties,
      // a strict gain for the max consumer requires lowering the capped
      // coordinate. Monotonicity makes the local drop test conclusive.
      function dominates(cap, axis) {
        if (compare(cap, zero) < 0) return false;
        const [value, mask] = axis === 1 ? evaluate(cap, Y) : evaluate(X, cap);
        const gain = compare(value, here);
        return gain > 0 || (gain === 0 && compare(cap, zero) > 0 && !(mask & axis));
      }
      return !dominates(xCap, 1) && !dominates(yCap, 2);
    };
  }

  const exact = build({
    convert: q => q, plus: add, minus: sub, times: mul, divide: div, compare: cmp,
    power: ([n, d], p) => [n ** p, d ** p]
  });
  const test = (x, y) => exact(x, y) ? 'efficient' : 'inefficient';
  // Only the sampled drawing uses floating point. Point labels always use
  // the exact comparison above, including at ties and zero endowments.
  test.preview = build({
    convert: num, plus: (a, b) => a + b, minus: (a, b) => a - b,
    times: (a, b) => a * b, divide: (a, b) => a / b, power: (a, p) => a ** Number(p),
    compare: (a, b) => Math.abs(a - b) <= 1e-12 * Math.max(Math.abs(a), Math.abs(b)) ? 0 : Math.sign(a - b)
  });
  return test;
}
