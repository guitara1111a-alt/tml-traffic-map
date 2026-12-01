(() => {
  'use strict';

  // ---- Layer definitions (order = order in the sheet) ----
  const LAYERS = [
    { id: 'gates',     label: 'ประตู / จุดสำคัญ',     color: '#b98cff', on: true  },
    { id: 'taxi',      label: 'แท็กซี่ / แกร็บ',       color: '#2fb4ff', on: true  },
    { id: 'shuttle',   label: 'รถชัตเทิลบัส',          color: '#ffd21f', on: true  },
    { id: 'private',   label: 'รถส่วนตัว / ที่จอด E4', color: '#ff4fc8', on: true  },
    { id: 'exit',      label: 'เส้นทางออก',            color: '#ff8a1f', on: false },
    { id: 'walk',      label: 'ทางเดินเท้า',            color: '#3ee07a', on: false },
    { id: 'staff',     label: 'ทีมงาน / ศิลปิน / VIP',  color: '#f2f2f2', on: false },
    { id: 'emergency', label: 'ฉุกเฉิน / หน่วยแพทย์',  color: '#ff3b3b', on: false },
  ];
  const BY_ID = Object.fromEntries(LAYERS.map(l => [l.id, l]));
  const ICONS = { star: '★', gate: '⛩', ticket: '🎫', car: '🚗', bus: '🚌', emergency: '🚨', medical: '✚' };

  // Event area (initial view + "outside the area" check)
  const AREA = L.latLngBounds([12.930, 100.995], [12.968, 101.050]);
  const STORE = 'tml-layers-v1';

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const map = L.map('map', {
    zoomControl: false, attributionControl: true, minZoom: 12, maxZoom: 19,
    maxBounds: AREA.pad(1.2), maxBoundsViscosity: 0.8,
  });
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19, maxNativeZoom: 18,
    attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
  }).addTo(map);
  map.fitBounds(AREA, { padding: [10, 10] });

  // ---- Restore layer choices ----
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved) LAYERS.forEach(l => { if (l.id in saved) l.on = !!saved[l.id]; });
  } catch (_) { /* ignore */ }

  const groups = {};
  LAYERS.forEach(l => { groups[l.id] = L.layerGroup(); });

  function popupEl(p) {
    const d = document.createElement('div');
    const b = document.createElement('b'); b.textContent = p.name; d.appendChild(b);
    if (p.detail) { const s = document.createElement('small'); s.textContent = p.detail; d.appendChild(s); }
    return d;
  }

  function addFeature(f) {
    const p = f.properties, def = BY_ID[p.layer];
    if (!def) return;
    const c = def.color, g = groups[p.layer];
    if (p.kind === 'area') {
      L.geoJSON(f, { style: { color: c, weight: 1.5, fillColor: c, fillOpacity: 0.28, opacity: 0.9 } })
        .bindPopup(() => popupEl(p)).addTo(g);
    } else if (p.kind === 'route') {
      L.geoJSON(f, { style: { color: '#000', weight: 8, opacity: 0.35, lineCap: 'round', lineJoin: 'round' }, interactive: false }).addTo(g);
      L.geoJSON(f, { style: { color: c, weight: 4.5, opacity: 0.95, lineCap: 'round', lineJoin: 'round',
        dashArray: p.layer === 'exit' || p.layer === 'emergency' ? '10 8' : null } })
        .bindPopup(() => popupEl(p)).addTo(g);
    } else if (p.kind === 'point') {
      const [lng, lat] = f.geometry.coordinates;
      const fg = (c === '#f2f2f2' || c === '#ffd21f') ? '#111' : '#fff';
      const icon = L.divIcon({
        className: '', iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14],
        html: `<div class="pin" style="background:${c};color:${fg}">${esc(ICONS[p.icon] || '•')}</div>`,
      });
      L.marker([lat, lng], { icon, riseOnHover: true }).bindPopup(() => popupEl(p)).addTo(g);
    }
  }

  fetch('data/layers.geojson', { cache: 'no-cache' })
    .then(r => r.json())
    .then(fc => {
      const rank = { area: 0, route: 1, point: 2 };
      fc.features.sort((a, b) => rank[a.properties.kind] - rank[b.properties.kind]).forEach(addFeature);
      LAYERS.forEach(l => l.on && groups[l.id].addTo(map));
    })
    .catch(() => toast('โหลดข้อมูลแผนที่ไม่สำเร็จ'));

  // ---- Layer sheet ----
  const sheet = document.getElementById('sheet');
  const scrim = document.getElementById('scrim');
  const btnLayers = document.getElementById('btnLayers');
  const list = document.getElementById('layerList');

  LAYERS.forEach(l => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-pressed', String(l.on));
    const sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = l.color;
    b.append(sw, document.createTextNode(l.label));
    b.addEventListener('click', () => {
      l.on = !l.on;
      b.setAttribute('aria-pressed', String(l.on));
      l.on ? groups[l.id].addTo(map) : map.removeLayer(groups[l.id]);
      localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(LAYERS.map(x => [x.id, x.on]))));
    });
    li.appendChild(b);
    list.appendChild(li);
  });

  function setSheet(open) {
    sheet.classList.toggle('show', open);
    scrim.classList.toggle('show', open);
    sheet.setAttribute('aria-hidden', String(!open));
    btnLayers.setAttribute('aria-expanded', String(open));
  }
  btnLayers.addEventListener('click', () => setSheet(!sheet.classList.contains('show')));
  scrim.addEventListener('click', () => setSheet(false));
  let y0 = null;
  sheet.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
  sheet.addEventListener('touchmove', e => {
    if (y0 !== null && e.touches[0].clientY - y0 > 40) { setSheet(false); y0 = null; }
  }, { passive: true });

  // ---- Toast ----
  const toastEl = document.getElementById('toast');
  let tt;
  function toast(msg, ms = 3000) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(tt);
    tt = setTimeout(() => toastEl.classList.remove('show'), ms);
  }

  // ---- My location ----
  const btnLocate = document.getElementById('btnLocate');
  let me = null, acc = null, last = null, follow = true;
  const near = ll => AREA.pad(0.5).contains(ll);

  function onPos(pos) {
    const ll = L.latLng(pos.coords.latitude, pos.coords.longitude);
    last = ll;
    btnLocate.classList.add('on');
    if (!me) {
      acc = L.circle(ll, { radius: pos.coords.accuracy, color: '#2f8bff', weight: 1, fillOpacity: 0.12, interactive: false }).addTo(map);
      me = L.marker(ll, {
        icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }),
        interactive: false, zIndexOffset: 1000,
      }).addTo(map);
      if (near(ll)) map.setView(ll, Math.max(map.getZoom(), 16));
      else toast('ขณะนี้คุณอยู่นอกพื้นที่งาน', 3500);
    } else {
      me.setLatLng(ll);
      acc.setLatLng(ll).setRadius(pos.coords.accuracy);
      if (follow && near(ll)) map.panTo(ll, { animate: true });
    }
  }
  function onErr(err) {
    btnLocate.classList.remove('on');
    toast(err.code === 1 ? 'กรุณาอนุญาตการเข้าถึงตำแหน่ง' : 'ไม่พบตำแหน่งของคุณ', 3500);
  }
  if ('geolocation' in navigator) {
    navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  }
  map.on('dragstart', () => { follow = false; });
  btnLocate.addEventListener('click', () => {
    if (!last) { toast('กำลังค้นหาตำแหน่ง…'); return; }
    follow = true;
    if (near(last)) map.setView(last, Math.max(map.getZoom(), 17));
    else { toast('ขณะนี้คุณอยู่นอกพื้นที่งาน', 3500); map.fitBounds(AREA); }
  });
})();
