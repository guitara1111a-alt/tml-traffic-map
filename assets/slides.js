(() => {
  'use strict';
  // Each "slide" from the traffic plan is one layer drawn on the real map.
  const SLIDES = [
    { id: 'ov_in',  title: 'ภาพรวม: เส้นทางเข้า', on: true },
    { id: 'ov_out', title: 'ภาพรวม: เส้นทางออก', on: false },
    { id: 'roads',  title: 'ถนนโดยรอบ / จุดกลับรถ', on: false },
    { id: 'w',      title: 'W1-W2 แท็กซี่ / แกร็บ', on: false },
    { id: 'term',   title: 'E1-E2 Bus Terminal', on: false },
    { id: 'e35',    title: 'E3 / E5 ทีมงาน / VIP', on: false },
    { id: 'e4',     title: 'E4 ลานจอดรถส่วนตัว', on: false },
  ];
  try { const sv = JSON.parse(localStorage.getItem('tml-slides-v1') || 'null'); if (sv) SLIDES.forEach(x => { if (x.id in sv) x.on = !!sv[x.id]; }); } catch (_) {}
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
  if (at) { const [a, b, z] = at.split(',').map(Number); map.setView([a, b], z || 17); }

  // metres -> screen pixels at the current zoom
  const pxPerM = () => {
    const lat = map.getCenter().lat * Math.PI / 180;
    return 256 * 2 ** map.getZoom() / (40075016.686 * Math.cos(lat));
  };

  const groups = {};
  const texts = []; // {marker, el, h}
  const strokes = []; // {layer, sw}
  const boxes = []; // text background boxes: {lyr, fo, h}

  function draw(slide, fc) {
    const g = L.layerGroup();
    const hs = fc.features.filter(f => f.properties.k === 'text').map(f => f.properties.h).sort((a, b) => a - b);
    const medH = hs.length ? hs[Math.floor(hs.length / 2)] : 10;
    const order = { zone: 0, road: 1, img: 2, shape: 3, text: 4 };
    fc.features.sort((a, b) => order[a.properties.k] - order[b.properties.k]);
    for (const f of fc.features) {
      const p = f.properties;
      if (p.k === 'zone' || p.k === 'road' || p.k === 'shape') {
        const lyr = L.geoJSON(f, {
          interactive: p.k === 'zone',
          style: {
            stroke: !!p.stroke, color: p.stroke || '#000', weight: 1, opacity: 1,
            fill: !!p.fill, fillColor: p.fill, fillOpacity: p.fo ?? 1,
          },
        });
        if (p.k === 'zone' && p.name) {
          const el = document.createElement('div');
          const b = document.createElement('b'); b.textContent = p.name; el.appendChild(b);
          if (p.detail) { const s = document.createElement('small'); s.textContent = p.detail; el.appendChild(s); }
          lyr.bindPopup(el);
        }
        if (p.stroke) strokes.push({ lyr, sw: p.sw || 0.5 });
        if (p.lb) boxes.push({ lyr, fo: p.fo ?? 1, h: medH, stroke: !!p.stroke });
        lyr.addTo(g);
      } else if (p.k === 'img') {
        L.imageOverlay('slides/' + p.src, [[p.sw[1], p.sw[0]], [p.ne[1], p.ne[0]]], { interactive: false }).addTo(g);
      } else if (p.k === 'text') {
        const el = document.createElement('div');
        el.className = 'slabel';
        el.textContent = p.t;
        el.style.color = p.c;
        el.style.fontWeight = p.b ? '700' : '400';
        if (p.halo) el.classList.add('halo');
        if (p.bg) { el.style.background = p.bg; el.style.padding = '.15em .35em'; el.style.borderRadius = '.25em'; }
        if (p.rot) el.style.transform = `translate(-50%,-50%) rotate(${p.rot}deg)`;
        const icon = L.divIcon({ className: 'slabel-wrap', html: '', iconSize: [0, 0] });
        const m = L.marker([f.geometry.coordinates[1], f.geometry.coordinates[0]], { icon, interactive: false, keyboard: false });
        m.on('add', () => { m.getElement().appendChild(el); rescale(); });
        texts.push({ el, h: p.h });
        m.addTo(g);
      }
    }
    groups[slide.id] = g;
    if (slide.on) g.addTo(map);
    layerOrder();
  }

  function layerOrder() {
    // detail slides above overviews
    SLIDES.forEach(s => { const g = groups[s.id]; if (g && map.hasLayer(g)) g.eachLayer(l => l.bringToFront && l.bringToFront()); });
  }

  function rescale() {
    const k = pxPerM();
    for (const t of texts) {
      const px = t.h * k;
      t.el.style.fontSize = px + 'px';
      t.el.style.display = px < 4.5 ? 'none' : '';
    }
    for (const s of strokes) s.lyr.setStyle({ weight: Math.max(0.6, s.sw * k) });
    for (const b of boxes) {
      const show = b.h * k >= 4.5;
      b.lyr.setStyle({ fillOpacity: show ? b.fo : 0, opacity: show && b.stroke ? 1 : 0 });
    }
  }
  map.on('zoomend', rescale);

  Promise.all(SLIDES.map(s => fetch(`slides/${s.id}.geojson`, { cache: 'no-cache' }).then(r => r.json()).then(fc => draw(s, fc))))
    .then(rescale);

  // ---- layer sheet (one switch per slide) ----
  const sheet = document.getElementById('sheet'), scrim = document.getElementById('scrim');
  const btn = document.getElementById('btnLayers'), list = document.getElementById('layerList');
  SLIDES.forEach(s => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button'; b.setAttribute('aria-pressed', String(s.on)); b.textContent = s.title;
    b.addEventListener('click', () => {
      s.on = !s.on; b.setAttribute('aria-pressed', String(s.on));
      if (groups[s.id]) { s.on ? groups[s.id].addTo(map) : map.removeLayer(groups[s.id]); layerOrder(); rescale(); }
      try { localStorage.setItem('tml-slides-v1', JSON.stringify(Object.fromEntries(SLIDES.map(x => [x.id, x.on])))); } catch (_) {}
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
