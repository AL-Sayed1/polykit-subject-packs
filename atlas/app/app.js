// Atlas: two Study Hub question types, pinning a place and picking a country.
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

  const PAPER = '.atlas-land path{fill:#eee;stroke:#666;stroke-width:.6;vector-effect:non-scaling-stroke}.atlas-land path.atlas-right,.atlas-pin{fill:#15803d}';
  /** A ring at a tenth of a degree, without repeated points, or '' when it lies outside the frame. */
  function ringPath(r, [x, y, w, h]) {
    let d = '';
    let last = '';
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < r.length; i += 2) {
      const px = r[i] + 180;
      const py = 90 - r[i + 1];
      [left, right, top, bottom] = [Math.min(left, px), Math.max(right, px), Math.min(top, py), Math.max(bottom, py)];
      const point = `${+px.toFixed(1)} ${+py.toFixed(1)}`;
      if (point !== last) d += `${d ? 'L' : 'M'}${point}`;
      last = point;
    }
    return right < x || left > x + w || bottom < y || top > y + h ? '' : `${d}Z`;
  }

  /** The map as a still picture for a printed deck, with a pin or one country coloured. */
  function printed(region, { pin = null, lit = '' } = {}) {
    const box = boxOf(region);
    const at = lit ? MAP.indexOf(Atlas.findCountry(MAP, lit)) : -1;
    const countries = MAP.map((c, i) => {
      const d = c.rings.map((r) => ringPath(r, box)).join('');
      return d ? `<path${i === at ? ' class="atlas-right"' : ''} d="${d}" />` : '';
    }).join('');
    const mark = pin ? `<circle cx="${pin.lon + 180}" cy="${90 - pin.lat}" r="${box[2] / 110}" class="atlas-pin" />` : '';
    return Kit.drawing(`<svg viewBox="${box.join(' ')}"><g class="atlas-land">${countries}</g>${mark}</svg>`, PAPER);
  }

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
      // Zoom towards the pin while it is in sight, and otherwise towards wherever the person has dragged to.
      const pin = marks[0] && [marks[0].lon + 180, 90 - marks[0].lat];
      const seen = pin && pin[0] >= box[0] && pin[0] <= box[0] + box[2] && pin[1] >= box[1] && pin[1] <= box[1] + box[3];
      const centre = seen ? pin : [box[0] + box[2] / 2, box[1] + box[3] / 2];
      view([centre[0] - w / 2, centre[1] - h / 2, w, h]);
    });
    let drag = null;
    let dragged = false;
    svg.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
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
      if (at.x < 0 || at.x > 360 || at.y < 0 || at.y > 180) return;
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
    problem: (data) => ([data.lat, data.lon].every(Number.isFinite) && Math.abs(data.lat) <= 90 && Math.abs(data.lon) <= 180 ? '' : 'It needs a latitude and a longitude.'),
    draw(board, { data, answer, readOnly, onChange }) {
      const marks = answer ? [{ ...answer, kind: 'mine' }] : [];
      // Once it is answered, the right place is on the same map.
      if (readOnly) marks.push({ lon: Number(data.lon), lat: Number(data.lat), kind: 'right' });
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
    print: (data) => ({
      blocks: [{ kind: 'note', text: 'Mark the place on the map.' }, printed(regionOf(data))],
      answer: [{ kind: 'text', text: `${data.name || 'The place'}, ${coords(data)}` }, printed(regionOf(data), { pin: data })],
    }),
    editor: {
      initial: () => ({ name: '', region: 'world', tolerance_km: 250 }),
      ownPreview: true,
      draw(host, draft) {
        Kit.field(host, draft, 'name', 'Name of the place', { placeholder: 'Kyoto' });
        const row = Kit.grid(host);
        const region = regionField(row, draft);
        Kit.field(row, draft, 'tolerance_km', 'How close counts, in km', { type: 'number' });
        const label = host.ownerDocument.createElement('p');
        label.className = 'atlas-hint';
        const holder = host.ownerDocument.createElement('div');
        holder.className = 'atlas-board';
        host.append(label, holder);
        const show = () => {
          const set = Number.isFinite(draft.lat);
          label.textContent = set ? `Pinned at ${coords(draft)}. Click again to move it.` : 'Click the map to pin the place. Zoom in with + for a precise pin.';
          const marks = set ? [{ lat: draft.lat, lon: draft.lon, kind: 'right' }] : [];
          drawMap(holder, {
            region: regionOf(draft),
            marks,
            onPick: (p) => {
              draft.lat = p.lat;
              draft.lon = p.lon;
              marks[0] = { lat: p.lat, lon: p.lon, kind: 'right' };
              label.textContent = `Pinned at ${coords(draft)}. Click again to move it.`;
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
      if (readOnly) lit.push({ name: data.country, kind: 'right' });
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
      const want = Atlas.findCountry(MAP, data.country);
      const got = Atlas.findCountry(MAP, answer.country);
      const picked = got ? Atlas.fullName(got) : answer.country;
      const right = got === want;
      return { right, note: right ? '' : `That is ${picked}.`, userText: picked, correctText: Atlas.fullName(want) };
    },
    solution(data) {
      return `<div>${esc(Atlas.fullName(Atlas.findCountry(MAP, data.country)))}</div>`;
    },
    print(data) {
      const name = Atlas.findCountry(MAP, data.country).name;
      return {
        blocks: [{ kind: 'note', text: 'Shade the country on the map.' }, printed(regionOf(data))],
        answer: [{ kind: 'text', text: Atlas.fullName(Atlas.findCountry(MAP, name)) }, printed(regionOf(data), { lit: name })],
      };
    },
    editor: {
      initial: () => ({ country: '', region: 'world' }),
      ownPreview: true,
      draw(host, draft) {
        const row = Kit.grid(host);
        const list = Kit.field(row, draft, 'country', 'Country', { options: [['', 'Choose, or click the map'], ...MAP.map((c) => [c.name, Atlas.fullName(c)]).sort((a, b) => a[1].localeCompare(b[1]))] });
        const region = regionField(row, draft);
        const holder = host.ownerDocument.createElement('div');
        holder.className = 'atlas-board';
        host.appendChild(holder);
        const show = () => drawMap(holder, {
          region: regionOf(draft),
          lit: draft.country ? [{ name: draft.country, kind: 'mine' }] : [],
          onPick: (p) => {
            const name = p.country || Atlas.countryAt(MAP, p.lon, p.lat)?.name;
            if (!name) return;
            draft.country = name;
            list.value = name;
            show();
          },
        });
        region.addEventListener('change', show);
        list.addEventListener('change', show);
        show();
      },
      collect(draft) {
        const found = Atlas.findCountry(MAP, draft.country);
        return found ? { data: { country: found.name, region: draft.region }, answerText: Atlas.fullName(found) } : { error: 'Choose the country.' };
      },
    },
  }) });

  api.help.addPages([{
    "id": "atlas-help",
    "title": "Atlas",
    "summary": "Map questions in the Study Hub.",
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
        "id": "cards",
        "title": "Making cards",
        "blocks": [
          [
            "p",
            "In a Study Hub deck, add a card and choose one of the Atlas types. Pin the place on the map, or pick the country from the list. Cards work with no internet."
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
