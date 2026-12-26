const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Atlas = require('../app/logic.js');
const MAP = require('../app/map.js');
const { loadAddon } = require(process.env.PKADDON_HARNESS);
const DIR = path.join(__dirname, '..');

test('capital cities fall inside their countries', () => {
  const at = (lon, lat) => Atlas.countryAt(MAP, lon, lat)?.name;
  assert.equal(at(2.35, 48.86), 'France');
  assert.equal(at(-77.04, -12.05 + 0.2), 'Peru');
  assert.equal(at(36.82, -1.29), 'Kenya');
  assert.equal(at(139.69, 35.69), 'Japan');
  assert.equal(at(28.2, -29.6), 'Lesotho', 'a country inside another one');
  assert.equal(at(-30, 30), undefined, 'the sea');
  assert.equal(Atlas.findCountry(MAP, 'USA').name, 'United States of America');
  assert.equal(Atlas.findCountry(MAP, 'Atlantis'), null);
});

test('places are graded by distance', () => {
  const london = { lat: 51.5, lon: -0.13 };
  const paris = { lat: 48.86, lon: 2.35 };
  assert.ok(Math.abs(Atlas.distanceKm(london, paris) - 343) < 10);
  assert.equal(Atlas.gradePlace({ ...london, tolerance_km: 100 }, paris).right, false);
  assert.equal(Atlas.gradePlace({ ...london, tolerance_km: 400 }, paris).right, true);
});

test('Study Hub: clicking the map answers both map questions', async () => {
  const h = await loadAddon(DIR, { quiet: true });
  try {
    const place = h.app.question('place', { mode: 'exam', card: { prompt: 'Paris', data: { lat: 48.86, lon: 2.35 } } });
    const svg = place.stage.querySelector('svg');
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 144 }); // the world view, one pixel a degree
    h.app.fire(svg, 'click', { clientX: 182.35, clientY: 35.14 });
    assert.equal(place.grade().kind, 'correct');
    const country = h.app.question('country', { mode: 'exam', card: { prompt: 'Peru', data: { country: 'Peru' } } });
    const names = require('../app/map.js').map((c) => c.name);
    h.app.fire(country.stage.querySelector(`[data-country="${names.indexOf('Peru')}"]`), 'click');
    assert.equal(country.grade().kind, 'correct');
  } finally {
    await h.close();
  }
});

test('no coastline runs across the map, and places by the date line are found', () => {
  for (const c of MAP) {
    if (c.name === 'Antarctica') continue;
    for (const r of c.rings) {
      for (let i = 2; i < r.length; i += 2) assert.ok(Math.abs(r[i] - r[i - 2]) < 180, c.name);
    }
  }
  assert.equal(Atlas.countryAt(MAP, 178, -17.8)?.name, 'Fiji');
  assert.equal(Atlas.countryAt(MAP, -175, 66)?.name, 'Russia');
});

test('countries go by their whole names, and by what people call them', () => {
  for (const c of MAP) assert.equal(Atlas.findCountry(MAP, Atlas.fullName(c)), c, c.name);
  assert.ok(!MAP.some((c) => /\./.test(Atlas.fullName(c))), 'no shortened names on screen');
  for (const [name, on] of [['the Netherlands', 'Netherlands'], ['UAE', 'United Arab Emirates'], ['Türkiye', 'Turkey'], ['Côte d’Ivoire', "Côte d'Ivoire"], ['DRC', 'Dem. Rep. Congo'], ['Swaziland', 'eSwatini']]) {
    assert.equal(Atlas.findCountry(MAP, name)?.name, on);
  }
});

test('Study Hub: once answered, the map shows the right place too', async () => {
  const h = await loadAddon(DIR, { quiet: true });
  try {
    const place = h.app.question('place', { mode: 'practice', card: { prompt: 'Pin Kyoto', data: { name: 'Kyoto', lat: 35, lon: 135.8 } } });
    assert.equal(place.stage.querySelector('.atlas-pin'), null, 'not before');
    h.app.fire(place.stage.querySelector('.atlas-reveal'), 'click');
    assert.ok(place.stage.querySelector('.atlas-pin.atlas-right'));
    const country = h.app.question('country', { mode: 'practice', card: { prompt: 'Find Peru', data: { country: 'Peru' } } });
    h.app.fire(country.stage.querySelector('.atlas-reveal'), 'click');
    assert.ok(country.stage.querySelector('path.atlas-right'));
  } finally {
    await h.close();
  }
});
