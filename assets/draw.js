(() => {
  'use strict';
  // Guide drawing tool: the user traces roads (lines) and marks checkpoints (points) on the satellite map.
  // Work is kept in this browser (localStorage); "บันทึกไฟล์" downloads a guide .geojson file.
  const VER = '20261203a';
  const STORE = 'tml-guide-v1';
  const REF = ['zones', 'w', 'term', 'e4', 'e35'];
  const COLORS = [
    ['#ffffff', 'ขาว'], ['#ffe11a', 'เหลือง'], ['#29b6f6', 'ฟ้า'], ['#2ecc71', 'เขียว'],
    ['#f0443a', 'แดง'], ['#c084fc', 'ม่วง'], ['#ff9f1c', 'ส้ม'], ['#ff5c8a', 'ชมพู'],
  ];

  L.PM.setOptIn(true);   // only the guide's own lines/points can be edited or deleted
  const map = L.map('map', { zoomControl: true, minZoom: 12, maxZoom: 21, pmIgnore: false });
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 21, maxNativeZoom: 19, attribution: 'Imagery © Esri, Vantor, Earthstar Geographics',
  }).addTo(map);
  map.setView([12.9495, 101.021], 15);
  map.pm.setGlobalOptions({ snappable: false });

  const $ = id => document.getElementById(id);
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  let toastT;
  const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200); };

  // ---- reference: what is already on the public map (read-only) ----
  map.createPane('refPane').style.zIndex = 380;
  const refR = L.canvas({ pane: 'refPane' });
  const ref = L.layerGroup().addTo(map);
  REF.forEach(id => fetch(`slides/${id}.geojson?v=${VER}`).then(r => r.json()).then(fc => {
    L.geoJSON(fc, {
      filter: f => ['zone', 'road', 'shape'].includes(f.properties.k),
      renderer: refR, interactive: false,
      style: f => ({ stroke: !!f.properties.stroke, color: f.properties.stroke || '#fff', weight: 1, opacity: 0.6,
                     fill: !!f.properties.fill, fillColor: f.properties.fill, fillOpacity: Math.min(f.properties.fo ?? 1, 0.6) * 0.7 }),
    }).addTo(ref);
  }));
  $('showRef').addEventListener('change', e => (e.target.checked ? ref.addTo(map) : map.removeLayer(ref)));

  // ---- colour picker ----
  let color = COLORS[0][0];
  COLORS.forEach(([c, name], i) => {
    const lab = h('label'), inp = h('input'), dot = h('i');
    inp.type = 'radio'; inp.name = 'col'; inp.checked = i === 0;
    dot.style.background = c;
    inp.addEventListener('change', () => { color = c; });
    lab.append(inp, dot, h('span', null, name));
    $('colors').appendChild(lab);
  });

  // ---- guide items ----
  const items = [];   // {type:'road'|'checkpoint', name, color, layer}
  const group = L.featureGroup().addTo(map);

  function cpIcon(it) {
    const n = items.filter(x => x.type === 'checkpoint').indexOf(it) + 1;
    const el = h('div', 'cp');
    el.append(h('b', null, n || ''), h('span', null, it.name || ''));
    return L.divIcon({ className: '', html: el, iconSize: [0, 0] });
  }
  const refreshIcons = () => items.filter(x => x.type === 'checkpoint').forEach(it => it.layer.setIcon(cpIcon(it)));

  function popup(it) {
    const el = h('div', 'dr-pop');
    el.appendChild(h('b', null, (it.type === 'road' ? 'ถนน: ' : 'Checkpoint: ') + (it.name || '(ไม่มีชื่อ)')));
    const row = h('div');
    const mk = (txt, fn) => { const x = h('button', null, txt); x.type = 'button'; x.onclick = fn; row.appendChild(x); };
    mk('แก้ชื่อ', () => { const v = prompt('ชื่อ / คำอธิบาย', it.name || ''); if (v !== null) { it.name = v.trim(); after(it); } });
    if (it.type === 'road') mk('ใช้สีที่เลือก', () => { it.color = color; it.layer.setStyle({ color }); after(it); });
    mk('ลบ', () => { if (confirm('ลบรายการนี้?')) remove(it); });
    el.appendChild(row);
    return el;
  }
  function after(it) {
    if (it.type === 'checkpoint') refreshIcons();
    it.layer.closePopup();
    save();
  }

  function add(type, latlngs, name, col) {
    const it = { type, name: name || '', color: col || color };
    it.layer = type === 'road'
      ? L.polyline(latlngs, { color: it.color, weight: 5, opacity: 0.95, pmIgnore: false })
      : L.marker(latlngs, { pmIgnore: false, draggable: false });
    items.push(it);
    it.layer.addTo(group);
    L.PM.reInitLayer(it.layer);
    if (type === 'checkpoint') it.layer.setIcon(cpIcon(it));
    it.layer.bindPopup(() => popup(it));
    it.layer.on('pm:edit pm:dragend pm:markerdragend dragend', save);
    return it;
  }
  function remove(it) {
    group.removeLayer(it.layer);
    items.splice(items.indexOf(it), 1);
    refreshIcons(); save();
  }

  // ---- save / load ----
  function toGeoJSON() {
    const r7 = v => Math.round(v * 1e7) / 1e7;
    return {
      type: 'FeatureCollection',
      features: items.map(it => ({
        type: 'Feature',
        properties: { type: it.type, name: it.name, color: it.color },
        geometry: it.type === 'road'
          ? { type: 'LineString', coordinates: it.layer.getLatLngs().map(p => [r7(p.lng), r7(p.lat)]) }
          : { type: 'Point', coordinates: [r7(it.layer.getLatLng().lng), r7(it.layer.getLatLng().lat)] },
      })),
    };
  }
  function fromGeoJSON(fc) {
    items.splice(0).forEach(it => group.removeLayer(it.layer));
    for (const f of fc.features || []) {
      const p = f.properties || {}, g = f.geometry || {};
      if (g.type === 'LineString') add('road', g.coordinates.map(c => [c[1], c[0]]), p.name, p.color);
      else if (g.type === 'Point') add('checkpoint', [g.coordinates[1], g.coordinates[0]], p.name);
    }
    refreshIcons(); count();
  }
  function count() {
    const r = items.filter(x => x.type === 'road').length, c = items.length - r;
    $('count').textContent = `ตอนนี้มี: ถนน ${r} เส้น · Checkpoint ${c} จุด`;
  }
  function save() {
    count();
    try { localStorage.setItem(STORE, JSON.stringify(toGeoJSON())); } catch (_) { toast('เก็บในเบราว์เซอร์ไม่ได้ กรุณากดบันทึกไฟล์'); }
  }
  $('btnSave').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(toGeoJSON())], { type: 'application/geo+json' }));
    const d = new Date(), pad = n => String(n).padStart(2, '0');
    a.download = `guide-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.geojson`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('บันทึกไฟล์แล้ว');
  });
  $('btnLoad').addEventListener('click', () => $('fileIn').click());
  $('fileIn').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(t => {
      const fc = JSON.parse(t);
      if (items.length && !confirm('แทนที่งานที่มีอยู่ด้วยไฟล์นี้?')) return;
      fromGeoJSON(fc); save(); toast('เปิดไฟล์แล้ว');
    }).catch(() => toast('อ่านไฟล์ไม่ได้'));
    e.target.value = '';
  });

  // ---- tools ----
  const tools = { btnLine: 'line', btnPoint: 'point', btnEdit: 'edit', btnDelete: 'delete' };
  let mode = null;
  const HINT = {
    null: 'เลือกสีเส้น แล้วกด “ลากเส้นถนน” · แตะบนแผนที่ทีละจุดตามแนวถนน · กด “จบเส้น” เพื่อจบ',
    line: 'แตะบนแผนที่ทีละจุดตามแนวถนน · กด “จบเส้น” เมื่อเสร็จ (อย่างน้อย 2 จุด)',
    point: 'แตะตรงตำแหน่ง Checkpoint บนแผนที่ (ปักได้หลายจุดต่อกัน · กดปุ่มนี้อีกครั้งเพื่อเลิก)',
    edit: 'ลากจุดขาวบนเส้นเพื่อปรับแนว · ลากหมุด Checkpoint เพื่อย้าย · กดปุ่มนี้อีกครั้งเพื่อเลิก',
    delete: 'แตะเส้นหรือหมุดที่ต้องการลบ · กดปุ่มนี้อีกครั้งเพื่อเลิก',
  };
  const plusIcon = () => { const el = h('div', 'cp'); el.appendChild(h('b', null, '+')); return L.divIcon({ className: '', html: el, iconSize: [0, 0] }); };
  function setMode(m) {
    map.pm.disableDraw();
    if (map.pm.globalEditModeEnabled()) map.pm.disableGlobalEditMode();
    if (map.pm.globalRemovalModeEnabled()) map.pm.disableGlobalRemovalMode();
    items.filter(x => x.type === 'checkpoint').forEach(it => it.layer.dragging && it.layer.dragging.disable());
    mode = m;
    if (m === 'line') map.pm.enableDraw('Line', { templineStyle: { color, weight: 4 }, hintlineStyle: { color, dashArray: [5, 5] }, pathOptions: { color, weight: 5 } });
    if (m === 'point') map.pm.enableDraw('Marker', { continueDrawing: true, markerStyle: { icon: plusIcon() } });
    if (m === 'edit') {
      map.pm.enableGlobalEditMode();
      items.filter(x => x.type === 'checkpoint').forEach(it => it.layer.dragging && it.layer.dragging.enable());
    }
    if (m === 'delete') map.pm.enableGlobalRemovalMode();
    Object.entries(tools).forEach(([id, t]) => $(id).classList.toggle('on', t === m));
    $('drawBar').hidden = m !== 'line';
    $('hint').textContent = HINT[m];
  }
  Object.entries(tools).forEach(([id, t]) => $(id).addEventListener('click', () => setMode(mode === t ? null : t)));
  $('btnFinish').addEventListener('click', () => {
    const d = map.pm.Draw.Line;
    if (d && d._enabled && d._layer && d._layer.getLatLngs().length >= 2) d._finishShape();
    else toast('ต้องมีอย่างน้อย 2 จุด');
  });
  $('btnCancel').addEventListener('click', () => setMode(null));
  $('btnFold').addEventListener('click', () => $('panel').classList.toggle('folded'));

  map.on('pm:create', e => {
    map.removeLayer(e.layer);   // re-create as our own item
    if (e.shape === 'Line') {
      const it = add('road', e.layer.getLatLngs(), '', color);
      save();
      setMode(null);
      const v = prompt('ชื่อถนน / ใครใช้ (เว้นว่างได้)', '');
      if (v) { it.name = v.trim(); save(); }
      toast('เพิ่มเส้นถนนแล้ว');
    } else if (e.shape === 'Marker') {
      const it = add('checkpoint', e.layer.getLatLng(), '');
      refreshIcons(); save();
      const v = prompt('ชื่อ Checkpoint (เว้นว่างได้)', '');
      if (v) { it.name = v.trim(); refreshIcons(); save(); }
    }
  });
  map.on('pm:remove', e => {
    const it = items.find(x => x.layer === e.layer);
    if (it) { items.splice(items.indexOf(it), 1); refreshIcons(); save(); }
  });
  map.on('pm:globaleditmodetoggled', save);

  // ---- start ----
  try { const s = JSON.parse(localStorage.getItem(STORE) || 'null'); if (s) { fromGeoJSON(s); toast('โหลดงานที่วาดค้างไว้'); } } catch (_) { /* ignore */ }
  count();
  setMode(null);
})();
