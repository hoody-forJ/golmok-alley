// Lighting rule for a conditional joint late opening. Written twice on purpose: a separate Python version gives the same answers for 3,000 random inputs (tools/check_rule.mjs).
// shops:   [{id, k, m}]   k = least number of OTHER shops that must also open,
//                         m = least number of pledged visitors for this shop
// pledges: [{visitor, shop}]  free pledges; one visitor counts once per shop
// Returns {lit, open, stable, off, rounds}. Pledges for a switched-off shop lapse.
function lightAlley(shops, pledges, minOpen) {
  if (minOpen === undefined) minOpen = 5;
  var count = new Map(), seen = new Set();
  shops.forEach(function (s) { count.set(s.id, 0); });
  pledges.forEach(function (p) {
    var key = JSON.stringify([p.visitor, p.shop]);
    if (count.has(p.shop) && !seen.has(key)) {
      seen.add(key);
      count.set(p.shop, count.get(p.shop) + 1);
    }
  });
  var on = shops.slice(), off = [], rounds = 0;
  while (true) {
    var n = on.length, keep = [], failed = [];
    on.forEach(function (s) {
      if (count.get(s.id) < s.m) failed.push({ id: s.id, reason: 'pledges' });
      else if (n - 1 < s.k) failed.push({ id: s.id, reason: 'shops' });
      else keep.push(s);
    });
    if (failed.length === 0) break;
    rounds += 1;
    failed.forEach(function (f) { off.push({ id: f.id, round: rounds, reason: f.reason }); });
    on = keep;
  }
  var stable = on.map(function (s) { return s.id; });
  var lit = stable.length >= minOpen;
  return { lit: lit, open: lit ? stable : [], stable: stable, off: off, rounds: rounds };
}

if (typeof module !== 'undefined') module.exports = { lightAlley: lightAlley };
