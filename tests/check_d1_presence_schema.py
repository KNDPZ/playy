"""SQLite smoke test for the additive D1 presence schema and grouped queries."""
from pathlib import Path
import sqlite3
root=Path(__file__).resolve().parents[1]
db=sqlite3.connect(':memory:')
for name in ['0001_wasp_android.sql','0002_wasp_android_presence.sql']:
    db.executescript((root/'worker/migrations'/name).read_text())
now='2026-12-10T09:00:00.000Z'
for i in range(5):
    h=f'hashed-install-{i}'
    v=28 if i<3 else 27
    name='0.4.23' if i<3 else '0.4.22'
    db.execute('INSERT INTO android_installs(install_hash,first_seen,last_seen,current_version,current_version_code,updated_at) VALUES(?,?,?,?,?,?)',(h,now,now,name,v,now))
    db.execute('INSERT INTO android_install_versions(install_hash,version_code,version_name,first_reported_at,event_kind) VALUES(?,?,?,?,?)',(h,v,name,now,'first_launch'))
    for _ in range(2):
        db.execute('INSERT INTO android_presence_hours(install_hash,hour_bucket,version_code) VALUES(?,?,?) ON CONFLICT(install_hash,hour_bucket) DO UPDATE SET version_code=MAX(version_code,excluded.version_code)',(h,'2026-12-10T09:00',v))
        db.execute('INSERT INTO android_presence_days(install_hash,day_bucket,last_seen,version_code) VALUES(?,?,?,?) ON CONFLICT(install_hash,day_bucket) DO UPDATE SET last_seen=excluded.last_seen,version_code=MAX(version_code,excluded.version_code)',(h,'2026-12-10',now,v))
assert db.execute('SELECT COUNT(*) FROM android_installs').fetchone()[0]==5
assert db.execute('SELECT COUNT(*) FROM android_installs WHERE current_version_code=28').fetchone()[0]==3
assert db.execute('SELECT COUNT(*) FROM android_presence_hours').fetchone()[0]==5
assert db.execute('SELECT COUNT(*) FROM android_presence_days').fetchone()[0]==5
assert db.execute('SELECT COUNT(*) FROM android_installs WHERE last_seen >= ?',('2026-12-10T08:00:00.000Z',)).fetchone()[0]==5
for sql,params in [
    ("SELECT substr(first_seen,1,13)||':00' AS bucket,COUNT(*) AS n FROM android_installs WHERE first_seen >= ? GROUP BY bucket ORDER BY bucket",('2026-12-10T00:00:00.000Z',)),
    ('SELECT substr(first_reported_at,1,10) AS bucket,COUNT(*) AS n FROM android_install_versions WHERE version_code=? AND first_reported_at >= ? GROUP BY bucket ORDER BY bucket',(28,'2026-12-10T00:00:00.000Z')),
    ('SELECT hour_bucket AS bucket,COUNT(*) AS n FROM android_presence_hours WHERE hour_bucket >= ? GROUP BY bucket ORDER BY bucket',('2026-12-10T00:00',)),
    ('SELECT substr(day_bucket,1,7) AS bucket,COUNT(DISTINCT install_hash) AS n FROM android_presence_days WHERE day_bucket >= ? GROUP BY bucket ORDER BY bucket',('2026-12-01',)),
]:
    row=db.execute(sql,params).fetchone(); assert row is not None,(sql,params)
print('PASS: additive D1 migrations and real SQLite insert/upsert/stats queries (5 installs, 3 latest)')
