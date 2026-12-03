(() => {
  'use strict';
  // Security Plan pages 35-38 redrawn on the satellite map: one layer per page.
  const DATA_VER = '20261203d';
  const TEXT_MAX_PX = 15, ZONE_TEXT_MAX_PX = 19, TEXT_MIN_PX = 5;   // labels stop growing / hide on screen
  const LAYERS = [
    { id: 'roads', title: 'ถนนและผู้ใช้ (ไกด์)', on: true },
    { id: 'stages', title: 'เวที 7 จุด (หน้า 4)', on: true },
    { id: 'zones', title: 'โซนภายในงาน (หน้า 4)', on: true },
    { id: 'w', title: 'W1-W2 แท็กซี่ (หน้า 35)', on: true },
    { id: 'term', title: 'E1-E2 Bus Terminal (หน้า 36)', on: true },
    { id: 'e4', title: 'E4 ลานจอดรถ (หน้า 37)', on: true },
    { id: 'e35', title: 'E3 / E5 (หน้า 38)', on: true },
  ];
  const FILES = LAYERS.map(l => l.id);
  const STORE = 'tml-map-v4';
  try {
    const sv = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (sv) LAYERS.forEach(x => { if (x.id in sv) x.on = !!sv[x.id]; });
  } catch (_) { /* ignore */ }

  const AREA = L.latLngBounds([12.930, 100.995], [12.968, 101.050]);
  const map = L.map('map', {
    zoomControl: false, minZoom: 12, maxZoom: 20, preferCanvas: true,
    maxBounds: L.latLngBounds([12.885, 100.955], [12.995, 101.085]), maxBoundsViscosity: 0.8,
  });
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    minZoom: 12, maxZoom: 20, maxNativeZoom: 19, attribution: 'Imagery © Esri, Vantor, Earthstar Geographics',
  }).addTo(map);
  map.fitBounds(AREA);
  const at = new URLSearchParams(location.search).get('at');
  if (at) { const [a, b, z] = at.split(',').map(Number); if (!isNaN(a) && !isNaN(b)) map.setView([a, b], z || 17); }

  // panes keep zones under routes regardless of load order
  map.createPane('zonePane').style.zIndex = 410;
  map.createPane('routePane').style.zIndex = 420;
  map.createPane('labelPane').style.zIndex = 630;
  const renderers = { zone: L.canvas({ pane: 'zonePane' }), route: L.canvas({ pane: 'routePane' }) };

  const pxPerM = () => {
    const lat = map.getCenter().lat * Math.PI / 180;
    return 256 * 2 ** map.getZoom() / (40075016.686 * Math.cos(lat));
  };

  const groups = Object.fromEntries(LAYERS.map(l => [l.id, L.layerGroup()]));
  const texts = [], strokes = [], boxes = [];
  const dataBounds = L.latLngBounds([]);   // everything drawn: the farthest the map can zoom out to
  const venueBounds = L.latLngBounds([]);  // the event zones: the first view fits this
  const extend = (g, id) => {
    const walk = c => (typeof c[0] === 'number' ? (dataBounds.extend([c[1], c[0]]), id === 'zones' && venueBounds.extend([c[1], c[0]])) : c.forEach(walk));
    walk(g.coordinates);
  };

  function popupEl(p) {
    const el = document.createElement('div');
    const b = document.createElement('b'); b.textContent = p.name; el.appendChild(b);
    if (p.detail) { const s = document.createElement('small'); s.textContent = p.detail; el.appendChild(s); }
    return el;
  }

  function buildLegend(items) {
    const box = document.createElement('div'); box.className = 'legend2';
    const t = document.createElement('b'); t.textContent = 'สีเส้นถนน = ผู้ใช้'; box.appendChild(t);
    for (const [c, label] of items) {
      const row = document.createElement('div'), sw = document.createElement('i'), tx = document.createElement('span');
      sw.style.background = c; tx.textContent = label; row.append(sw, tx); box.appendChild(row);
    }
    document.getElementById('layerList').after(box);
  }

  const DASH = 14;
  function draw(fc, id) {
    if (fc.legend) buildLegend(fc.legend);
    const hs = fc.features.filter(f => f.properties.k === 'text').map(f => f.properties.h).sort((a, b) => a - b);
    const medH = hs.length ? hs[Math.floor(hs.length / 2)] : 10;
    const order = { img: 0, zone: 1, road: 2, line: 3, shape: 4, text: 5 };
    fc.features.sort((a, b) => order[a.properties.k] - order[b.properties.k]);
    for (const f of fc.features) {
      const p = f.properties, g = p.g === 'route' ? 'route' : 'zone', grp = groups[id];
      if (p.k === 'guide') {
        // a road traced by hand, coloured by who uses it; several users = alternating dashes of their colours
        extend(f.geometry, id);
        const n = p.colors.length, common = { renderer: renderers.route, lineJoin: 'round' };
        L.geoJSON(f, { ...common, interactive: false, style: { color: '#000', weight: 9, opacity: 0.38, lineCap: 'round' } }).addTo(grp);
        p.colors.forEach((c, i) => {
          const st = { color: c, weight: 5, opacity: 1, lineCap: 'butt' };
          if (n > 1) { st.dashArray = `${DASH} ${DASH * (n - 1)}`; st.dashOffset = String(i * DASH); }
          const l = L.geoJSON(f, { ...common, interactive: i === n - 1, style: st });
          if (i === n - 1) l.bindPopup(() => popupEl({ name: p.name, detail: p.who }));
          l.addTo(grp);
        });
        continue;
      }
      if (p.k === 'cp') {
        const m = L.marker([f.geometry.coordinates[1], f.geometry.coordinates[0]], {
          icon: L.divIcon({ className: 'cpin-wrap', html: '<div class="cpin"><b></b><span></span></div>', iconSize: [0, 0] }),
          keyboard: false, pane: 'labelPane', zIndexOffset: 700,
        });
        m.on('add', () => { const el = m.getElement(); el.querySelector('span').textContent = p.name || ''; });
        if (p.name) m.bindPopup(() => popupEl({ name: p.name }));
        m.addTo(grp);
        continue;
      }
      if (p.k === 'line') {
        L.geoJSON(f, { renderer: renderers[g], interactive: false,
          style: { color: '#000', weight: p.px + 3, opacity: 0.35, lineCap: 'round', lineJoin: 'round' } }).addTo(grp);
        L.geoJSON(f, { renderer: renderers[g], interactive: false,
          style: { color: p.stroke, weight: p.px, opacity: 0.95, lineCap: 'round', lineJoin: 'round' } }).addTo(grp);
        continue;
      }
      if (p.k === 'zone' || p.k === 'road' || p.k === 'shape') {
        extend(f.geometry, id);
        const lyr = L.geoJSON(f, {
          renderer: renderers[g], interactive: p.k === 'zone',
          style: { stroke: !!p.stroke, color: p.stroke || '#000', weight: 1, opacity: 1,
                   fill: !!p.fill, fillColor: p.fill, fillOpacity: p.fo ?? 1 },
        });
        if (p.k === 'zone' && p.name) lyr.bindPopup(() => popupEl(p));
        if (p.stroke) strokes.push({ lyr, sw: p.sw || 0.5 });
        if (p.lb) boxes.push({ lyr, fo: p.fo ?? 1, h: p.lh || medH, stroke: !!p.stroke });
        lyr.addTo(grp);
      } else if (p.k === 'img') {
        L.imageOverlay('slides/' + p.src, [[p.sw[1], p.sw[0]], [p.ne[1], p.ne[0]]],
          { interactive: false, pane: g === 'route' ? 'routePane' : 'zonePane' }).addTo(grp);
      } else if (p.k === 'pin') {
        // yellow numbered stage pin (fixed screen size), as on the Security Plan site map
        const html = `<div class="spin"><b></b><span></span></div>`;
        const m = L.marker([f.geometry.coordinates[1], f.geometry.coordinates[0]], {
          icon: L.divIcon({ className: 'spin-wrap', html, iconSize: [0, 0] }),
          keyboard: false, pane: 'labelPane', zIndexOffset: 500,
        });
        m.on('add', () => {
          const el = m.getElement();
          el.querySelector('b').textContent = p.n;
          el.querySelector('span').textContent = p.name;
        });
        m.bindPopup(() => popupEl({ name: `${p.n} ${p.name}` }));
        m.addTo(grp);
      } else if (p.k === 'text') {
        const el = document.createElement('div');
        el.className = 'slabel' + (p.halo ? ' halo' : '');
        el.textContent = p.t;
        el.style.color = p.c || '#000';
        el.style.fontWeight = p.b ? '700' : '400';
        if (p.bg) { el.classList.add('boxed'); el.style.background = p.bg; }
        if (p.rot) el.style.transform = `translate(-50%,-50%) rotate(${p.rot}deg)`;
        const t = { el, h: p.h, max: id === 'zones' ? ZONE_TEXT_MAX_PX : TEXT_MAX_PX };
        const m = L.marker([f.geometry.coordinates[1], f.geometry.coordinates[0]], {
          icon: L.divIcon({ className: 'slabel-wrap', html: '', iconSize: [0, 0] }),
          interactive: false, keyboard: false, pane: 'labelPane',
        });
        m.on('add', () => { m.getElement().appendChild(el); sizeText(t, pxPerM()); });
        texts.push(t);
        m.addTo(grp);
      }
    }
  }

  function sizeText(t, k) {
    const px = t.h * k;
    t.el.style.fontSize = Math.min(px, t.max) + 'px';
    t.el.style.display = px < TEXT_MIN_PX ? 'none' : '';
  }
  function rescale() {
    const k = pxPerM(), z = map.getZoom(), c = map.getContainer();
    c.classList.toggle('z-lo', z < 17);    // stage pins: number only
    c.classList.toggle('z-xlo', z < 16);   // stage pins: small dots
    for (const t of texts) sizeText(t, k);
    for (const s of strokes) s.lyr.setStyle({ weight: Math.max(0.6, s.sw * k) });
    for (const b of boxes) {
      const show = b.h * k >= 4.5;
      b.lyr.setStyle({ fillOpacity: show ? b.fo : 0, opacity: show && b.stroke ? 1 : 0 });
    }
  }
  map.on('zoomend', rescale);

  Promise.all(FILES.map(id => fetch(`slides/${id}.geojson?v=${DATA_VER}`, { cache: 'no-cache' }).then(r => r.json()).then(fc => draw(fc, id))))
    .then(() => {
      // open on the event area itself, and do not let people zoom far out of it
      if (dataBounds.isValid()) {
        const fitZ = map.getBoundsZoom(dataBounds, false, L.point(16, 16));
        map.setMinZoom(Math.max(12, fitZ));
        map.setMaxBounds(dataBounds.pad(0.6));
        if (!at) map.fitBounds(venueBounds.isValid() ? venueBounds : dataBounds, { padding: [12, 12] });
      }
      LAYERS.forEach(l => l.on && groups[l.id].addTo(map));
      rescale();
    });

  // ---- layer sheet ----
  const sheet = document.getElementById('sheet'), scrim = document.getElementById('scrim');
  const btn = document.getElementById('btnLayers'), list = document.getElementById('layerList');
  LAYERS.forEach(l => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button'; b.setAttribute('aria-pressed', String(l.on)); b.textContent = l.title;
    b.addEventListener('click', () => {
      l.on = !l.on; b.setAttribute('aria-pressed', String(l.on));
      l.on ? groups[l.id].addTo(map) : map.removeLayer(groups[l.id]);
      rescale();
      try { localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(LAYERS.map(x => [x.id, x.on])))); } catch (_) {}
    });
    li.appendChild(b); list.appendChild(li);
  });
  const setSheet = o => { sheet.classList.toggle('show', o); scrim.classList.toggle('show', o); };
  btn.addEventListener('click', () => setSheet(!sheet.classList.contains('show')));
  scrim.addEventListener('click', () => setSheet(false));

  // ---- my location ----
  const btnLocate = document.getElementById('btnLocate');
  let me = null, last = null;
  if ('geolocation' in navigator) {
    navigator.geolocation.watchPosition(pos => {
      last = L.latLng(pos.coords.latitude, pos.coords.longitude);
      if (!me) me = L.marker(last, { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false, zIndexOffset: 1000 }).addTo(map);
      else me.setLatLng(last);
    }, () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
  }
  btnLocate.addEventListener('click', () => { if (last) map.setView(last, Math.max(map.getZoom(), 17)); });
})();
