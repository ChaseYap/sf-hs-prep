// A made-up progress record for the test scripts' own browsers (never a real profile): about
// seven weeks of study on both tracks, with sprints, custom tests and a few missed days, so the
// dashboard has every chart filled in. The same record every run (fixed random seed), dated
// back from today.
const HSPT = ['Verbal Skills', 'Quantitative Skills', 'Reading', 'Mathematics', 'Language'];
const STAR = ['Star Reading: Vocab in Context', 'Star Math: Algebra & Functions', 'Star Reading: Inference & Craft', 'Star Math: Geometry & Data'];
// Each section's starting accuracy and its pace in seconds; accuracy climbs a little each week.
const PROFILE = {
  'Verbal Skills': [0.74, 18],
  'Quantitative Skills': [0.62, 31],
  Reading: [0.55, 44],
  Mathematics: [0.7, 34],
  Language: [0.78, 22],
  'Star Reading: Vocab in Context': [0.68, 30],
  'Star Math: Algebra & Functions': [0.58, 47],
  'Star Reading: Inference & Craft': [0.6, 52],
  'Star Math: Geometry & Data': [0.64, 42],
};

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const keyOf = (d) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

export function richProgress(now = new Date(), days = 48) {
  const rand = rng(8);
  const p = { version: 1, goal: 30, days: {}, sessions: [], marbles: {} };
  for (let ago = days - 1; ago >= 0; ago--) {
    if (ago > 0 && rand() < 0.2) continue; // a missed day now and then (never today)
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ago);
    const key = keyOf(date);
    const at = date.getTime() + 17 * 3600000;
    const growth = ((days - ago) / days) * 0.14;
    const day = { answered: 0, correct: 0, seconds: 0, sec: {} };
    const add = (section, a, exam, kind, extra = 0) => {
      const [acc, pace] = PROFILE[section];
      let c = 0;
      for (let i = 0; i < a; i++) if (rand() < Math.min(0.95, acc + growth)) c++;
      const s = Math.round(a * pace * (1 - growth * 0.8) * (0.85 + rand() * 0.3));
      const o = (day.sec[section] ||= { a: 0, c: 0, s: 0 });
      o.a += a;
      o.c += c;
      o.s += s;
      day.answered += a;
      day.correct += c;
      day.seconds += s + extra;
      p.marbles[section] = (p.marbles[section] || 0) + c;
      return { c, s, exam, kind };
    };
    // Practice on one or both tracks.
    for (const [exam, list] of [['HSPT', HSPT], ['STAR', STAR]]) {
      if (exam === 'STAR' && rand() < 0.45) continue;
      let a = 0;
      let c = 0;
      let s = 0;
      for (const section of list) {
        const n = Math.floor(rand() * 6);
        if (!n) continue;
        const r = add(section, n, exam, 'practice');
        a += n;
        c += r.c;
        s += r.s;
      }
      if (a) p.sessions.push({ id: `practice-${exam}-${key}`, kind: 'practice', exam, day: key, at, answered: a, correct: c, total: 0, seconds: s });
    }
    // A sprint every few days, a custom test now and then.
    if (rand() < 0.5) {
      const exam = rand() < 0.75 ? 'HSPT' : 'STAR';
      const list = exam === 'HSPT' ? HSPT : STAR;
      const kind = rand() < 0.65 ? 'sprint' : 'custom';
      const total = kind === 'sprint' ? 30 : 15;
      let c = 0;
      let s = 0;
      const each = Math.floor(total / list.length);
      list.forEach((section, i) => {
        const n = i === 0 ? total - each * (list.length - 1) : each;
        const r = add(section, n, exam, kind, 0);
        c += r.c;
        s += r.s;
      });
      p.sessions.push({ id: `${kind}-${at + 1}`, kind, exam, day: key, at: at + 1, answered: total, correct: c, total, seconds: s });
    }
    if (day.answered) p.days[key] = day;
  }
  p.sessions.sort((a, b) => b.at - a.at);
  return p;
}
