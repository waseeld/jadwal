// Save a schedule as an image (PNG) or as calendar events (.ics).

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function exportPng(res, { lang, t, fmt, tints, busy }) {
  const rtl = lang === 'ar';
  const W = 1080, top = 150, left = 70, colW = (W - left - 30) / 5;
  const all = res.courses.flatMap((c) => c.meetings).concat(busy);
  const startH = Math.min(8, ...all.map((m) => Math.floor(m.start / 60)));
  const endH = Math.max(15, ...all.map((m) => Math.ceil(m.end / 60)));
  const ppm = 2.2;
  const gridH = (endH - startH) * 60 * ppm;
  const legendH = 40 + res.courses.length * 34;
  const H = top + gridH + 40 + legendH;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const font = (px, w = 400) => `${w} ${px}px "Segoe UI", "Noto Sans Arabic", Tahoma, sans-serif`;
  g.fillStyle = '#f6f2ea'; g.fillRect(0, 0, W, H);
  g.direction = rtl ? 'rtl' : 'ltr';

  g.fillStyle = '#12322f'; g.font = font(40, 800); g.textAlign = rtl ? 'right' : 'left';
  g.fillText(t.brand, rtl ? W - 30 : 30, 62);
  g.font = font(22); g.fillStyle = '#3d5a56';
  g.fillText(`${t.daysOffN(res.metrics.daysOff)} · ${t.gapN(res.metrics.gapMinutes)} · ${t.hoursN(res.metrics.hours)}`, rtl ? W - 30 : 30, 100);

  const colX = (d) => (rtl ? W - 30 - d * colW : left + (d - 1) * colW);
  const y = (min) => top + (min - startH * 60) * ppm;
  g.textAlign = 'center';
  for (let d = 1; d <= 5; d++) {
    g.fillStyle = '#12322f'; g.font = font(22, 700);
    g.fillText(t.daysShort[d], colX(d) + colW / 2, top - 14);
  }
  g.strokeStyle = '#e4ddcf'; g.lineWidth = 1;
  for (let hh = startH; hh <= endH; hh++) {
    g.beginPath(); g.moveTo(rtl ? 30 : left, y(hh * 60)); g.lineTo(rtl ? W - left : W - 30, y(hh * 60)); g.stroke();
    g.fillStyle = '#6f8783'; g.font = font(18);
    g.fillText(String(hh > 12 ? hh - 12 : hh), rtl ? W - left / 2 + 10 : left / 2, y(hh * 60) + 6);
  }
  const round = (x, yy, w, h, r) => { g.beginPath(); g.roundRect(x, yy, w, h, r); g.fill(); };
  for (const b of busy) { g.fillStyle = '#e9e2d4'; round(colX(b.day) + 3, y(b.start), colW - 6, (b.end - b.start) * ppm, 10); }
  res.courses.forEach((course, i) => {
    for (const m of course.meetings) {
      g.fillStyle = tints[i % tints.length];
      round(colX(m.day) + 3, y(m.start), colW - 6, (m.end - m.start) * ppm, 10);
      g.fillStyle = '#12322f'; g.font = font(18, 700);
      g.fillText(course.code, colX(m.day) + colW / 2, y(m.start) + 28, colW - 12);
      g.font = font(15);
      g.fillText(fmt(m.start), colX(m.day) + colW / 2, y(m.start) + 50, colW - 12);
    }
  });
  let ly = top + gridH + 50;
  g.textAlign = rtl ? 'right' : 'left';
  res.courses.forEach((course, i) => {
    const secs = course.choices[0].sections.map((s) => s.number).join(' + ');
    g.fillStyle = tints[i % tints.length];
    round(rtl ? W - 54 : 30, ly - 20, 24, 24, 6);
    g.fillStyle = '#12322f'; g.font = font(20);
    g.fillText(`${course.code} — ${course.name} — ${secs}`, rtl ? W - 66 : 66, ly, W - 110);
    ly += 34;
  });
  c.toBlob((blob) => download(blob, 'jadwal.png'), 'image/png');
}

export function exportIcs(res, { term, t }) {
  const start = new Date((term.termStart || '2026-12-20') + 'T00:00:00');
  const weeks = term.termWeeks || 16;
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const esc = (s) => String(s).replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Jadwal//EN', 'CALSCALE:GREGORIAN',
    'BEGIN:VTIMEZONE', 'TZID:Asia/Riyadh', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'TZNAME:+03', 'END:STANDARD', 'END:VTIMEZONE'];
  let n = 0;
  for (const c of res.courses) {
    const secs = c.choices[0].sections.map((s) => s.number).join(' + ');
    for (const m of c.meetings) {
      const d = new Date(start);
      d.setDate(d.getDate() + ((m.day - 1 - d.getDay() + 7) % 7)); // day 1 = Sunday = getDay() 0
      const day = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
      const tm = (x) => `${pad(Math.floor(x / 60))}${pad(x % 60)}00`;
      lines.push('BEGIN:VEVENT', `UID:jadwal-${stamp}-${n++}@jadwal`, `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Asia/Riyadh:${day}T${tm(m.start)}`, `DTEND;TZID=Asia/Riyadh:${day}T${tm(m.end)}`,
        `RRULE:FREQ=WEEKLY;COUNT=${weeks}`, `SUMMARY:${esc(c.code + ' ' + c.name)}`,
        `LOCATION:${esc(m.room || '')}`, `DESCRIPTION:${esc(t.sections + ': ' + secs)}`, 'END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR');
  download(new Blob([lines.join('\r\n')], { type: 'text/calendar' }), 'jadwal.ics');
}
