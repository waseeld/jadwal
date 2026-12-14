-- Check the dashboard by hand: paste one query at a time into Cloudflare D1 ← jadwal-sections ← Console.
-- Change the two days (Riyadh) in each query to the dashboard's range. These are written apart from
-- the dashboard's own SQL, so the same answer means the number is right.

-- 1) The top tiles: students, visits, imported, searched (real site, events inside the range).
SELECT COUNT(DISTINCT COALESCE(NULLIF(d.student, ''), v.anon)) AS students,
       COUNT(DISTINCT v.anon || v.visit) AS visits,
       COUNT(DISTINCT CASE WHEN json_extract(j.value, '$.type') = 'import' THEN COALESCE(NULLIF(d.student, ''), v.anon) END) AS imported,
       COUNT(DISTINCT CASE WHEN json_extract(j.value, '$.type') = 'search' THEN COALESCE(NULLIF(d.student, ''), v.anon) END) AS searched
FROM visits v LEFT JOIN devices d ON d.anon = v.anon, json_each(v.events) j
WHERE v.mode = 'real'
  AND date(json_extract(j.value, '$.ts') / 1000, 'unixepoch', '+3 hours') BETWEEN '2026-11-14' AND '2026-12-13';

-- 2) Students each day (the «كل يوم» chart).
SELECT date(json_extract(j.value, '$.ts') / 1000, 'unixepoch', '+3 hours') AS riyadh_day,
       COUNT(DISTINCT COALESCE(NULLIF(d.student, ''), v.anon)) AS students
FROM visits v LEFT JOIN devices d ON d.anon = v.anon, json_each(v.events) j
WHERE v.mode = 'real'
GROUP BY riyadh_day HAVING riyadh_day BETWEEN '2026-11-14' AND '2026-12-13' ORDER BY riyadh_day;

-- 3) Everyone who ever imported, by college and major (the «كل من استورد» column; a student on
--    several devices is counted under their newest device).
SELECT college, major, COUNT(*) AS students FROM (
  SELECT COALESCE(NULLIF(student, ''), anon) AS person, college, major
  FROM devices d1 WHERE NOT EXISTS (
    SELECT 1 FROM devices d2 WHERE COALESCE(NULLIF(d2.student, ''), d2.anon) = COALESCE(NULLIF(d1.student, ''), d1.anon)
      AND (d2.last_seen > d1.last_seen OR (d2.last_seen = d1.last_seen AND d2.anon > d1.anon))))
GROUP BY college, major ORDER BY students DESC;
