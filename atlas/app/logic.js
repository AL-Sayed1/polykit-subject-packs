// Atlas rules, with no page code: distances and which country a point is in.
(function attachAtlas(root) {
  'use strict';

  // The map data shortens these; people read and type the whole name.
  const FULL = {
    'Antigua and Barb.': 'Antigua and Barbuda', 'Ashmore and Cartier Is.': 'Ashmore and Cartier Islands',
    'Bosnia and Herz.': 'Bosnia and Herzegovina', 'Br. Indian Ocean Ter.': 'British Indian Ocean Territory',
    'British Virgin Is.': 'British Virgin Islands', 'Cayman Is.': 'Cayman Islands',
    'Central African Rep.': 'Central African Republic', 'Cook Is.': 'Cook Islands',
    'Dem. Rep. Congo': 'Democratic Republic of the Congo', 'Dominican Rep.': 'Dominican Republic',
    'Eq. Guinea': 'Equatorial Guinea', 'Faeroe Is.': 'Faroe Islands', 'Falkland Is.': 'Falkland Islands',
    'Fr. Polynesia': 'French Polynesia', 'Fr. S. Antarctic Lands': 'French Southern and Antarctic Lands',
    'Heard I. and McDonald Is.': 'Heard Island and McDonald Islands', 'Indian Ocean Ter.': 'Indian Ocean Territories',
    Macedonia: 'North Macedonia', 'Marshall Is.': 'Marshall Islands', 'N. Cyprus': 'Northern Cyprus',
    'N. Mariana Is.': 'Northern Mariana Islands', 'Pitcairn Is.': 'Pitcairn Islands',
    'S. Geo. and the Is.': 'South Georgia and the South Sandwich Islands', 'S. Sudan': 'South Sudan',
    'Solomon Is.': 'Solomon Islands', 'St-Barthélemy': 'Saint Barthélemy', 'St. Kitts and Nevis': 'Saint Kitts and Nevis',
    'St. Pierre and Miquelon': 'Saint Pierre and Miquelon', 'St. Vin. and Gren.': 'Saint Vincent and the Grenadines',
    'Turks and Caicos Is.': 'Turks and Caicos Islands', 'U.S. Virgin Is.': 'United States Virgin Islands',
    'W. Sahara': 'Western Sahara', 'Wallis and Futuna Is.': 'Wallis and Futuna',
  };
  /** Case, accents, punctuation and a leading "the" do not matter. */
  const plain = (s) => String(s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/[^\p{L}]+/gu, ' ').trim().replace(/^the /, '').replace(/\bst\b/g, 'saint');
  const ALIASES = Object.fromEntries([
    ...Object.entries(FULL).map(([short, full]) => [full, short]),
    ...Object.entries({
      'United States of America': ['USA', 'United States', 'US', 'America'],
      'United Kingdom': ['UK', 'Great Britain', 'Britain'],
      'Dem. Rep. Congo': ['DRC', 'DR Congo', 'Congo Kinshasa'],
      Congo: ['Republic of the Congo', 'Congo Brazzaville'],
      "Côte d'Ivoire": ['Ivory Coast'],
      Czechia: ['Czech Republic'],
      Myanmar: ['Burma'],
      Turkey: ['Türkiye'],
      eSwatini: ['Eswatini', 'Swaziland'],
      Netherlands: ['Holland'],
      'Timor-Leste': ['East Timor'],
      'Cabo Verde': ['Cape Verde'],
      'United Arab Emirates': ['UAE'],
      'Vatican': ['Vatican City', 'Holy See'],
    }).flatMap(([name, others]) => others.map((o) => [o, name])),
  ].map(([from, to]) => [plain(from), plain(to)]));

  const fullName = (country) => FULL[country.name] || country.name;

  function findCountry(countries, name) {
    const wanted = plain(name);
    if (!wanted) return null;
    const key = ALIASES[wanted] || wanted;
    return countries.find((c) => plain(c.name) === key) || null;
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

  root.AtlasLogic = { findCountry, fullName, contains, countryAt, distanceKm, toleranceKm, gradePlace };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.AtlasLogic;
})(typeof window !== 'undefined' ? window : globalThis);
