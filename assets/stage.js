(() => {
  'use strict';
  // Schedule lives in data/schedule.json. Format:
  // { "stages": [ { "name": "Main Stage",
  //     "sets": [ { "artist": "ชื่อศิลปิน", "start": "2026-12-11T20:00:00+07:00", "end": "2026-12-11T21:00:00+07:00" } ] } ] }
  const list = document.getElementById('list');
  const clock = document.getElementById('clock');
  let data = { stages: [] };

  const fmtTime = d => d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  function render() {
    const now = new Date();
    clock.textContent = now.toLocaleString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' }) + ' น.';
    list.replaceChildren();
    const stages = (data.stages || []).filter(s => s && s.name);
    if (!stages.length) {
      const e = el('div', 'empty');
      e.append(el('span', 'big', '🎤'), document.createTextNode('ตารางการแสดงจะประกาศเร็ว ๆ นี้'));
      list.appendChild(e);
      return;
    }
    stages.forEach(s => {
      const sets = (s.sets || []).map(x => ({ ...x, s: new Date(x.start), e: new Date(x.end) }))
        .filter(x => !isNaN(x.s) && !isNaN(x.e)).sort((a, b) => a.s - b.s);
      const cur = sets.find(x => x.s <= now && now < x.e);
      const nxt = sets.find(x => x.s > now);
      const card = el('section', 'stage');
      card.appendChild(el('h2', null, s.name));
      const row = el('div', 'now');
      if (cur) {
        row.append(el('span', 'live', 'LIVE'));
        const box = el('div');
        box.append(el('div', 'artist', cur.artist), el('div', 'time', `${fmtTime(cur.s)} – ${fmtTime(cur.e)}`));
        row.append(box);
      } else {
        row.append(el('span', 'live idle', 'พัก'), el('div', 'time', nxt ? 'ยังไม่มีการแสดงในขณะนี้' : 'จบการแสดงของวันนี้แล้ว'));
      }
      card.appendChild(row);
      if (nxt) {
        const n = el('div', 'next', 'ถัดไป: ');
        n.append(el('b', null, nxt.artist), document.createTextNode(` · ${fmtTime(nxt.s)}`));
        card.appendChild(n);
      }
      list.appendChild(card);
    });
  }

  function load() {
    fetch('data/schedule.json', { cache: 'no-cache' })
      .then(r => r.json()).then(j => { data = j || { stages: [] }; render(); })
      .catch(() => render());
  }
  load();
  setInterval(render, 30000);
  setInterval(load, 5 * 60000);
})();
