// Atlas rules, with no page code: distances, which country a point is in, and timeline checks.
(function attachAtlas(root) {
  'use strict';

  const ALIASES = {
    'usa': 'united states of america', 'united states': 'united states of america', 'us': 'united states of america',
    'uk': 'united kingdom', 'great britain': 'united kingdom', 'democratic republic of the congo': 'dem. rep. congo',
    'republic of the congo': 'congo', 'ivory coast': "côte d'ivoire", 'czech republic': 'czechia',
    'bosnia and herzegovina': 'bosnia and herz.', 'central african republic': 'central african rep.',
    'south sudan': 's. sudan', 'dominican republic': 'dominican rep.', 'equatorial guinea': 'eq. guinea',
    'north macedonia': 'macedonia', 'eswatini': 'eswatini', 'burma': 'myanmar', 'turkiye': 'turkey',
  };

  function findCountry(countries, name) {
    const wanted = String(name || '').trim().toLowerCase();
    const key = ALIASES[wanted] || wanted;
    return countries.find((c) => c.name.toLowerCase() === key) || null;
  }

  /** Even-odd ray casting over every ring, so holes and islands work. */
  function contains(country, lon, lat) {
    let inside = false;
    for (const r of country.rings) {
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        if ((r[i + 1] > lat) !== (r[j + 1] > lat) && lon < ((r[j] - r[i]) * (lat - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside;
      }
    }
    return inside;
  }

  const countryAt = (countries, lon, lat) => countries.find((c) => contains(c, lon, lat)) || null;

  /** Great-circle distance in kilometres. */
  function distanceKm(a, b) {
    const rad = Math.PI / 180;
    const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
      + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  }

  const toleranceKm = (data) => (data.tolerance_km > 0 ? data.tolerance_km : 250);

  function gradePlace(data, answer) {
    const km = distanceKm(data, answer);
    const right = km <= toleranceKm(data);
    return { right, note: right ? `${Math.round(km)} km away` : `${Math.round(km)} km away; you need to be within ${Math.round(toleranceKm(data))} km` };
  }

  const yearLabel = (y) => (y < 0 ? `${-y} BC` : String(y));

  /** The ends of a card's timeline and how far off still counts. */
  function span(data) {
    const from = Number.isFinite(data.from) ? data.from : data.year - 100;
    const to = Number.isFinite(data.to) ? data.to : data.year + 100;
    const tolerance = Number.isFinite(data.tolerance_years) ? Math.max(0, data.tolerance_years) : Math.max(1, Math.round((to - from) * 0.02));
    return { from, to, tolerance };
  }

  function gradeYear(data, answer) {
    const off = Math.abs(answer.year - data.year);
    const right = off <= span(data).tolerance;
    return { right, note: off === 0 ? 'exactly right' : `${off} ${off === 1 ? 'year' : 'years'} off` };
  }

  root.AtlasLogic = { findCountry, contains, countryAt, distanceKm, toleranceKm, gradePlace, gradeYear, span, yearLabel };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.AtlasLogic;
})(typeof window !== 'undefined' ? window : globalThis);
