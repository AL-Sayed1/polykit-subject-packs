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

test('places are graded by distance and events by years', () => {
  const london = { lat: 51.5, lon: -0.13 };
  const paris = { lat: 48.86, lon: 2.35 };
  assert.ok(Math.abs(Atlas.distanceKm(london, paris) - 343) < 10);
  assert.equal(Atlas.gradePlace({ ...london, tolerance_km: 100 }, paris).right, false);
  assert.equal(Atlas.gradePlace({ ...london, tolerance_km: 400 }, paris).right, true);
  assert.equal(Atlas.gradeYear({ year: 1989, tolerance_years: 1 }, { year: 1990 }).right, true);
  assert.equal(Atlas.gradeYear({ year: 1989, tolerance_years: 1 }, { year: 1991 }).right, false);
  assert.equal(Atlas.yearLabel(-44), '44 BC');
});

test('Study Hub: date an event in Exam Mode', async () => {
  const h = await loadAddon(DIR, { quiet: true });
  try {
    const q = h.app.question('timeline', { mode: 'exam', card: { prompt: 'Wall', data: { year: 1989, from: 1945, to: 2000, tolerance_years: 0 } } });
    h.app.type(q.stage.querySelector('input'), '1988');
    assert.equal(q.grade().kind, 'wrong');
    q.stage.querySelector('[data-step="1"]').click();
    assert.equal(q.grade().kind, 'correct');
  } finally {
    await h.close();
  }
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
