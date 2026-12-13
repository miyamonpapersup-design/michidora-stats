// 卒業検定の「みんなの合格率」を PostHog から数えて sotsu.json に書く（1日1回、GitHub の自動の仕事で動く）
//   アプリが送る記録：sotsu_result { score, passed(1/0), n }（ios-app/lib/passrate.ts）
//   数えるもの：受けた人（匿名IDの数）と、1回でも合格した人。人ごとの情報は外に出さない（出すのは合計の数だけ）
//   必要な秘密の値（GitHub の Settings → Secrets → Actions に入れる）：POSTHOG_PROJECT_ID・POSTHOG_API_KEY（読むだけの鍵）
//   手で試す：POSTHOG_PROJECT_ID=… POSTHOG_API_KEY=… node passrate.js
const fs = require('fs');

const HOST = process.env.POSTHOG_HOST || 'https://eu.posthog.com';
// 貼り付けた値のまわりの空白・引用符・「名前=」は取る。プロジェクトIDは PostHog の URL（…/project/12345/…）を貼っても読める
const unq = (v) => v.trim().replace(/^["']|["']$/g, '').trim();
const clean = (v, name) => unq(unq(String(v || '')).replace(new RegExp('^' + name + '\\s*=\\s*'), ''));
const rawId = clean(process.env.POSTHOG_PROJECT_ID, 'POSTHOG_PROJECT_ID');
const ID = /^\d+$/.test(rawId) ? rawId : (rawId.match(/project\/(\d+)/) || [])[1] || '';
const KEY = clean(process.env.POSTHOG_API_KEY, 'POSTHOG_API_KEY');
if (!ID) { console.error(`POSTHOG_PROJECT_ID が数字として読めません（${rawId.length}文字、${rawId ? '数字以外が入っています' : '空です'}）`); process.exit(1); }
if (!KEY) { console.error('POSTHOG_API_KEY が空です'); process.exit(1); }

const SQL = `SELECT uniq(distinct_id) AS people, uniqIf(distinct_id, toInt(properties.passed) = 1) AS passed
FROM events WHERE event = 'sotsu_result'`;

(async () => {
  const r = await fetch(`${HOST.replace(/\/$/, '')}/api/projects/${ID}/query/`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query: SQL } }),
  });
  const body = await r.text();
  if (!r.ok) throw new Error(`PostHog ${r.status}: ${body.slice(0, 300)}`);
  const [people, passed] = (JSON.parse(body).results?.[0] ?? []).map(Number);
  if (!Number.isInteger(people) || !Number.isInteger(passed) || passed > people) throw new Error('数がおかしい: ' + body.slice(0, 300));
  const updated = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);   // 日本の日付
  const out = { updated, people, passed, rate: people ? Math.round(passed / people * 100) : 0 };
  fs.writeFileSync('sotsu.json', JSON.stringify(out) + '\n');
  console.log(out);
})().catch((e) => { console.error(e.message); process.exit(1); });
