// Atlas: three Study Hub question types, pinning a place, picking a country and dating an event.
PolyKitAddons.register('atlas', async (api) => {
  'use strict';
  const Kit = window.AtlasKit;
  const Atlas = window.AtlasLogic;
  const MAP = window.AtlasMap;
  const { esc } = Kit;

  // Longitude and latitude of the west, east, north and south edges.
  const REGIONS = {
    world: ['World', -180, 180, 84, -60],
    europe: ['Europe', -25, 45, 72, 34],
    africa: ['Africa', -20, 55, 38, -36],
    asia: ['Asia', 25, 150, 57, -11],
    'north-america': ['North America', -170, -50, 75, 7],
    'south-america': ['South America', -93, -30, 14, -56],
    oceania: ['Oceania', 110, 180, 0, -48],
  };
  const path = (country) => country.rings.map((r) => {
    let d = '';
    for (let i = 0; i < r.length; i += 2) d += `${i ? 'L' : 'M'}${(r[i] + 180).toFixed(2)} ${(90 - r[i + 1]).toFixed(2)}`;
    return `${d}Z`;
  }).join('');
  let shapes = null;
  const land = () => shapes || (shapes = MAP.map((c, i) => `<path data-country="${i}" d="${path(c)}" />`).join(''));
  const boxOf = (region) => {
    const [, west, east, north, south] = REGIONS[region] || REGIONS.world;
    return [west + 180, 90 - north, east - west, north - south];
  };

  /**
   * A map that zooms and drags. onPick gets { lon, lat } on a click. marks: [{ lon, lat, kind }]; lit: country names to
   * colour, [{ name, kind }].
   */
  function drawMap(host, { region, marks = [], lit = [], onPick = null }) {
    let box = boxOf(region);
    host.innerHTML = `<div class="atlas-tools"><button type="button" class="btn btn-sm" data-zoom="0.66" aria-label="Zoom in">+</button><button type="button" class="btn btn-sm" data-zoom="1.5" aria-label="Zoom out">−</button><button type="button" class="btn btn-ghost btn-sm" data-zoom="0">Reset</button></div>
      <svg viewBox="${box.join(' ')}" role="img" aria-label="Map"><g class="atlas-land">${land()}</g><g class="atlas-marks"></g></svg>`;
    const svg = host.querySelector('svg');
    const view = (next) => {
      box = next;
      svg.setAttribute('viewBox', box.join(' '));
      mark();
    };
    const mark = () => {
      host.querySelector('.atlas-marks').innerHTML = marks.map((m) => `<circle cx="${m.lon + 180}" cy="${90 - m.lat}" r="${box[2] / 110}" class="atlas-pin atlas-${m.kind}" />`).join('');
    };
    for (const { name, kind } of lit) {
      const i = MAP.indexOf(Atlas.findCountry(MAP, name));
      if (i >= 0) svg.querySelector(`[data-country="${i}"]`)?.classList.add(`atlas-${kind}`);
    }
    mark();
    host.querySelector('.atlas-tools').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-zoom]');
      if (!btn) return;
      const k = Number(btn.dataset.zoom);
      if (!k) return view(boxOf(region));
      const w = Math.min(360, box[2] * k);
      const h = (w / box[2]) * box[3];
      const centre = marks[0] ? [marks[0].lon + 180, 90 - marks[0].lat] : [box[0] + box[2] / 2, box[1] + box[3] / 2];
      view([centre[0] - w / 2, centre[1] - h / 2, w, h]);
    });
    let drag = null;
    let dragged = false;
    svg.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY, box: [...box] };
      dragged = false;
    });
    svg.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const r = svg.getBoundingClientRect();
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!dragged && Math.hypot(dx, dy) < 5) return;
      dragged = true;
      const unit = drag.box[2] / (r.width || 1);
      view([drag.box[0] - dx * unit, drag.box[1] - dy * unit, drag.box[2], drag.box[3]]);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) svg.addEventListener(type, () => { drag = null; });
    svg.addEventListener('click', (e) => {
      if (dragged || !onPick) return;
      const at = Kit.svgPoint(e, svg);
      const picked = e.target.closest?.('[data-country]');
      onPick({ lon: +(at.x - 180).toFixed(3), lat: +(90 - at.y).toFixed(3), country: picked ? MAP[Number(picked.dataset.country)].name : '' });
      mark();
    });
  }

  const regionOf = (data) => (REGIONS[data.region] ? data.region : 'world');
  const regionField = (host, draft) => Kit.field(host, draft, 'region', 'Part of the world to show', { options: Object.entries(REGIONS).map(([key, [label]]) => [key, label]) });
  const coords = (p) => `${Math.abs(p.lat).toFixed(2)}° ${p.lat < 0 ? 'S' : 'N'}, ${Math.abs(p.lon).toFixed(2)}° ${p.lon < 0 ? 'W' : 'E'}`;

  // ---------------------------------------------------------------- pin a place
  api.study.registerQuestionType({ name: 'place', label: 'Pin a place', ...Kit.type({
    name: 'place',
    label: 'Pin a place',
    problem: (data) => (Math.abs(data.lat) <= 90 && Math.abs(data.lon) <= 180 ? '' : 'It needs a latitude and a longitude.'),
    draw(board, { data, answer, readOnly, onChange }) {
      const marks = answer ? [{ ...answer, kind: 'mine' }] : [];
      drawMap(board, {
        region: regionOf(data),
        marks,
        onPick: readOnly ? null : (p) => {
          marks[0] = { lon: p.lon, lat: p.lat, kind: 'mine' };
          onChange({ lon: p.lon, lat: p.lat });
        },
      });
    },
    answered: (a) => Number.isFinite(a.lat) && Number.isFinite(a.lon),
    check: (data, answer) => ({ ...Atlas.gradePlace(data, answer), userText: coords(answer), correctText: `${data.name || 'The place'} (${coords(data)})` }),
    solution: (data) => `<div>${esc(data.name || 'The place')}, ${esc(coords(data))}</div>`,
    editor: {
      initial: () => ({ name: '', region: 'world', tolerance_km: 250 }),
      draw(host, draft) {
        Kit.field(host, draft, 'name', 'Name of the place', { placeholder: 'Kyoto' });
        const region = regionField(host, draft);
        Kit.field(host, draft, 'tolerance_km', 'How close counts, in km', { type: 'number' });
        const label = host.ownerDocument.createElement('p');
        label.className = 'atlas-hint';
        const holder = host.ownerDocument.createElement('div');
        holder.className = 'atlas-board';
        host.append(label, holder);
        const show = () => {
          const set = Number.isFinite(draft.lat);
          label.textContent = set ? `Pinned at ${coords(draft)}` : 'Click the map to pin the place.';
          const marks = set ? [{ lat: draft.lat, lon: draft.lon, kind: 'right' }] : [];
          drawMap(holder, {
            region: regionOf(draft),
            marks,
            onPick: (p) => {
              draft.lat = p.lat;
              draft.lon = p.lon;
              marks[0] = { lat: p.lat, lon: p.lon, kind: 'right' };
              label.textContent = `Pinned at ${coords(draft)}`;
            },
          });
        };
        region.addEventListener('change', show);
        show();
      },
      collect(draft) {
        if (!Number.isFinite(draft.lat)) return { error: 'Click the map to pin the place.' };
        const data = { name: String(draft.name || '').trim(), lat: draft.lat, lon: draft.lon, region: draft.region, tolerance_km: Number(draft.tolerance_km) || 250 };
        return { data, answerText: data.name || coords(data) };
      },
    },
  }) });

  // ---------------------------------------------------------------- pick a country
  api.study.registerQuestionType({ name: 'country', label: 'Find the country', ...Kit.type({
    name: 'country',
    label: 'Find the country',
    problem: (data) => (Atlas.findCountry(MAP, data.country) ? '' : `"${data.country || ''}" is not a country on this map.`),
    draw(board, { data, answer, readOnly, onChange }) {
      const lit = answer ? [{ name: answer.country, kind: 'mine' }] : [];
      drawMap(board, {
        region: regionOf(data),
        lit,
        onPick: readOnly ? null : (p) => {
          const country = p.country || Atlas.countryAt(MAP, p.lon, p.lat)?.name;
          if (!country) return;
          board.querySelectorAll('.atlas-mine').forEach((el) => el.classList.remove('atlas-mine'));
          board.querySelector(`[data-country="${MAP.indexOf(Atlas.findCountry(MAP, country))}"]`)?.classList.add('atlas-mine');
          onChange({ country });
        },
      });
    },
    answered: (a) => Boolean(a.country),
    check(data, answer) {
      const want = Atlas.findCountry(MAP, data.country).name;
      const right = answer.country === want;
      return { right, note: right ? '' : `That is ${answer.country}.`, userText: answer.country, correctText: want };
    },
    solution(data) {
      return `<div>${esc(Atlas.findCountry(MAP, data.country).name)}</div>`;
    },
    editor: {
      initial: () => ({ country: MAP[0].name, region: 'world' }),
      draw(host, draft) {
        draft.country = Atlas.findCountry(MAP, draft.country)?.name || MAP[0].name;
        Kit.field(host, draft, 'country', 'Country', { options: MAP.map((c) => [c.name, c.name]) });
        regionField(host, draft);
      },
      collect: (draft) => ({ data: { country: draft.country, region: draft.region }, answerText: draft.country }),
    },
  }) });

  // ---------------------------------------------------------------- date an event
  api.study.registerQuestionType({ name: 'timeline', label: 'Place on a timeline', ...Kit.type({
    name: 'timeline',
    label: 'Place on a timeline',
    problem(data) {
      const { from, to } = Atlas.span(data);
      return Number.isInteger(data.year) && from < to && data.year >= from && data.year <= to ? '' : 'It needs a year between the two ends of the timeline.';
    },
    draw(board, { data, answer, readOnly, onChange }) {
      const { from, to } = Atlas.span(data);
      const start = answer?.year ?? Math.round((from + to) / 2);
      board.innerHTML = `<div class="atlas-timeline"><output class="atlas-year">${answer ? esc(Atlas.yearLabel(start)) : 'Pick a year'}</output>
        <input type="range" class="atlas-range" min="${from}" max="${to}" step="1" value="${start}" ${readOnly ? 'disabled' : ''} aria-label="Year" />
        <div class="atlas-ends"><span>${esc(Atlas.yearLabel(from))}</span><span>${esc(Atlas.yearLabel(to))}</span></div>
        <div class="atlas-tools"><button type="button" class="btn btn-sm" data-step="-1" ${readOnly ? 'disabled' : ''}>Earlier</button><button type="button" class="btn btn-sm" data-step="1" ${readOnly ? 'disabled' : ''}>Later</button></div></div>`;
      const range = board.querySelector('input');
      const set = (year) => {
        const y = Math.min(to, Math.max(from, year));
        range.value = String(y);
        board.querySelector('output').textContent = Atlas.yearLabel(y);
        onChange({ year: y });
      };
      range.addEventListener('input', () => set(Number(range.value)));
      board.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => set(Number(range.value) + Number(b.dataset.step))));
    },
    answered: (a) => Number.isFinite(a.year),
    check: (data, answer) => ({ ...Atlas.gradeYear(data, answer), userText: Atlas.yearLabel(answer.year), correctText: Atlas.yearLabel(data.year) }),
    solution: (data) => `<div>${esc(Atlas.yearLabel(data.year))}</div>`,
    editor: {
      initial: () => ({ year: 1900, from: 1800, to: 2000 }),
      draw(host, draft) {
        Kit.field(host, draft, 'year', 'Year of the event (negative for BC)', { type: 'number' });
        Kit.field(host, draft, 'from', 'Timeline starts', { type: 'number' });
        Kit.field(host, draft, 'to', 'Timeline ends', { type: 'number' });
        Kit.field(host, draft, 'tolerance_years', 'Years off that still count (optional)', { type: 'number' });
      },
      collect(draft) {
        const data = { year: Number(draft.year), from: Number(draft.from), to: Number(draft.to) };
        if (Number.isFinite(draft.tolerance_years)) data.tolerance_years = draft.tolerance_years;
        if (!Number.isInteger(data.year) || !(data.from < data.to) || data.year < data.from || data.year > data.to) return { error: 'The year must be between the two ends of the timeline.' };
        return { data, answerText: Atlas.yearLabel(data.year) };
      },
    },
  }) });

  api.help.addPages([{
    "id": "atlas-help",
    "title": "Atlas",
    "summary": "Geography and history questions in the Study Hub.",
    "icon": "map",
    "sections": [
      {
        "id": "map",
        "title": "Maps",
        "blocks": [
          [
            "p",
            "Click to place your pin or pick a country. Use + and - to zoom and drag to move around."
          ],
          [
            "p",
            "A pin counts when it is within the distance the card allows."
          ],
          [
            "p",
            "The map is for learning. It shows borders from the public domain Natural Earth data and takes no side on disputed ones."
          ]
        ]
      },
      {
        "id": "timeline",
        "title": "Timelines",
        "blocks": [
          [
            "p",
            "Slide to a year, or step with Earlier and Later."
          ]
        ]
      },
      {
        "id": "cards",
        "title": "Making cards",
        "blocks": [
          [
            "p",
            "In a Study Hub deck, add a card and choose one of the Atlas types. Pin the place on the map, pick the country from the list, or type the year. Cards work with no internet."
          ],
          [
            "p",
            "You can also ask an AI assistant connected to PolyKit to write these cards for you."
          ]
        ]
      }
    ]
  }]);
});
