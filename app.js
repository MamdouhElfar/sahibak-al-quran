// صاحبُك القرآن (كان اسمه «خريطة المصحف»)
// • لكل آية حالة: bit1 = حفظ، bit2 = قرأ تفسيرها (3 = كلاهما) + يوم آخر مراجعة للمحفوظ
// • سجل القراءة اليومي: { رقم اليوم: [أرقام الصفحات] } + الورد اليومي + موضع الوقوف + بداية الختمة
const TOTAL = 6236, PAGES_N = 604;
const KEY = 'quranMap.v1';
const DWELLS = [5, 10, 15, 20, 30, 45, 60];   // ثوانٍ تبقى فيها الصفحة مفتوحة لتُحسب مقروءة (من الإعدادات)
const ar = n => n.toLocaleString('ar-EG');
const $ = id => document.getElementById(id);

// ---------- فهرسة الآيات ----------
const start = [];
let acc = 0;
SURAS.forEach((s, k) => { start[k + 1] = acc; acc += s[1]; });
const gi = (s, a) => start[s] + a - 1;
const suraOf = new Uint8Array(TOTAL);
SURAS.forEach((s, k) => suraOf.fill(k + 1, start[k + 1], start[k + 1] + s[1]));
const ayahOf = i => i - start[suraOf[i]] + 1;

function bounds(list) {
  const st = list.map(([s, a]) => gi(s, a));
  return st.map((f, k) => [f, (st[k + 1] ?? TOTAL) - 1]);
}
// حدود الصفحات من طبعة المدينة 1441 إن توفرت (تختلف عن ترقيم Tanzil في ٢٥ صفحة)
const pageB = bounds(typeof M1441_STARTS !== 'undefined' ? M1441_STARTS : PAGES), juzB = bounds(JUZ);
const pageOf = new Uint16Array(TOTAL), juzOf = new Uint8Array(TOTAL);
pageB.forEach(([f, t], k) => pageOf.fill(k + 1, f, t + 1));
juzB.forEach(([f, t], k) => juzOf.fill(k + 1, f, t + 1));

// ---------- صيغ العدد بالفصحى ----------
const plural = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : `${ar(n)} ${n >= 3 && n <= 10 ? few : many}`;
const ayat = n => n === 0 ? 'لا آيات' : plural(n, 'آية واحدة', 'آيتان', 'آيات', 'آية');
const safahat = n => n === 0 ? 'لا صفحات' : plural(n, 'صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة');
const ayyamN = n => plural(n, 'يوم واحد', 'يومان', 'أيام', 'يومًا');
const ayyam = n => n <= 0 ? 'اليوم' : n === 1 ? 'أمس' : n === 2 ? 'قبل يومين' : `قبل ${ar(n)} ${n <= 10 ? 'أيام' : 'يومًا'}`;
const pct = (x, n) => ar(+(x / n * 100).toFixed(1)) + '٪';
const span = (f, t) => {
  const a = suraOf[f], b = suraOf[t];
  return a === b ? `سورة ${SURAS[a - 1][0]}` : `${SURAS[a - 1][0]} ← ${SURAS[b - 1][0]}`;
};

const GROUPS = {
  suras: SURAS.map((s, k) => ({
    title: `سورة ${s[0]}`, meta: `${ayat(s[1])} · ${s[2] === 'م' ? 'مكية' : 'مدنية'}`,
    from: start[k + 1], to: start[k + 1] + s[1] - 1 })),
  pages: pageB.map(([f, t], k) => ({ title: `صفحة ${ar(k + 1)}`, meta: `${span(f, t)} · الجزء ${ar(juzOf[f])}`, from: f, to: t })),
  juz: juzB.map(([f, t], k) => ({ title: `الجزء ${ar(k + 1)}`, meta: span(f, t), from: f, to: t })),
};

// ---------- الحالة والتخزين ----------
const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 6e4) / 864e5);
const state = new Uint8Array(TOTAL);
const rev = new Int32Array(TOTAL);
// يوم قراءة تفسير الآية (للعلامة bit2): يبهت لونها تدريجيًا خلال سنة، دعوةً إلى تجديد قراءته لا واجبًا
const tfd = new Int32Array(TOTAL);
const TF_FADE = 365;
const tfAge = i => (state[i] & 2) && tfd[i] ? today() - tfd[i] : 0;
const tfFade = i => Math.min(1, tfAge(i) / TF_FADE);   // ٠ حديث … ١ مضت عليه سنة
let cycle = 14, readLog = {}, wird = 5, lastPage = 1, khatmaStart = today(), zoom = 100;
let khatmaPre = 0;   // صفحات قُرئت من الختمة الحالية قبل بدء التتبّع (١ … khatmaPre)
let dwell = 15;
let backupDay = 0, backupSnooze = 0;   // يوم آخر نسخة احتياطية، ويوم تأجيل التذكير
// ورد الحفظ والمراجعة
let hifzLog = {};   // { رقم اليوم: [أرقام الآيات التي حُفظت جديدًا فيه] }
let revLog = {};    // { رقم اليوم: عدد الآيات التي رُوجعت فيه }
let hGoal = 5;      // آيات الحفظ الجديد يوميًا (إن كان المقدار بالآيات)
let hUnit = 'a';    // وحدة الحفظ الجديد: 'a' بالآيات، 'p' بالصفحات
let hGoalP = 1;     // الحفظ الجديد بالصفحات: بأنصاف الصفحات (١ = نصف صفحة)
let hDir = 'b';     // 'b': من الناس إلى البقرة (جزء عمّ أولًا)، 'f': من الفاتحة إلى الناس
// المرجعيات: cats [{id, name}]، items [{i: الآية، c: التصنيف، note، t: اليوم}]
let refs = { cats: [], items: [] };
// موضع الورد داخل الصفحة: إن انتهى ورد عند نهاية سورة في وسط صفحة، فهذه أول آية من السورة التالية (وإلا -١: أول الصفحة)
let lastAyah = -1;
let wAuto = true, wNear = true;   // تسميعك إن مرّ بموضع الورد سُجّل فيه، والتذكير بموضعه إن بدأتَ بعده بقليل
let readMode = 'timer';   // احتساب الصفحة المقروءة: 'timer' تلقائيًا بعد مدة، 'manual' بزر تحت كل صفحة
// موعد مراجعة خاص لكل آية محفوظة: ٠ = حسب الإعداد العام، وإلا فهرس في RCYC
const RCYC = [0, 3, 7, 14, 30, 60, 90];
const ivl = new Uint8Array(TOTAL);
const cyc = i => ivl[i] ? RCYC[ivl[i]] : cycle;
// مستوى الحفظ: ما وصلتَ إليه من قبل، ثم حاله بعد أن تسمّعه
// ٠ بلا مستوى، ١ محفوظ سابق لم يُثبَّت بعد، ٢ نسيته، ٣ ضعيف، ٤ ضعيف راجعتَه مرة بلا خطأ، ٥ متقن
const lvl = new Uint8Array(TOTAL);
// فترة التثبيت: s أولها وe آخرها (٠ = لا فترة)، n هل يستمر الحفظ الجديد فيها، log {اليوم: [الصفحات التي ثبّتَّ حالها فيه]}،
// past ما سبق من أيام توقّف فيها الحفظ الجديد [[من، إلى]]: لا تُقطع بها المداومة
const LP0 = () => ({ s: 0, e: 0, n: false, log: {}, past: [] });
let lp = LP0();
const lpOn = (d = today()) => lp.s > 0 && d >= lp.s && d <= lp.e;
const pausedOn = d => (lpOn(d) && !lp.n) || lp.past.some(([f, t]) => d >= f && d <= t);
const unproved = i => lvl[i] === 1 && lpOn();   // يُسمَّع في فترة التثبيت، فلا يدخل في ورد المراجعة معها
// المنبهات: قائمة يضيفها المستخدم، لكل منبه نوع ووقت وأيام
// kind: read | hifz | rev (تظهر إن لم يكتمل الورد) | sura (سورة بعينها) | note (تذكير بنص تكتبه)
const REM_KINDS = { read: '📖 ورد القراءة', hifz: '🧠 ورد الحفظ', rev: '🔁 ورد المراجعة', sura: '📗 قراءة سورة', note: '⏰ تذكير' };
let remind = [];
// مواضع أخطائك: ما تعثّرتَ فيه في التسميع أو القراءة بصوتك (تجاوزتَه، أو دمجتَ آيتين، أو تكرر خطؤك فيه).
// يبقى معلَّمًا بالأحمر في المصحف حتى تزيله أو تُتمّ آيته بلا خطأ في تسميع لاحق. {i: [{n رقم الكلمة، k رقم رسمها، c نوع الخطأ، t اليوم}]}
let mis = {};

// ---------- التحقق من صحة البيانات (للتحميل والاسترجاع) ----------
const CYCLES = [3, 7, 14, 30, 60], WIRDS = [1, 2, 3, 4, 5, 10, 20, 40], HGOALS = [1, 2, 3, 5, 7, 10, 15, 20], HGOALPS = [1, 2, 3, 4, 6, 8];
const ZOOMS = [70, 80, 90, 100, 110, 125, 150];   // حجم المصحف بالنسبة إلى ملء الشاشة
const cleanDir = v => v === 'b' || v === 'f' ? v : null;
const int = (v, min, max) => { const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v; return Number.isInteger(n) && n >= min && n <= max ? n : null; };
const day = v => int(v, 1, today() + 1);          // +1: نسخة من جهاز في منطقة زمنية متقدّمة
const oneOf = list => v => { const n = int(v, 0, 1e9); return list.includes(n) ? n : null; };
const cleanState = s => typeof s === 'string' && s.length === TOTAL && /^[0-3]+$/.test(s) ? s : null;
// يوم مراجعة في المستقبل (ساعة الجهاز كانت متقدّمة) يُعدّ اليوم بدل رفض السجل كله
const cleanRev = r => Array.isArray(r) && r.length === TOTAL && r.every(d => int(d, 0, 1e7) !== null)
  ? r.map(d => Math.min(d, today())) : null;
function cleanLog(o) {   // يُسقط الأيام أو الصفحات غير الصالحة ويُبقي الباقي
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const out = {};
  for (const k in o) {
    if (day(k) === null || !Array.isArray(o[k])) continue;
    const ps = [...new Set(o[k].map(p => int(p, 1, PAGES_N)).filter(p => p !== null))];
    if (ps.length) out[+k] = ps;
  }
  return out;
}
function cleanHLog(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const out = {};
  for (const k in o) {
    if (day(k) === null || !Array.isArray(o[k])) continue;
    const ids = [...new Set(o[k].map(i => int(i, 0, TOTAL - 1)).filter(i => i !== null))];
    if (ids.length) out[+k] = ids;
  }
  return out;
}
function cleanRefs(o) {
  if (!o || typeof o !== 'object' || !Array.isArray(o.cats) || !Array.isArray(o.items)) return null;
  const cats = o.cats.filter(c => c && int(c.id, 1, 1e9) !== null && typeof c.name === 'string' && c.name.trim())
    .map(c => ({ id: c.id, name: c.name.trim().slice(0, 40) }));
  const ids = new Set(cats.map(c => c.id));
  const items = o.items.filter(x => x && int(x.i, 0, TOTAL - 1) !== null && ids.has(x.c))
    .map(x => ({ i: x.i, c: x.c, note: typeof x.note === 'string' ? x.note.slice(0, 1000) : '', t: int(x.t, 0, 1e7) ?? today() }));
  return { cats, items };
}
const okTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const MIS_CLS = ['wrong_word', 'omitted_word', 'added_word', 'skipped_passage', 'jump', 'drift'];
// الموضع المشابه الذي وافقته قراءتك: {k نوعه، x أول كلمة في آيتك، y عدد كلماتها، i الآية المشابهة، n أول كلمة فيها، m عدد كلماتها، o آيات أخرى مثلها}
function cleanSim(a) {
  if (!a || !['swap', 'add', 'omit', 'drift'].includes(a.k)) return null;
  const r = { k: a.k, x: int(a.x, 1, 300), y: int(a.y, 0, 60), i: int(a.i, 0, TOTAL - 1), n: int(a.n, 1, 300), m: int(a.m, 0, 60) };
  if (Object.values(r).includes(null)) return null;
  r.o = Array.isArray(a.o) ? a.o.map(x => int(x, 0, TOTAL - 1)).filter(x => x !== null).slice(0, 6) : [];
  return r;
}
function cleanMis(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const out = {};
  for (const k in o) {
    const i = int(k, 0, TOTAL - 1);
    if (i === null || !Array.isArray(o[k])) continue;
    const xs = o[k].filter(x => x && int(x.n, 1, 300) !== null && int(x.k, 0, 400) !== null && MIS_CLS.includes(x.c))
      .map(x => ({ n: +x.n, k: +x.k, c: x.c, t: day(x.t) ?? today(), w: typeof x.w === 'string' ? x.w.slice(0, 60) : '', ...(int(x.x, 2, 999) ? { x: +x.x } : {}), ...(cleanSim(x.a) ? { a: cleanSim(x.a) } : {}) }));
    if (xs.length) out[i] = xs;
  }
  return out;
}
function cleanRemind(o) {
  if (!o || typeof o !== 'object') return null;
  // الصيغة القديمة (حتى ١٫٧): { read: {on, time}, hifz: …, rev: … } تتحول إلى قائمة
  if (!Array.isArray(o)) {
    const def = { read: '20:00', hifz: '06:00', rev: '17:00' };
    return Object.keys(def).filter(k => o[k]).map((k, n) => ({ id: n + 1, kind: k, on: o[k].on === true, time: okTime(o[k].time) ? o[k].time : def[k], days: [], sura: 18, text: '' }));
  }
  const seen = new Set();
  return o.filter(r => r && REM_KINDS[r.kind] && int(r.id, 1, 1e9) !== null && !seen.has(r.id) && seen.add(r.id)).slice(0, 30).map(r => ({
    id: r.id, kind: r.kind, on: r.on !== false, time: okTime(r.time) ? r.time : '08:00',
    days: Array.isArray(r.days) ? [...new Set(r.days.filter(d => int(d, 0, 6) !== null))].sort() : [],
    sura: int(r.sura, 1, 114) ?? 18, text: typeof r.text === 'string' ? r.text.slice(0, 80) : '',
  }));
}
const cleanIvl = s => typeof s === 'string' && s.length === TOTAL && /^[0-6]+$/.test(s) ? s : null;
const cleanLvl = s => typeof s === 'string' && s.length === TOTAL && /^[0-5]+$/.test(s) ? s : null;
function cleanLp(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const s = int(o.s, 0, today() + 1), e = int(o.e, 0, today() + 400), log = cleanLog(o.log ?? {});
  if (s === null || e === null || e < s || !log) return null;
  return { s, e, n: o.n === true, log, past: (Array.isArray(o.past) ? o.past : []).filter(x => Array.isArray(x) && int(x[0], 1, 1e7) !== null && int(x[1], x[0], 1e7) !== null).map(x => [x[0], x[1]]).slice(-50) };
}
// المستوى يوافق حال الآية دائمًا: الضعيف والمتقن محفوظان، والمنسي ليس محفوظًا
function fixLvl() {
  for (let i = 0; i < TOTAL; i++) {
    if (lvl[i] >= 3 && !(state[i] & 1)) lvl[i] = 0;
    else if (lvl[i] === 2 && (state[i] & 1)) lvl[i] = 3;
  }
}
function cleanRLog(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const out = {};
  for (const k in o) { const n = int(o[k], 1, 1e6); if (day(k) !== null && n) out[+k] = n; }
  return out;
}

// ---------- نسخة سطح المكتب: ملف بيانات في AppData بجانب localStorage ----------
// إن فُقد تخزين النافذة (أول تشغيل بعد إعادة تثبيت مثلًا) تُستعاد البيانات من الملف؛ وكل حفظ يُكتب في الملف أيضًا
const DESK = window.qmDesktop || null;
if (DESK) {
  try {
    const file = DESK.readData();
    if (file && file.keys && localStorage.getItem(KEY) === null)
      for (const [k, v] of Object.entries(file.keys)) if (k.startsWith('quranMap') && typeof v === 'string') localStorage.setItem(k, v);
  } catch (e) { DESK.logError('restore: ' + e); }
  addEventListener('error', e => DESK.logError(`${e.message} @${e.filename}:${e.lineno}`));
}
function deskSnapshot() {
  const keys = {};
  try { Object.keys(localStorage).forEach(k => { if (k.startsWith('quranMap') && !k.includes('.rescue')) keys[k] = localStorage.getItem(k); }); } catch (e) {}
  return JSON.stringify({ app: 'quran-map', v: 1, saved: new Date().toISOString(), keys });
}
let deskT = null;
function deskSave() {
  if (!DESK) return;
  clearTimeout(deskT);
  deskT = setTimeout(() => { deskT = null; DESK.writeData(deskSnapshot()); }, 400);
}
if (DESK) addEventListener('beforeunload', () => { if (deskT) { clearTimeout(deskT); DESK.writeDataSync(deskSnapshot()); } });

// ---------- التحميل: كل مفتاح مستقل، فلا يُسقط التالفُ منها الباقي ----------
function load() {
  const bad = {};
  const read = (k, parse, clean) => {
    let raw;
    try { raw = localStorage.getItem(KEY + k); } catch (e) { return null; }
    if (raw === null) return null;
    let v = null;
    try { v = clean(parse(raw)); } catch (e) {}
    if (v === null) bad[k || 'state'] = raw;
    return v;
  };
  const str = x => x, json = JSON.parse;
  const s = read('', str, cleanState);
  state.fill(0); if (s) for (let i = 0; i < TOTAL; i++) state[i] = +s[i];
  const td = read('.tfd', json, cleanRev);
  tfd.fill(0); if (td) td.forEach((d, i) => tfd[i] = d);
  const r = read('.rev', json, cleanRev);
  rev.fill(0); if (r) r.forEach((d, i) => rev[i] = d);
  cycle = read('.cycle', str, oneOf(CYCLES)) ?? 14;
  readLog = read('.read', json, cleanLog) ?? {};
  wird = read('.wird', str, oneOf(WIRDS)) ?? 5;
  lastPage = read('.last', str, v => int(v, 1, PAGES_N)) ?? 1;
  khatmaStart = read('.khatma', str, day) ?? today();
  khatmaPre = read('.kpre', str, v => int(v, 0, PAGES_N)) ?? 0;
  zoom = read('.zoom', str, oneOf(ZOOMS)) ?? 100;   // ١٠٠ = ملء الشاشة
  const day0 = v => int(v, 0, today() + 1);   // ٠ = لم يحدث بعد
  backupDay = read('.bk', str, day0) ?? 0;
  backupSnooze = read('.bkLater', str, day0) ?? 0;
  hifzLog = read('.hlog', json, cleanHLog) ?? {};
  revLog = read('.rlog', json, cleanRLog) ?? {};
  hGoal = read('.hgoal', str, oneOf(HGOALS)) ?? 5;
  hDir = read('.hdir', str, cleanDir) ?? 'b';
  dwell = read('.dwell', str, oneOf(DWELLS)) ?? 15;
  refs = read('.refs', json, cleanRefs) ?? { cats: [], items: [] };
  remind = read('.remind', json, cleanRemind) ?? [];
  mis = read('.mis', json, cleanMis) ?? {};
  hUnit = read('.hunit', str, v => v === 'a' || v === 'p' ? v : null) ?? 'a';
  hGoalP = read('.hgoalp', str, oneOf(HGOALPS)) ?? 1;
  readMode = read('.rmode', str, v => v === 'timer' || v === 'manual' ? v : null) ?? 'timer';
  const onOff = v => v === '1' ? true : v === '0' ? false : null;
  wAuto = read('.wauto', str, onOff) ?? true; wNear = read('.wnear', str, onOff) ?? true;
  lastAyah = read('.lastAyah', str, v => int(v, -1, TOTAL - 1)) ?? -1;
  if (lastAyah >= 0 && pageOf[lastAyah] !== lastPage) lastAyah = -1;   // لا يصح إلا داخل صفحة الورد
  const iv = read('.ivl', str, cleanIvl);
  ivl.fill(0); if (iv) for (let i = 0; i < TOTAL; i++) ivl[i] = +iv[i];
  const lv = read('.lvl', str, cleanLvl);
  lvl.fill(0); if (lv) for (let i = 0; i < TOTAL; i++) lvl[i] = +lv[i];
  fixLvl();
  lp = read('.lp', json, cleanLp) ?? LP0();
  const t = today();
  for (let i = 0; i < TOTAL; i++) {
    if ((state[i] & 1) && !rev[i]) rev[i] = t;
    if ((state[i] & 2) && !tfd[i]) tfd[i] = t;   // ما سُجّل قبل حفظ التاريخ يُعدّ من اليوم
  }
  // القيم التالفة تُحفظ كما هي قبل أن يكتب فوقها أول حفظ، لإمكان إنقاذها يدويًا
  if (Object.keys(bad).length) {
    try { localStorage.setItem(`${KEY}.rescue.${Date.now()}`, JSON.stringify(bad)); } catch (e) {}
    console.warn('صاحبُك القرآن: وُجدت بيانات تالفة وحُفظت نسختها الأصلية', Object.keys(bad));
  }
}
load();

let persistAsked = false, saveFailWarned = false;
function save() {
  try {
    localStorage.setItem(KEY, state.join(''));
    localStorage.setItem(KEY + '.rev', JSON.stringify([...rev]));
    localStorage.setItem(KEY + '.cycle', cycle);
    localStorage.setItem(KEY + '.read', JSON.stringify(readLog));
    localStorage.setItem(KEY + '.wird', wird);
    localStorage.setItem(KEY + '.last', lastPage);
    localStorage.setItem(KEY + '.khatma', khatmaStart);
    localStorage.setItem(KEY + '.kpre', khatmaPre);
    localStorage.setItem(KEY + '.zoom', zoom);
    localStorage.setItem(KEY + '.bk', backupDay);
    localStorage.setItem(KEY + '.bkLater', backupSnooze);
    localStorage.setItem(KEY + '.hlog', JSON.stringify(hifzLog));
    localStorage.setItem(KEY + '.rlog', JSON.stringify(revLog));
    localStorage.setItem(KEY + '.hgoal', hGoal);
    localStorage.setItem(KEY + '.hdir', hDir);
    localStorage.setItem(KEY + '.dwell', dwell);
    localStorage.setItem(KEY + '.refs', JSON.stringify(refs));
    localStorage.setItem(KEY + '.remind', JSON.stringify(remind));
    localStorage.setItem(KEY + '.mis', JSON.stringify(mis));
    localStorage.setItem(KEY + '.hunit', hUnit);
    localStorage.setItem(KEY + '.hgoalp', hGoalP);
    localStorage.setItem(KEY + '.rmode', readMode);
    localStorage.setItem(KEY + '.wauto', wAuto ? '1' : '0'); localStorage.setItem(KEY + '.wnear', wNear ? '1' : '0');
    localStorage.setItem(KEY + '.lastAyah', lastAyah);
    localStorage.setItem(KEY + '.ivl', ivl.join(''));
    localStorage.setItem(KEY + '.tfd', JSON.stringify([...tfd]));
    localStorage.setItem(KEY + '.lvl', lvl.join(''));
    localStorage.setItem(KEY + '.lp', JSON.stringify(lp));
    deskSave();
  } catch (e) {
    if (saveFailWarned) return;
    saveFailWarned = true;
    alert('تعذّر حفظ بياناتك في هذا المتصفح (قد تكون مساحة التخزين ممتلئة أو محظورة). احفظ نسخة احتياطية الآن من أسفل صفحة الخريطة.');
  }
  // اطلب من المتصفح ألّا يمسح بيانات التطبيق تلقائيًا عند امتلاء الجهاز
  if (!persistAsked && navigator.storage?.persist) {
    persistAsked = true;
    navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {});
  }
}
const hasData = () => state.some(x => x) || lvl.some(x => x) || Object.keys(readLog).length > 0 || Object.keys(revLog).length > 0 || refs.items.length > 0;

const isDue = i => (state[i] & 1) && !unproved(i) && today() - rev[i] >= cyc(i);
const hasCustomIvl = () => { for (let i = 0; i < TOTAL; i++) if ((state[i] & 1) && ivl[i]) return true; return false; };
const ivlName = k => !k ? `حسب الإعداد العام (${cycleName(cycle)})` : cycleName(RCYC[k]);
const cycleName = d => ({ 3: 'كل ٣ أيام', 7: 'كل أسبوع', 14: 'كل أسبوعين', 30: 'كل شهر', 60: 'كل شهرين', 90: 'كل ٣ أشهر' }[d] || `كل ${ayyamN(d)}`);

function count(from, to) {
  let h = 0, f = 0, b = 0, d = 0, u = 0, oldest = Infinity, latest = 0;
  for (let i = from; i <= to; i++) {
    const s = state[i];
    if (s & 1) { h++; if (isDue(i)) d++; oldest = Math.min(oldest, rev[i]); latest = Math.max(latest, rev[i]); }
    if (s & 2) f++;
    if (s === 3) b++;
    if (lvl[i] === 1) u++;
  }
  return { h, f, b, d, u, n: to - from + 1, oldest, latest };
}

// ---------- سجل القراءة ----------
const readOn = d => readLog[d] || [];
const readCount = d => readOn(d).length;
function markRead(p, d = today()) {
  const arr = readLog[d] || (readLog[d] = []);
  if (!arr.includes(p)) { arr.push(p); return true; }
  return false;
}
function khatmaPages() {
  const s = new Set();
  for (let p = 1; p <= khatmaPre; p++) s.add(p);
  for (const d in readLog) if (+d >= khatmaStart) readLog[d].forEach(p => s.add(p));
  return s;
}
// ---------- مقاييس الورد الثلاثة ----------
const hifzCount = d => (hifzLog[d] || []).length;
const revCount = d => revLog[d] || 0;
function revQuota() {   // ما يلزم مراجعته يوميًا ليُراجَع كل محفوظ مرة في موعده (العام أو الخاص به)
  let q = 0;
  for (let i = 0; i < TOTAL; i++) if ((state[i] & 1) && !unproved(i)) q += 1 / cyc(i);
  return q ? Math.ceil(q - 1e-9) : 0;
}
// نصيب كل آية من صفحتها (بطول نصها)، لحساب الحفظ بالصفحات
const share = new Float32Array(TOTAL);
pageB.forEach(([f, t]) => {
  let L = 0; for (let i = f; i <= t; i++) L += AYAT[i].length;
  for (let i = f; i <= t; i++) share[i] = AYAT[i].length / L;
});
const pagesOf = ids => (ids || []).reduce((s, i) => s + share[i], 0);
// «نصف صفحة»، «صفحة ونصف»، «١٫٣ صفحة» …
function pagesTxt(x) {
  const r = Math.round(x * 10) / 10;
  if (r === 0) return 'لا شيء';
  if (r === 0.5) return 'نصف صفحة';
  if (r === 1.5) return 'صفحة ونصف';
  if (Number.isInteger(r)) return safahat(r);
  return `${ar(r)} صفحة`;
}
const hByPage = () => hUnit === 'p';
const HIFZ_TOL = 0.1;   // بالصفحات: يكتمل الورد إن بقي منه أقل من عُشر صفحة (حدود الآيات لا تطابق المقدار تمامًا)
const hBase = () => hByPage() ? hGoalP / 2 : hGoal;
// في فترة التثبيت يُوزَّع ما نسيتَه على ما بقي من أيامها إن زاد على وردك، بما لا يتجاوز صفحتين في اليوم
const AGAIN_MAX = 2;
function lvAgainGoal() {
  const t = today(); if (!lpOn(t)) return null;
  const left = []; for (const i of hifzOrder()) if (lvl[i] === 2) left.push(i);
  if (!left.length) return null;
  const did = hifzLog[t] || [], w0 = pagesOf(did), p = Math.min(AGAIN_MAX, (w0 + pagesOf(left)) / (lp.e - t + 1));
  if (hByPage()) return Math.max(hBase(), Math.ceil(p * 2 - 1e-6) / 2);
  // بالآيات: ما يبلغ هذا القدر من الصفحات، فالآية الطويلة ليست كالقصيرة
  let n = 0; for (let w = w0; n < left.length && w < p - 1e-6; n++) w += share[left[n]];
  return Math.max(hBase(), did.length + n);
}
const METRICS = {
  read: { n: readCount, goal: () => wird, unit: safahat, name: 'القراءة' },
  hifz: { n: d => hByPage() ? pagesOf(hifzLog[d]) : hifzCount(d), goal: () => lvAgainGoal() ?? hBase(), base: hBase,
          unit: v => hByPage() ? pagesTxt(v) : ayat(v), name: 'الحفظ', tol: () => hByPage() ? HIFZ_TOL : 0 },
  rev:  { n: revCount, goal: revQuota, unit: ayat, name: 'المراجعة' },
};
const baseOf = m => m.base ? m.base() : m.goal();
const met = (m, n, goal = m.goal()) => goal > 0 && n >= goal - (m.tol ? m.tol() : 0) - 1e-9;
function streakOf(m, goal = baseOf(m)) {
  if (!goal) return 0;
  let d = today(), n = 0;
  if (!met(m, m.n(d), goal)) d--;           // اليوم لم يكتمل بعد؛ السلسلة ما زالت قائمة من أمس
  while (met(m, m.n(d), goal)) { n++; d--; }
  return n;
}
// المداومة: أيام متتالية فيها شيء من الورد ولو قليلًا («أحبّ الأعمال إلى الله أدومها وإن قلّ»)،
// ويُتجاوز عن يوم واحد فائت في كل سبعة أيام. اليوم لا يقطعها ما دام لم ينته
const KEEP_GRACE = 7;
function keepOf(m, freeToday = false) {
  const t = today(), has = d => m.n(d) > 0 || (freeToday && d === t);
  let d = has(t) ? t : t - 1, n = 0, graced = Infinity;
  for (let k = 0; k < 5000; k++, d--) {
    if (has(d)) { n++; continue; }
    if (m === METRICS.hifz && pausedOn(d)) continue;   // الحفظ الجديد متوقف في فترة التثبيت
    if (graced - d >= KEEP_GRACE) { graced = d; continue; }
    break;
  }
  return n;
}

// أيقونات الأوراد الثلاثة، بلون كل ورد في التطبيق كله (القراءة أخضر، الحفظ أزرق، المراجعة ذهبي)
const WICON = {
  read: '<path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z"/><path d="M12 6.5v13"/>',
  hifz: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.1 4.1 0 0 1 12 7.4a4.1 4.1 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z"/>',
  rev: '<path d="M19.5 12a7.5 7.5 0 0 1-13.2 4.9"/><path d="M4.5 12a7.5 7.5 0 0 1 13.2-4.9"/><path d="M18 3.5v3.8h-3.8"/><path d="M6 20.5v-3.8h3.8"/>',
};
const wIcon = k => `<svg class="wi wi-${k}" viewBox="0 0 24 24" aria-hidden="true">${WICON[k]}</svg>`;
document.querySelectorAll('[data-wi]').forEach(e => { e.outerHTML = wIcon(e.dataset.wi); });
// أيقونات التطبيق: خطّية بسُمك واحد، تأخذ لون ما حولها
const ICONS = {
  home: '<path d="M4 11l8-7 8 7v7.5a1.5 1.5 0 0 1-1.5 1.5H14.5v-6h-5v6H5.5A1.5 1.5 0 0 1 4 18.5z"/>',
  book: WICON.read,
  calendar: '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M9 14.8l2.2 2.2 3.8-4"/>',
  level: '<path d="M5.5 19.500v-5M12 19.500V9.500M18.500 19.500v-15"/>',
  map: '<path d="M9 5L4 7v12l5-2 6 2 5-2V5l-5 2zM9 5v12M15 7v12"/>',
  bookmark: '<path d="M7 4h10v16l-5-4-5 4z"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.7h4"/>',
  speaker: '<path d="M4 9.5v5h3.5l4.5 4v-13l-4.5 4zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  update: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
  data: '<ellipse cx="12" cy="6.5" rx="7" ry="2.7"/><path d="M5 6.5v11c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7v-11M5 12c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.3M12 7.7v.1"/>',
  back: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  list: '<path d="M4 6.5h11M4 12h11M4 17.5h11M19.5 6.5h.1M19.5 12h.1M19.5 17.5h.1"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>',
  bulb: '<path d="M9.5 17.5h5M10.5 20.5h3M8.8 14.3a5.7 5.7 0 1 1 6.4 0c-.6.4-.9 1-.9 1.7v1.5H9.700V16c0-.7-.3-1.300-.9-1.7z"/>',
  skip: '<path d="M17.500 6.500L10 12l7.500 5.500zM6.500 6.500v11"/>',
  play: '<path d="M16 5.500L6.500 12 16 18.500z"/>',
  veil: '<path d="M4 4l16 16M9.900 6.200A9.300 9.300 0 0 1 12 6c5 0 8 4.500 8.800 6-.4.8-1.400 2.300-2.900 3.600M6.700 7.900C4.800 9.200 3.700 11 3.200 12c.8 1.500 3.800 6 8.800 6 1.400 0 2.700-.4 3.800-.9M10 10a2.800 2.800 0 0 0 4 4"/>',
  wave: '<path d="M4 10v4M8 7v10M12 4.500v15M16 8v8M20 10.500v3"/>',
  range: '<path d="M4.500 8V5h15v3M4.500 16v3h15v-3M8 12h8"/>',
  turn: '<path d="M14 7l5 5-5 5M19 12H9.500A4.500 4.500 0 0 1 5 7.500V6"/>',
  twin: '<rect x="4" y="5" width="10" height="12" rx="2"/><path d="M17 8h1.500A1.500 1.500 0 0 1 20 9.500V17a2 2 0 0 1-2 2h-6.500"/>',
};
const icon = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;
document.querySelectorAll('[data-ic]').forEach(e => { e.outerHTML = icon(e.dataset.ic); });

// ---------- موضع الحفظ ومقدار اليوم ----------
// ترتيب الحفظ: السور تنازليًا أو تصاعديًا، والآيات داخل السورة تصاعديًا دائمًا
function* hifzOrder() {
  for (let k = 0; k < 114; k++) {
    const s = hDir === 'b' ? 114 - k : k + 1;
    for (let i = start[s], e = i + SURAS[s - 1][1]; i < e; i++) yield i;
  }
}
const hifzPaused = () => lpOn() && !lp.n;
function* hifzQueue() {    // ما نسيتَه يُعاد حفظه قبل أي حفظ جديد؛ وما لم يُثبَّت ليس جديدًا
  for (const i of hifzOrder()) if (lvl[i] === 2) yield i;
  if (!hifzPaused()) for (const i of hifzOrder()) if (!(state[i] & 1) && !lvl[i]) yield i;
}
function nextHifz(n) {     // أول n آيات لم تُحفظ بعد بترتيب الحفظ
  const out = [];
  if (n <= 0) return out;
  for (const i of hifzQueue()) { out.push(i); if (out.length >= n) break; }
  return out;
}
// بالصفحات: آيات متتالية يقارب مجموع أنصبتها ما بقي (تقف عند أقرب حدّ آية إلى المقدار)
function nextHifzPages(rem) {
  const out = [];
  if (rem <= HIFZ_TOL) return out;
  let sum = 0;
  for (const i of hifzQueue()) {
    if (out.length && Math.abs(sum + share[i] - rem) >= Math.abs(sum - rem)) break;
    out.push(i); sum += share[i];
  }
  return out;
}
// ورد الحفظ الباقي اليوم بحسب الوحدة المختارة
const hifzPortion = () => {
  const m = METRICS.hifz, left = m.goal() - m.n(today());
  return hByPage() ? nextHifzPages(left) : nextHifz(left);
};
// ما بقي من القرآن لم يُحفظ، بوحدة الحفظ المختارة
function hifzLeft() {
  let a = 0, p = 0;
  for (let i = 0; i < TOTAL; i++) if (!(state[i] & 1) && lvl[i] !== 1) { a++; p += share[i]; }
  return hByPage() ? p : a;
}
// يصف مجموعة آيات بنطاقات متصلة: «الملك ٢٨–٣٠ · القلم ١–٢»
function describeAyat(ids) {
  const parts = [];
  let a = null, b = null;
  const flush = () => {
    if (a === null) return;
    const s = SURAS[suraOf[a] - 1][0];
    parts.push(a === b ? `${s} ${ar(ayahOf(a))}` : `${s} ${ar(ayahOf(a))}–${ar(ayahOf(b))}`);
  };
  ids.forEach(i => {
    if (a !== null && i === b + 1 && suraOf[i] === suraOf[a]) b = i;
    else { flush(); a = b = i; }
  });
  flush();
  return parts.length > 3 ? parts.slice(0, 3).join(' · ') + ' …' : parts.join(' · ');
}
// الصفحات التي فيها أقدم الآيات المستحقة للمراجعة، بقدر ما بقي من مقدار اليوم
function reviewPortion() {
  const left = revQuota() - revCount(today());
  if (left <= 0) return [];
  const due = [];
  for (let i = 0; i < TOTAL; i++) if (isDue(i)) due.push(i);
  const weak = i => +(lvl[i] === 3 || lvl[i] === 4);
  due.sort((x, y) => weak(y) - weak(x) || rev[x] - rev[y] || x - y);   // الضعيف أولًا
  const pages = new Set();
  let n = 0;
  for (const i of due) {
    if (pages.has(pageOf[i])) continue;
    pages.add(pageOf[i]);
    const [f, t] = pageB[pageOf[i] - 1];
    for (let j = f; j <= t; j++) if (isDue(j)) n++;
    if (n >= left) break;
  }
  return [...pages].sort((x, y) => x - y);
}
function describePages(ps) {
  const parts = [];
  for (let k = 0; k < ps.length; k++) {
    let e = k;
    while (e + 1 < ps.length && ps[e + 1] === ps[e] + 1) e++;
    parts.push(k === e ? ar(ps[k]) : `${ar(ps[k])}–${ar(ps[e])}`);
    k = e;
  }
  const s = parts.length > 4 ? parts.slice(0, 4).join('، ') + ' …' : parts.join('، ');
  return `${ps.length === 1 ? 'صفحة' : 'الصفحات'} ${s}`;
}
const pageAyat = ps => ps.flatMap(p => { const [f, t] = pageB[p - 1], r = []; for (let i = f; i <= t; i++) r.push(i); return r; });
function duration(d) {
  if (d <= 60) return ayyamN(d);
  if (d <= 730) return plural(Math.round(d / 30), 'شهر واحد', 'شهران', 'أشهر', 'شهرًا');
  return `${ar(+(d / 365).toFixed(1))} سنة`;
}

// ======================================================================
//  الرئيسية
// ======================================================================
// نسبة الحفظ بالأجزاء: كل جزء ١/٣٠ من القرآن، وداخل الجزء بطول نص الآية،
// فلا تُضخِّم الآياتُ القصيرة الكثيرة (كجزء عمّ) النسبةَ كما لو حُسبت بعدد الآيات
const qW = new Float64Array(TOTAL);
juzB.forEach(([f, t]) => {
  let L = 0; for (let i = f; i <= t; i++) L += AYAT[i].length;
  for (let i = f; i <= t; i++) qW[i] = AYAT[i].length / L / 30;
});
const SEGS = [
  { key: 'ok',   label: 'مُراجَع', c: 'var(--th)' },
  { key: 'due',  label: 'يحتاج إلى مراجعة', c: 'var(--tr)' },
  { key: 'claim', label: 'لم يُثبَّت بعد', c: 'var(--hatch)' },
  { key: 'none', label: 'لم يُحفظ بعد', c: 'var(--c-none)' },
];
const pctW = x => ar(+(x * 100).toFixed(x > 0 && x < 0.01 ? 2 : 1)) + '٪';
const juzTxt = x => {
  const r = Math.round(x * 30 * 10) / 10;
  return r >= 1 && Number.isInteger(r) ? plural(r, 'جزء واحد', 'جزءان', 'أجزاء', 'جزءًا') : `${ar(r)} جزء`;
};
let segW = {};
function dashboard() {
  const v = { ok: 0, due: 0, claim: 0, none: 0 };
  let h = 0;
  for (let i = 0; i < TOTAL; i++) { if (state[i] & 1) h += qW[i]; if (lvl[i] === 1) v.claim += qW[i]; else if (state[i] & 1) v[isDue(i) ? 'due' : 'ok'] += qW[i]; }
  v.none = Math.max(0, 1 - v.ok - v.due - v.claim);
  segW = v;
  const all = count(0, TOTAL - 1);
  $('memPct').textContent = pctW(h);
  $('memTxt').textContent = all.h ? `نحو ${juzTxt(h)} من ٣٠` : all.u ? '' : 'لم تبدأ بعد';
  $('memTxt').title = $('memPct').title = all.h ? `${ayat(all.h)}، وتُحسب النسبة بالأجزاء لا بعدد الآيات` : '';
  $('plegend').innerHTML = all.h || all.u ? SEGS.slice(0, 3).filter(s => v[s.key] > 1e-6).map(s => `<span><i class="sw" style="background:${s.c}"></i>${s.label}</span>`).join('') : '';
  // الأجزاء الثلاثون: كل جزء يمتلئ من أسفله بالمُراجَع ثم بما يحتاج إلى مراجعة
  $('juzStrip').innerHTML = juzB.map(([f, t], k) => {
    let ok = 0, due = 0, un = 0;
    for (let i = f; i <= t; i++) if (lvl[i] === 1) un += qW[i] * 30; else if (state[i] & 1) { if (isDue(i)) due += qW[i] * 30; else ok += qW[i] * 30; }
    const pc = x => ar(Math.round(x * 100)) + '٪', tip = [ok + due > 1e-6 ? `حفظتَ ${pc(ok + due)} منه` + (due > 1e-6 ? `، ويحتاج ${pc(due)} إلى مراجعة` : ' وراجعتَه') : '', un > 1e-6 ? `${pc(un)} لم يُثبَّت بعد` : ''].filter(Boolean).join('، ') || 'لم تحفظ منه شيئًا بعد';
    return `<button data-j="${k}" title="الجزء ${ar(k + 1)}: ${tip}" style="--a:${(ok * 100).toFixed(1)}%;--b:${((ok + due) * 100).toFixed(1)}%;--c:${((ok + due + un) * 100).toFixed(1)}%"><i></i>${ar(k + 1)}</button>`;
  }).join('');

  planCard();
  heroRow();
  wirdLogCard();
  zadCard();
}

// ---------- زادُك اليوم: آية أو حديث أو أثر في فضل القرآن والمداومة ----------
// الآيات تُؤخذ نصوصها من المصحف نفسه. k: الورد الذي يناسبه (r القراءة، h الحفظ، v المراجعة، g عام) لاختيار نص التنبيه
const ZAD = [
  { q: [17, 9], k: 'r' },
  { t: 'خيرُكم مَن تعلَّمَ القرآنَ وعلَّمَه', src: 'رواه البخاري', k: 'h' },
  { t: 'اقرؤوا القرآنَ؛ فإنه يأتي يومَ القيامةِ شفيعًا لأصحابه', src: 'رواه مسلم', k: 'r' },
  { t: 'أحبُّ الأعمالِ إلى اللهِ أدومُها وإن قلَّ', src: 'متفق عليه', k: 'g' },
  { q: [54, 17], k: 'h' },
  { t: 'الماهرُ بالقرآنِ مع السَّفَرةِ الكرامِ البَرَرة، والذي يقرأُ القرآنَ ويتتعتعُ فيه وهو عليه شاقٌّ له أجران', src: 'رواه مسلم', k: 'v' },
  { t: 'مَن قرأ حرفًا من كتابِ اللهِ فله به حسنة، والحسنةُ بعشرِ أمثالها، لا أقول «الم» حرف، ولكن ألفٌ حرف، ولامٌ حرف، وميمٌ حرف', src: 'رواه الترمذي', k: 'r' },
  { q: [38, 29], k: 'r' },
  { t: 'تعاهَدوا هذا القرآنَ، فوالذي نفسُ محمدٍ بيده لَهو أشدُّ تفلُّتًا من الإبلِ في عُقُلِها', src: 'رواه مسلم', k: 'v' },
  { t: 'إنما مَثَلُ صاحبِ القرآنِ كمَثَلِ صاحبِ الإبلِ المعقَّلة، إن عاهدَ عليها أمسكها، وإن أطلقها ذهبت', src: 'متفق عليه', k: 'v' },
  { q: [35, 29], k: 'r' },
  { t: 'يُقال لصاحبِ القرآن: اقرأْ وارتقِ ورتِّلْ كما كنتَ ترتِّلُ في الدنيا، فإنَّ منزلتَك عند آخرِ آيةٍ تقرؤها', src: 'رواه أبو داود والترمذي', k: 'h' },
  { t: 'إنَّ اللهَ يرفعُ بهذا الكتابِ أقوامًا، ويضعُ به آخرين', src: 'رواه مسلم', k: 'g' },
  { q: [13, 28], k: 'g' },
  { t: 'مَثَلُ المؤمنِ الذي يقرأُ القرآنَ كمَثَلِ الأُتْرُجَّة: ريحُها طيِّبٌ وطعمُها طيِّب', src: 'متفق عليه', k: 'r' },
  { t: 'ما اجتمع قومٌ في بيتٍ من بيوتِ اللهِ يتلون كتابَ اللهِ ويتدارسونه بينهم، إلا نزلتْ عليهم السكينة، وغشيتْهم الرحمة، وحفَّتْهم الملائكة، وذكرهم اللهُ فيمن عنده', src: 'رواه مسلم', k: 'r' },
  { q: [73, 4], k: 'r' },
  { t: 'مَن نام عن حزبِه أو عن شيءٍ منه، فقرأه فيما بين صلاةِ الفجرِ وصلاةِ الظهر، كُتب له كأنما قرأه من الليل', src: 'رواه مسلم', k: 'r' },
  { t: 'خذوا من الأعمالِ ما تُطيقون، فإنَّ اللهَ لا يملُّ حتى تملُّوا', src: 'متفق عليه', k: 'g' },
  { q: [29, 49], k: 'h' },
  { t: 'لا حسدَ إلا في اثنتين: رجلٌ آتاه اللهُ القرآنَ فهو يقومُ به آناءَ الليلِ وآناءَ النهار، ورجلٌ آتاه اللهُ مالًا فهو ينفقُه آناءَ الليلِ وآناءَ النهار', src: 'رواه مسلم', k: 'h' },
  { t: 'إنَّ للهِ أهلين من الناس. قالوا: يا رسولَ الله، مَن هم؟ قال: هم أهلُ القرآن، أهلُ اللهِ وخاصَّتُه', src: 'رواه ابن ماجه وأحمد', k: 'h' },
  { q: [10, 57], k: 'g' },
  { t: 'لو طهُرتْ قلوبُنا ما شبِعتْ من كلامِ ربِّنا', src: 'من كلام عثمان بن عفان رضي الله عنه', k: 'r' },
];
const zadTxt = z => z.q ? `﴿${AYAT[start[z.q[0]] + z.q[1] - 1]}﴾` : `«${z.t}»`;
const zadSrc = z => z.q ? `${SURAS[z.q[0] - 1][0]}: ${ar(z.q[1])}` : z.src;
const zadKind = z => z.q ? 'آية' : z.src.startsWith('من كلام') ? 'أثر' : 'حديث';
let zadOff = 0;   // تقليب البطاقة بالسهمين (لا يُحفظ: يعود كل يوم إلى نص اليوم)
const zadCur = () => ZAD[(((today() + zadOff) % ZAD.length) + ZAD.length) % ZAD.length];
function zadCard() {
  const z = zadCur();
  $('zadTxt').textContent = zadTxt(z);
  $('zadTxt').classList.toggle('isq', !!z.q);
  $('zadSrc').textContent = z.q ? `سورة ${zadSrc(z)}` : zadSrc(z);
}
$('zadPrev').onclick = () => { zadOff--; zadCard(); };
$('zadNext').onclick = () => { zadOff++; zadCard(); };
$('zadCopy').onclick = () => { const z = zadCur(); copyText(`${zadTxt(z)}\n${zadSrc(z)}`); $('zadCopy').innerHTML = icon('check'); setTimeout(() => { $('zadCopy').innerHTML = icon('copy'); }, 1200); };
// نص التنبيه: ما يناسب الورد، ويتغير كل يوم
function zadFor(kind) {
  const k = { read: 'r', hifz: 'h', rev: 'v' }[kind];
  const xs = ZAD.filter(z => z.k === k || z.k === 'g');
  const z = xs[today() % xs.length];
  return { quote: zadTxt(z), qsrc: zadSrc(z) };
}

// ---------- أورادك في الأيام الأخيرة: هل قرأتَ وحفظتَ وراجعتَ في كل يوم من الأيام السبعة، ومتى آخر مرة ----------
const LOG_DAYS = 7;
let dayFmt = null;
try { dayFmt = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', timeZone: 'UTC' }); } catch (e) {}
const dayName = d => dayFmt ? dayFmt.format(new Date(d * 864e5)) : '';
// آخر يوم فيه شيء من هذا الورد
function lastDayOf(m) {
  const log = m === METRICS.read ? readLog : m === METRICS.hifz ? hifzLog : revLog;
  let best = -1;
  for (const k in log) if (+k > best && m.n(+k) > 0) best = +k;
  return best;
}
function wirdLogCard() {
  const t = today(), all = count(0, TOTAL - 1);
  const rows = [
    [wIcon('read') + ' القراءة', METRICS.read, 'var(--accent)', 'قرأتَ'],
    [wIcon('hifz') + ' الحفظ', METRICS.hifz, 'var(--hifz)', 'حفظتَ'],
    [wIcon('rev') + ' المراجعة', METRICS.rev, 'var(--both)', 'راجعتَ'],
  ];
  const days = Array.from({ length: LOG_DAYS }, (_, k) => t - LOG_DAYS + 1 + k);
  let html = '<thead><tr><th></th>' + days.map(d => `<th${d === t ? ' class="tday"' : ''}>${d === t ? 'اليوم' : dayName(d)}</th>`).join('') +
    '<th class="tlast" title="أيام متتالية فيها شيء من الورد ولو قليلًا، ويُتجاوز عن يوم واحد في الأسبوع">المداومة</th></tr></thead><tbody>';
  rows.forEach(([name, m, c, verb]) => {
    const goal = m.goal();
    html += `<tr><th>${name}</th>` + days.map(d => {
      const n = m.n(d), goal = d === t ? m.goal() : baseOf(m);
      const free = m === METRICS.rev && d === t && all.h > 0 && !revToday.length && n === 0;   // لا مراجعة مستحقة اليوم
      const st = met(m, n, goal) || free ? 'done' : n > 0 ? 'part' : 'none';
      const tip = `${d === t ? 'اليوم' : dayName(d)}: ${n > 0 ? `${verb} ${m.unit(n)}${goal ? ` من ${m.unit(goal)}` : ''}` : free ? 'لا مراجعة مستحقة' : 'لا شيء'}`;
      return `<td><i class="dd ${st}" style="--dc:${c};--f:${goal ? Math.round(Math.min(1, n / goal) * 100) : 0}%" title="${tip}">${st === 'done' ? icon('check') : ''}</i></td>`;
    }).join('');
    const ld = lastDayOf(m), gap = t - ld;
    // أيام المداومة، فإن انقطعت فمتى كانت آخر مرة
    const keep = keepOf(m, m === METRICS.rev && all.h > 0 && !revToday.length);
    const lt = ld < 0 ? '<span class="muted">لم تبدأ بعد</span>' : keep ? `<b class="okc">${ayyamN(keep)}</b>` : `<span class="latec">آخره ${ayyam(gap)}</span>`;
    html += `<td class="tlast">${lt}</td></tr>`;
  });
  $('wlog').innerHTML = html + '</tbody>';
  $('wlogKey').innerHTML = `<span><i class="dd done" style="--dc:var(--muted)"></i>أتممتَه</span><span><i class="dd part" style="--dc:var(--muted)"></i>بعضه</span><span><i class="dd none"></i>لا شيء</span>`;
}

// ---------- رأس الرئيسية: التاريخ الهجري وما أتممت اليوم، ثم أول ما ستقرؤه من وردك ----------
let hijriFmt = null;
try { hijriFmt = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) {}
function heroRow() {
  $('heroDate').textContent = hijriFmt ? hijriFmt.format(new Date()) : new Date().toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
  const t = today(), all = count(0, TOTAL - 1), lv = !$('planLvl').hidden;
  // أوراد اليوم بترتيبها: في فترة التثبيت يتقدّم التسميع، ويغيب الحفظ الجديد إن توقّف
  const ws = [['planRead', readCount(t) >= wird]];
  if (lv) ws.push(['planLvl', !lvToday.length]);
  if (!$('planHifz').hidden) ws.push(['planHifz', !hifzToday.length]);
  if (!$('planRev').hidden) ws.push(['planRev', !all.h || !revToday.length]);
  const left = ws.filter(w => !w[1]).length;
  $('heroSum').textContent = !left ? `أتممتَ أورادك${ws.length === 3 ? ' الثلاثة' : ''} اليوم ✓ تقبّل الله منك`
    : ['بقي لك اليوم وِرد واحد', 'أمامك اليوم وِردان', 'أمامك اليوم ثلاثة أوراد', 'أمامك اليوم أربعة أوراد'][left - 1];
  // الخطوة التالية: زرّ أول ورد لم يتم هو وحده المملوء
  const nx = ws.find(w => !w[1]);
  ['planRead', 'planLvl', 'planHifz', 'planRev'].forEach(id => $(id).classList.toggle('next', !!nx && nx[0] === id));
  heroAyah();
}
// أول ما ستقرؤه: كلمات المصحف نفسها من موضع الورد، في سطرين بخط صفحتها
let hAyKey = '';
async function heroAyah() {
  const p = lastPage, from = lastAyah >= 0 ? lastAyah : -1, first = from < 0 ? pageB[p - 1][0] : from;
  $('hPos').textContent = `${posName(first)}، صفحة ${ar(p)}`;
  const key = `${p}|${from}|${useQcf()}`;
  if (key === hAyKey) return;
  hAyKey = key;
  const box = $('hAyah'), words = [];
  if (useQcf()) {
    let on = from < 0;
    for (const r of M1441[p]) {
      if (!Array.isArray(r[0])) { if (words.length) break; continue; }   // لا نعبر إلى سورة أخرى
      for (const [i, w] of r) { if (i === from) on = true; if (on) w.split(' ').forEach(g => words.push([i, g])); }
      if (words.length > 40) break;
    }
  }
  const ok = words.length && await loadQcf(p);
  if (key !== hAyKey) return;
  box.classList.toggle('plain', !ok);
  box.style.fontFamily = ok ? `qcf${p}` : '';
  const ws = ok ? words : AYAT[first].split(' ').map(g => [first, g]);
  box.innerHTML = ws.map(([i, g]) => `<span data-i="${i}">${g}</span>`).join(ok ? '' : ' ') + '<span class="hel" hidden>…</span>';
  fitHeroAyah();
}
// نُبقي سطرين: نقف عند نهاية آية إن قاربت آخرهما، وإلا فبعلامة حذف
function fitHeroAyah() {
  const box = $('hAyah'), ws = [...box.querySelectorAll('span:not(.hel)')], el = box.querySelector('.hel');
  if (!ws.length || !box.clientWidth) return;
  ws.forEach(x => { x.hidden = false; }); el.hidden = true;
  const lh = parseFloat(getComputedStyle(box).lineHeight), top = ws[0].offsetTop;
  let n = ws.findIndex(x => x.offsetTop - top > lh * 1.5);
  if (n < 0) { ws.slice(1).every(x => x.dataset.i === ws[0].dataset.i) || (n = ws.length); if (n < 0) return; }
  let e = n;
  while (e > 0 && ws[e] && ws[e - 1].dataset.i === ws[e].dataset.i) e--;
  const whole = e >= n * .55;
  if (!whole) e = Math.max(1, n - 1);
  ws.forEach((x, k) => { x.hidden = k >= e; }); el.hidden = whole;
}
new ResizeObserver(() => fitHeroAyah()).observe($('hAyah'));
$('hAyah').onclick = () => openReader(lastPage);
$('juzStrip').onclick = e => { const b = e.target.closest('[data-j]'); if (b) openGroup('juz', +b.dataset.j); };

// ---------- خطة اليوم: القراءة والحفظ والمراجعة ----------
let hifzToday = [], revToday = [];
const numTxt = n => ar(Number.isInteger(n) ? n : Math.round(n * 10) / 10);
const revRule = h => hasCustomIvl() ? `مراجعة ${ayat(h)} كلٌّ في موعده` : `مراجعة ${ayat(h)} ${cycleName(cycle)}`;
// موضع ورد القراءة: «صفحة ٤٣٥»، أو «سورة فاطر (ص ٤٣٤)» إن انتهى الورد السابق عند نهاية سورة
const wirdPosTxt = () => lastAyah >= 0 ? `${posName(lastAyah)} (ص ${ar(lastPage)})` : `صفحة ${ar(lastPage)}`;
// «سورة فاطر» إن بدأ الورد بأول سورة، وإلا «فاطر ١٢»
const posName = i => ayahOf(i) === 1 ? `سورة ${SURAS[suraOf[i] - 1][0]}` : `${SURAS[suraOf[i] - 1][0]} ${ar(ayahOf(i))}`;
// «نهاية سورة سبإ» أو «الآية ١١ من سورة فاطر» (الآية التي قبل موضع الورد)
const stopName = i => ayahOf(i) === 1 ? `نهاية سورة ${SURAS[suraOf[i] - 2][0]}` : `الآية ${ar(ayahOf(i - 1))} من سورة ${SURAS[suraOf[i - 1] - 1][0]}`;
function planRow(id, m, goal, detail, done) {
  const el = $(id), n = m.n(today());
  el.querySelector('.pv').innerHTML = goal ? `<b>${numTxt(n)}</b> / ${m.unit(goal)}` : '';
  el.querySelector('.prog span').style.width = (goal ? Math.min(1, n / goal) * 100 : 0) + '%';
  el.querySelector('.pd').innerHTML = detail;
  el.classList.toggle('done', !!done);
}
function planCard() {
  const t = today(), all = count(0, TOTAL - 1);

  // القراءة
  const rn = readCount(t);
  planRow('planRead', METRICS.read, wird, rn >= wird ? '<span class="done-msg">أتممتَ ورد القراءة ✓</span>' : `بقي ${safahat(wird - rn)}`);
  $('hContinue').textContent = rn >= wird ? 'زِد من القراءة' : 'تابع القراءة';

  // الحفظ الجديد
  lvCard();
  const left = TOTAL - all.h, hg = METRICS.hifz.goal(), again = nextHifz(1).some(i => lvl[i] === 2);
  hifzToday = hifzPortion();
  let hd;
  if (!left) hd = '<span class="done-msg">🎉 أتممتَ حفظ القرآن الكريم، تقبّل الله منك</span>';
  else if (!hifzToday.length) {
    const nx = nextHifz(1)[0];
    hd = METRICS.hifz.n(t) || nx !== undefined ? `<span class="done-msg">أتممتَ ورد الحفظ ✓</span>${nx === undefined ? '' : ` · غدًا من ${describeAyat([nx])}`}` : '';
  } else hd = `<span class="tgt">${describeAyat(hifzToday)}</span>`;
  if (left && !hifzPaused() && hifzLeft()) hd += `${hifzToday.length ? '' : '<br>'}بهذا المقدار تُتمّ حفظ القرآن خلال ${duration(Math.ceil(hifzLeft() / hBase()))} تقريبًا`;
  $('hHifzName').textContent = again ? 'إعادة الحفظ' : 'الحفظ الجديد';
  planRow('planHifz', METRICS.hifz, hg, hd, !hifzToday.length);
  $('planHifz').hidden = hifzPaused() && !hifzToday.length && !METRICS.hifz.n(t);   // الحفظ الجديد متوقف في فترة التثبيت

  // المراجعة
  const q = revQuota(), vn = revCount(t);
  revToday = reviewPortion();
  let vd;
  if (!all.h) vd = 'سجّل محفوظك من الخريطة ليظهر هنا ورد المراجعة اليومي.';
  else if (!revToday.length) vd = vn && vn >= q ? '<span class="done-msg">أتممتَ ورد المراجعة ✓</span>' : '<span class="done-msg">لا مراجعة مستحقة اليوم ✓</span>';
  else {
    const wk = revToday.filter(p => pageAyat([p]).some(i => isDue(i) && (lvl[i] === 3 || lvl[i] === 4))).length;
    vd = `<span class="tgt">${describePages(revToday)}</span>` + (wk ? ` <span class="wkn"><i class="sw v3"></i>منها ${safahat(wk)} من الضعيف</span><br>` : '');
  }
  if (all.h) vd += `${revToday.length ? '' : '<br>'}${revRule(all.h)}`;
  if (misN()) vd += `<br><button class="lnk misl" data-mis>🔴 ${plural(misN(), 'آية واحدة', 'آيتان', 'آيات', 'آية')} من مواضع أخطائك تنتظر الإتقان</button>`;
  planRow('planRev', METRICS.rev, q, vd, !revToday.length);
  $('planRev').hidden = !!(all.h || all.u) && !q && !vn;   // محفوظك كله في فترة التثبيت
}
$('hHifzOpen').onclick = () => hifzToday.length && openReader(pageOf[hifzToday[0]], 'hifz');
$('hHifzDone').onclick = () => {
  if (!hifzToday.length) return;
  applyAct(hifzToday.filter(i => !(state[i] & 1)), 1); save(); refreshAll();
};
$('hRevOpen').onclick = () => revToday.length && openReader(revToday[0], 'rev');
document.addEventListener('click', e => { if (e.target.closest('[data-mis]')) { rcSel = -2; showScreen('refs'); } });
$('hRevDone').onclick = () => {
  if (!revToday.length) return;
  applyReview(pageAyat(revToday)); save(); refreshAll();
};

// ---------- المراجعة ----------
function reviewCard() {
  const all = count(0, TOTAL - 1);
  $('review').hidden = !all.d;   // لا تظهر البطاقة إلا إن كان هناك ما يحتاج إلى مراجعة
  if (!all.h) {
    $('rvSummary').textContent = 'بمجرد أن تسجّل محفوظك ستظهر هنا المواضع التي تحتاج إلى مراجعة.';
    $('rvList').innerHTML = '';
    return;
  }
  const t = today(), groups = GROUPS.suras, due = [];   // ثابتة على السور، لا تتبع عرض الخريطة
  groups.forEach((g, k) => {
    let d = 0, oldest = Infinity;
    for (let i = g.from; i <= g.to; i++) if (isDue(i)) { d++; oldest = Math.min(oldest, rev[i]); }
    if (d) due.push({ k, d, oldest });
  });
  due.sort((a, b) => a.oldest - b.oldest || a.k - b.k);
  $('rvSummary').innerHTML = all.d
    ? `<b class="red">${ayat(all.d)}</b> من محفوظك (${pct(all.d, all.h)})، وآخر مراجعة ${ayyam(t - all.latest)}`
    : `محفوظك كله مُراجَع ✓ · آخر مراجعة: ${ayyam(t - all.latest)}`;
  const MAX = 8;
  if (due.length) {
    $('rvList').innerHTML = due.slice(0, MAX).map(x => {
      const g = groups[x.k], name = g.title.replace('سورة ', '');
      return `<button class="chip" data-g="${x.k}"><b>${name}</b><span>${ayat(x.d)}</span><span>${ayyam(t - x.oldest)}</span></button>`;
    }).join('') + (due.length > MAX ? `<span class="more">و${plural(due.length - MAX, 'سورة واحدة', 'سورتان', 'سور', 'سورة')} أخرى</span>` : '');
  } else {
    let next = Infinity;
    for (let i = 0; i < TOTAL; i++) if (state[i] & 1) next = Math.min(next, rev[i] + cyc(i));
    const dd = next - t;
    $('rvList').innerHTML = `<span class="more">أقرب مراجعة ${dd <= 1 ? 'غدًا' : `بعد ${ayyamN(dd)}`} بإذن الله</span>`;
  }
}
$('rvList').addEventListener('click', e => {
  const c = e.target.closest('.chip'); if (c) openGroup('suras', +c.dataset.g, true);
});
// اللوحة تعتمد على عرض الخريطة، فنضبطه أولًا
function openGroup(v, k, selectDue = false) { openSheet(k, selectDue, v); }
$('cycle').value = cycle;
$('cycle').addEventListener('change', e => { cycle = +e.target.value; save(); refreshAll(); });

// ======================================================================
//  المصحف
// ======================================================================
let page = lastPage, readTimer = null, readLeft = 0;
// وضع المصحف: 'read' قراءة الورد، 'hifz' و'rev' جلسة حفظ أو مراجعة لا تُحسب في القراءة ولا تحرّك موضعها
let readerMode = 'read';
const BASMALA = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ';

$('rSura').innerHTML = '<option value="">انتقل إلى سورة…</option>' + SURAS.map((s, k) => `<option value="${k + 1}">${ar(k + 1)}. ${s[0]}</option>`).join('');
$('rJuz').innerHTML = '<option value="">الجزء…</option>' + JUZ.map((_, k) => `<option value="${k + 1}">الجزء ${ar(k + 1)}</option>`).join('');
$('rSura').onchange = e => { if (e.target.value) openReader(pageOf[start[+e.target.value]]); e.target.value = ''; };
$('rJuz').onchange = e => { if (e.target.value) openReader(pageOf[juzB[+e.target.value - 1][0]]); e.target.value = ''; };
$('rPage').onchange = e => openReader(Math.min(PAGES_N, Math.max(1, +e.target.value || 1)));
// حجم المصحف من الإعدادات: ١٠٠٪ تملأ الصفحةُ ارتفاعَ النافذة تمامًا وتتبع تغيّر مقاسها
const applyZoom = () => {
  document.documentElement.style.setProperty('--qfs', 26 * zoom / 100 + 'px');
  if (book) { sizeBook(); window.dispatchEvent(new Event('resize')); }
};
document.documentElement.style.setProperty('--qfs', 26 * zoom / 100 + 'px');   // الكتاب لم يُنشأ بعد

// ---------- رسم مصحف المدينة (طبعة 1441) سطرًا بسطر بخطوط مجمع الملك فهد (QPC V2) ----------
// لكل صفحة خط خاص يُحمَّل من مجلد التطبيق عند فتحها؛ وإن تعذّر التحميل يُعرض النص العادي
const HAS_M = typeof M1441 !== 'undefined';
// شكل المصحف من الإعدادات: m1441 (صفحات مطابقة للمطبوع) أو plain (نص متصل بخط أميري)
let mStyle = 'm1441';
try { mStyle = localStorage.getItem(KEY + '.mstyle') === 'plain' ? 'plain' : 'm1441'; } catch (e) {}
const useQcf = () => HAS_M && mStyle === 'm1441';
const QCF_URL = p => `fonts/qcf/p${p}.woff2`;   // مضمّنة في التطبيق (tools/fetch_fonts.py)
const qcfLoads = {};
function loadQcf(p) {
  if (!(p >= 1 && p <= PAGES_N)) return Promise.resolve(false);
  return qcfLoads[p] ||= new FontFace(`qcf${p}`, `url(${QCF_URL(p)})`, { display: 'block' }).load()
    .then(f => { document.fonts.add(f); return true; })
    .catch(() => { delete qcfLoads[p]; return false; });   // يُعاد المحاولة لاحقًا
}
// البسملة برسمها في الفاتحة (الصفحة الأولى) دون رقم الآية
const BASM_GLYPHS = HAS_M ? M1441[1].find(r => Array.isArray(r[0]) && r[0][0] === 0)[0][1].split(' ').slice(0, -1) : [];

function ayahCls(i, hifzSet) {
  return isDue(i) ? ' due' : (readerMode === 'hifz' && hifzSet.has(i)) || (readerMode === 'lvl' && lvl[i] && lvPart(pageOf[i])) ? ' h1' : '';
}
// الورد يبدأ من وسط الصفحة: علامة ذهبية عند أول كلمة منه، ويبقى لون ما قبلها كما هو
const wirdAt = i => readerMode === 'read' && lastAyah === i;
const WST = ' title="موضع وردك: ابدأ من هنا"';
function mushafHtml(p, hifzSet) {
  const cnt = {};
  return M1441[p].map(r => {
    if (r[0] === 'h') return `<div class="ml mh"><span>سورة ${SURAS[r[1] - 1][0]}</span></div>`;
    if (r[0] === 'b') return `<div class="ml mb" style="font-family:qcf1">${BASM_GLYPHS.map(g => `<span>${g}</span>`).join('')}</div>`;
    return '<div class="ml">' + r.map(([i, w]) => {
      const c = ayahCls(i, hifzSet);
      // data-k رقم الرسم داخل الآية (ومنه موضع الكلمة في البحث والتسميع)؛ الآية الأولى قد تبدأ في الصفحة السابقة
      return w.split(' ').map(g => { cnt[i] ??= pageOf[i] < p ? wordOff(p, i) : 0; const k = cnt[i]++; const st = k === 0 && wirdAt(i); return `<span class="w${c}${wordCls(i, k)}${st ? ' wst' : ''}"${st ? WST : ''} data-i="${i}" data-k="${k}">${g}</span>`; }).join('');
    }).join('') + '</div>';
  }).join('');
}
function plainHtml(f, t, hifzSet) {   // احتياطي: نص عادي إن لم يتوفر خط الصفحة
  let html = '';
  for (let i = f; i <= t; i++) {
    const s = suraOf[i], a = ayahOf(i);
    if (a === 1) {
      html += `<div class="sura-h">سورة ${SURAS[s - 1][0]}</div>`;
      if (s !== 1 && s !== 9) html += `<span class="basm">${BASMALA}</span>`;
    }
    html += `<span class="ay${ayahCls(i, hifzSet)}${sHit && sHit.i === i ? ' found' : ''}${ayCls(i)}${wirdAt(i) ? ' wst' : ''}"${wirdAt(i) ? WST : ''} data-i="${i}">${AYAT[i]}</span> <span class="anum">۝${ar(a)}</span> `;
  }
  return html;
}
// حجم الخط يتبع عرض الصفحة؛ ويُصغَّر إن تجاوز سطرٌ العرض
const QCF_RATIO = 16.4;   // مقيس: أعرض سطر في الصفحات ≈ ١٦٫٣ ضعف حجم الخط
function fitMushaf() {
  const el = $('mtext');
  if (!el.classList.contains('qcf')) return;
  const W = el.clientWidth;
  let fs = W / QCF_RATIO;
  el.style.fontSize = fs + 'px';
  const widest = Math.max(...[...el.querySelectorAll('.ml:not(.mh)')].map(l =>
    [...l.children].reduce((s, c) => s + c.getBoundingClientRect().width, 0)));
  if (widest > W) el.style.fontSize = fs * W / widest * 0.98 + 'px';
}
new ResizeObserver(() => fitMushaf()).observe($('mtext'));

let drawSeq = 0;
async function drawText(p) {
  const seq = ++drawSeq, el = $('mtext'), [f, t] = pageB[p - 1], hifzSet = new Set(hifzToday);
  let ok = false;
  if (useQcf()) {
    if (!qcfLoads[p]) el.classList.add('loading');
    ok = (await Promise.all([loadQcf(p), loadQcf(1)])).every(Boolean);
    if (seq !== drawSeq) return;        // انتقل المستخدم إلى صفحة أخرى أثناء التحميل
  }
  el.classList.remove('loading');
  el.classList.toggle('qcf', ok);
  el.classList.toggle('opening', ok && p <= 2);
  el.style.fontFamily = ok ? `qcf${p}` : '';
  el.style.fontSize = '';
  el.innerHTML = ok ? mushafHtml(p, hifzSet) : plainHtml(f, t, hifzSet);
  fitMushaf();
  [p + 1, p - 1].forEach(loadQcf);      // تحميل مسبق للصفحتين المجاورتين
}
// تظليل الآية كلها عند المرور على أي كلمة منها
$('mtext').addEventListener('pointerover', e => {
  const w = e.target.closest('.w');
  $('mtext').querySelectorAll('.w.hov').forEach(x => x.classList.remove('hov'));
  if (w) $('mtext').querySelectorAll(`.w[data-i="${w.dataset.i}"]`).forEach(x => x.classList.add('hov'));
});
$('mtext').addEventListener('pointerleave', () => $('mtext').querySelectorAll('.w.hov').forEach(x => x.classList.remove('hov')));

// ---------- علامات الآيات: شريط متصل ----------
// علامة الآية (البحث، والاستماع، والمستحقة للمراجعة، والمحفوظة، ومرور الفأرة) تُرسم شريطًا واحدًا خلف كلماتها المتجاورة في السطر،
// لا مربعًا لكل كلمة. ومتابعة التسميع والقراءة تبقى كلمة كلمة. وفي التسميع المخفي لا يُرسم شريط على ما لم يظهر بعد
const BANDS = ['say', 'found', 'play', 'hov', 'due', 'h1'];
// ما قلتَه في موضع التوقف، تحت الكلمة نفسها: كلمتك بالأحمر واسم سورتها إن كانت من آية تشبهها
function bubLine(ml) {
  const w = ml.querySelector(':scope > .w.hold'), old = ml.querySelector(':scope > .tsbub'), html = w ? tsBub() : '';
  if (!html) { if (old) old.remove(); return; }
  const lr = ml.getBoundingClientRect(), r = w.getBoundingClientRect(); if (!lr.width) return;
  const el = old || document.createElement('div'), x = ((r.left + r.right) / 2 - lr.left) / lr.width;
  if (el._h !== html) { el.innerHTML = html; el._h = html; }
  const all = ml.parentElement.querySelectorAll('.ml');
  el.className = 'tsbub' + (all[all.length - 1] === ml ? ' up' : '');   // في آخر سطر تظهر فوقه، وفيما عداه على ما لم تصل إليه بعد
  if (!old) ml.append(el);
  const W = ml.offsetWidth, b = el.offsetWidth, c = x * W, left = Math.max(0, Math.min(W - b, c - b / 2));   // لا تخرج عن حافة الصفحة
  el.style.left = left + 'px'; el.style.setProperty('--a', Math.max(14, Math.min(b - 14, c - left)) + 'px');
}
function bandLine(ml) {
  if (ml.classList.contains('mh') || ml.classList.contains('mb')) return;
  const old = new Map([...ml.querySelectorAll(':scope > .band')].map(b => [b.dataset.key, b]));
  const hide = $('reader').classList.contains('tsm-hide'), runs = [];
  let run = null;
  for (const w of ml.children) {
    if (!w.classList.contains('w')) continue;
    const c = hide && w.classList.contains('tp') && !w.classList.contains('rv') ? '' : BANDS.find(k => w.classList.contains(k)) || (+w.dataset.i === tfAyah ? 'tf' : '');   // tf: الآية المفتوح تفسيرها
    if (c && run && run.c === c) run.b = w; else { run = c ? { c, a: w, b: w } : null; if (run) runs.push(run); }
  }
  // مؤشر القراءة: فقاعة واحدة في السطر تنزلق من كلمة إلى التي تليها
  const cw = ml.querySelector(':scope > .w.cur:not(.bad):not(.hold)');
  if (cw) runs.push({ c: 'cur', a: cw, b: cw, key: 'cur' });
  bubLine(ml);
  if (!runs.length && !old.size) return;
  const lr = ml.getBoundingClientRect(); if (!lr.width) return;   // بالنسبة إلى عرض السطر: لا يتأثر بتصغير الصفحة أو قلبها
  runs.forEach(r => {
    const ra = r.a.getBoundingClientRect(), rb = r.b.getBoundingClientRect(), key = r.key || `${r.c}|${r.a.dataset.i}.${r.a.dataset.k}`;
    let el = old.get(key);
    if (el) old.delete(key); else { el = document.createElement('i'); el.className = 'band ' + r.c; el.dataset.key = key; ml.prepend(el); }
    const L = Math.min(ra.left, rb.left), R = Math.max(ra.right, rb.right);
    const pad = r.c === 'cur' ? .2 : .12;   // ويزيد قليلًا على طرفي الكلمات
    el.style.left = `calc(${(L - lr.left) / lr.width * 100}% - ${pad}em)`; el.style.width = `calc(${(R - L) / lr.width * 100}% + ${2 * pad}em)`;
  });
  old.forEach(b => b.remove());
}
const bandQ = new Set(); let bandDue = false;   // تُجمع الأسطر ثم تُرسم مرة واحدة بعد التغيير
function bandSoon(ml) {
  if (ml && ml.classList && ml.classList.contains('ml')) bandQ.add(ml);
  if (bandDue) return;
  bandDue = true;
  queueMicrotask(() => { bandDue = false; const q = [...bandQ]; bandQ.clear(); q.forEach(m => m.isConnected && bandLine(m)); });
}
const bandAll = () => document.querySelectorAll('#book .ml, #mtext .ml').forEach(bandSoon);
const bandObs = new MutationObserver(ms => {
  for (const m of ms) {
    if (m.target.closest('.rfx')) continue;   // صورة عابرة لصفحة
    if (m.type === 'attributes') { if (m.target.classList.contains('w')) bandSoon(m.target.parentElement); continue; }
    m.addedNodes.forEach(n => { if (n.nodeType !== 1 || n.classList.contains('band') || n.classList.contains('tsbub')) return; if (n.classList.contains('ml')) bandSoon(n); else n.querySelectorAll('.ml').forEach(bandSoon); });
  }
});
['book', 'mtext'].forEach(id => bandObs.observe($(id), { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }));
new ResizeObserver(bandAll).observe($('book')); new ResizeObserver(bandAll).observe($('mtext'));
document.fonts.addEventListener('loadingdone', bandAll);

// ---------- المصحف كتابًا يُقلَّب (StPageFlip) ----------
// المكتبة مصمّمة للكتب من اليسار إلى اليمين، فنعكس الترتيب: الفهرس ٠ = صفحة ٦٠٤ … الفهرس ٦٠٣ = صفحة ١
// وفي العرض المزدوج تقع الصفحة الفردية يمينًا والزوجية يسارًا كالمصحف المطبوع
const FLIP = HAS_M && typeof St !== 'undefined' && !!St.PageFlip;
const idxOf = p => PAGES_N - p, pageAt = i => PAGES_N - i;
// تُستخدم المكتبة في العرض المزدوج فقط (الشاشات العريضة)؛ فالتقليب للخلف لا يعمل فيها في وضع الصفحة الواحدة.
// وعلى الشاشات الضيقة صفحة واحدة بحركة تقليب بسيطة وسحب بالإصبع في الاتجاهين
let book = null, bookEls = [], bookOn = false;
const wantBook = () => FLIP && useQcf() && wideEnough();   // الكتاب المزدوج لطبعة المدينة على الشاشات العريضة
const wideEnough = () => $('reader').clientWidth - ($('reader').classList.contains('tf-open') ? 408 : 0) >= 680;
// بعد تغيّر المساحة المتاحة (لوحة التفسير): بدّل الوضع إن لزم، وإلا أعِد حساب مقاس الكتاب
function relayoutReader() {
  if (screen === 'reader' && FLIP && wantBook() !== bookOn) renderPage();
  else { if (bookOn) sizeBook(); window.dispatchEvent(new Event('resize')); }
}
// فتح لوحة التفسير أو إغلاقها: تتغير المساحة فورًا، ثم تنتقل الصفحة بحركة ناعمة من مكانها القديم إلى الجديد
// (نقيس موضعها قبل التغيير وبعده، ونبدأ الحركة من الفرق بينهما)
function slideReader(change) {
  const el = bookOn ? $('book') : $('mpage'), wasBook = bookOn;
  const a = screen === 'reader' ? el.getBoundingClientRect() : null;
  change();
  if (!a || !a.width || bookOn !== wasBook || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const b = el.getBoundingClientRect();
  if (!b.width || (Math.abs(a.left - b.left) < 1 && Math.abs(a.width - b.width) < 1)) return;
  el.style.transition = 'none';
  el.style.transformOrigin = '0 0';
  el.style.transform = `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width})`;
  void el.offsetWidth;
  el.style.transition = 'transform .34s cubic-bezier(.2,.8,.3,1)';
  el.style.transform = '';
  $('reader').classList.add('sliding');   // لا قصّ أثناء الحركة
  clearTimeout(el._slideT);
  el._slideT = setTimeout(() => { el.style.transition = el.style.transformOrigin = ''; $('reader').classList.remove('sliding'); }, 380);
}
const filled = new Map();   // رقم الصفحة ← نسخة الرسم التي رُسمت بها
let paintVer = 0;           // يزيد عند تغيّر الحالة فيُعاد رسم الصفحات

function visiblePages() {
  if (!bookOn) return [page];
  let i = book.getCurrentPageIndex();
  if (book.getOrientation() === 'landscape') {
    i -= i % 2;
    return [pageAt(i + 1), pageAt(i)].filter(p => p >= 1 && p <= PAGES_N);   // اليمنى أولًا
  }
  return [pageAt(i)];
}
function pageShell(p) {
  const [f] = pageB[p - 1];
  return `<div class="fpi"><div class="mph"><span>سورة ${SURAS[suraOf[f] - 1][0]}</span><span>الجزء ${ar(juzOf[f])}</span></div>` +
    `<div class="mtext qcf${p <= 2 ? ' opening' : ''} loading" style="font-family:qcf${p}"></div><div class="fpn">${ar(p)}</div></div>`;
}
function fillPage(p) {
  if (p < 1 || p > PAGES_N || filled.get(p) === paintVer) return;
  filled.set(p, paintVer);
  const el = bookEls[idxOf(p)], hifzSet = new Set(hifzToday);
  el.innerHTML = pageShell(p);
  const mt = el.querySelector('.mtext'), ver = paintVer;
  Promise.all([loadQcf(p), loadQcf(1), rfHold(p)]).then(([a, b]) => {
    if (filled.get(p) !== ver || el.querySelector('.mtext') !== mt) return;
    mt.classList.remove('loading');
    if (a && b) mt.innerHTML = mushafHtml(p, hifzSet);
    else {   // احتياطي: نص عادي إن تعذّر تحميل خط الصفحة
      mt.classList.remove('qcf', 'opening'); mt.classList.add('plain'); mt.style.fontFamily = '';
      mt.innerHTML = plainHtml(pageB[p - 1][0], pageB[p - 1][1], hifzSet);
    }
  });
}
// ---------- فرّ الورق عند الانتقال إلى موضع بعيد ----------
// المكتبة تقلّب ورقة واحدة إلى الصفحة المجاورة. أما الانتقال (بحث، سورة، ورد، تسميع…) فيُفتح فيه الموضع فورًا تحت الغطاء،
// ثم تُفرّ فوقه أوراق من الصفحات التي بينهما على لوحة رسم واحدة: إلى الأمام من اليسار إلى اليمين، وإلى الخلف بالعكس.
// كل شيء بعد openReader يجد الصفحة الجديدة في مكانها، فالحركة للعين فقط ولا تؤخر شيئًا
let rf = null, rfOn = true;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
// الورقة في الهواء تعلو شريط المصحف بلا قصّ، ومكان شريط التمرير محفوظ فلا تتزحزح الصفحة
function overBook(cls, on) {
  const de = document.documentElement, cl = $('reader').classList;
  if (on && !cl.contains('turning') && !cl.contains('riffling')) de.style.scrollbarGutter = innerWidth > de.clientWidth ? 'stable' : '';
  cl.toggle(cls, on);
  if (!cl.contains('turning') && !cl.contains('riffling')) de.style.scrollbarGutter = '';
}
function rfStop() {
  if (!rf) return;
  const q = rf; rf = null;
  cancelAnimationFrame(q.raf); clearTimeout(q.guard); q.el.remove(); overBook('riffling', false);
  rfGo(q); if (bookOn) fillNear();
}
// أول استعمال لخط الصفحة بطيء (نحو ربع ثانية للصفحة، رسمًا رسمًا)، فيُجهَّز على دفعات صغيرة قبل أن تُعرض:
// الصفحات المجاورة وقت الفراغ، وصفحة الانتقال أثناء الحركة
const warm = new Map(), warmG = document.createElement('canvas').getContext('2d');
function warmStep(p, ms) {   // صحيح إن تمّت
  let w = warm.get(p);
  if (w === true) return true;
  if (!document.fonts.check(`16px qcf${p}`)) { loadQcf(p).then(ok => ok || warm.set(p, true)); return false; }
  if (!w) warm.set(p, w = { k: 0, g: [...new Set(M1441[p].flatMap(r => Array.isArray(r[0]) ? r.flatMap(x => x[1].split(' ')) : []))] });
  const t = performance.now();
  warmG.font = `${parseFloat($('book').style.getPropertyValue('--pfs')) || 26}px qcf${p}`;
  while (w.k < w.g.length) { warmG.measureText(w.g[w.k++]); if (performance.now() - t > ms) return w.k >= w.g.length && !!warm.set(p, true); }
  warm.set(p, true); return true;
}
let warmT = null;
function warmNear() {   // الصفحتان قبل الظاهرتين والصفحتان بعدهما
  cancelIdleCallback(warmT);
  const vis = visiblePages(), q = [Math.max(...vis) + 1, Math.max(...vis) + 2, Math.min(...vis) - 1, Math.min(...vis) - 2].filter(p => p >= 1 && p <= PAGES_N && warm.get(p) !== true);
  const go = dl => {
    if (rf || !bookOn || screen !== 'reader') return;
    while (q.length && dl.timeRemaining() > 3) { if (!document.fonts.check(`16px qcf${q[0]}`)) { loadQcf(q[0]).then(() => { warmT = requestIdleCallback(go); }); return; } if (warmStep(q[0], Math.min(8, dl.timeRemaining() - 2))) q.shift(); }
    if (q.length) warmT = requestIdleCallback(go);
  };
  warmT = requestIdleCallback(go);
}
// صورة الصفحتين الظاهرتين قبل الانتقال: تبقى فوق الكتاب حتى تغطيها الأوراق
function rfSnap() {
  rfStop();
  if (!rfOn || calm.matches || document.hidden || !$('book').offsetWidth) return null;
  const el = document.createElement('div'), vis = visiblePages();
  if (vis.length < 2) return null;
  el.className = 'rfx';
  vis.forEach(p => {
    const c = bookEls[idxOf(p)].cloneNode(true);
    c.className = 'fp ' + (p % 2 ? 'pr' : 'pl'); c.removeAttribute('style');
    c.querySelectorAll('[data-i]').forEach(w => w.removeAttribute('data-i'));
    el.append(c);
  });
  return { el, a: vis[0] };
}
// الغطاء على مقاس الصفحتين تمامًا، ويتبعهما إن تغيّر المقاس قبل بدء الحركة (كفتح لوحة التسميع)
function rfBox() {
  if (!rf) return;
  const B = book.getBoundsRect();
  if (rf.g && rf.t0 == null && Math.abs(rf.W - B.pageWidth) > 1) {
    rf.cv.remove(); rf.g = null; rf.face.clear(); rf.ready = false;   // لم تبدأ بعد: تُرسم بالمقاس الجديد
  }
  if (!rf.g) { rf.W = B.pageWidth; rf.H = B.height; }   // وأثناء الحركة تتمدد اللوحة مع الكتاب
  Object.assign(rf.el.style, { left: B.left + 'px', top: B.top + 'px', width: B.width + 'px', height: B.height + 'px' });
}
// عدد الأوراق بحسب البعد: ورقة للصفحتين المجاورتين، وحتى عشر للانتقال البعيد
const rfCount = d => d <= 3 ? d : Math.min(10, Math.round(3 + Math.log2(d / 3) * 1.1));
// أوراق المصحف بين الموضعين: وجه كل ورقة الأيسر صفحة زوجية، ووجهها الأيمن التي بعدها
function rfLeaves(q, n) {
  const first = q.fwd ? q.a + 1 : q.a - 1, last = q.fwd ? q.b - 1 : q.b + 1, gap = n > 1 ? Math.min(150, 620 / (n - 1)) : 0;
  q.n = n; q.gap = gap; q.leaf = n === 1 ? 640 : 520;
  q.leaves = Array.from({ length: n }, (_, k) => {
    const u = n > 1 ? k / (n - 1) : 0, l = first + 2 * Math.round((last - first) / 2 * u);
    return { l, r: l + 1, t: gap * (n - 1) * (u + .09 * Math.sin(2 * Math.PI * u)) };   // يبدأ متمهلًا ويسرع في الوسط ثم يهدأ
  });
}
function riffle(snap, b) {
  const a = snap.a, fwd = b > a;
  const q = rf = { el: snap.el, a, b, fwd, dpr: devicePixelRatio || 1, face: new Map(), ready: false, slow: 0 };
  rfLeaves(q, rfCount(Math.abs(b - a) / 2));
  const th = document.documentElement.dataset.theme; q.dark = th ? th === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  $('book').append(q.el); rfBox(); overBook('riffling', true);
  q.guard = setTimeout(() => { if (rf === q) rfStop(); }, 5000);   // لا يبقى الغطاء مهما حدث
  setTimeout(() => { if (rf === q && !q.g) rfStop(); }, 500);   // نافذة لا تُرسم (مصغّرة أو مشغولة): بلا حركة
  q.raf = requestAnimationFrame(rfFrame);
}
function rfStart(q) {
  const cv = q.cv = document.createElement('canvas'), dpr = q.dpr, at = performance.now();
  // اللوحة على حدود البكسل تمامًا، وكسر موضع الكتاب يُنقل إلى داخل الرسم، فلا تهتز الكلمات حين تبدأ الورقة أو تستقر
  const r = q.el.getBoundingClientRect(), fr = v => v * dpr - Math.floor(v * dpr + .01);
  q.fx = fr(r.left); q.fy = fr(r.top); q.w = q.W * dpr; q.fw = Math.floor(q.fx + q.w); q.fh = Math.ceil(q.fy + q.H * dpr); q.mx = Math.round(24 * dpr); q.my = Math.round(q.fh * .12);
  [['pr', q.a], ['pl', q.a + 1]].forEach(([c, p]) => q.face.set(p, rfPaint(q, q.el.querySelector('.' + c), p)));
  q.cost = performance.now() - at; if (q.cost > 80 && q.n > 4) rfLeaves(q, 4);   // جهاز مشغول: أوراق أقل بدل حركة أطول
  cv.width = 2 * (q.fw + q.mx); cv.height = q.fh + 2 * q.my;
  const X = v => v / (2 * q.w) * 100 + '%', Y = v => v / (q.H * dpr) * 100 + '%';
  cv.style.cssText = `left:${X(-q.mx - q.fx)};top:${Y(-q.my - q.fy)};width:${X(cv.width)};height:${Y(cv.height)}`;
  q.g = cv.getContext('2d'); q.el.append(cv);
}
// وجه صفحة في الطريق: نصها الصحيح بخط خفيف جاهز، فلا ننتظر خط كل صفحة وهي تمر في لمحة
function rfSketch(q, p) {
  const c = document.createElement('div');
  c.className = `fp rft ${p % 2 ? 'pr' : 'pl'}`; c.innerHTML = pageShell(p);
  const mt = c.querySelector('.mtext'), cnt = {}; mt.classList.remove('loading'); mt.style.fontFamily = '';
  mt.innerHTML = M1441[p].map(r => {
    if (r[0] === 'h') return `<div class="ml mh"><span>سورة ${SURAS[r[1] - 1][0]}</span></div>`;
    const txt = r[0] === 'b' ? BASMALA : r.map(([i, w]) => {
      const W = AYAT[i].split(' '), k = cnt[i] ??= pageOf[i] < p ? wordOff(p, i) : 0, m = w.split(' ').length; cnt[i] += m;
      return W.slice(k, k + m).join(' ') + (k + m > W.length ? ` ۝${ar(ayahOf(i))}` : '');
    }).join(' ');
    return `<div class="ml" data-t="${txt}"></div>`;
  }).join('');
  q.el.append(c); const cv = rfPaint(q, c, p); c.remove(); return cv;
}
// صفحة مرسومة كما هي على الشاشة: الورق والإطار والكلمات بخطها وألوانها وأشرطتها. وفي التسميع المخفي تُرسم بلا كلمات
function rfPaint(q, root, p) {
  const R = root.getBoundingClientRect(), dpr = q.dpr, k = q.w / (R.width || 1), cv = document.createElement('canvas'), bare = p !== q.a && p !== q.a + 1 && $('reader').classList.contains('tsm-hide');
  cv.width = q.fw; cv.height = q.fh;
  const g = cv.getContext('2d'), css = new Map(), none = 'rgba(0, 0, 0, 0)', rng = document.createRange();
  g.translate(p % 2 ? q.fx + q.w - q.fw : q.fx, q.fy); g.scale(k, k); g.translate(-R.left, -R.top); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const z = dpr / k;   // إن كان الكتاب في حركة تصغير
  const styleOf = el => {
    const key = `${el.parentElement ? el.parentElement.className : ''}|${el.tagName}.${el.className}`;
    let s = css.get(key);
    if (!s) {
      const c = getComputedStyle(el), px = v => (parseFloat(c[v]) || 0) * z;
      css.set(key, s = { bg: c.backgroundColor, color: c.color, font: `${c.fontWeight} ${px('fontSize')}px ${c.fontFamily}`, dir: c.direction, fs: px('fontSize'), rad: px('borderTopLeftRadius'),
        bt: px('borderTopWidth'), bb: px('borderBottomWidth'), bl: px('borderLeftWidth'), bc: c.borderBottomColor, ow: c.outlineStyle === 'none' ? 0 : px('outlineWidth'), oo: px('outlineOffset'), oc: c.outlineColor });
    }
    return s;
  };
  const line = (x, y, w, h, lw, c, r = 0) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.roundRect(x + lw / 2, y + lw / 2, w - lw, h - lw, r); g.stroke(); };
  const walk = el => {
    if (el.classList.contains('tsbub')) return;
    const s = styleOf(el), r = el.getBoundingClientRect();
    if (s.bg !== none) { g.fillStyle = s.bg; g.beginPath(); g.roundRect(r.left, r.top, r.width, r.height, Math.min(s.rad, r.height / 2)); g.fill(); }
    if (el === root) {   // ظل الورق عند الكعب
      const right = p % 2, x = right ? r.left : r.right, c = getComputedStyle(root), gr = g.createLinearGradient(x, 0, x + (right ? 1 : -1) * r.width * .09, 0);
      [['--g0', 0], ['--g1', .3], ['--g2', 1]].forEach(([v, at]) => gr.addColorStop(at, c.getPropertyValue(v).trim() || '#0000'));
      g.fillStyle = gr; g.fillRect(r.left, r.top, r.width, r.height);
    }
    if (s.bt && s.bb && s.bl) line(r.left, r.top, r.width, r.height, s.bt, s.bc, s.rad);
    else if (s.bb) { g.fillStyle = s.bc; g.fillRect(r.left, r.bottom - s.bb, r.width, s.bb); }
    if (s.ow) line(r.left - s.oo - s.ow, r.top - s.oo - s.ow, r.width + 2 * (s.oo + s.ow), r.height + 2 * (s.oo + s.ow), s.ow, s.oc);
    if (bare && el.classList.contains('ml')) return;
    if (el.dataset.t) {
      g.font = `${s.fs * .86}px "Amiri Quran",Amiri,serif`; g.direction = 'rtl'; g.textAlign = 'center'; g.fillStyle = s.color;
      const w = g.measureText(el.dataset.t).width, full = r.width * (el.nextElementSibling || w > r.width * .8 ? 1 : w / r.width), f = Math.max(.6, Math.min(1.25, full / w));
      g.save(); g.translate((r.left + r.right) / 2, r.top + r.height * .66); g.scale(f, 1); g.fillText(el.dataset.t, 0, 0); g.restore(); g.textAlign = 'left';
      return;
    }
    for (const n of el.childNodes) {
      if (n.nodeType === 1) { walk(n); continue; }
      if (n.nodeType !== 3 || !n.data.trim() || s.color === none) continue;
      rng.selectNodeContents(n); const b = rng.getBoundingClientRect();
      g.font = s.font; g.direction = s.dir; g.fillStyle = s.color;
      if (s.asc == null) { const m = g.measureText(n.data); s.asc = m.fontBoundingBoxAscent; s.dsc = m.fontBoundingBoxDescent; }
      g.fillText(n.data, b.left, b.top + (b.height - s.asc - s.dsc) / 2 + s.asc);
    }
    if (el.classList.contains('wst')) { g.fillStyle = getComputedStyle(el).getPropertyValue('--both'); g.fillRect(r.right, r.top, .2 * s.fs, .58 * s.fs); }
  };
  walk(root);
  return cv;
}
// بين إطار وآخر: وجه الورقة التالية، ثم تجهيز الصفحتين المطلوبتين على دفعات حتى تُعرضا ويُرسم وجه آخر ورقة
function rfPrep(q) {
  const t = performance.now(), last = q.leaves[q.leaves.length - 1];
  for (const x of q.leaves) for (const p of [x.l, x.r]) {
    if (q.face.has(p) || p === q.b || p === q.b + 1) continue;
    q.face.set(p, rfSketch(q, p)); if (performance.now() - t > 5) return;
  }
  if (q.ready) return;
  // والجهاز المشغول إطاراته أبطأ، فيأخذ كل إطار منه دفعة أكبر حتى لا تطول الحركة
  const ms = Math.min(70, Math.max(9, q.dt * .6, q.t0 == null ? 0 : (t - q.t0 - 900) / 8));
  for (const p of [q.b, q.b + 1]) if (!warmStep(p, Math.max(2, ms - (performance.now() - t)))) return;
  if (!q.filled) { q.filled = true; rfGo(q); return; }   // تُكتب الصفحتان تحت الغطاء
  if (bookEls[idxOf(q.b)].querySelector('.loading') || bookEls[idxOf(q.b + 1)].querySelector('.loading')) return;
  const p = q.fwd ? last.r : last.l; q.face.set(p, rfPaint(q, bookEls[idxOf(p)], p)); q.ready = true;
}
const rfGo = q => { q.go = true; (q.wait || []).forEach(f => f()); q.wait = []; };
// الصفحة المطلوبة لا تُكتب قبل أن يجهز خطها، وإلا توقفت الحركة
const rfHold = p => rf && !rf.go && (p === rf.b || p === rf.b + 1) ? new Promise(r => (rf.wait ||= []).push(r)) : null;
// مقطع الورقة منحنٍ: تسبقه جهة الكعب وتتأخر حافتها، وتُرسم شرائح رأسية بمنظور من فوق الكتاب
function rfLeaf(q, x, u) {
  const { g, fw: W, fh: H } = q, dir = q.fwd ? -1 : 1, cx = q.mx + W, cy = q.my + H / 2, D = 6 * W;
  const S = q.n <= 2 ? 120 : q.n <= 5 ? 80 : 56, th = Math.PI * (u < .5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2), lag = Math.sin(Math.PI * u) ** 2;
  const X = [cx], Z = [0], A = []; let px = 0, pz = 0;
  for (let j = 0; j < S; j++) { const f = th + lag * (.35 - .85 * (j + .5) / S); A.push(f); px += Math.cos(f) * W / S; pz += Math.sin(f) * W / S; X.push(cx + dir * px * D / (D - pz)); Z.push(pz); }
  // ظلها على ما تحتها
  const ex = X[S], far = ex + Math.sign(ex - cx || 1) * (Z[S] * .16 + 10 * q.dpr), lo = Math.max(q.mx, Math.min(cx, far)), hi = Math.min(q.mx + 2 * W, Math.max(cx, far));
  if (hi - lo > 1) {
    const sh = g.createLinearGradient(cx, 0, far, 0), al = (q.dark ? .5 : .26) * Math.min(1, lag * 1.4), ed = Math.min(.96, Math.abs(ex - cx) / Math.abs(far - cx));
    sh.addColorStop(0, `rgba(40,28,8,${al * .35})`); sh.addColorStop(ed, `rgba(40,28,8,${al})`); sh.addColorStop(1, 'rgba(40,28,8,0)');
    g.fillStyle = sh; g.fillRect(lo, q.my, hi - lo, H);
  }
  const L = q.face.get(x.l), Rr = q.face.get(x.r) || L, ink = q.dark ? '0,0,0' : '74,54,20';
  for (let j = 0; j < S; j++) {
    const x0 = Math.round(X[j]), x1 = Math.round(X[j + 1]); if (x0 === x1) continue;
    const h = H * D / (D - (Z[j] + Z[j + 1]) / 2), y = cy - h / 2, s0 = Math.round(W * j / S), s1 = Math.round(W * (j + 1) / S), right = x1 > x0, l = Math.min(x0, x1), w = Math.abs(x1 - x0);
    if (right ? Rr : L) g.drawImage(right ? Rr : L, right ? s0 : W - s1, 0, s1 - s0, H, l, y, w, h);
    const sn = Math.max(0, Math.sin(A[j])), a = (q.dark ? .5 : .3) * sn ** 1.5 + (right ? 0 : .07 * sn);   // الضوء من أعلى اليسار
    if (a > .004) { g.fillStyle = `rgba(${ink},${a.toFixed(3)})`; g.fillRect(l, y, w, h); }
  }
  const he = H * D / (D - Z[S]); g.fillStyle = `rgba(${ink},${(.15 + .3 * lag).toFixed(2)})`; g.fillRect(Math.round(ex) - (ex > cx ? q.dpr : 0), cy - he / 2, q.dpr, he);
}
function rfFrame(now) {
  const q = rf; if (!q || q.end) return;
  if (q.at && now - q.at > 350 && ++q.slow > 2) { rfStop(); return; }   // جهاز لا يلحق الحركة
  q.dt = q.at ? now - q.at : 16; q.at = now; q.raf = requestAnimationFrame(rfFrame);
  if (!q.g) { rfStart(q); return; }   // الإطار الأول لرسم الصفحتين الحاليتين
  rfPrep(q);
  const { leaves, leaf, g } = q, last = leaves[leaves.length - 1];
  if (q.t0 == null) { if (leaves.length === 1 ? !q.ready : !q.face.has(leaves[0][q.fwd ? 'r' : 'l']) || !q.face.has(leaves[1][q.fwd ? 'l' : 'r'])) return; q.t0 = now; q.el.querySelector(q.fwd ? '.pl' : '.pr').remove(); }   // الصفحة التي ترتفع صارت ورقة في الرسم
  const t = Math.max(0, now - q.t0);
  if (!q.ready && t >= last.t) {   // لم تجهز بعد: تمر أوراق أخرى حتى تجهز
    const m = leaves[1 + leaves.length % Math.max(1, q.n - 2)];
    last.t = t + 1;
    if (q.n > 2 && q.face.has(m.l) && q.face.has(m.r)) { leaves.splice(leaves.length - 1, 0, { l: m.l, r: m.r, t }); last.t = t + q.gap; }
  }
  rfDraw(q, t);
  if (t < last.t + leaf) return;
  q.end = true; cancelAnimationFrame(q.raf);
  q.el.querySelectorAll('.fp').forEach(c => c.remove());   // والصفحة الحقيقية تحتها
  q.el.style.opacity = 0; clearTimeout(q.guard); q.guard = setTimeout(() => { if (rf === q) rfStop(); }, 110);
}
function rfDraw(q, t) {
  const { g, leaves } = q, flat = (p, left) => q.face.has(p) && g.drawImage(q.face.get(p), q.mx + (left ? 0 : q.fw), q.my);
  g.clearRect(0, 0, q.cv.width, q.cv.height);
  const U = leaves.map(x => Math.min(1, Math.max(0, (t - x.t) / q.leaf))), up = U.findIndex(u => u <= 0), down = U.lastIndexOf(1);
  if (up >= 0) flat(q.fwd ? leaves[up].l : leaves[up].r, q.fwd);          // أعلى ما لم يرتفع بعد
  if (down >= 0) flat(q.fwd ? leaves[down].r : leaves[down].l, !q.fwd);   // وآخر ما وقع
  for (let k = leaves.length - 1; k >= 0; k--) if (U[k] > 0 && U[k] < .5) rfLeaf(q, leaves[k], U[k]);
  for (let k = 0; k < leaves.length; k++) if (U[k] >= .5 && U[k] < 1) rfLeaf(q, leaves[k], U[k]);
}
// ---------- سمك المصحف ----------
// حافة الورق على الجانبين بقدر ما فات وما بقي من ٦٠٤ صفحة: في أوله الأيسر أسمك (ما بقي)، وفي آخره الأيمن (ما فات)
function bookEdge() {
  const b = $('book'), vis = visiblePages(), w = b.offsetWidth; if (!w || !bookOn) return;
  const room = (b.parentElement.clientWidth - w) / 2 + ($('reader').classList.contains('tf-open') ? 12 : 0) - 8;   // لا يخرج عن المساحة حوله
  const T = Math.max(12, Math.min(w * .036, room)), past = (Math.min(...vis) - 1) / PAGES_N, left = (PAGES_N - Math.max(...vis)) / PAGES_N;
  b.style.setProperty('--er', (2.5 + (T - 5) * past).toFixed(2) + 'px'); b.style.setProperty('--el', (2.5 + (T - 5) * left).toFixed(2) + 'px');
}
// حجم الخط من أبعاد الصفحة: ١٥ سطرًا بارتفاع ١٫٦٢ em، وأعرض سطر ≈ QCF_RATIO em
function fitBook() {
  const el = bookEls[idxOf(page)];
  if (!el || !el.clientWidth) return;
  const W = el.clientWidth * 0.92, H = el.clientHeight - 84;   // رأس الصفحة وتذييلها
  $('book').style.setProperty('--pfs', Math.min(W / QCF_RATIO, H / (15 * 1.62 + 0.4)) + 'px');
  bandAll();   // أشرطة الآيات تتبع حجم الخط الجديد
  rfBox();
}
function fillNear() {
  const i = idxOf(visiblePages()[0]);
  for (let k = i - 4; k <= i + 5; k++) if (k >= 0 && k < PAGES_N) fillPage(pageAt(k));
  warmNear();
}
function onFlip() {
  if (!bookOn) return;
  const vis = visiblePages();
  page = vis[0];
  noteVisit();
  vis.forEach(fillPage);
  if (!rf) fillNear();   // وأثناء فرّ الورق تُملأ المجاورة بعد انتهائه
  fitBook(); bookEdge();
  updateReaderBar();
  refreshPageActions();
  startReadTimer();
}
// عرض الكتاب بحيث تتسع الصفحة كاملةً لارتفاع النافذة (نسبة الصفحة ٥٢٠:٨٢٠)
// الارتفاع المتاح = النافذة بعد شريط المصحف فوقه (وشريط الاستماع تحته إن ظهر)؛ ثم يُضرب في حجم المصحف من الإعدادات
// أزرار القراءة داخل تذييل الصفحة، فلا يتغيّر المقاس بين صفحة وأخرى
function sizeBook() {
  const b = $('book'), bar = $('reader').querySelector('.rbar');
  const top = bar.offsetTop + bar.offsetHeight + parseFloat(getComputedStyle(b.parentElement).paddingTop);   // من التخطيط لا من موضع الكتاب، فقد يكون في حركة
  const below = document.body.classList.contains('aud-on') ? 106 : 22;   // وفيه متّسع لحركة ظهور الشاشة فلا يظهر شريط تمرير عابر
  const avail = innerHeight - top - below;
  const h = Math.max(380, avail) * zoom / 100;
  b.style.maxWidth = Math.floor(2 * h * 520 / 820) + 'px';
  $('reader').style.setProperty('--bw', b.style.maxWidth);   // شريط المصحف بعرض الكتاب
}
function initBook() {
  const host = $('book');
  host.innerHTML = Array.from({ length: PAGES_N }, (_, i) => `<div class="fp ${pageAt(i) % 2 ? 'pr' : 'pl'}"></div>`).join('');
  bookEls = [...host.children];
  setBookMode(true);
  book = new St.PageFlip(host, {
    width: 520, height: 820, size: 'stretch', minWidth: 240, maxWidth: 900, minHeight: 380,
    maxHeight: 2400, usePortrait: false, showCover: false,
    drawShadow: true, maxShadowOpacity: 0.35, flippingTime: 750, mobileScrollSupport: true,
    showPageCorners: false, disableFlipByClick: true, clickEventForward: true, startPage: idxOf(page),
  });
  book.loadFromHTML(bookEls);
  host.insertAdjacentHTML('beforeend', '<div class="bk"><i class="cov"></i><i class="er"></i><i class="el"></i></div>');   // الغلاف وحافة الورق تحت الصفحات
  host.appendChild($('rstat'));                 // أزرار القراءة في تذييل الصفحتين، فوق الورق وخارج ما تقلّبه المكتبة
  sizeBook();                                   // بعد التهيئة، فالمكتبة تضع max-width خاصًا بها
  window.dispatchEvent(new Event('resize'));    // لتعيد المكتبة حساب المقاس
  book.on('flip', onFlip);
  // أثناء تقليب الورقة أو سحبها تعلو كل شيء ولا يقصّها شيء (انظر ‎.turning في الأنماط)
  book.on('changeState', e => {
    requestAnimationFrame(bandAll);   // الصفحة القادمة كانت مخفية بلا عرض، فتُرسم أشرطتها مع أول ظهورها لا بعد انتهاء التقليب
    const on = e.data !== 'read';
    if (on) { rfStop(); $('book').style.setProperty('--ed', '400ms'); }
    overBook('turning', on);
  });
  book.on('changeOrientation', () => { filled.clear(); onFlip(); });
  new ResizeObserver(() => { fitBook(); bookEdge(); }).observe(host);
  // إن التفّ شريط المصحف إلى سطر آخر تغيّر الارتفاع المتاح للكتاب
  let barH = 0;
  new ResizeObserver(() => {
    const h = $('reader').querySelector('.rbar').offsetHeight;
    if (!bookOn || h === barH) return;
    barH = h; setTimeout(() => { sizeBook(); window.dispatchEvent(new Event('resize')); });   // خارج دورة المراقِب
  }).observe($('reader').querySelector('.rbar'));
}
function updateReaderBar() {
  const vis = visiblePages();
  $('rPage').value = page;
  // من أول سورة في الصفحتين إلى آخرها: صفحة يس تبدأ بخاتمة فاطر، فالاسم «فاطر – يس»
  const s0 = suraOf[pageB[Math.min(...vis) - 1][0]], s1 = suraOf[pageB[Math.max(...vis) - 1][1]], sn = SURAS[s0 - 1][0] + (s1 > s0 ? ` – ${SURAS[s1 - 1][0]}` : '');
  $('rSuraNow').textContent = sn; $('rSuraNow').parentElement.title = `${sn}: انتقل إلى سورة`;
  $('rJuzNow').textContent = `الجزء ${ar(juzOf[pageB[page - 1][0]])}`;
  $('pgPrev').disabled = Math.min(...vis) === 1;
  $('pgNext').disabled = Math.max(...vis) === PAGES_N;
  $('wirdChip').textContent = `وردك: ${lastAyah >= 0 ? posName(lastAyah).replace('سورة ', '') : `صفحة ${ar(lastPage)}`}`;
  $('wirdChip').title = `${vis.includes(lastPage) ? 'أنت عند موضع وردك' : 'العودة إلى موضع وردك'}: ${wirdPosTxt()}`;
  $('wirdChip').classList.toggle('here', vis.includes(lastPage));
  $('wirdChip').classList.toggle('near', readerMode === 'read' && !vis.includes(lastPage) && wirdNear(pageB[Math.min(...vis) - 1][0]) >= 0);
}

// ---------- آخر ما قرأت: آخر ثلاثة مواضع قرأتها خارج الورد (بقيت عليها ١٠ ثوانٍ فأكثر) ----------
// [{p: الصفحة، t: وقت الزيارة}] الأحدث أولًا؛ تُعرض في قسم المرجعيات
const RECENT_N = 3;   // آخر ثلاثة مواضع فقط
let recent = [];
try {
  recent = (JSON.parse(localStorage.getItem(KEY + '.recent')) || [])
    .map(x => typeof x === 'number' ? { p: x, t: 0 } : x)
    .filter(x => x && int(x.p, 1, PAGES_N) && typeof x.t === 'number').slice(0, RECENT_N);
} catch (e) {}
let recentT = null;
const nearWird = p => p >= lastPage - 2 && p <= lastPage + 1;
function noteVisit() {
  clearTimeout(recentT);
  const p = page;
  recentT = setTimeout(() => {
    if (screen !== 'reader' || page !== p || nearWird(p)) return;
    recent = [{ p, t: Date.now() }, ...recent.filter(x => Math.abs(x.p - p) > 1)].slice(0, RECENT_N);
    try { localStorage.setItem(KEY + '.recent', JSON.stringify(recent)); } catch (e) {}
    deskSave();
    if (screen === 'refs') refsScreen();
  }, 10000);   // عشر ثوانٍ على الصفحة = قراءة لا مرور
}
// «قبل ٥ دقائق»، «قبل ٣ ساعات»، «أمس» …
function agoTxt(ms) {
  if (!ms) return '';
  const m = Math.floor((Date.now() - ms) / 60000);
  if (m < 2) return 'الآن';
  if (m < 60) return `قبل ${plural(m, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة')}`;
  const h = Math.floor(m / 60);
  if (h < 24 && new Date(ms).getDate() === new Date().getDate()) return `قبل ${plural(h, 'ساعة', 'ساعتين', 'ساعات', 'ساعة')}`;
  const d = today() - Math.floor((ms - new Date(ms).getTimezoneOffset() * 6e4) / 864e5);
  return ayyam(d);
}
const pageSura = p => SURAS[suraOf[pageB[p - 1][0]] - 1][0];
$('wirdChip').onclick = () => openReader(lastPage);

// ---------- البحث في المصحف بالكلمة ----------
// يُبحث في الرسم الإملائي بلا تشكيل (AYAT_S)، فتجد «الصلاة» «ٱلصَّلَوٰةَ»، ويُعلَّم موضع الكلمة في صفحة المصحف.
// كلمات AYAT_S بعدد كلمات الرسم العثماني، وفي خط المصحف لكل آية رسومٌ بعدد كلماتها وعلامة نهايتها
const HAS_S = typeof AYAT_S !== 'undefined';
const normAr = t => t.replace(/[ً-ْٰۖ-ۭـ]/g, '').replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^ء-ي\s]/g, '').replace(/\s+/g, ' ').trim();
const SEARCH_MAX = 150;
let sHit = null;            // {i: الآية، w: أرقام رسومها المطابقة} يُعلَّم في الصفحة حتى يُمسح البحث
let ayatHay = null, glyphN = null, lastSearch = null, searchT = null;
const uWords = i => AYAT[i].split(' ').filter(x => /[ء-يٱ]/.test(x));   // دون علامات الوقف المنفصلة
function glyphCount(i) {    // عدد رسوم الآية في خط المصحف
  if (!glyphN) {
    glyphN = new Uint16Array(TOTAL);
    if (HAS_M) for (let p = 1; p <= PAGES_N; p++) for (const r of M1441[p]) if (Array.isArray(r[0])) for (const [k, w] of r) glyphN[k] += w.split(' ').length;
  }
  return glyphN[i];
}
function wordOff(p, i) {    // رسوم الآية في الصفحات قبل p (إن امتدت الآية على صفحتين)
  let n = 0;
  for (let q = pageOf[i]; q < p; q++) for (const r of M1441[q]) if (Array.isArray(r[0])) for (const [k, w] of r) if (k === i) n += w.split(' ').length;
  return n;
}
function searchQuran(q) {
  q = normAr(q);
  if (!HAS_S || q.replace(/\s/g, '').length < 2) return null;
  ayatHay ||= AYAT_S.map(t => t.replace(/ /g, ' '));
  const res = [];
  for (let i = 0; i < TOTAL; i++) {
    const h = ayatHay[i];
    let at = h.indexOf(q);
    if (at < 0) continue;
    const w = new Set(), src = AYAT_S[i];
    for (; at >= 0; at = h.indexOf(q, at + 1)) {
      const a = src.slice(0, at).split(' ').length - 1, b = src.slice(0, at + q.length).split(' ').length - 1;
      for (let k = a; k <= b; k++) w.add(k);
    }
    res.push({ i, w });
  }
  return { q, res };
}
// مقتطف من الآية بالرسم العثماني حول الكلمة المطابقة
function searchSnippet({ i, w }) {
  const uw = uWords(i), sw = AYAT_S[i].split(' '), words = uw.length === sw.length ? uw : sw;
  const first = Math.min(...w), from = Math.max(0, first - 5), to = Math.min(words.length, first + 7);
  return (from ? '… ' : '') + words.slice(from, to).map((x, k) => w.has(from + k) ? `<mark>${x}</mark>` : x).join(' ') + (to < words.length ? ' …' : '');
}
function drawSearch(more = false) {
  const pop = $('searchPop'), r = lastSearch;
  if (!r) { pop.hidden = true; return; }
  if (!r.res.length) { pop.innerHTML = '<div class="ph2">لم تُوجد هذه الكلمة في المصحف. جرّب جزءًا منها أو كلمة أخرى.</div>'; pop.hidden = false; return; }
  const suras = new Set(r.res.map(x => suraOf[x.i])).size, shown = more ? r.res : r.res.slice(0, SEARCH_MAX);
  pop.innerHTML = `<div class="ph2">${ayat(r.res.length)} في ${plural(suras, 'سورة', 'سورتين', 'سور', 'سورة')}</div><div class="slist">` +
    shown.map((x, k) => `<button class="sri${k ? '' : ' on'}" data-i="${x.i}"><span class="srl">${SURAS[suraOf[x.i] - 1][0]} ${ar(ayahOf(x.i))} · ص ${ar(pageOf[x.i])}</span><span class="srt">${searchSnippet(x)}</span></button>`).join('') +
    (shown.length < r.res.length ? `<button class="lnk" data-more="1">عرض البقية (${ar(r.res.length - shown.length)})</button>` : '') + '</div>';
  pop.hidden = false;
}
function openHit(i) {
  const x = lastSearch && lastSearch.res.find(y => y.i === i); if (!x) return;
  const n = glyphCount(i), aligned = n === AYAT_S[i].split(' ').length + 1;
  sHit = { i, w: aligned ? x.w : new Set(Array.from({ length: n }, (_, k) => k)) };   // إن لم تتطابق الكلمات تُعلَّم الآية كلها
  $('searchPop').hidden = true;
  paintVer++;
  openReader(pageOf[i]);
  if (bookOn) repaintPages();
}
function clearHit() { if (!sHit) return; sHit = null; paintVer++; if (screen === 'reader') repaintPages(); }
$('qSearch').addEventListener('input', e => {
  clearTimeout(searchT);
  searchT = setTimeout(() => {
    const v = e.target.value;
    if (!normAr(v)) { lastSearch = null; drawSearch(); clearHit(); return; }
    lastSearch = searchQuran(v);
    if (lastSearch) drawSearch(); else $('searchPop').hidden = true;
  }, 180);
});
$('qSearch').addEventListener('focus', () => { if (lastSearch) drawSearch(); });
$('qSearch').addEventListener('keydown', e => {
  const items = [...$('searchPop').querySelectorAll('.sri')], at = items.findIndex(x => x.classList.contains('on'));
  if (e.key === 'Escape') { $('searchPop').hidden = true; e.target.blur(); e.stopPropagation(); }
  else if (e.key === 'Enter' && at >= 0 && !$('searchPop').hidden) openHit(+items[at].dataset.i);
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length) {
    e.preventDefault();
    const n = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items.forEach((x, k) => x.classList.toggle('on', k === n));
    items[n].scrollIntoView({ block: 'nearest' });
  }
});
$('searchPop').addEventListener('click', e => {
  if (e.target.closest('[data-more]')) { drawSearch(true); return; }
  const b = e.target.closest('.sri'); if (b) openHit(+b.dataset.i);
});
document.addEventListener('mousedown', e => { if (!$('searchPop').hidden && !e.target.closest('#searchPop,#qSearch')) $('searchPop').hidden = true; });
// Ctrl+F يفتح البحث من أي شاشة
document.addEventListener('keydown', e => {
  if (!(e.ctrlKey && e.code === 'KeyF')) return;
  e.preventDefault();
  if (screen !== 'reader') openReader(page);
  $('qSearch').focus(); $('qSearch').select();
});

// التبديل بين الكتاب والصفحة الواحدة
function setBookMode(on) {
  bookOn = on;
  $('reader').classList.toggle('flip', on);
}
function renderPage() {
  if (screen === 'reader' && wantBook()) {
    let snap = null;
    if (!book) initBook();
    else {
      if (!bookOn) setBookMode(true);
      window.dispatchEvent(new Event('resize'));   // ربما كانت الشاشة مخفية أو بعرض آخر فلم يُحسب مقاسها
      if (!visiblePages().includes(page)) {
        snap = rfSnap();
        $('book').style.setProperty('--ed', snap ? '1000ms' : '0ms');
        book.turnToPage(idxOf(page));
      }
    }
    if (snap) riffle(snap, visiblePages()[0]);
    paintVer++;
    onFlip();
    return;
  }
  rfStop();
  if (bookOn) setBookMode(false);
  const [f] = pageB[page - 1];
  drawText(page);
  $('mpSura').textContent = `سورة ${SURAS[suraOf[f] - 1][0]}`;
  $('mpJuz').textContent = `الجزء ${ar(juzOf[f])}`;
  $('mpNum').textContent = ar(page);
  updateReaderBar();
  refreshPageActions();
  startReadTimer();
  noteVisit();
}
// إعادة رسم الصفحات الظاهرة (بعد تغيّر موضع الورد داخل الصفحة)
function repaintPages() {
  if (bookOn) { paintVer++; visiblePages().forEach(fillPage); }
  else drawText(page);
}

// آيات الصفحات الظاهرة (صفحة أو صفحتان متتاليتان)
function visibleAyat() {
  const vis = visiblePages(), ids = [];
  for (let i = pageB[Math.min(...vis) - 1][0]; i <= pageB[Math.max(...vis) - 1][1]; i++) ids.push(i);
  return ids;
}
function refreshPageActions() {
  $('mpToday').textContent = `اليوم: ${safahat(readCount(today()))}`;
}

// ---------- احتساب صفحات ورد القراءة ----------
// الورد يمضي من موضعه فقط (lastPage): تُحسب صفحته تلقائيًا بعد مدة (dwell) أو بزر «قرأتُ الصفحة» في تذييلها،
// فيتقدّم الموضع صفحة؛ وفي العرض المزدوج اليمنى ثم اليسرى. والتصفّح في غير موضع الورد لا يُحسب ولا يحرّك الموضع.
// وإن انتهى الورد عند نهاية سورة في وسط صفحة، يبدأ الورد التالي من أول السورة بعدها (lastAyah)
const stoppedToday = () => lastAyah >= 0 && readOn(today()).includes(lastPage);
function wirdTodo(vis) {
  if (readerMode !== 'read' || !vis.includes(lastPage) || stoppedToday()) return [];
  return vis.filter(p => p === lastPage || p === lastPage + 1);
}
// ستبدأ بعد موضع وردك بصفحات قليلة: كم صفحة بينهما (٠ = في الصفحة نفسها)، أو -١ إن لم يلزم التذكير.
// mem: للتسميع من الحفظ، فلا يُذكّرك إلا إن كان ما بينهما من محفوظك
const WIRD_NEAR = 5;
const wirdFrom = () => lastAyah >= 0 ? lastAyah : pageB[lastPage - 1][0];
function wirdNear(s, mem) {
  const w = wirdFrom(), d = pageOf[s] - lastPage;
  if (!wNear || s <= w + 1 || d > WIRD_NEAR || readCount(today()) >= wird || stoppedToday()) return -1;
  if (mem) for (let i = w; i < s; i++) if (!(state[i] & 1) && lvl[i] !== 1) return -1;
  return d;
}
const nearTxt = d => `وردك قبلها ${!d ? 'بآيات' : d === 1 ? 'بصفحة' : d === 2 ? 'بصفحتين' : `بـ${ar(d)} صفحات`}`;
// بدايات السور في وسط الصفحة (بعد موضع الورد إن كان فيها): يمكن إنهاء الورد عند نهاية السورة التي قبلها
function surahStops(p) {
  const [f, t] = pageB[p - 1], out = [];
  for (let i = f + 1; i <= t; i++) if (ayahOf(i) === 1 && !(p === lastPage && i <= lastAyah)) out.push(i);
  return out;
}
const prevSura = i => SURAS[suraOf[i] - 2][0];
// «انتهى وردي عند هذه الآية» (من القائمة بالزر الأيمن): متاح للآيات حول موضع الورد فقط، لا في التصفّح البعيد
const canEndAt = i => readerMode === 'read' && i < TOTAL - 1 && pageOf[i] >= lastPage - 1 && pageOf[i] <= lastPage + 1 && !(lastAyah >= 0 && i < lastAyah && !stoppedToday());
function endWirdAt(i) {
  const p = pageOf[i], nx = i + 1;
  for (let q = Math.min(lastPage, p); q <= p; q++) if (q >= lastPage || q === p) markRead(q);   // صفحات الورد حتى هذه الآية
  lastPage = pageOf[nx];
  lastAyah = pageB[lastPage - 1][0] === nx ? -1 : nx;   // آخر آية في الصفحة = حدّ صفحة عادي
  afterReadChange(true);
}
function readCell(p, todo) {
  const done = readOn(today()).includes(p);
  const say = (cls, txt, tip) => `<span class="${cls}" title="${tip}">${txt}</span>`;
  let main, extra = '';
  if (stoppedToday() && p === lastPage) {
    main = say('ok', '✓ انتهى ورد اليوم', `انتهى ورد اليوم عند ${stopName(lastAyah)}`);
    extra = '<button class="rlk" data-rd="unstop" title="بل قرأتُ الصفحة كلها">أتممتُ الصفحة</button>';
  } else if (todo.includes(p)) {
    main = readMode === 'manual'
      ? `<button class="rdone" data-rd="read" data-p="${p}" title="سجّلها في ورد القراءة وقدّم موضعك"><i></i>قرأتُ الصفحة</button>`
      : `<span class="rs" data-p="${p}">${p === todo[0] ? '' : 'بعد الصفحة اليمنى'}</span>`;
  } else if (done) {
    main = say('ok', '✓ قُرئت اليوم', 'سُجّلت في ورد القراءة اليوم');
    if (readMode === 'manual' && p === lastPage - 1 && lastAyah < 0) extra = `<button class="rlk" data-rd="undo" data-p="${p}">تراجع</button>`;
  } else if (p === Math.min(...visiblePages()) && !visiblePages().includes(lastPage) && wirdNear(pageB[p - 1][0]) >= 0) {
    main = `<button class="rnear" data-rd="wird" title="${nearTxt(wirdNear(pageB[p - 1][0]))}: ابدأ منه لتُحسب لك قراءتك">${icon('bookmark')}ابدأ من وردك</button>`;
  } else main = say('rfree', 'تصفّح حر', 'هذه الصفحة ليست موضع وردك، فلا تُحسب في ورد القراءة');
  const canStop = todo.includes(p) || (done && p === lastPage - 1 && lastAyah < 0) || (stoppedToday() && p === lastPage);
  const stops = canStop ? surahStops(p) : [];
  if (stops.length) extra += '<details class="rmore"><summary>أنهيتُ وردي عند…</summary><div class="pop">' +
    stops.map(i => `<button data-rd="stop" data-p="${p}" data-i="${i}">نهاية سورة ${prevSura(i)}</button>`).join('') + '</div></details>';
  if (!extra && p % 2) extra = `<span class="rfree" title="ما قرأتَه اليوم في ورد القراءة">اليوم: ${safahat(readCount(today()))}</span>`;   // اليمنى
  return `<div class="rcell"><div class="rmain">${main}</div><div class="rextra">${extra}</div></div>`;
}
function drawReadCtl(todo) {
  const vis = visiblePages();
  let html;
  if (readerMode === 'lvl' || (readerMode === 'rev' && vis.some(pageLvl))) html = vis.map(lvCell).join('');
  else if (readerMode !== 'read') html = `<div class="rcell"><div class="rmain"><span class="rfree" title="لا تُحسب في ورد القراءة">${readerMode === 'rev' ? '🔁 جلسة مراجعة' : '🧠 جلسة حفظ'}</span></div></div>`;
  else html = vis.map(p => readCell(p, todo)).join('');
  if (bookOn) { $('rstat').innerHTML = html; $('readSt').innerHTML = ''; }
  else { $('readSt').innerHTML = html; $('rstat').innerHTML = ''; }
  if (tsIsOpen() && !tsActive()) { if (tsReading()) drawTsRead(); drawTsWird(); }   // ما ستبدأ منه يتغيّر مع الصفحة
}
const readCtlText = () => (bookOn ? $('rstat') : $('readSt')).textContent;
function afterReadChange(repaint) {
  save(); dashboard(); updateReaderBar(); refreshPageActions();
  if (repaint) repaintPages();
  startReadTimer();
}
function readPage(p) {
  markRead(p);
  let rp = false;
  if (p === lastPage) { lastPage = Math.min(PAGES_N, p + 1); rp = lastAyah >= 0; lastAyah = -1; }   // يتقدّم موضع الورد
  afterReadChange(rp);
}
function startReadTimer() {
  clearInterval(readTimer); readTimer = null;
  const todo = wirdTodo(visiblePages());
  drawReadCtl(todo);
  if (readMode !== 'timer' || !todo.length || screen !== 'reader' || document.hidden) return;
  if (ts) {   // في جلسة بالصوت: القراءة تسجّل الصفحات بنفسها، والتسميع ليس قراءة للورد
    const el = document.querySelector(`.rs[data-p="${todo[0]}"]`);
    if (el && tsReading()) el.textContent = '🎙️ تُسجَّل حين تُتمّها';
    return;
  }
  readLeft = dwell;
  const tick = () => {
    if (readLeft <= 0) { readPage(todo[0]); return; }   // يُعاد التشغيل للصفحة التالية إن بقيت
    const el = document.querySelector(`.rs[data-p="${todo[0]}"]`);
    if (el) el.textContent = `تُسجَّل بعد ${ar(readLeft)} ث`;
    readLeft--;
  };
  tick();
  readTimer = setInterval(tick, 1000);
}
// قائمة «أنهيتُ وردي عند…» تُغلق بالضغط خارجها
document.addEventListener('pointerdown', e => document.querySelectorAll('.rmore[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; }), true);
// أزرار في تذييل الصفحات: قرأتُها، تراجع، انتهى الورد عند نهاية سورة
function onReadCtl(e) {
  const b = e.target.closest('[data-rd]'); if (!b) return;
  const p = +b.dataset.p, t = today();
  switch (b.dataset.rd) {
    case 'wird': openReader(lastPage, 'read'); break;
    case 'read': {   // قراءة اليسرى قبل اليمنى تعني قراءتهما معًا
      const vis = visiblePages();
      wirdTodo(vis).filter(q => q <= p).forEach(q => { markRead(q); if (q === lastPage) { lastPage = Math.min(PAGES_N, q + 1); } });
      const rp = lastAyah >= 0; lastAyah = -1;
      afterReadChange(rp); break;
    }
    case 'undo':
      if (readLog[t]) { readLog[t] = readLog[t].filter(q => q !== p); if (!readLog[t].length) delete readLog[t]; }
      lastPage = p; lastAyah = -1;
      afterReadChange(false); break;
    case 'stop': {
      const i = +b.dataset.i;
      for (let q = Math.min(lastPage, p); q <= p; q++) if (q >= lastPage || q === p) markRead(q);
      lastPage = p; lastAyah = i;
      afterReadChange(true); break;
    }
    case 'unstop':
      lastPage = Math.min(PAGES_N, lastPage + 1); lastAyah = -1;
      afterReadChange(true); break;
  }
}
$('rstat').addEventListener('click', onReadCtl);
$('readSt').addEventListener('click', onReadCtl);
document.addEventListener('visibilitychange', () => { if (screen === 'reader') startReadTimer(); });

function openReader(p, mode = 'read') {
  readerMode = mode; page = p;
  if (screen !== 'reader') showScreen('reader'); else { renderPage(); scrollTo(0, 0); }
}
// d = +١ الصفحة التالية في المصحف (تُقلَّب من اليسار)، و-١ السابقة
function turn(d) {
  if (bookOn) {
    const vis = visiblePages();
    if (d > 0 ? Math.max(...vis) >= PAGES_N : Math.min(...vis) <= 1) return;
    if (d > 0) book.flipPrev('bottom'); else book.flipNext('bottom');
    return;
  }
  const p = page + d;
  if (p < 1 || p > PAGES_N) return;
  page = p;
  renderPage();
  // حركة تقليب: التالية تنفتح من حافتها اليمنى كورقة المصحف، والسابقة من اليسرى
  const mp = $('mpage');
  mp.classList.remove('turn-next', 'turn-prev'); void mp.offsetWidth;
  mp.classList.add(d > 0 ? 'turn-next' : 'turn-prev');
  scrollTo({ top: 0, behavior: 'smooth' });
}
// عند تغيّر عرض النافذة قد يلزم الانتقال بين الكتاب والصفحة الواحدة
let rzT = null;
addEventListener('resize', e => {
  if (!e.isTrusted || screen !== 'reader' || !FLIP) return;
  if (book) sizeBook();   // يسبق معالج المكتبة لأنه سُجّل قبلها
  clearTimeout(rzT);
  rzT = setTimeout(() => { if (wantBook() !== bookOn) renderPage(); }, 150);
});
$('pgNext').onclick = () => turn(1);
$('pgPrev').onclick = () => turn(-1);

// ---------- لا تنثني الصفحة إلا بضغط مستمر أو سحب ----------
// الضغطة القصيرة على كلمة تفتح تفسيرها فقط. نحجب ضغطة الفأرة عن مكتبة التقليب، ثم نمرّرها إليها
// إن استمر الضغط ٣٠٠ م.ث أو تحرّكت الفأرة ١٤ بكسل (نيّة سحب الورقة)
const HOLD_MS = 300, DRAG_PX = 14;
let press = null;
function startFold() {
  if (!press || press.started) return;
  press.started = true; clearTimeout(press.timer);
  press.target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window, clientX: press.x, clientY: press.y, button: 0, buttons: 1 }));
}
document.addEventListener('mousedown', e => {
  if (!bookOn || !e.isTrusted || !e.target.closest('#book')) return;
  e.stopPropagation();
  if (e.button !== 0) return;   // الزر الأيمن للقائمة السريعة فقط، لا يثني الصفحة
  press = { x: e.clientX, y: e.clientY, target: e.target, started: false };
  press.timer = setTimeout(startFold, HOLD_MS);
}, true);
document.addEventListener('mousemove', e => {
  if (press && !press.started && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG_PX) startFold();
}, true);
document.addEventListener('mouseup', () => { if (press) { clearTimeout(press.timer); setTimeout(() => { press = null; }, 0); } }, true);
// السحب باللمس في العرض البسيط: من اليسار إلى اليمين = الصفحة التالية (كتقليب المصحف)
let tx = null;
$('mpage').addEventListener('touchstart', e => { tx = e.touches[0].clientX; }, { passive: true });
$('mpage').addEventListener('touchend', e => {
  if (tx === null) return;
  const dx = e.changedTouches[0].clientX - tx; tx = null;
  if (Math.abs(dx) > 60) turn(dx > 0 ? 1 : -1);
});
document.addEventListener('keydown', e => {
  if (screen !== 'reader' || cur >= 0 || e.target.matches('input,select')) return;
  if (e.key === 'ArrowLeft') turn(1);
  else if (e.key === 'ArrowRight') turn(-1);
});
// تظليل الآية كلها عند المرور على كلماتها داخل الكتاب
$('book').addEventListener('pointerover', e => {
  const w = e.target.closest('.w');
  $('book').querySelectorAll('.w.hov').forEach(x => x.classList.remove('hov'));
  if (w) w.closest('.mtext').querySelectorAll(`.w[data-i="${w.dataset.i}"]`).forEach(x => x.classList.add('hov'));
});

$('pOpen').onclick = () => openGroup('pages', page - 1);
['hContinue', 'wContinue'].forEach(id => $(id).onclick = () => openReader(lastPage));

// ======================================================================
//  متابعة الورد
// ======================================================================
$('wirdSel').value = wird;
$('hGoalSel').value = hGoal;
$('hDirSel').value = hDir;
$('wirdSel').onchange = e => { wird = +e.target.value; save(); refreshAll(); };

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const dayDate = d => new Date(d * 864e5);   // UTC بالضبط عند منتصف ليل اليوم المحلي
const dayLabel = d => { const x = dayDate(d); return `${DAYS[x.getUTCDay()]} ${ar(x.getUTCDate())}/${ar(x.getUTCMonth() + 1)}`; };

function wirdScreen() {
  planCard();   // يحسب مقدار الحفظ والمراجعة اليوم (hifzToday وrevToday)
  const t = today(), n = readCount(t), p = Math.min(1, n / wird);
  $('wToday').innerHTML =
    `<div class="wbig">${ar(n)} <small>من ${safahat(wird)}</small></div>` +
    `<div class="prog"><span style="width:${p * 100}%"></span></div>` +
    `<div style="font-size:14px">${n >= wird ? '<span class="done-msg">أتممتَ وردك اليوم ✓ تقبّل الله منك</span>' : `بقي ${safahat(wird - n)} لإتمام الورد`}</div>`;
  $('wPlan').textContent = `بهذا الورد تختم القرآن كل ${ayyamN(Math.ceil(PAGES_N / wird))} تقريبًا.`;
  $('wContinue').textContent = `متابعة القراءة من ${wirdPosTxt()}`;

  // الختمة: المدة المتوقعة بوردك المختار؛ ومعها معدلك الفعلي منذ بدء الختمة (آخر ٧ أيام منها) بعد ثلاثة أيام على الأقل
  const kp = khatmaPages().size, left = PAGES_N - kp;
  const kDays = Math.max(1, Math.min(7, t - khatmaStart + 1));
  let kRead = 0; for (let k = 0; k < kDays; k++) kRead += readCount(t - k);
  const avg = kRead / kDays;
  $('wKhatma').innerHTML =
    `<div class="wbig">${pct(kp, PAGES_N)} <small>${ar(kp)} من ${ar(PAGES_N)} صفحة · بقي ${safahat(left)}</small></div>` +
    `<div class="prog"><span style="width:${kp / PAGES_N * 100}%;background:var(--both)"></span></div>` +
    `<div style="font-size:14px">${left === 0 ? '<span class="done-msg">🎉 أتممتَ الختمة، تقبّل الله منك</span>'
      : `بوردك (${safahat(wird)} يوميًا) تُتمّ الختمة خلال ${ayyamN(Math.ceil(left / wird))} تقريبًا` +
        (kDays >= 3 && avg > 0 ? ` · وبمعدلك الفعلي (${ar(+avg.toFixed(1))} يوميًا) خلال ${ayyamN(Math.ceil(left / avg))}` : '')}</div>` +
    `<div class="muted" style="font-size:12px;margin-top:4px">بدأت هذه الختمة ${ayyam(t - khatmaStart)}</div>`;

  // ورد الحفظ: الموضع والمقدار والمدة المتوقعة
  const all = count(0, TOTAL - 1), HM = METRICS.hifz, hn = HM.n(t), hg = HM.goal(), nx = nextHifz(1)[0];
  const hLeft = TOTAL - all.h, hLeftU = hifzLeft();
  // معدل الأسبوع لا يُعتمد إلا بعد ثلاثة أيام حفظ على الأقل، وإلا فالورد المختار
  const last7h = [...Array(7)].map((_, k) => HM.n(t - k));
  const h7 = last7h.filter(Boolean).length >= 3 ? last7h.reduce((a, b) => a + b, 0) / 7 : 0;
  $('wHifz').innerHTML = hLeft
    ? `<div class="wbig">${numTxt(hn)} <small>من ${HM.unit(hg)} اليوم</small></div>` +
      `<div class="prog"><span style="width:${Math.min(1, hn / hg) * 100}%;background:var(--hifz)"></span></div>` +
      (nx === undefined ? `<div style="font-size:14px">${hifzPaused() ? `الحفظ الجديد متوقف حتى ${dayLabel(lp.e)}` : ''}</div>`
        : `<div style="font-size:14px">${lvl[nx] === 2 ? 'إعادة الحفظ من' : 'موضعك في الحفظ'}: <b style="font-family:Amiri,serif;font-size:16px">${describeAyat([nx])}</b></div>`) +
      `<div class="muted" style="font-size:13px;margin-top:4px">بقي ${hByPage() ? pagesTxt(hLeftU) : ayat(hLeft)} · ` +
      (h7 > 0 ? `بمعدلك في آخر أسبوع تُتمّ الحفظ خلال ${duration(Math.ceil(hLeftU / h7))}` : `بهذا الورد تُتمّ الحفظ خلال ${duration(Math.ceil(hLeftU / hBase()))}`) + ' تقريبًا</div>' +
      `<div class="wportion">${hifzToday.length ? `ورد اليوم: <span class="tgt">${describeAyat(hifzToday)}</span>` : hn ? '<span class="done-msg">أتممتَ ورد الحفظ اليوم ✓</span>' : ''}</div>`
    : '<div class="done-msg">🎉 أتممتَ حفظ القرآن الكريم، تقبّل الله منك</div>';
  $('wHifzOpen').parentElement.hidden = !hifzToday.length;   // لا أزرار معطّلة: إن تمّ الورد تكفي رسالة الإتمام

  // ورد المراجعة
  const q = revQuota(), vn = revCount(t);
  $('wRev').innerHTML = all.h
    ? `<div class="wbig">${ar(vn)} <small>من ${ayat(q)} اليوم</small></div>` +
      `<div class="prog"><span style="width:${Math.min(1, vn / q) * 100}%;background:var(--both)"></span></div>` +
      `<div style="font-size:14px">${all.d ? `<b class="red">${ayat(all.d)}</b> مستحقة للمراجعة الآن` : 'لا مراجعة مستحقة الآن ✓'}</div>` +
      `<div class="muted" style="font-size:13px;margin-top:4px">${hasCustomIvl()
        ? `مقدار المراجعة اليومي من محفوظك (${ayat(all.h)})، كلٌّ بموعد مراجعته: العام (${cycleName(cycle)}) أو الخاص الذي حدّدته له`
        : `مقدار المراجعة اليومي = محفوظك (${ayat(all.h)}) ÷ ${ayyamN(cycle)}`}</div>` +
      (revToday.length ? `<div class="wportion">ورد اليوم: <span class="tgt">${describePages(revToday)}</span></div>` : '')
    : '<div class="muted" style="font-size:14px">سجّل محفوظك من الخريطة ليُحسب ورد المراجعة اليومي تلقائيًا.</div>';
  $('wRevOpen').parentElement.hidden = !revToday.length;

  metricPanel();
}

// ---------- آخر ٣٠ يومًا لكل ورد ----------
let metric = 'read';
const KPI_TXT = {
  read: ['أيام متتالية أتممت فيها ورد القراءة', 'متوسط الصفحات يوميًا (آخر ٧ أيام)', 'صفحة قرأتها في آخر ٣٠ يومًا', 'يومًا أتممت فيه ورد القراءة'],
  hifz: ['أيام متتالية أتممت فيها ورد الحفظ', 'متوسط الآيات المحفوظة يوميًا (آخر ٧ أيام)', 'آية حفظتها في آخر ٣٠ يومًا', 'يومًا أتممت فيه ورد الحفظ'],
  rev:  ['أيام متتالية أتممت فيها ورد المراجعة', 'متوسط الآيات المُراجَعة يوميًا (آخر ٧ أيام)', 'آية راجعتها في آخر ٣٠ يومًا', 'يومًا أتممت فيه ورد المراجعة'],
};
function metricPanel() {
  const m = METRICS[metric], goal = baseOf(m), t = today();
  let L = KPI_TXT[metric];
  if (metric === 'hifz' && hByPage()) L = [L[0], 'متوسط الصفحات المحفوظة يوميًا (آخر ٧ أيام)', 'صفحة حفظتها في آخر ٣٠ يومًا', L[3]];
  const days = [...Array(30)].map((_, k) => t - 29 + k), counts = days.map(m.n);
  const total = counts.reduce((a, b) => a + b, 0), nMet = goal ? counts.filter(c => met(m, c, goal)).length : 0;
  const avg7 = counts.slice(-7).reduce((a, b) => a + b, 0) / 7;
  $('wKpis').innerHTML =
    `<div class="kpi"><div class="v">${ar(streakOf(m, goal))}</div><div class="l">${L[0]}</div></div>` +
    `<div class="kpi"><div class="v">${ar(+avg7.toFixed(1))}</div><div class="l">${L[1]}</div></div>` +
    `<div class="kpi"><div class="v">${numTxt(total)}</div><div class="l">${L[2]}</div></div>` +
    `<div class="kpi"><div class="v">${ar(nMet)}/${ar(30)}</div><div class="l">${L[3]}</div></div>`;
  document.querySelectorAll('#metricSeg button').forEach(b => b.classList.toggle('on', b.dataset.m === metric));
  drawChart(days, counts, goal);
}
$('metricSeg').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  metric = b.dataset.m; metricPanel();
});
$('hGoalSel').onchange = e => { hGoal = +e.target.value; save(); refreshAll(); };
$('hDirSel').onchange = e => { hDir = e.target.value; save(); refreshAll(); };

// رسم أعمدة: الزمن من اليمين (الأقدم) إلى اليسار (اليوم)، وخط متقطع لمقدار الورد
function drawChart(days, counts, goal) {
  const W = 640, H = 230, padR = 40, padL = 8, padT = 12, padB = 26;
  const max = Math.max(goal, ...counts, 1);
  // خطوة «لطيفة» للمحور بحيث لا تزيد الخطوط على ستة
  const step = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000].find(s => max * 1.15 / s <= 6 && (s >= 1 || !Number.isInteger(goal))) || 5000;
  const top = Math.ceil(max * 1.15 / step) * step;
  const iw = W - padR - padL, ih = H - padT - padB, bw = iw / days.length;
  const y = v => padT + ih - v / top * ih;
  const xOf = k => W - padR - (k + 1) * bw;      // k=0 الأقدم على اليمين
  let g = '';
  for (let v = 0; v <= top; v += step) {
    g += `<line x1="${padL}" x2="${W - padR}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-width="1"/>` +
         `<text x="${W - padR + 6}" y="${y(v) + 4}" text-anchor="start">${ar(v)}</text>`;
  }
  let bars = '', hits = '';
  counts.forEach((c, k) => {
    const x = xOf(k) + 2, w = Math.max(2, bw - 4);
    if (c > 0) {
      const h = Math.max(3, y(0) - y(c)), r = Math.min(4, w / 2, h);
      const yy = y(0) - h;   // عمود بحافة علوية مستديرة وقاعدة مستقيمة على خط الصفر
      bars += `<path d="M${x},${y(0)} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + w - r} Q${x + w},${yy} ${x + w},${yy + r} V${y(0)} Z" fill="${met(METRICS[metric], c, goal) ? 'var(--accent)' : 'var(--bar-low)'}"/>`;
    }
    hits += `<rect class="hit" data-k="${k}" x="${xOf(k)}" y="${padT}" width="${bw}" height="${ih}"/>`;
    if (k % 5 === 4 || k === counts.length - 1) {
      const dt = dayDate(days[k]);
      g += `<text x="${xOf(k) + bw / 2}" y="${H - 8}" text-anchor="middle">${k === counts.length - 1 ? 'اليوم' : `${ar(dt.getUTCDate())}/${ar(dt.getUTCMonth() + 1)}`}</text>`;
    }
  });
  const wy = y(goal);
  const line = goal ? `<line x1="${padL}" x2="${W - padR}" y1="${wy}" y2="${wy}" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="5 4" opacity=".7"/>` : '';
  $('chart').innerHTML = g + bars + line + hits;
  $('chart').dataset.days = JSON.stringify(days);
}
$('chart').addEventListener('pointermove', e => {
  const h = e.target.closest('.hit');
  if (!h) { tip.style.display = 'none'; return; }
  const m = METRICS[metric], goal = baseOf(m);
  const d = JSON.parse($('chart').dataset.days)[+h.dataset.k], c = m.n(d);
  showTip(e, `${dayLabel(d)}: ${c ? m.unit(c) : 'لا شيء'}${met(m, c, goal) ? ' ✓' : ''}`);
});
$('chart').addEventListener('pointerleave', () => tip.style.display = 'none');

// أزرار الحفظ والمراجعة في شاشة الورد = أزرار «خطة اليوم» نفسها
$('wHifzOpen').onclick = () => $('hHifzOpen').click();
$('wHifzDone').onclick = () => $('hHifzDone').click();
$('wRevOpen').onclick = () => $('hRevOpen').click();
$('wRevDone').onclick = () => $('hRevDone').click();

// تسجيل حفظ يدوي: آيات من سورة تُعدّ حفظًا جديدًا اليوم
const suraOpts = SURAS.map((x, k) => `<option value="${k + 1}">${ar(k + 1)}. ${x[0]}</option>`).join('');
$('hlSura').innerHTML = suraOpts;
$('rlSura').innerHTML += suraOpts;
$('hlSura').onchange = () => { const n = SURAS[+$('hlSura').value - 1][1]; $('hlFrom').max = $('hlTo').max = n; $('hlFrom').value = 1; $('hlTo').value = n; };
$('hlSura').onchange();
$('hlLog').onclick = () => {
  const s = +$('hlSura').value, n = SURAS[s - 1][1];
  const a = int($('hlFrom').value, 1, n), b = int($('hlTo').value || $('hlFrom').value, 1, n);
  if (!a || !b) { $('hlMsg').textContent = `أدخل أرقام آيات بين ١ و${ar(n)}`; return; }
  const ids = [];
  for (let i = start[s] + Math.min(a, b) - 1; i <= start[s] + Math.max(a, b) - 1; i++) if (!(state[i] & 1)) ids.push(i);
  if (!ids.length) { $('hlMsg').textContent = 'هذه الآيات محفوظة من قبل'; return; }
  applyAct(ids, 1); save(); refreshAll();
  $('hlMsg').textContent = `سُجّلت ${ayat(ids.length)} حفظًا جديدًا اليوم ✓`;
};
// تسجيل مراجعة يدوية: سورة أو نطاق صفحات
$('rlSura').onchange = () => {
  const s = +$('rlSura').value; if (!s) return;
  $('rlFrom').value = pageOf[start[s]]; $('rlTo').value = pageOf[start[s] + SURAS[s - 1][1] - 1];
};
$('rlFrom').oninput = $('rlTo').oninput = () => { $('rlSura').value = ''; };   // كتابة الصفحات تلغي اختيار السورة
$('rlLog').onclick = () => {
  const s = +$('rlSura').value;
  let ids = [];
  if (s) { for (let i = start[s]; i < start[s] + SURAS[s - 1][1]; i++) ids.push(i); }
  else {
    const a = int($('rlFrom').value, 1, PAGES_N), b = int($('rlTo').value || $('rlFrom').value, 1, PAGES_N);
    if (!a || !b) { $('rlMsg').textContent = 'اختر سورة أو أدخل أرقام صفحات بين ١ و٦٠٤'; return; }
    const ps = []; for (let p = Math.min(a, b); p <= Math.max(a, b); p++) ps.push(p);
    ids = pageAyat(ps);
  }
  const n = applyReview(ids); save(); refreshAll();
  $('rlMsg').textContent = n ? `سُجّلت مراجعة ${ayat(n)} ✓` : 'لا محفوظ هنا لم يُراجَع اليوم';
};

$('mLog').onclick = () => {
  const a = +$('mFrom').value, b = +$('mTo').value || a;
  if (!a || a < 1 || a > PAGES_N || b < 1 || b > PAGES_N) { $('mMsg').textContent = 'أدخل أرقام صفحات بين ١ و٦٠٤'; return; }
  const [lo, hi] = a < b ? [a, b] : [b, a], d = today() - +$('mDay').value;
  let added = 0;
  for (let p = lo; p <= hi; p++) if (markRead(p, d)) added++;
  if (hi >= lastPage) { lastPage = Math.min(PAGES_N, hi + 1); lastAyah = -1; }
  save(); refreshAll();
  $('mMsg').textContent = added ? `سُجّلت ${safahat(added)} ✓` : 'هذه الصفحات مسجّلة من قبل';
};
// ---------- ضبط الختمة: موضعك الحالي فيها، أو ختمة جديدة ----------
$('kSura').innerHTML = SURAS.map((x, k) => `<option value="${k + 1}">${ar(k + 1)}. ${x[0]}</option>`).join('');
function kHint() {
  const p = int($('kPage').value, 1, PAGES_N);
  $('kHint').textContent = p ? `تُعدّ الصفحات ١–${ar(Math.max(1, p - 1))} مقروءة في هذه الختمة${p === 1 ? ' (لا شيء)' : ''}، ويبدأ ورد القراءة من صفحة ${ar(p)} (${SURAS[suraOf[pageB[p - 1][0]] - 1][0]}).` : 'أدخل رقم صفحة بين ١ و٦٠٤.';
}
$('kOpen').onclick = () => {
  $('kSet').hidden = !$('kSet').hidden;
  $('kPage').value = lastPage; $('kSura').value = suraOf[pageB[lastPage - 1][0]]; kHint();
};
$('kSura').onchange = e => { $('kPage').value = pageOf[start[+e.target.value]]; kHint(); };
$('kPage').oninput = () => { const p = int($('kPage').value, 1, PAGES_N); if (p) $('kSura').value = suraOf[pageB[p - 1][0]]; kHint(); };
$('kCancel').onclick = () => { $('kSet').hidden = true; };
$('kSave').onclick = () => {
  const p = int($('kPage').value, 1, PAGES_N); if (!p) return;
  lastPage = p; lastAyah = -1; khatmaPre = p - 1; khatmaStart = today();
  $('kSet').hidden = true; save(); refreshAll();
};
$('kNew').onclick = () => {
  if (!confirm('ستبدأ ختمة جديدة من سورة الفاتحة، ويبقى سجل قراءتك السابق محفوظًا. هل تريد المتابعة؟')) return;
  lastPage = 1; lastAyah = -1; khatmaPre = 0; khatmaStart = today();
  $('kSet').hidden = true; save(); refreshAll();
};

// ======================================================================
//  تحديد المستوى: ما وصلتَ إليه من قبل، ثم تثبيت حاله صفحةً صفحة في أسابيع محددة
// ======================================================================
const LV_NAME = ['', 'لم يُثبَّت بعد', 'نسيته', 'ضعيف', 'ضعيف', 'متقن'];
const LV_ACTS = [[5, 'متقن'], [3, 'ضعيف'], [2, 'نسيته']];
let lvToday = [], lvNext = [];  // ما بقي من صفحات اليوم بترتيب المصحف، وما يُفتح الآن (هو، أو زيادة عليه)
const lvDone = tom => `<span class="done-msg">أتممتَ تسميع اليوم ✓</span>${tom ? ` · غدًا ${safahat(tom)}` : ''}`;
const lvSnap = new Map();       // حال الصفحة قبل تثبيتها، للتراجع بالضغط على المستوى نفسه مرة أخرى
const lvOld = p => { const s = lvSnap.get(p); return s && s.t === today() ? s : null; };   // في اليوم نفسه فقط
// مستوى الصفحة = أضعف ما فيها من محفوظك؛ ٠ = لا شيء منها فيه
function pageLvl(p) {
  const [f, t] = pageB[p - 1];
  let m = 0;
  for (let i = f; i <= t; i++) { const v = lvl[i] === 4 ? 3 : lvl[i]; if (v && (!m || v < m)) m = v; }
  return m;
}
function lvPart(p) { const [f, t] = pageB[p - 1]; for (let i = f; i <= t; i++) if (!lvl[i]) return true; return false; }   // بعضها فقط من محفوظك
// الصفحات التي فيها محفوظ سابق، بترتيب حفظك
function lvPages() {
  const ps = new Set();
  for (const i of hifzOrder()) if (lvl[i]) ps.add(pageOf[i]);
  return [...ps];
}
// النصف الأول من الفترة للتسميع مرة واحدة، والباقي لتثبيت الضعيف وإعادة المنسي
const lvDays = n => Math.ceil(n / 2);
const lvPer = (pages, weeks) => Math.ceil(pages / lvDays(weeks * 7));
// نصيب اليوم: ما بقي موزّعًا على ما بقي من أيام التسميع، فلا يضيع ما فات يومًا؛
// وإن فاتت أيام كثيرة لم يزد على مثل النصيب الأول ونصفه ما دام في الفترة متّسع
function lvGoal(t, left, total) {   // t: اليوم، left: ما بقي حتى بدايته، total: محفوظك كله
  const len = lp.e - lp.s + 1, end = lp.s + lvDays(len) - 1, per = d => Math.ceil(left / Math.max(1, d));
  return Math.min(per(end - t + 1), Math.max(per(lp.e - t + 1), Math.ceil(total / lvDays(len) * 1.5)));
}
// now: ما بقي من نصيب اليوم، next: ما تفتحه الآن (منه، أو زيادة عليه إن أتممتَه)، tom: نصيب الغد
function lvPlan() {
  if (!lpOn()) return { goal: 0, done: 0, now: [], next: [], todo: [], tom: 0 };
  const t = today(), ps = lvPages(), todo = ps.filter(p => pageLvl(p) === 1), done = (lp.log[t] || []).length;
  const goal = lvGoal(t, todo.length + done, ps.length), asc = xs => xs.sort((a, b) => a - b), now = asc(todo.slice(0, Math.max(0, goal - done)));
  const tom = lpOn(t + 1) ? lvGoal(t + 1, todo.length - now.length, ps.length) : 0;
  return { goal, done, todo, now, next: now.length ? now : asc(todo.slice(0, Math.max(2, tom))), tom };
}
// مراجعة بلا خطأ: الضعيف يصير متقنًا بعد مرتين في يومين
function lvPass(i) {
  if (lvl[i] === 3) lvl[i] = 4;
  else if (lvl[i] === 4) { lvl[i] = 5; ivl[i] = 3; }
}
// g: ٥ متقن (يُراجع كل أسبوعين، ثم كل شهر إن ثبت مرة أخرى)، ٣ ضعيف (كل ٣ أيام)، ٢ نسيته (يُعاد حفظه قبل الجديد)
function gradePage(p, g) {
  const t = today(), [f, e] = pageB[p - 1], ids = [];
  for (let i = f; i <= e; i++) if (lvl[i]) ids.push(i);
  if (!ids.length) return;
  const was = pageLvl(p), old = lvOld(p);
  if (was === g && old) return lvUndo(p);
  const s = old || { t, ids: ids.map(i => [i, state[i], rev[i], ivl[i], lvl[i]]), v: 0, h: [], log: false };
  const H = new Set(hifzLog[t] || []);
  ids.forEach(i => {
    const l = lvl[i], h = state[i] & 1, seen = rev[i] === t;
    if (g === 2) { state[i] &= ~1; rev[i] = 0; ivl[i] = 0; lvl[i] = 2; H.delete(i); return; }
    if (l > 2 && !seen) { revLog[t] = (revLog[t] || 0) + 1; s.v++; }   // مراجعة؛ أما أول تثبيت فليس مراجعة ولا حفظًا جديدًا
    if (l === 2 && !old) { H.add(i); s.h.push(i); }                      // كان منسيًا فأُعيد حفظه
    state[i] |= 1; rev[i] = t; lvl[i] = g;
    if (g === 3) { ivl[i] = 1; return; }
    const k = l === 5 && !seen ? 4 : 3;
    if (!(h && (l === 1 || l === 5) && cyc(i) >= RCYC[k])) ivl[i] = k;   // موعد أبعد اخترتَه من قبل يبقى
  });
  if (H.size) hifzLog[t] = [...H]; else delete hifzLog[t];
  if (was === 1) { const a = lp.log[t] || (lp.log[t] = []); if (!a.includes(p)) { a.push(p); s.log = true; } }
  lvSnap.set(p, s);
  lvChanged(p);
}
function lvUndo(p) {
  const s = lvOld(p), t = today(); if (!s) return;
  lvSnap.delete(p);
  s.ids.forEach(([i, st, r, c, l]) => { state[i] = st; rev[i] = r; ivl[i] = c; lvl[i] = l; });
  if (s.v) { revLog[t] = (revLog[t] || 0) - s.v; if (revLog[t] <= 0) delete revLog[t]; }
  if (s.h.length && hifzLog[t]) { hifzLog[t] = hifzLog[t].filter(i => !s.h.includes(i)); if (!hifzLog[t].length) delete hifzLog[t]; }
  if (s.log && lp.log[t]) { lp.log[t] = lp.log[t].filter(q => q !== p); if (!lp.log[t].length) delete lp.log[t]; }
  lvChanged(p);
}
let lvNextT = null;
function lvChanged(p) {
  save(); refreshAll();
  document.querySelectorAll(`.gr[data-p="${p}"]`).forEach(el => { el.outerHTML = gradeBtns(p); });
  if (screen !== 'reader') return;
  repaintPages(); startReadTimer();
  // ثُبّتت الصفحتان المعروضتان: إلى ما بقي من نصيب اليوم، أو إلى ما بعده إن كنتَ تزيد عليه
  clearTimeout(lvNextT);
  const vis = visiblePages(), pl = lvPlan(), over = pl.done > pl.goal;
  if (readerMode !== 'lvl' || tsIsOpen() || !vis.includes(p) || pageLvl(p) === 1 || vis.some(q => pageLvl(q) === 1)) return;
  lvNextT = setTimeout(() => { if (screen === 'reader' && readerMode === 'lvl' && !tsIsOpen() && (lvToday.length || over) && lvNext.length && visiblePages().join() === vis.join() && !vis.some(q => pageLvl(q) === 1)) openReader(lvNext[0], 'lvl'); }, 700);
}
// أزرار المستوى: في تذييل الصفحة، وتحت نتيجة التسميع. sug: اقتراح التطبيق من أخطائك
function gradeBtns(p, sug = 0) {
  const now = pageLvl(p);
  return `<span class="gr" data-p="${p}">` + LV_ACTS.map(([g, n]) =>
    `<button data-g="${g}" class="g${g}${now === g ? ' on' : sug === g && now === 1 ? ' sug' : ''}" aria-pressed="${now === g}" title="صفحة ${ar(p)}: ${n}${now === g && lvOld(p) ? ' (اضغط للتراجع)' : ''}"><i></i>${n}</button>`).join('') + '</span>';
}
document.addEventListener('click', e => { const b = e.target.closest('.gr [data-g]'); if (b) gradePage(+b.closest('.gr').dataset.p, +b.dataset.g); });
function lvCell(p) {
  const { goal, done } = lvPlan(), on = readerMode === 'lvl' && p % 2 && goal;
  return `<div class="rcell"><div class="rmain">${pageLvl(p) ? gradeBtns(p) : ''}</div><div class="rextra">${on ? `<span class="${done >= goal ? 'ok' : 'rfree'}" title="ما ثبّتَّ حاله اليوم من نصيب اليوم">${done >= goal ? '✓ ' : ''}${ar(done)} / ${ar(goal)}</span>` : ''}</div></div>`;
}
// بعد التسميع بالصوت: الصفحات التي سمّعتَها كاملة، ومعها اقتراح من أخطائك والتلميحات التي احتجتَ إليها
function lvSuggest() {
  const heard = new Set([...tsAll.done, ...tsAll.bad]), out = [];
  [...new Set([...heard].filter(i => lvl[i] === 1).map(i => pageOf[i]))].sort((a, b) => a - b).forEach(p => {
    const ids = pageAyat([p]).filter(i => lvl[i] === 1);
    if (!ids.every(i => heard.has(i))) return;
    const on = new Set(ids), m = tsAll.errs.reduce((n, x) => n + (!on.has(x.i) || x.cls === 'unheard' ? 0 : x.fixed && !x.big ? .5 : 1), 0) + (tsAll.hint || []).filter(i => on.has(i)).length;
    out.push({ p, g: m < 1 ? 5 : m <= 3 ? 3 : 2 });
  });
  return out;
}
function lvRows(xs) {
  if (!xs.length) return;
  $('tsSum').insertAdjacentHTML('beforeend', '<div class="lvs">' + xs.map(x => `<div class="lvr" data-p="${x.p}" data-g="${x.g}"><b>ص ${ar(x.p)}</b>${gradeBtns(x.p, x.g)}</div>`).join('') +
    (xs.length > 1 ? `<button class="btn" id="lvAll">${icon('check')}اعتمد الاقتراح</button>` : '') + '</div>');
}
$('tsSum').addEventListener('click', e => {
  if (!e.target.closest('#lvAll')) return;
  e.target.closest('#lvAll').remove();
  $('tsSum').querySelectorAll('.lvr').forEach(r => { if (pageLvl(+r.dataset.p) === 1) gradePage(+r.dataset.p, +r.dataset.g); });
});

// بطاقة الرئيسية
function lvCard() {
  const { goal, done, now, next, tom } = lvPlan();
  lvToday = now; lvNext = next;
  $('planLvl').hidden = !goal;
  if (!goal) return;
  planRow('planLvl', { n: () => done, unit: safahat }, goal, now.length ? `<span class="tgt">${describePages(now)}</span>` : lvDone(tom), !now.length);
  $('hLvOpen').parentElement.hidden = !next.length;
  $('hLvOpen').textContent = now.length ? 'افتح في المصحف' : 'زِد';
}
$('hLvOpen').onclick = $('lvOpen').onclick = () => lvNext.length && openReader(lvNext[0], 'lvl');

// ---------- الشاشة ----------
let lvEdit = false, lvDir = 'b', lvAnchor = -1, lvW = 0, lvX = 6, lvOwn = false, lvKeep = false;   // lvKeep: اخترتَ المدة بنفسك فلا تتغيّر مع المقدار؛ lvW الأسابيع المختارة، وlvX المدة المفتوحة، وlvOwn هل هي المختارة
const lvSel = new Uint8Array(TOTAL);
const WEEKS = [2, 3, 4], WK_MAX = 30, wkTxt = w => plural(w, 'أسبوع واحد', 'أسبوعان', 'أسابيع', 'أسبوعًا');
const lpWeeks = () => Math.ceil((lp.e - lp.s + 1) / 7);
function lvEditOpen() {
  lvEdit = true; lvDir = hDir; lvAnchor = -1; lvReached = null; lvKeep = lpOn(); lvPopShut();
  lvW = lpOn() ? lpWeeks() : 0; lvOwn = lvW > 0 && !WEEKS.includes(lvW); if (lvOwn) lvX = lvW;
  const any = lvl.some(x => x);
  for (let i = 0; i < TOTAL; i++) lvSel[i] = any ? +(lvl[i] > 0) : state[i] & 1;   // أول مرة: ما سجّلتَه محفوظًا من قبل
  $('lvSura').value = ''; $('lvAyah').value = '';
}
function levelScreen() {
  if (!lvEdit && !lvl.some(x => x)) lvEditOpen();
  $('lvPick').hidden = !lvEdit; $('lvRun').hidden = lvEdit;
  if (lvEdit) drawLvPick(); else drawLvRun();
}
// ١) ما وصلتَ إليه
const sEnd = s => start[s] + SURAS[s - 1][1] - 1, sPut = (s, v) => lvSel.fill(v, start[s], sEnd(s) + 1);
const sCount = s => { let c = 0; for (let i = start[s]; i <= sEnd(s); i++) c += lvSel[i]; return c; };
function lvSpan(s) {   // [أول آية، آخر آية] إن كان المحدد من السورة متصلًا
  let f = 0, t = 0;
  for (let i = start[s]; i <= sEnd(s); i++) if (lvSel[i]) { if (!f) f = ayahOf(i); else if (t !== ayahOf(i) - 1) return null; t = ayahOf(i); }
  return f ? [f, t] : null;
}
const lvRange = s => { const r = lvSpan(s); return r && (r[0] === r[1] ? ar(r[0]) : `${ar(r[0])}–${ar(r[1])}`); };
function drawLvPick() {
  $('lvDir').querySelectorAll('[data-d]').forEach(b => b.classList.toggle('on', b.dataset.d === lvDir));
  const order = SURAS.map((_, k) => lvDir === 'b' ? 114 - k : k + 1);
  $('lvSuras').innerHTML = order.map(s => {
    const n = SURAS[s - 1][1]; let c = 0;
    for (let i = start[s]; i < start[s] + n; i++) c += lvSel[i];
    return `<button class="t${c === n ? ' all' : ''}" data-s="${s}" aria-pressed="${c > 0}" style="--c:${c ? Math.max(12, c / n * 100).toFixed(1) : 0}%"><span class="nm">${SURAS[s - 1][0]}</span>${c && c < n ? `<span class="mt">${lvRange(s) || `${ar(c)} / ${ar(n)}`}</span>` : ''}</button>`;
  }).join('');
  const ps = new Set(), run = lpOn();
  for (let i = 0; i < TOTAL; i++) if (lvSel[i]) ps.add(pageOf[i]);
  const todo = [...ps].filter(p => pageAyat([p]).some(i => lvSel[i] && lvl[i] < 2)).length || (run ? 0 : ps.size);
  const per = w => run ? Math.ceil(todo / Math.max(1, lp.s + lvDays(w * 7) - today())) : lvPer(todo, w);
  if (!lvW) {   // أقصر مدة لا يزيد نصيب اليوم فيها على نصف جزء
    lvW = 2; while (lvW < WK_MAX && per(lvW) > 10) lvW++;
    lvOwn = !WEEKS.includes(lvW); if (lvOwn) lvX = lvW;
  }
  $('lvCnt').textContent = ps.size ? safahat(ps.size) : '';
  const gone = w => run && lp.s + w * 7 - 1 < today(), txt = w => `<b>${wkTxt(w)}</b><span class="${per(w) > 15 ? 'red' : ''}">${ps.size ? `${safahat(per(w))} يوميًا` : '&nbsp;'}</span>`;
  $('lvWeeks').innerHTML = WEEKS.map(w => { const on = !lvOwn && w === lvW; return `<button data-w="${w}" class="wk${on ? ' on' : ''}" aria-pressed="${on}"${gone(w) ? ' disabled' : ''}>${txt(w)}</button>`; }).join('') +
    `<div class="wk wkx${lvOwn ? ' on' : ''}"><button data-x="-1" title="أسبوع أقل" aria-label="أسبوع أقل"${lvX <= 1 || gone(lvX - 1) ? ' disabled' : ''}>−</button><button data-w="x" aria-pressed="${lvOwn}">${txt(lvX)}</button><button data-x="1" title="أسبوع أكثر" aria-label="أسبوع أكثر"${lvX >= WK_MAX ? ' disabled' : ''}>+</button></div>`;
  $('lvStart').textContent = run ? 'تمّ' : 'ابدأ'; $('lvStart').disabled = !ps.size;
  $('lvCancel').hidden = !lvl.some(x => x);
}
$('lvDir').onclick = e => { const b = e.target.closest('[data-d]'); if (!b) return; lvDir = b.dataset.d; lvAnchor = -1; if ($('lvSura').value) lvReach(); else drawLvPick(); };
$('lvSura').innerHTML = '<option value="">اختر السورة</option>' + SURAS.map((x, k) => `<option value="${k + 1}">${ar(k + 1)}. ${x[0]}</option>`).join('');
let lvReached = null;
// «من الناس إلى البقرة ٥٠»: السور بينهما كاملة، ومن الأخيرة إلى الآية
function lvReach() {
  const s = +$('lvSura').value; if (!s) return;
  const n = SURAS[s - 1][1], a = Math.min(n, Math.max(1, +$('lvAyah').value || n));
  $('lvAyah').max = n; $('lvAyah').value = a;
  // ما أضفتَه بيدك من سور أخرى يبقى: يُرفع المدى السابق وحده ثم يوضع الجديد
  if (lvReached) lvReached.forEach(i => { lvSel[i] = 0; });
  lvReached = [];
  for (let i = 0; i < TOTAL; i++) { const q = suraOf[i]; if (q === s ? ayahOf(i) <= a : lvDir === 'b' ? q > s : q < s) { if (!lvSel[i]) lvReached.push(i); lvSel[i] = 1; } }
  if (!lvKeep) lvW = 0;
  drawLvPick();
}
$('lvSura').onchange = () => { $('lvAyah').value = ''; lvReach(); };
$('lvAyah').onchange = lvReach;
$('lvSuras').onclick = e => {
  const b = e.target.closest('[data-s]'); if (!b) return;
  const s = +b.dataset.s;
  if (e.shiftKey && lvAnchor > 0) for (let q = Math.min(s, lvAnchor); q <= Math.max(s, lvAnchor); q++) sPut(q, 1);
  else if (pageOf[sEnd(s)] - pageOf[start[s]] >= 2) { lvAnchor = s; lvPopOpen(s); return; }   // السورة الطويلة: كلها أو جزء منها
  else sPut(s, sCount(s) === SURAS[s - 1][1] ? 0 : 1);
  lvAnchor = s; lvPicked();
  $('lvSuras').querySelector(`[data-s="${s}"]`).focus({ preventScroll: true });
};
function lvPicked() {
  if (!lvKeep) lvW = 0;
  const y = scrollY; drawLvPick(); scrollTo({ top: y, behavior: 'instant' });
}
// نافذة السورة الطويلة: كلها، أو من آية إلى آية، أو صفحات منها بالضغط والسحب
let lvPopS = 0, lvDrag = null;
function lvPopShut() { lvPopS = 0; lvDrag = null; $('lvPop').hidden = true; }
function lvPopOpen(s) {
  if (lvPopS === s) { lvPopShut(); return; }
  lvPopS = s; $('lvPop').hidden = false; drawLvPop();
  const el = $('lvPop'), t = $('lvSuras').querySelector(`[data-s="${s}"]`).getBoundingClientRect(), w = el.offsetParent.getBoundingClientRect();
  const low = innerHeight - document.querySelector('.lvgo').offsetHeight, H = el.offsetHeight, top = t.bottom + 8 + H > low && t.top - 8 - H > 0 ? t.top - 8 - H : t.bottom + 8;
  el.style.top = top - w.top + 'px';
  el.style.left = Math.max(0, Math.min(w.width - el.offsetWidth, (t.left + t.right) / 2 - w.left - el.offsetWidth / 2)) + 'px';
  if (top + H > low) scrollBy({ top: top + H - low + 8, behavior: 'instant' });
  const r = lvSpan(s); if (!r) $('lvTo').focus({ preventScroll: true });
}
function drawLvPop() {
  const s = lvPopS, n = SURAS[s - 1][1], c = sCount(s), r = lvSpan(s);
  $('lvPopT').textContent = `سورة ${SURAS[s - 1][0]}`;
  $('lvAllS').classList.toggle('on', c === n); $('lvNone').hidden = !c;
  $('lvFrom').max = $('lvTo').max = n; $('lvTo').placeholder = ar(n);
  $('lvFrom').value = r ? r[0] : c ? '' : 1; $('lvTo').value = r ? r[1] : '';
  let html = '';
  for (let p = pageOf[start[s]]; p <= pageOf[sEnd(s)]; p++) {
    const ids = lvPopIds(p), k = ids.reduce((x, i) => x + lvSel[i], 0);
    html += `<button class="pg" data-p="${p}" aria-pressed="${k > 0}" title="${ar(ayahOf(ids[0]))}–${ar(ayahOf(ids[ids.length - 1]))}" style="--c:${k ? Math.max(20, k / ids.length * 100) : 0}%">${ar(p)}</button>`;
  }
  $('lvPopG').innerHTML = html;
}
const lvPopIds = p => pageAyat([p]).filter(i => suraOf[i] === lvPopS);
function lvPopSet(fn) { fn(lvPopS); drawLvPop(); lvPicked(); }
$('lvAllS').onclick = () => { lvPopSet(s => sPut(s, 1)); lvPopShut(); };
$('lvNone').onclick = () => lvPopSet(s => sPut(s, 0));
$('lvFrom').onchange = $('lvTo').onchange = e => {
  const n = SURAS[lvPopS - 1][1], cl = v => Math.min(n, Math.max(1, v)), f = cl(+$('lvFrom').value || 1);
  if (!$('lvTo').value && e.target === $('lvFrom')) return;   // ينتظر «إلى»
  const t = Math.max(f, cl(+$('lvTo').value || n));
  lvPopSet(s => { sPut(s, 0); lvSel.fill(1, start[s] + f - 1, start[s] + t); });
};
$('lvPop').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.target.dispatchEvent(new Event('change')); lvPopShut(); } });
$('lvPopG').addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-p]'); if (!b || e.button) return;
  e.preventDefault();
  const p = +b.dataset.p;
  lvDrag = { from: p, at: 0, v: lvPopIds(p).every(i => lvSel[i]) ? 0 : 1, base: lvSel.slice() };
  lvDragTo(p);
});
function lvDragTo(p) {
  if (p === lvDrag.at) return;
  lvDrag.at = p; lvSel.set(lvDrag.base);
  for (let q = Math.min(p, lvDrag.from); q <= Math.max(p, lvDrag.from); q++) lvPopIds(q).forEach(i => { lvSel[i] = lvDrag.v; });
  drawLvPop();
}
window.addEventListener('pointermove', e => {
  if (!lvDrag) return;
  const b = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('#lvPopG [data-p]'); if (b) lvDragTo(+b.dataset.p);
});
window.addEventListener('pointerup', () => { if (lvDrag) { lvDrag = null; lvPicked(); } });
document.addEventListener('pointerdown', e => { if (lvPopS && !e.target.closest('#lvPop') && !e.target.closest(`#lvSuras [data-s="${lvPopS}"]`)) lvPopShut(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && lvPopS) lvPopShut(); });
$('lvWeeks').onclick = e => {
  const b = e.target.closest('[data-w],[data-x]'); if (!b) return;
  if (b.dataset.x) lvX = Math.min(WK_MAX, Math.max(1, lvX + +b.dataset.x));
  lvOwn = b.dataset.w === 'x' || !!b.dataset.x;
  lvW = lvOwn ? lvX : +b.dataset.w; lvKeep = true;
  drawLvPick();
  $('lvWeeks').querySelector(b.dataset.x ? `[data-x="${b.dataset.x}"]` : `[data-w="${b.dataset.w}"]`).focus({ preventScroll: true });
};
$('lvCancel').onclick = () => { lvEdit = false; lvPopShut(); levelScreen(); };
$('lvStart').onclick = () => {
  const t = today();
  for (let i = 0; i < TOTAL; i++) if (!lvSel[i]) lvl[i] = 0; else if (!lvl[i]) lvl[i] = 1;
  if (!lpOn()) {
    if (lp.s && !lp.n) lp.past.push([lp.s, lp.e]);
    lp = { ...LP0(), s: t, e: t + lvW * 7 - 1, past: lp.past };
  } else if (lvW !== lpWeeks()) lp.e = Math.max(t, lp.s + lvW * 7 - 1);
  lvSnap.clear(); lvEdit = false; lvPopShut();
  save(); refreshAll(); scrollTo(0, 0);
};
// ٢) الفترة ونتيجتها
function drawLvRun() {
  const t = today(), on = lpOn(), { goal, done, now, next, tom } = lvPlan(), ps = lvPages(), n = [0, 0, 0, 0, 0, 0];
  const at = new Map(ps.map(p => [p, pageLvl(p)]));
  at.forEach(v => n[v]++);
  $('lvDay').textContent = on ? `اليوم ${ar(t - lp.s + 1)} من ${ar(lp.e - lp.s + 1)}` : 'مستوى حفظك';
  const KEYS = [5, 3, 2, 1];
  $('lvBar').innerHTML = KEYS.map(k => n[k] ? `<i class="v${k}" style="flex:${n[k]}" title="${LV_NAME[k]}: ${safahat(n[k])}"></i>` : '').join('');
  $('lvKey').innerHTML = KEYS.map(k => `<span><i class="v${k}"></i><b>${ar(n[k])}</b>${LV_NAME[k]}</span>`).join('');
  $('lvNow').hidden = !goal;
  if (goal) {
    $('lvNowTxt').innerHTML = now.length ? `<span class="tgt">${describePages(now)}</span>` : lvDone(tom);
    $('lvNowN').innerHTML = `<b>${ar(done)}</b> / ${ar(goal)}`;
    $('lvNowBtns').hidden = !next.length; $('lvOpen').textContent = now.length ? 'افتح في المصحف' : 'زِد';
  }
  // كل صفحة مربع: يمتلئ بقدر قوّتها
  const rows = new Map(), inDay = new Set(now);
  ps.forEach(p => { const j = juzOf[pageB[p - 1][0]]; if (!rows.has(j)) rows.set(j, []); rows.get(j).push(p); });
  $('lvGrid').innerHTML = [...rows].map(([j, qs]) => `<div class="lvj"><span title="الجزء ${ar(j)}">${ar(j)}</span><div>${qs.sort((a, b) => a - b).map(p =>
    `<button class="pg v${at.get(p)}${inDay.has(p) ? ' now' : ''}" data-p="${p}" title="صفحة ${ar(p)}، ${SURAS[suraOf[pageAyat([p]).find(i => lvl[i])] - 1][0]}: ${LV_NAME[at.get(p)]}">${ar(p)}</button>`).join('')}</div></div>`).join('');
  $('lvNewRow').hidden = !on; $('lvNew').checked = lp.n;
  $('lvStop').hidden = $('lvChange').hidden = !on;
  $('lvMore').hidden = on || !lp.s || !(n[1] + n[2] + n[3]);
  $('lvAgain').hidden = on;
}
$('lvGrid').onclick = e => { const b = e.target.closest('[data-p]'); if (b) openReader(+b.dataset.p, 'lvl'); };
$('lvChange').onclick = $('lvAgain').onclick = () => { lvEditOpen(); levelScreen(); scrollTo(0, 0); };
$('lvNew').onchange = e => {
  const t = today();
  if (e.target.checked && lp.s < t) lp.past.push([lp.s, t - 1]);   // ما مضى من أيام التوقّف لا يقطع المداومة
  lp.n = e.target.checked; save(); refreshAll();
};
$('lvStop').onclick = () => {
  const t = today();
  if (lp.s === t) lp = { ...LP0(), past: lp.past }; else lp.e = t - 1;
  save(); refreshAll();
};
$('lvMore').onclick = () => {
  const t = today();
  if (lp.e < t - 1 && !lp.n) { lp.past.push([lp.s, lp.e]); lp.s = t; lp.e = t + 6; }   // انقطعت أيامًا: الأسبوع من اليوم
  else lp.e = Math.max(lp.e, t - 1) + 7;
  save(); refreshAll();
};

// ======================================================================
//  الخريطة
// ======================================================================
let view = 'suras';
try { view = localStorage.getItem(KEY + '.view') || 'suras'; } catch (e) {}
if (!GROUPS[view] || view === 'pages') view = 'suras';   // عرض الصفحات أُزيل من الخريطة (يبقى للوحة صفحة المصحف)
const mapEl = $('map');
let blkEls = [];

function tile(k) {
  if (view === 'suras') {
    const s = SURAS[k];
    return `<button class="t" data-g="${k}"><span class="no">${ar(k + 1)}</span><span class="nm">${s[0]}</span><span class="mt">${ayat(s[1])}</span></button>`;
  }
  if (view === 'juz') {
    return `<button class="t" data-g="${k}"><span class="nm">${ar(k + 1)}</span><span class="mt">${GROUPS.juz[k].meta.replace('سورة ', '')}</span></button>`;
  }
  return `<button class="t" data-g="${k}">${ar(k + 1)}</button>`;
}
// ما تلوّنه الخريطة وما تسجّله: الحفظ والتفسير، أو مستوى الحفظ. إن لم تختر فالمستوى متى بدأتَ تحديده
let mapBy = null;
try { mapBy = localStorage.getItem(KEY + '.mapby'); } catch (e) {}
const byLvl = () => mapBy === 'lvl' || mapBy !== 'hifz' && lvl.some(x => x);
function lvCount(from, to) {   // [محفوظ بلا مستوى، لم يُثبَّت، نسيته، ضعيف، ، متقن]
  const c = [0, 0, 0, 0, 0, 0];
  for (let i = from; i <= to; i++) { const l = lvl[i]; if (l) c[l === 4 ? 3 : l]++; else if (state[i] & 1) c[0]++; }
  return c;
}
function drawMapBy() {
  const by = byLvl();
  ['mapScreen', 'bulk', 'sheet'].forEach(id => $(id).classList.toggle('bylvl', by));
  document.querySelectorAll('.mapby button').forEach(b => { b.classList.toggle('on', (b.dataset.m === 'lvl') === by); b.setAttribute('aria-pressed', (b.dataset.m === 'lvl') === by); });
  const any = lvl.some(x => x), { goal, done } = lvPlan(), el = $('mapLv');
  el.hidden = !by || (any && !goal);
  el.textContent = any ? `تسميع اليوم ${ar(done)} / ${ar(goal)}` : 'حدّد ما وصلتَ إليه';
}
document.querySelectorAll('.mapby').forEach(el => el.addEventListener('click', e => {
  const b = e.target.closest('[data-m]'); if (!b) return;
  mapBy = b.dataset.m;
  try { localStorage.setItem(KEY + '.mapby', mapBy); } catch (err) {} deskSave();
  refreshAll(); refreshSheet();
}));
$('mapLv').onclick = () => showScreen('level');
$('lvMap').onclick = () => { mapBy = 'lvl'; try { localStorage.setItem(KEY + '.mapby', mapBy); } catch (e) {} deskSave(); showScreen('mapScreen'); refreshAll(); };
// مستوى آيات حددتَها في الخريطة: تصحيح لما تعرفه من حالها، فلا يُحسب مراجعةً ولا حفظًا جديدًا. ١ = لم يُثبَّت بعد، ٠ = ليس من محفوظك
function gradeAyat(ids, g) {
  const t = today(), ps = [...new Set(ids.map(i => pageOf[i]))], was = ps.map(pageLvl), H = new Set(hifzLog[t] || []);
  ids.forEach(i => {
    const l = lvl[i], h = state[i] & 1;
    if (g === 1) { lvl[i] = 1; return; }
    if (g === 0 || g === 2) { state[i] &= ~1; rev[i] = 0; ivl[i] = 0; lvl[i] = g; H.delete(i); return; }
    state[i] |= 1; lvl[i] = g;
    if (!h || l < 3) rev[i] = t;
    if (g === 3) ivl[i] = 1; else if (!(h && cyc(i) >= RCYC[3])) ivl[i] = 3;
  });
  if (H.size) hifzLog[t] = [...H]; else delete hifzLog[t];
  ps.forEach((p, k) => {   // وما ثُبّت من الصفحات هنا يُحسب من نصيب اليوم
    const now = pageLvl(p), log = lp.log[t] || [];
    lvSnap.delete(p);
    if (was[k] === 1 && now > 1 && lpOn()) { if (!log.includes(p)) (lp.log[t] ||= []).push(p); }
    else if (now < 2 && log.includes(p)) { lp.log[t] = log.filter(q => q !== p); if (!lp.log[t].length) delete lp.log[t]; }
  });
}
function renderMap() {
  const groups = GROUPS[view];
  let html = '';
  if (view === 'pages') {
    const rows = [];
    groups.forEach((g, k) => (rows[juzOf[g.from]] ||= []).push(tile(k)));
    html = rows.map((r, j) => r ? `<div class="prow"><span class="jl">${ar(j)}</span><div class="ps">${r.join('')}</div></div>` : '').join('');
  } else html = groups.map((_, k) => tile(k)).join('');
  mapEl.className = view + (picking ? ' picking' : '');
  mapEl.innerHTML = html;
  blkEls = [...mapEl.querySelectorAll('.t')];
  document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  refreshAll();
}
// تمتلئ البطاقة من الأسفل: ذهبي (حفظ وتفسير) ← أزرق (حفظ) ← أحمر (يحتاج إلى مراجعة) ← أخضر (تفسير، يبهت إن قَدُم)
// وفي عرض المستوى: أخضر (متقن) ← ذهبي (ضعيف) ← أزرق (محفوظ لم تحدد مستواه) ← مخطّط (لم يُثبَّت) ← أحمر (نسيته)
function paintBlock(k, by) {
  const g = GROUPS[view][k];
  if (by) {
    const c = lvCount(g.from, g.to), n = g.to - g.from + 1; let at = 0; const st = [];
    [[c[5], 'var(--tf)'], [c[3], 'var(--tb)'], [c[0], 'var(--th)'], [c[1], 'transparent'], [c[2], 'var(--tr)']].forEach(([x, col]) => { if (x) st.push(`${col} ${at / n * 100}% ${(at += x) / n * 100}%`); });
    blkEls[k].style.background = at ? `linear-gradient(to top, ${st.join(', ')}${at < n ? `, var(--tile) ${at / n * 100}%` : ''}), var(--hatch)` : '';
    blkEls[k].classList.toggle('full', c[5] === n);
    return;
  }
  let gold = 0, blue = 0, red = 0, claim = 0, green = 0, fade = 0;
  for (let i = g.from; i <= g.to; i++) {
    const s = state[i];
    if (lvl[i] === 1) claim++;
    else if (s & 1) { if (isDue(i)) red++; else if (s === 3) gold++; else blue++; }
    else if (s === 2) { green++; fade += tfFade(i); }
  }
  const tfC = green ? `color-mix(in srgb, var(--tf) ${Math.round(100 - 60 * fade / green)}%, var(--tile))` : 'var(--tf)';
  const n = g.to - g.from + 1, p1 = gold / n * 100, p2 = p1 + blue / n * 100, p3 = p2 + red / n * 100, pc = p3 + claim / n * 100, p4 = pc + green / n * 100;
  blkEls[k].style.background = p4 === 0 ? '' :
    `linear-gradient(to top, var(--tb) 0 ${p1}%, var(--th) ${p1}% ${p2}%, var(--tr) ${p2}% ${p3}%, transparent ${p3}% ${pc}%, ${tfC} ${pc}% ${p4}%, var(--tile) ${p4}%)` + (claim ? ', var(--hatch)' : '');
  blkEls[k].classList.toggle('full', gold === n);
}
$('views').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  view = b.dataset.v;
  try { localStorage.setItem(KEY + '.view', view); } catch (e) {}
  picked.clear();
  renderMap();
});

// ---------- التحديد المتعدد ----------
let picking = false, picked = new Set(), pickAnchor = -1, pdrag = null, lastPtr = 'mouse';
const UNITS = { suras: ['سورة واحدة', 'سورتان', 'سور', 'سورة', 'السور'], pages: ['صفحة واحدة', 'صفحتان', 'صفحات', 'صفحة', 'الصفحات'], juz: ['جزء واحد', 'جزآن', 'أجزاء', 'جزءًا', 'الأجزاء'] };
const units = n => { const u = UNITS[view]; return plural(n, u[0], u[1], u[2], u[3]); };

function setPicking(on) {
  picking = on;
  if (!on) picked.clear();
  mapEl.classList.toggle('picking', on);
  $('bulk').classList.toggle('on', on);
  document.body.classList.toggle('bulk-on', on);
  refreshBulk();
}
$('bDone').onclick = () => setPicking(false);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && picking && cur < 0) setPicking(false); });

function pickedAyat() {
  const ids = [];
  picked.forEach(k => { const g = GROUPS[view][k]; for (let i = g.from; i <= g.to; i++) ids.push(i); });
  return ids;
}
function refreshBulk() {
  blkEls.forEach((el, k) => el.classList.toggle('picked', picked.has(k)));
  if (!picking) return;
  const ids = pickedAyat(), n = picked.size;
  $('bCnt').textContent = n ? `المحدد: ${units(n)} (${ayat(ids.length)})`
    : `اضغط على ${UNITS[view][4]} التي تريد تسجيلها، أو اسحب عليها بالفأرة، أو اكتب نطاقًا من رقم إلى رقم`;
  document.querySelectorAll('[data-bact], #bulk [data-lg]').forEach(b => b.disabled = !n);
  const all = bit => ids.length && ids.every(i => state[i] & bit);
  document.querySelector('[data-bact="1"]').lastChild.textContent = all(1) ? 'إلغاء الحفظ' : 'حفظ';
  document.querySelector('[data-bact="2"]').lastChild.textContent = all(2) ? 'إلغاء التفسير' : 'قرأتُ التفسير';
  $('bRev').disabled = !ids.some(i => state[i] & 1);
  drawIvlSel($('bIvl'), ids);
  $('bClear').disabled = !n;
  const max = GROUPS[view].length;
  $('bFrom').max = $('bTo').max = max;
  $('bFrom').placeholder = '١'; $('bTo').placeholder = ar(max);
}
function pickRange(a, b, adding) {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  for (let k = lo; k <= hi; k++) adding ? picked.add(k) : picked.delete(k);
}
// الضغط المطوّل (٤٥٠ م.ث) على بطاقة يبدأ التحديد المتعدد بها؛ ثم تُضاف البطاقات بالضغط أو السحب
let hold = null, skipClick = false;
const cancelHold = () => { if (hold) { clearTimeout(hold.timer); hold.el.classList.remove('holding'); hold = null; } };
mapEl.addEventListener('pointerdown', e => {
  lastPtr = e.pointerType;
  const t = e.target.closest('.t');
  if (!picking && t && e.button === 0) {
    const k = +t.dataset.g;
    t.classList.add('holding');
    hold = { el: t, x: e.clientX, y: e.clientY, timer: setTimeout(() => {
      cancelHold(); skipClick = true;
      setPicking(true);
      pdrag = { start: k, adding: true, base: new Set() };
      pickAnchor = k; picked.add(k); refreshBulk();
    }, 450) };
    return;
  }
  if (!picking || !t || e.pointerType !== 'mouse') return;
  e.preventDefault();
  const k = +t.dataset.g;
  if (e.shiftKey && pickAnchor >= 0) { pickRange(pickAnchor, k, true); refreshBulk(); return; }
  pdrag = { start: k, adding: !picked.has(k), base: new Set(picked) };
  pickAnchor = k;
  picked = new Set(pdrag.base); pickRange(k, k, pdrag.adding); refreshBulk();
});
window.addEventListener('pointermove', e => {
  if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8) cancelHold();
  if (!pdrag) return;
  const t = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.t');
  if (!t) return;
  picked = new Set(pdrag.base); pickRange(pdrag.start, +t.dataset.g, pdrag.adding); refreshBulk();
});
window.addEventListener('pointerup', () => { pdrag = null; cancelHold(); });
mapEl.addEventListener('click', e => {
  const b = e.target.closest('.t'); if (!b) return;
  const k = +b.dataset.g;
  if (skipClick) { skipClick = false; return; }   // نهاية ضغطٍ مطوّل، لا فتح للوحة
  if (!picking) { openSheet(k); return; }
  if (lastPtr === 'mouse') return;
  picked.has(k) ? picked.delete(k) : picked.add(k);
  pickAnchor = k; refreshBulk();
});
$('bRange').onclick = () => {
  const max = GROUPS[view].length;
  const a = Math.max(1, Math.min(max, +$('bFrom').value || 1)), b = Math.max(1, Math.min(max, +$('bTo').value || a));
  pickRange(a - 1, b - 1, true); refreshBulk();
};
$('bClear').onclick = () => { picked.clear(); refreshBulk(); };
document.querySelectorAll('[data-bact]').forEach(b => b.addEventListener('click', () => {
  applyAct(pickedAyat(), +b.dataset.bact); picked.clear(); save(); refreshAll();
}));
document.querySelectorAll('#bulk [data-lg]').forEach(b => b.addEventListener('click', () => { gradeAyat(pickedAyat(), +b.dataset.lg); picked.clear(); save(); refreshAll(); }));
$('bRev').onclick = () => { applyReview(pickedAyat()); picked.clear(); save(); refreshAll(); };
$('bIvl').onchange = e => { applyIvl(pickedAyat(), +e.target.value); save(); refreshAll(); };

// ---------- تطبيق التسجيل (مشترك) ----------
function applyAct(ids, act) {
  let op;
  if (act === 0) op = () => 0;
  else if (act === 3) op = () => 3;
  else op = ids.every(i => state[i] & act) ? v => v & ~act : v => v | act;
  // ما يُسجَّل من الخريطة محفوظٌ سابق؛ وما يُسجَّل من الرئيسية أو المصحف حفظٌ جديد يُحسب في ورد اليوم
  const t = today(), fresh = screen !== 'mapScreen';
  const todayH = new Set(hifzLog[t] || []);
  ids.forEach(i => {
    const was = state[i] & 1, was2 = state[i] & 2;
    state[i] = op(state[i]);
    if (!(state[i] & 1)) { rev[i] = 0; ivl[i] = 0; todayH.delete(i); if (was || act === 0) lvl[i] = 0; }
    else if (!was) {
      rev[i] = t; if (fresh) todayH.add(i);
      if (!fresh && !lvl[i] && lpOn()) lvl[i] = 1;    // محفوظ سابق سُجّل أثناء فترة التثبيت: يدخل في تسميعها
      if (lvl[i] === 2) { lvl[i] = 3; ivl[i] = 1; }   // أُعيد حفظه: ضعيف حتى تراجعه مرتين
    }
    if (!(state[i] & 2)) tfd[i] = 0; else if (!was2) tfd[i] = t;
  });
  if (todayH.size) hifzLog[t] = [...todayH]; else delete hifzLog[t];
}
// تُحسب الآية مرة واحدة في اليوم، ولا يُعدّ الحفظ الجديد مراجعة
// موعد المراجعة الخاص: يُطبَّق على المحفوظ من الآيات المحددة فقط
function applyIvl(ids, k) { ids.forEach(i => { if (state[i] & 1) ivl[i] = k; }); }
function drawIvlSel(el, ids) {
  const h = ids.filter(i => state[i] & 1), ks = new Set(h.map(i => ivl[i]));
  el.innerHTML = (ks.size > 1 ? '<option value="" hidden>مواعيد مختلفة</option>' : '') +
    RCYC.map((_, k) => `<option value="${k}">${ivlName(k)}</option>`).join('');
  el.value = ks.size === 1 ? [...ks][0] : '';
  el.disabled = !h.length;
  el.closest('label').title = h.length ? 'موعد مراجعة خاص بالمحفوظ المحدد، بدل الإعداد العام (للمحفوظ القديم الثابت مثلًا)' : 'حدّد آيات محفوظة لتختار موعد مراجعتها';
}
function applyReview(ids) {
  const t = today();
  let n = 0;
  ids.forEach(i => { if ((state[i] & 1) && rev[i] !== t) { rev[i] = t; n++; lvPass(i); } });
  if (n) revLog[t] = (revLog[t] || 0) + n;
  return n;
}

// ---------- التلميح ----------
const tip = $('tip');
function showTip(e, text) {
  if (e.pointerType === 'touch') return;
  tip.textContent = text;
  tip.style.display = 'block';
  tip.style.left = Math.max(8, Math.min(e.clientX - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 8)) + 'px';
  tip.style.top = (e.clientY + 18) + 'px';
}
mapEl.addEventListener('pointermove', e => {
  const b = e.target.closest('.t');
  if (!b) { tip.style.display = 'none'; return; }
  const g = GROUPS[view][+b.dataset.g], c = count(g.from, g.to);
  if (byLvl()) { const v = lvCount(g.from, g.to); showTip(e, [g.title, ...[5, 3, 2, 1].filter(k => v[k]).map(k => `${LV_NAME[k]} ${pct(v[k], c.n)}`)].join(' · ')); return; }
  showTip(e, `${g.title} · حفظ ${pct(c.h, c.n)} · تفسير ${pct(c.f, c.n)}` + (c.d ? ` · ${ayat(c.d)} تحتاج إلى مراجعة` : '') + (c.u ? ` · ${ayat(c.u)} لم تُثبَّت بعد` : ''));
});
mapEl.addEventListener('pointerleave', () => tip.style.display = 'none');

// ======================================================================
//  لوحة الآيات
// ======================================================================
const sheet = $('sheet'), body = $('sBody');
let cur = -1, aEls = [], sel = new Set(), anchor = -1;
let sView = 'suras';   // مجموعة لوحة الآيات (سور/صفحات/أجزاء)، مستقلة عن عرض الخريطة

function openSheet(k, selectDue = false, v = view) {
  sView = v; cur = k; sel.clear(); anchor = -1;
  const g = GROUPS[sView][k];
  $('sTitle').textContent = g.title;
  $('sMeta').textContent = g.meta;
  let html = '', last = 0;
  for (let i = g.from; i <= g.to; i++) {
    if (suraOf[i] !== last && GROUPS[sView] !== GROUPS.suras) {
      html += (last ? '</div>' : '') + `<div class="sname">سورة ${SURAS[suraOf[i] - 1][0]}</div><div class="ayat">`;
    } else if (!last) html += '<div class="ayat">';
    last = suraOf[i];
    html += `<span class="a" data-i="${i}">${ar(ayahOf(i))}</span>`;
    if (selectDue && isDue(i)) sel.add(i);
  }
  body.innerHTML = html + '</div>';
  aEls = [];
  body.querySelectorAll('.a').forEach(el => aEls[+el.dataset.i] = el);
  body.scrollTop = 0;
  $('prev').disabled = k === 0;
  $('next').disabled = k === GROUPS[sView].length - 1;
  sheet.classList.add('open');
  tip.style.display = 'none';
  refreshSheet();
}
function closeSheet() {
  sheet.classList.remove('open'); cur = -1;
  if (screen === 'reader') renderPage();
}
function refreshSheet() {
  if (cur < 0) return;
  const g = GROUPS[sView][cur], c = count(g.from, g.to), t = today(), by = byLvl(), lc = lvCount(g.from, g.to);
  drawMapBy();
  $('gStats').innerHTML = by
    ? [5, 3, 2, 1].map(k => `<span><i class="sw v${k}"></i> ${LV_NAME[k]} ${ar(lc[k])}</span>`).join('') + (lc[0] ? `<span><i class="sw" style="background:var(--hifz)"></i> بلا مستوى ${ar(lc[0])}</span>` : '') :
    `<span><i class="sw" style="background:var(--hifz)"></i> حفظ ${ar(c.h)} / ${ar(c.n)}</span>` +
    `<span><i class="sw" style="background:var(--fahm)"></i> تفسير ${ar(c.f)} / ${ar(c.n)}</span>` +
    `<span><i class="sw" style="background:var(--both)"></i> كلاهما ${ar(c.b)} / ${ar(c.n)}</span>` +
    (c.h ? `<span class="${c.d ? 'red' : ''}">🔁 ${c.d ? `${ayat(c.d)} تحتاج إلى مراجعة` : 'مُراجَعة'} · آخر مراجعة: ${ayyam(t - c.latest)}</span>` : '');
  for (let i = g.from; i <= g.to; i++) {
    const el = aEls[i];
    el.className = by ? `a ${lvl[i] ? `v${lvl[i] === 4 ? 3 : lvl[i]}` : state[i] & 1 ? 's1' : ''}${sel.has(i) ? ' sel' : ''}` : `a s${state[i]}${isDue(i) ? ' due' : ''}${lvl[i] === 1 ? ' claim' : ''}${sel.has(i) ? ' sel' : ''}`;
    el.style.background = !by && state[i] === 2 && tfFade(i) > 0.05 ? `color-mix(in srgb, var(--fahm) ${Math.round(100 - 60 * tfFade(i))}%, var(--none))` : '';
    el.title = `${SURAS[suraOf[i] - 1][0]} ${ar(ayahOf(i))}` + (lvl[i] ? ` · ${LV_NAME[lvl[i]]}` : '') + ((state[i] & 1) ? ` · آخر مراجعة: ${ayyam(t - rev[i])}` + (ivl[i] ? ` · تُراجَع ${cycleName(RCYC[ivl[i]])}` : '') : '') +
      ((state[i] & 2) ? ` · قرأتَ تفسيرها ${ayyam(tfAge(i))}` : '');
  }
  const n = sel.size, ids = [...sel];
  $('cnt').textContent = n ? `المحدد: ${ayat(n)}` : 'حدّد آيات لتسجيلها';
  const all = bit => n && ids.every(i => state[i] & bit);
  document.querySelectorAll('[data-act], #sheet [data-lg]').forEach(b => b.disabled = !n);
  document.querySelector('[data-act="1"]').lastChild.textContent = all(1) ? 'إلغاء الحفظ' : 'حفظ';
  document.querySelector('[data-act="2"]').lastChild.textContent = all(2) ? 'إلغاء التفسير' : 'قرأتُ التفسير';
  $('revBtn').disabled = !ids.some(i => state[i] & 1);
  drawIvlSel($('sIvl'), ids);
  $('sTafsir').hidden = n !== 1;   // تفسير آية واحدة محددة داخل التطبيق
  $('selAll').textContent = n === c.n ? 'إلغاء التحديد' : 'تحديد الكل';
}

let drag = null;
body.addEventListener('pointerdown', e => {
  const a = e.target.closest('.a'); if (!a) return;
  e.preventDefault();
  const i = +a.dataset.i;
  if (e.shiftKey && anchor >= 0) { rangeSel(anchor, i, true); refreshSheet(); return; }
  drag = { start: i, adding: !sel.has(i), base: new Set(sel) };
  anchor = i;
  dragTo(i);
});
function rangeSel(a, b, adding) {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  for (let i = lo; i <= hi; i++) adding ? sel.add(i) : sel.delete(i);
}
function dragTo(i) { sel = new Set(drag.base); rangeSel(drag.start, i, drag.adding); refreshSheet(); }
window.addEventListener('pointermove', e => {
  if (!drag) return;
  const el = document.elementFromPoint(e.clientX, e.clientY);
  if (el && el.classList.contains('a')) dragTo(+el.dataset.i);
});
window.addEventListener('pointerup', () => drag = null);

function afterChange() { sel.clear(); save(); refreshAll(); refreshSheet(); }
document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => { applyAct([...sel], +b.dataset.act); afterChange(); }));
document.querySelectorAll('#sheet [data-lg]').forEach(b => b.addEventListener('click', () => { gradeAyat([...sel], +b.dataset.lg); afterChange(); }));
$('revBtn').onclick = () => { applyReview([...sel]); afterChange(); };
$('sIvl').onchange = e => { applyIvl([...sel], +e.target.value); save(); refreshAll(); refreshSheet(); };
$('selAll').onclick = () => {
  const g = GROUPS[sView][cur];
  if (sel.size === g.to - g.from + 1) sel.clear();
  else for (let i = g.from; i <= g.to; i++) sel.add(i);
  refreshSheet();
};
$('toReader').onclick = () => {
  const g = GROUPS[sView][cur], first = sel.size ? Math.min(...sel) : g.from;
  sheet.classList.remove('open'); cur = -1;
  openReader(pageOf[first], byLvl() && pageLvl(pageOf[first]) ? 'lvl' : 'read');   // ومعها أزرار المستوى
};
$('close').onclick = closeSheet;
$('sTafsir').onclick = () => {
  const i = [...sel][0]; if (i === undefined) return;
  sheet.classList.remove('open'); cur = -1;
  openReader(pageOf[i]);
  setTimeout(() => openTafsir(i), 350);
};
$('prev').onclick = () => cur > 0 && openSheet(cur - 1, false, sView);
$('next').onclick = () => cur < GROUPS[sView].length - 1 && openSheet(cur + 1, false, sView);
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
document.addEventListener('keydown', e => {
  if (cur < 0) return;
  if (e.key === 'Escape') closeSheet();
  else if (e.key === 'ArrowRight') $('prev').click();
  else if (e.key === 'ArrowLeft') $('next').click();
});

// ======================================================================
//  التفسير: اضغط ضغطتين على أي آية في المصحف ليظهر تفسيرها
// ======================================================================
// الميسر مضمَّن في التطبيق؛ وبقية التفاسير تُنزَّل من Quran.com لكل سورة أو كاملة وتُحفظ في IndexedDB
const TAFASIR = [
  { id: 16, name: 'التفسير الميسر', builtin: true },
  { id: 91, name: 'تفسير السعدي' },
  { id: 14, name: 'تفسير ابن كثير' },
  { id: 15, name: 'تفسير الطبري' },
  { id: 90, name: 'تفسير القرطبي' },
  { id: 94, name: 'تفسير البغوي' },
  { id: 93, name: 'التفسير الوسيط' },
];
const tfName = id => TAFASIR.find(t => t.id === id)?.name || '';
let tfId = 16, tfAyah = -1;
try { tfId = +localStorage.getItem(KEY + '.tf') || 16; } catch (e) {}
if (!TAFASIR.some(t => t.id === tfId)) tfId = 16;

// مخزن بسيط فوق IndexedDB: المفتاح «رقم التفسير:رقم السورة» والقيمة مصفوفة نصوص آياتها
const tfDb = (() => {
  let p = null;
  const open = () => p ||= new Promise((res, rej) => {
    const r = indexedDB.open('quranMap', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('tafsir');
    r.onsuccess = () => res(r.result);
    r.onerror = () => { p = null; rej(r.error); };
  });
  const run = (mode, fn) => open().then(db => new Promise((res, rej) => {
    const t = db.transaction('tafsir', mode), req = fn(t.objectStore('tafsir'));
    t.oncomplete = () => res(req.result);
    t.onerror = () => rej(t.error);
  }));
  return {
    get: k => run('readonly', s => s.get(k)),
    put: (k, v) => run('readwrite', s => s.put(v, k)),
    del: k => run('readwrite', s => s.delete(k)),
    keys: () => run('readonly', s => s.getAllKeys()),
  };
})();
const tfHave = new Set();   // «رقم:سورة» المنزَّلة
const tfReady = tfDb.keys().then(ks => ks.forEach(k => tfHave.add(k))).catch(() => {});

// الميسر يُحمَّل عند أول حاجة إليه (نحو ٢ ميجا)
let muyassarP = null;
const loadMuyassar = () => muyassarP ||= new Promise((res, rej) => {
  if (typeof TAFSIR_MUYASSAR !== 'undefined') return res();
  const s = document.createElement('script');
  s.src = 'tafsir-muyassar.js';
  s.onload = () => res();
  s.onerror = () => { muyassarP = null; rej(); };
  document.head.append(s);
});

// يحوّل HTML القادم من الخادم إلى نص خالص (DOMParser لا ينفّذ أي سكربت)
function cleanTafsir(h) {
  const d = new DOMParser().parseFromString(`<body>${h || ''}</body>`, 'text/html');
  d.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
  d.querySelectorAll('p,div,h1,h2,h3,h4,h5,li').forEach(e => e.append('\n'));
  return d.body.textContent.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
const escHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// نص تفسير الآية؛ وإن فسّرها المفسّر ضمن مجموعة آيات يُعاد تفسير أول المجموعة
async function tafsirOf(id, i) {
  const s = suraOf[i], a = ayahOf(i);
  let arr;
  if (id === 16) { await loadMuyassar(); arr = TAFSIR_MUYASSAR.slice(start[s], start[s] + SURAS[s - 1][1]); }
  else arr = await tfDb.get(`${id}:${s}`);
  if (!arr) return null;
  let k = a - 1;
  while (k > 0 && !arr[k]) k--;
  return { text: arr[k] || '', from: k + 1, a };
}

async function fetchSura(id, s) {
  const texts = Array(SURAS[s - 1][1]).fill('');
  for (let page = 1; page;) {
    const r = await fetch(`https://api.quran.com/api/v4/tafsirs/${id}/by_chapter/${s}?per_page=50&page=${page}`);
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    d.tafsirs.forEach(x => { texts[+x.verse_key.split(':')[1] - 1] = cleanTafsir(x.text); });
    page = d.pagination.next_page;
  }
  await tfDb.put(`${id}:${s}`, texts);
  tfHave.add(`${id}:${s}`);
}

// ---------- اللوحة ----------
const tfStyle = document.createElement('style');
document.head.append(tfStyle);
function openTafsir(i) {
  tfAyah = i;
  tfStyle.textContent = `.ay[data-i="${i}"]{background:color-mix(in srgb,var(--both) 26%,transparent)!important}`; bandAll();
  if (!tfIsOpen() && tsIsOpen()) {   // لوحة التسميع في المكان نفسه: تُغلق وتحلّ محلها
    if (tsActive()) tsStop(false);
    tsClear();
    $('tsPanel').classList.remove('open'); $('tsPanel').setAttribute('aria-hidden', 'true');
    $('tfPanel').classList.add('open'); $('tfPanel').setAttribute('aria-hidden', 'false');
  } else if (!tfIsOpen()) {
    $('tfPanel').classList.add('open');           // تنزلق اللوحة من اليسار
    $('tfPanel').setAttribute('aria-hidden', 'false');
    slideReader(() => { $('reader').classList.add('tf-open'); relayoutReader(); });   // ليُعاد حساب مقاس الكتاب بجوار اللوحة
  }
  drawTafsir();
}
const tfIsOpen = () => $('tfPanel').classList.contains('open');
function closeTafsir() {
  $('tfPanel').classList.remove('open');
  $('tfPanel').setAttribute('aria-hidden', 'true');
  tfStyle.textContent = '';
  tfAyah = -1; bandAll();
  slideReader(() => { $('reader').classList.remove('tf-open'); relayoutReader(); });
}
let tfSeq = 0;
async function drawTafsir() {
  const i = tfAyah, seq = ++tfSeq;
  if (i < 0) return;
  const s = suraOf[i], a = ayahOf(i);
  $('tfRef').textContent = `${SURAS[s - 1][0]} · الآية ${ar(a)}`;
  $('tfAyah').textContent = AYAT[i];
  $('tfPrev').disabled = i === 0;
  $('tfNext').disabled = i === TOTAL - 1;
  $('tfSel').innerHTML = TAFASIR.filter(t => t.builtin || [...tfHave].some(k => k.startsWith(t.id + ':')))
    .map(t => `<option value="${t.id}"${t.id === tfId ? ' selected' : ''}>${t.name}</option>`).join('');
  if (!$('tfSel').value) $('tfSel').value = tfId = 16;
  const fahm = (state[i] & 2) !== 0, age = tfAge(i), old = fahm && age >= TF_FADE;
  $('tfFahm').textContent = !fahm ? 'قرأتُ تفسير هذه الآية ✓' : old ? 'قرأتُه مجددًا ✓' : 'إلغاء «قرأتُ التفسير»';
  $('tfFahm').classList.toggle('pri', !fahm || old);
  $('tfState').textContent = fahm ? `✓ قرأتَ تفسيرها ${ayyam(age)}${old ? ' · لعلّك تجدّد العهد به' : ''}` : '';
  drawTfRefs();
  const body = $('tfBody');
  body.innerHTML = '<span class="muted">جارٍ التحميل…</span>';
  let r = null;
  try { r = await tafsirOf(tfId, i); } catch (e) {}
  if (seq !== tfSeq) return;
  if (!r && tfId === 16) { body.innerHTML = '<span class="red">تعذّر تحميل ملف التفسير الميسر.</span>'; return; }
  if (!r) {
    body.innerHTML = `<div class="muted">تفسير هذه السورة غير منزَّل من «${escHtml(tfName(tfId))}».</div>` +
      `<button class="btn" id="tfGetHere" style="margin-top:8px">تحميل تفسير سورة ${SURAS[s - 1][0]}</button>`;
    $('tfGetHere').onclick = async () => {
      body.innerHTML = '<span class="muted">جارٍ التنزيل…</span>';
      try { await fetchSura(tfId, s); } catch (e) { body.innerHTML = '<span class="red">تعذّر التنزيل؛ تحقّق من الاتصال بالإنترنت.</span>'; return; }
      drawTafsir();
    };
    return;
  }
  const note = r.from !== r.a ? `<div class="tfnote">تفسير هذه الآية ضمن تفسير الآيات من ${ar(r.from)}</div>` : '';
  body.innerHTML = note + (r.text
    ? `<div class="tftxt">${escHtml(r.text)
        .replace(/\(([^()\n]{1,90})\)/g, '<span class="tq">($1)</span>')
        .replace(/\{([^{}\n]{1,120})\}/g, '<span class="tq">﴿$1﴾</span>')}</div>`
    : '<span class="muted">لا يوجد نص لهذه الآية في هذا التفسير.</span>');
  body.scrollTop = 0;
}
$('tfClose').onclick = closeTafsir;
$('tfPrev').onclick = () => { if (tfAyah > 0) openTafsir(tfAyah - 1); };
$('tfNext').onclick = () => { if (tfAyah < TOTAL - 1) openTafsir(tfAyah + 1); };
$('tfSel').onchange = e => {
  tfId = +e.target.value;
  try { localStorage.setItem(KEY + '.tf', tfId); } catch (err) {}
  drawTafsir();
};
$('tfFahm').onclick = () => {
  if (tfAyah < 0) return;
  if ((state[tfAyah] & 2) && tfAge(tfAyah) >= TF_FADE) tfd[tfAyah] = today();   // تجديد القراءة
  else applyAct([tfAyah], 2);
  save(); refreshAll(); refreshPageActions(); drawTafsir();
};
document.addEventListener('keydown', e => { if (e.key === 'Escape' && tfIsOpen() && cur < 0) closeTafsir(); });

// الضغط مرتين على آية يفتح تفسيرها؛ والسحب (لتقليب الصفحة) لا يُعدّ ضغطًا
let downXY = null, lastTap = { i: -1, t: 0 };
['book', 'mtext'].forEach(id => {
  $(id).addEventListener('pointerdown', e => { downXY = [e.clientX, e.clientY]; }, true);
  $(id).addEventListener('pointerup', e => {
    const w = e.target.closest('.w, .ay');
    if (!w || !downXY || Math.hypot(e.clientX - downXY[0], e.clientY - downXY[1]) > 6) { lastTap.i = -1; return; }
    if (e.button || (press && press.started)) { lastTap.i = -1; return; }   // الزر الأيمن للقائمة، والضغط المستمر لتقليب الصفحة
    const i = +w.dataset.i;
    if (canSay(w)) { lastTap.i = -1; sayWord(i, +w.dataset.k); return; }   // كلمة عليها خطأ أو ملاحظة: تُنطق وحدها
    const twice = lastTap.i === i && e.timeStamp - lastTap.t < 450;
    lastTap = twice ? { i: -1, t: 0 } : { i, t: e.timeStamp };
    if (twice) openTafsir(i);
  }, true);
});

// ---------- تنزيل التفاسير ----------
let dlBusy = false;
function tfDlRender() {
  const s = suraOf[tfAyah >= 0 ? tfAyah : pageB[page - 1][0]];
  $('tfDlList').innerHTML = TAFASIR.map(t => {
    if (t.builtin) return `<tr><td><b>${t.name}</b></td><td class="muted">مضمَّن في التطبيق</td><td></td></tr>`;
    const n = SURAS.reduce((c, _, k) => c + tfHave.has(`${t.id}:${k + 1}`), 0);
    const st = n === 114 ? 'منزَّل كاملًا ✓' : n ? `${ar(n)} من ١١٤ سورة` : 'غير منزَّل';
    return `<tr data-id="${t.id}"><td><b>${t.name}</b></td><td class="muted">${st}</td><td class="row">` +
      (tfHave.has(`${t.id}:${s}`) ? '' : `<button class="btn" data-dl="sura">سورة ${SURAS[s - 1][0]}</button>`) +
      (n < 114 ? '<button class="btn" data-dl="all">كاملًا</button>' : '') +
      (n ? '<button class="lnk" data-dl="del">حذف</button>' : '') + '</td></tr>';
  }).join('');
  $('tfDlList').querySelectorAll('button').forEach(b => b.disabled = dlBusy);
}
$('tfMore').onclick = async () => { await tfReady; tfDlRender(); $('tfDlMsg').textContent = ''; $('tfDl').classList.add('open'); };
$('tfDlClose').onclick = () => { $('tfDl').classList.remove('open'); drawTafsir(); };
$('tfDl').addEventListener('click', e => { if (e.target.id === 'tfDl') $('tfDlClose').click(); });
$('tfDlList').addEventListener('click', async e => {
  const b = e.target.closest('[data-dl]'); if (!b || dlBusy) return;
  const id = +b.closest('tr').dataset.id, act = b.dataset.dl, msg = $('tfDlMsg');
  if (act === 'del') {
    if (!confirm(`حذف «${tfName(id)}» المنزَّل من جهازك؟ يمكنك تنزيله مرة أخرى لاحقًا.`)) return;
    for (let k = 1; k <= 114; k++) if (tfHave.has(`${id}:${k}`)) { await tfDb.del(`${id}:${k}`); tfHave.delete(`${id}:${k}`); }
    if (tfId === id) tfId = 16;
    tfDlRender(); return;
  }
  const s = suraOf[tfAyah >= 0 ? tfAyah : pageB[page - 1][0]];
  const list = act === 'sura' ? [s] : [...Array(114)].map((_, k) => k + 1).filter(k => !tfHave.has(`${id}:${k}`));
  dlBusy = true; tfDlRender();
  try {
    for (let k = 0; k < list.length; k++) {
      msg.textContent = `جارٍ تنزيل «${tfName(id)}»: ${ar(k + 1)} من ${ar(list.length)}…`;
      await fetchSura(id, list[k]);
    }
    msg.textContent = `تم تنزيل «${tfName(id)}» ✓`;
    tfId = id;
    try { localStorage.setItem(KEY + '.tf', tfId); } catch (err) {}
  } catch (err) {
    msg.textContent = 'توقّف التنزيل؛ تحقّق من الاتصال بالإنترنت ثم أعد المحاولة (ما نُزِّل محفوظ).';
  }
  dlBusy = false; tfDlRender();
});

// ======================================================================
//  التلاوات: الاستماع إلى المصحف بأصوات القرّاء (ملف لكل آية من EveryAyah)
// ======================================================================
// تعمل من الإنترنت مباشرة، وتُنزَّل من الإعدادات كاملةً أو سورةً سورةً من شريط الاستماع فتعمل دون إنترنت.
// mb: الحجم التقريبي للمصحف كاملًا (مقيس بعيّنة من ملفات كل قارئ)
const RECITERS = [
  { id: 'Alafasy_64kbps', name: 'مشاري راشد العفاسي', mb: 851 },
  { id: 'Husary_64kbps', name: 'محمود خليل الحصري', mb: 1215 },
  { id: 'Husary_Muallim_128kbps', name: 'الحصري: المصحف المعلّم', note: 'قراءة متأنية للتعليم والحفظ', mb: 2766 },
  { id: 'Minshawy_Murattal_128kbps', name: 'محمد صديق المنشاوي', mb: 1649 },
  { id: 'Abdul_Basit_Murattal_64kbps', name: 'عبد الباسط عبد الصمد', mb: 886 },
  { id: 'Abdurrahmaan_As-Sudais_64kbps', name: 'عبد الرحمن السديس', mb: 594 },
  { id: 'Saood_ash-Shuraym_64kbps', name: 'سعود الشريم', mb: 522 },
  { id: 'MaherAlMuaiqly128kbps', name: 'ماهر المعيقلي', mb: 1207 },
  { id: 'Yasser_Ad-Dussary_128kbps', name: 'ياسر الدوسري', mb: 1484 },
  { id: 'Ghamadi_40kbps', name: 'سعد الغامدي', mb: 449 },
  { id: 'Nasser_Alqatami_128kbps', name: 'ناصر القطامي', mb: 1192 },
  { id: 'Abu_Bakr_Ash-Shaatree_64kbps', name: 'أبو بكر الشاطري', mb: 737 },
  { id: 'Muhammad_Ayyoub_64kbps', name: 'محمد أيوب', mb: 914 },
];
const AUD_SRC = 'https://everyayah.com/data/';
const AUD = DESK && DESK.audio;
const recOf = id => RECITERS.find(r => r.id === id);
let audOpt = { rec: RECITERS[0].id, rep: 1, until: 'sura' };
try { audOpt = { ...audOpt, ...JSON.parse(localStorage.getItem(KEY + '.aud') || '{}') }; } catch (e) {}
if (!recOf(audOpt.rec)) audOpt.rec = RECITERS[0].id;
const audSaveOpt = () => { try { localStorage.setItem(KEY + '.aud', JSON.stringify(audOpt)); } catch (e) {} };

const pad3 = n => String(n).padStart(3, '0');
const audFile = i => pad3(suraOf[i]) + pad3(ayahOf(i)) + '.mp3';
const BASM = '001001.mp3';   // البسملة قبل أول كل سورة (عدا الفاتحة والتوبة)
const needBasm = i => ayahOf(i) === 1 && suraOf[i] !== 1 && suraOf[i] !== 9;
const suraFiles = s => { const out = []; for (let a = 1; a <= SURAS[s - 1][1]; a++) out.push(pad3(s) + pad3(a) + '.mp3'); return out; };
// نصيب كل سورة من حجم التلاوة: بعدد حروفها
let audLet = null;
const suraShare = s => {
  if (!audLet) {
    audLet = new Array(115).fill(0);
    for (let i = 0; i < TOTAL; i++) { const n = AYAT[i].replace(/[^ء-يٱ]/g, '').length; audLet[suraOf[i]] += n; audLet[0] += n; }
  }
  return audLet[s] / audLet[0];
};
const mbTxt = mb => mb >= 1000 ? `${ar(+(mb / 1000).toFixed(1))} جيجا` : `${ar(Math.max(1, Math.round(mb)))} ميجا`;

// ما نُزِّل: أسماء الملفات لكل قارئ، وحجمها
const audHave = {}, audBytes = {};
let audDl = null;   // التنزيل الجاري: { rec, done, total, what }
const audSuraDone = (rec, s) => !!audHave[rec] && suraFiles(s).every(f => audHave[rec].has(f));
const audSuraCount = rec => { let n = 0; for (let s = 1; s <= 114; s++) n += audSuraDone(rec, s); return n; };
async function audRefresh() {
  if (!AUD) return;
  const l = await AUD.list().catch(() => ({}));
  RECITERS.forEach(r => { audHave[r.id] = new Set(l[r.id]?.files || []); audBytes[r.id] = l[r.id]?.bytes || 0; });
  audSetRender(); audBarDraw();
}
if (AUD) AUD.onProgress(p => { if (audDl && audDl.rec === p.rec) { audDl.done = p.done; audDl.total = p.total; audSetRender(); audBarDraw(); } });
const audMsgEl = rec => $(rec === 'words' ? 'wdMsg' : 'audMsg');
async function audDownload(rec, names, what) {
  if (!AUD || audDl) return;
  audDl = { rec, done: rec === 'words' && wdHave ? wdHave.n : 0, total: names.length, what };
  audSetRender(); audBarDraw();
  const r = await AUD.get(rec, names).catch(() => ({ ok: false, net: true }));
  audDl = null;
  audMsgEl(rec).textContent = r.ok ? `تم تنزيل ${what}${rec === 'words' ? '' : ` بصوت ${recOf(rec).name}`} ✓ وتعمل الآن دون إنترنت`
    : r.stopped ? 'أُوقف التنزيل (ما نُزِّل محفوظ، ويُكمَل من حيث توقّف).'
    : 'توقّف التنزيل؛ تحقّق من الاتصال بالإنترنت ثم أعد المحاولة (ما نُزِّل محفوظ).';
  if (rec === 'words') await wdRefresh(); else await audRefresh();
}

// ---------- قائمة القرّاء في الإعدادات ----------
function audSetRender() {
  wdRender();
  const box = $('audList'); if (!box) return;
  box.innerHTML = RECITERS.map(r => {
    const n = audSuraCount(r.id), dl = audDl && audDl.rec === r.id, on = audOpt.rec === r.id;
    const st = dl ? `جارٍ تنزيل ${audDl.what}: ${pctW(audDl.total ? audDl.done / audDl.total : 0)}`
      : n === 114 ? `منزَّلة كاملة ✓ · ${mbTxt(audBytes[r.id] / 1e6)}`
      : n ? `${ar(n)} من ١١٤ سورة دون إنترنت · ${mbTxt(audBytes[r.id] / 1e6)}`
      : `تعمل من الإنترنت · المصحف كاملًا نحو ${mbTxt(r.mb)}`;
    const left = r.mb * (1 - (audBytes[r.id] / 1e6) / r.mb);
    return `<div class="arow${on ? ' on' : ''}" data-rec="${r.id}">
      <button class="apick" data-aa="pick" title="القارئ الذي تستمع إليه">${on ? '●' : '○'}</button>
      <span class="sl"><b>${r.name}</b><span>${r.note ? r.note + ' · ' : ''}${st}</span>
        ${dl ? `<span class="prog"><span style="width:${(audDl.done / Math.max(1, audDl.total)) * 100}%"></span></span>` : ''}</span>
      <span class="sc">${dl ? '<button class="btn" data-aa="stop">إيقاف</button>'
        : (n < 114 ? `<button class="btn" data-aa="all"${audDl ? ' disabled' : ''}>⬇ ${n ? 'أكمل التنزيل' : 'نزّل المصحف'} (نحو ${mbTxt(Math.max(1, left))})</button>` : '') +
          (audBytes[r.id] ? '<button class="lnk" data-aa="del">حذف</button>' : '')}</span></div>`;
  }).join('');
}
$('audList').addEventListener('click', async e => {
  const b = e.target.closest('[data-aa]'); if (!b) return;
  const rec = b.closest('[data-rec]').dataset.rec, r = recOf(rec);
  switch (b.dataset.aa) {
    case 'pick': audOpt.rec = rec; audSaveOpt(); audSetRender(); audBarDraw(); break;
    case 'all': {
      const names = [BASM]; for (let s = 1; s <= 114; s++) names.push(...suraFiles(s));
      $('audMsg').textContent = '';
      audDownload(rec, [...new Set(names)], 'المصحف كاملًا'); break;
    }
    case 'stop': AUD.cancel(rec); break;
    case 'del':
      if (!confirm(`حذف تلاوة ${r.name} المنزَّلة من جهازك (${mbTxt(audBytes[rec] / 1e6)})؟ تبقى تعمل من الإنترنت، ويمكنك تنزيلها مرة أخرى.`)) return;
      await AUD.delete(rec); $('audMsg').textContent = `حُذفت تلاوة ${r.name} من جهازك.`; audRefresh(); break;
  }
});

// ---------- نطق الكلمات في الإعدادات: تُنزَّل كلها مرة واحدة ----------
const WD_KB = 61;   // متوسط حجم ملف الكلمة، مقيس على ملفات الموقع كلها
let wdHave = null;   // { n: ما نُزِّل من كلمات المصحف، bytes }
async function wdRefresh() {
  if (!AUD || !AUD.words) return;
  const l = await AUD.words().catch(() => ({ files: [], bytes: 0 })), all = new Set(wordList());
  wdHave = { n: l.files.filter(f => all.has(f)).length, bytes: l.bytes };
  audSetRender();
}
function wdRender() {
  const box = $('wdRow'); if (!box || !wdHave) return;
  const N = wordList().length, dl = audDl && audDl.rec === 'words' ? audDl : null, n = dl ? dl.done : wdHave.n, full = n >= N;
  box.innerHTML = `<span class="sl"><b>كلمات المصحف كلها</b><span>${dl ? `جارٍ التنزيل: ${ar(n)} من ${ar(N)} كلمة (${pctW(n / N)})`
    : full ? `منزَّلة كاملة ✓ · ${mbTxt(wdHave.bytes / 1e6)}`
    : n ? `${ar(n)} من ${ar(N)} كلمة على جهازك · ${mbTxt(wdHave.bytes / 1e6)}` : `${ar(N)} كلمة مختلفة · نحو ${mbTxt(N * WD_KB / 1000)}`}</span>
    ${dl ? `<span class="prog"><span style="width:${n / N * 100}%"></span></span>` : ''}</span>
    <span class="sc">${dl ? '<button class="btn" data-wd="stop">إيقاف</button>'
      : (full ? '' : `<button class="btn" data-wd="all"${audDl ? ' disabled title="انتظر انتهاء التنزيل الجاري"' : ''}>⬇ ${n ? 'أكمل التنزيل' : 'نزّل الكلمات كلها'} (نحو ${mbTxt((N - n) * WD_KB / 1000)})</button>`) +
        (wdHave.bytes ? '<button class="lnk" data-wd="del">حذف</button>' : '')}</span>`;
}
$('wdRow').addEventListener('click', async e => {
  const b = e.target.closest('[data-wd]'); if (!b) return;
  if (b.dataset.wd === 'stop') { AUD.cancel('words'); return; }
  if (b.dataset.wd === 'all') { $('wdMsg').textContent = ''; audDownload('words', wordList(), 'كلمات المصحف كلها'); return; }
  if (!confirm(`حذف نطق الكلمات المنزَّل من جهازك (${mbTxt(wdHave.bytes / 1e6)})؟ تبقى الكلمات تعمل من الإنترنت، ويمكنك تنزيلها مرة أخرى.`)) return;
  await AUD.delete('words'); $('wdMsg').textContent = 'حُذف نطق الكلمات من جهازك.'; wdRefresh();
});

// ---------- المشغّل ----------
const audEl = new Audio();
audEl.preload = 'auto';
let aud = null;   // { i: الآية, basm: البسملة أولًا, left: مرات التكرار الباقية, end: آخر آية, err }
const audSrc = name => audHave[audOpt.rec]?.has(name) ? AUD.base + audOpt.rec + '/' + name : AUD_SRC + audOpt.rec + '/' + name;
function audEndOf(i) {
  const s = suraOf[i];
  switch (audOpt.until) {
    case 'page': return pageB[pageOf[i] - 1][1];
    case 'juz': return juzB[juzOf[i] - 1][1];
    case 'all': return TOTAL - 1;
    default: return start[s] + SURAS[s - 1][1] - 1;
  }
}
function audLoad() {
  aud.err = false;
  audEl.src = audSrc(aud.basm ? BASM : audFile(aud.i));
  audEl.play().catch(() => {});
  // الآية التالية تُجهَّز في الخلفية فلا يكون بين الآيتين انقطاع
  if (!aud.basm && aud.i < aud.end) { const nx = new Audio(); nx.preload = 'auto'; nx.src = audSrc(audFile(aud.i + 1)); aud.next = nx; }
  audBarDraw();
}
function audShowAyah() {
  if (screen === 'reader' && !visiblePages().includes(pageOf[aud.i])) openReader(pageOf[aud.i], readerMode);
  tsPaint(aud.i);
}
function audStart(i) {
  if (tsActive()) return;
  const o = aud ? aud.i : -1;
  aud = { i, basm: needBasm(i), left: audOpt.rep, end: Math.max(i, audEndOf(i)) };
  if (o >= 0 && o !== i) tsPaint(o);
  $('audBar').hidden = false;
  if (!document.body.classList.contains('aud-on')) { document.body.classList.add('aud-on'); relayoutReader(); }
  audShowAyah(); audLoad();
}
function audStep(d) {   // الآية التالية (+١) أو السابقة (-١)
  if (!aud) return;
  const i = Math.min(TOTAL - 1, Math.max(0, aud.i + d)), o = aud.i;
  if (i === o) return;
  aud.i = i; aud.basm = d > 0 && needBasm(i); aud.left = audOpt.rep; aud.end = Math.max(aud.end, i);
  tsPaint(o); audShowAyah(); audLoad();
}
function audStop(hide) {
  audEl.pause(); audEl.removeAttribute('src');
  const o = aud ? aud.i : -1; aud = null;
  if (o >= 0) tsPaint(o);
  if (hide) { $('audBar').hidden = true; document.body.classList.remove('aud-on'); relayoutReader(); }
  audBarDraw();
}
audEl.addEventListener('ended', () => {
  if (!aud) return;
  if (aud.basm) { aud.basm = false; audLoad(); return; }
  if (audOpt.rep === 0 || --aud.left > 0) { audLoad(); return; }   // تكرار الآية
  if (aud.i >= aud.end) { const o = aud.i; audStop(false); $('audNow').textContent = `انتهت التلاوة عند ${ayahRef(o)}`; return; }
  audStep(1);
});
audEl.addEventListener('error', () => { if (aud && audEl.getAttribute('src')) { aud.err = true; audBarDraw(); } });
audEl.addEventListener('play', () => audBarDraw());
audEl.addEventListener('pause', () => audBarDraw());
// أول آية يبدأ منها زر «استمع»: موضع الورد إن كان في الصفحة، وإلا أول الصفحات الظاهرة
function audFirst() {
  const vis = visiblePages();
  if (readerMode === 'read' && vis.includes(lastPage) && lastAyah >= 0) return lastAyah;
  return pageB[Math.min(...vis) - 1][0];
}
function audBarDraw() {
  if (!$('audBar') || $('audBar').hidden) return;
  const r = recOf(audOpt.rec), playing = aud && !audEl.paused;
  $('audPlay').textContent = playing ? '⏸' : '▶';
  $('audPlay').title = playing ? 'إيقاف مؤقت' : 'تشغيل';
  if (aud) $('audNow').textContent = `${aud.basm ? 'البسملة · ' : ''}${ayahRef(aud.i)}${audOpt.rep !== 1 && !aud.basm ? ` · ${audOpt.rep === 0 ? 'تكرار' : `المرة ${ar(audOpt.rep - aud.left + 1)} من ${ar(audOpt.rep)}`}` : ''}`;
  const s = aud ? suraOf[aud.i] : suraOf[audFirst()], here = audSuraDone(audOpt.rec, s);
  const dl = audDl && audDl.rec === audOpt.rec;
  $('audNet').innerHTML = aud && aud.err ? '<span class="red">تعذّر التشغيل: تحقّق من الاتصال بالإنترنت، أو نزّل السورة</span>'
    : dl ? `جارٍ تنزيل ${audDl.what}… ${pctW(audDl.total ? audDl.done / audDl.total : 0)}`
    : here ? `سورة ${SURAS[s - 1][0]} منزَّلة ✓ تعمل دون إنترنت` : `من الإنترنت · <button class="lnk" id="audGetSura">⬇ نزّل سورة ${SURAS[s - 1][0]} (نحو ${mbTxt(r.mb * suraShare(s))})</button>`;
  $('audRec').value = audOpt.rec; $('audRep').value = audOpt.rep; $('audUntil').value = audOpt.until;
}
$('audRec').innerHTML = RECITERS.map(r => `<option value="${r.id}">${r.name}</option>`).join('');
$('audRec').onchange = e => { audOpt.rec = e.target.value; audSaveOpt(); audSetRender(); if (aud) { aud.basm = aud.basm && needBasm(aud.i); audLoad(); } else audBarDraw(); };
$('audRep').onchange = e => { audOpt.rep = +e.target.value; audSaveOpt(); if (aud) aud.left = audOpt.rep; audBarDraw(); };
$('audUntil').onchange = e => { audOpt.until = e.target.value; audSaveOpt(); if (aud) aud.end = Math.max(aud.i, audEndOf(aud.i)); };
$('audPlay').onclick = () => { if (!aud) audStart(audFirst()); else if (audEl.paused) { if (aud.err) audLoad(); else audEl.play().catch(() => {}); } else audEl.pause(); };
$('audNext').onclick = () => audStep(1);
$('audPrev').onclick = () => audStep(-1);
$('audClose').onclick = () => audStop(true);
$('audBtn').onclick = () => { if ($('audBar').hidden) audStart(audFirst()); else audStop(true); };
$('audBar').addEventListener('click', e => {
  if (e.target.id !== 'audGetSura') return;
  const s = aud ? suraOf[aud.i] : suraOf[audFirst()];
  $('audMsg').textContent = '';
  audDownload(audOpt.rec, [BASM, ...suraFiles(s)], `سورة ${SURAS[s - 1][0]}`);
});
// أزرار الوسائط في لوحة المفاتيح
if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('play', () => $('audPlay').click());
  navigator.mediaSession.setActionHandler('pause', () => audEl.pause());
  navigator.mediaSession.setActionHandler('nexttrack', () => audStep(1));
  navigator.mediaSession.setActionHandler('previoustrack', () => audStep(-1));
}
audRefresh();

// ======================================================================
//  المرجعيات: آيات تجمعها في تصنيفات تسمّيها أنت (آيات الرجاء، آيات العذاب، …)
// ======================================================================
// تُضاف من لوحة التفسير (🔖) أو بالزر الأيمن على الآية في المصحف، وتُعرض في قسم «المرجعيات»
const refCats = i => refs.items.filter(x => x.i === i).map(x => x.c);
const catName = id => refs.cats.find(c => c.id === id)?.name || '';
function toggleRef(i, c) {
  const k = refs.items.findIndex(x => x.i === i && x.c === c);
  if (k >= 0) refs.items.splice(k, 1); else refs.items.push({ i, c, note: '', t: today() });
  save();
}
function addCat(name) {
  name = (name || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!name) return null;
  const ex = refs.cats.find(c => c.name === name);
  if (ex) return ex.id;
  const id = Math.max(0, ...refs.cats.map(c => c.id)) + 1;
  refs.cats.push({ id, name });
  save();
  return id;
}
const ayahRef = i => `${SURAS[suraOf[i] - 1][0]} ${ar(ayahOf(i))}`;

// أزرار التصنيفات لآية: المختار مُعلَّم، ومعها حقل «تصنيف جديد» (لا نستخدم prompt فهو غير متاح في التطبيق)
function refChips(i) {
  const on = new Set(refCats(i));
  return refs.cats.map(c => `<button class="rchip${on.has(c.id) ? ' on' : ''}" data-cat="${c.id}">${on.has(c.id) ? '✓ ' : ''}${escHtml(c.name)}</button>`).join('') +
    `<form class="rnew" data-i="${i}"><input maxlength="40" placeholder="+ تصنيف جديد" aria-label="اسم تصنيف جديد"></form>`;
}
// معالج مشترك: الضغط على تصنيف يضيف الآية إليه أو يزيلها، وإدخال اسم جديد ينشئ التصنيف ويضيفها
function bindRefChips(box, getI, after) {
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-cat]'); if (!b) return;
    toggleRef(getI(), +b.dataset.cat); after();
  });
  box.addEventListener('submit', e => {
    e.preventDefault();
    const inp = e.target.querySelector('input'), id = addCat(inp.value);
    if (id && !refCats(getI()).includes(id)) toggleRef(getI(), id);
    after(true);
  });
}

// ---------- في لوحة التفسير ----------
function drawTfRefs() {
  if (tfAyah < 0) return;
  $('tfRefs').innerHTML = `<div class="rlbl">🔖 أضف إلى المرجعيات</div><div class="rchips">${refChips(tfAyah)}</div>`;
}
bindRefChips($('tfRefs'), () => tfAyah, focusNew => {
  drawTfRefs(); if (screen === 'refs') refsScreen();
  if (focusNew) $('tfRefs').querySelector('.rnew input').focus();
});


// ======================================================================
//  التسميع بالصوت (محرّك Tilawa: يعمل على الجهاز ولا يُرسل الصوت)
// ======================================================================
// تقرأ من حفظك فيتابعك المحرّك كلمة كلمة في المقطع المحدَّد، فتظهر الكلمات المخفية كلما سمّعتها،
// ويُعلَّم ما أخطأتَ فيه (كلمة مختلفة، ناقصة، زائدة، أو مقطع تجاوزته). لا يحكم على التجويد ومخارج الحروف.
// النموذج (نحو ٦٨ م.ب) يُنزَّل مرة واحدة عند أول تسميع ويُحفظ في مجلد البيانات، ثم يعمل دون إنترنت
const TS_MB = 68;
const TS_ERR = {
  wrong_word: ['قرأتَ كلمة غير', 'كلمة مختلفة'],
  omitted_word: ['نقصت كلمة', 'كلمة ناقصة'],
  added_word: ['زدتَ كلمة عند', 'كلمة زائدة'],
  skipped_passage: ['تجاوزتَ مقطعًا يبدأ من', 'مقطع متجاوَز'],
  jump: ['انتقلتَ إلى آية بعدها وفاتك من', 'تداخل آيتين'],
  drift: ['أكملتَ من آية تشبهها عند', 'انتقال إلى آية مشابهة'],
};
// ملاحظات النطق والتجويد (اختيارية): لا توقف المتابعة ولا تُحفظ في مواضع أخطائك
const TS_PRON = {
  short_vowel: 'حركة مختلفة', missing_shadda: 'شدّة لم تظهر', madd_natural: 'مدّ أقصر من حقّه',
  tafkheem: 'التفخيم والترقيق', ghunna: 'الغنّة', qalqalah: 'القلقلة',
  consonant_h_ha: 'الهاء والحاء', consonant_ain_hamza: 'العين والهمزة', consonant_sad_sin: 'الصاد والسين',
  consonant_dad_dal: 'الضاد والدال', consonant_ta_ta: 'الطاء والتاء', consonant_qaf_kaf: 'القاف والكاف',
  consonant_dhal_zay: 'الذال والزاي', consonant_tha_sin: 'الثاء والسين',
  consonant_zha_dhal: 'الظاء والذال', consonant_kha_ha: 'الخاء والحاء', consonant_shin_sin: 'الشين والسين',
  long_vowel: 'حرف مدّ مختلف', vowel_length: 'طول المدّ',
};
const pronTxt = c => TS_PRON[c] || 'ملاحظة في النطق';
const tsPronOn = () => $('tsPron').checked;
// المقطع يُحدَّد تلقائيًا (تسميع حر: يكتشف المحرّك موضعك) إلا إن اخترتَ سورةً وآياتٍ بنفسك
const tsManual = () => !tsReading() && $('tsManual').checked;
const TS_MODEL = 'tilawa-v3-full';   // اسم النموذج الحالي في مخزن الجهاز (ما سواه من نماذج سابقة يُحذف)
const TS_KEEP = [TS_MODEL, 'tilawa-v5-word'];   // ومعه نموذج فحص النطق (٢٫٢ م.ب) منذ Tilawa 2.5
const tsHaveModel = async () => !!tsEngine || (DESK && DESK.tilawa ? (await DESK.tilawa.keys()).some(k => k.startsWith(TS_MODEL)) : false);
const misAdd = (i, n, k, c, a) => {
  const o = (mis[i] ||= []).find(x => x.n === n);
  if (o) { o.x = (o.x || 1) + 1; o.c = c; if (a) o.a = a; return false; }   // أخطأتَ فيها مرة أخرى
  mis[i].push({ n, k, c, t: today(), w: tsWord(i, n), ...(a ? { a } : {}) }); return true;
};
const misN = () => Object.keys(mis).length;
let tsLib = null, tsEngine = null, tsRef = null, tsLoading = null;
let tsSegs = [], tsSeg = 0, tsSession = null, tsMic = null, tsBusy = false;
var wSay = null;   // {i, k} الكلمة التي تُنطق وحدها الآن
// قراءتك المتصلة بالترتيب: من أين بدأت، وأين وصلت. وأول ما قرأتَه في الجلسة (first): إن رجعتَ إلى آية قبله
// لم تقرأها، أخطأ المحرّك في الحكم على نطقها، فلا تُؤخذ ملاحظاته حتى تنتقل إلى التي بعدها بالترتيب
function tsRunOn(i, w) {
  if (!tsAll) return;
  const r = tsAll.run;
  if (!r || (i !== r.i && i !== r.i + 1)) { tsAll.run = { s: i, i }; return; }
  r.i = i;
  if (i > r.s && w >= 2) {
    if (tsAll.first > r.s + 1) tsAll.first = r.s + 1;
    if (ts.rev != null) { ts.rev = null; if (!ts.hold) tsWhere(); }   // واصلتَ بالترتيب
  }
}
// حالة المقطع الجاري: الآيات المطلوبة، وما ظهر من كل آية، والأخطاء
var ts = null;    // {ids: Set, order: [], rv: Map(i ← آخر رسم ظاهر)، bad: Map(i ← Set k)، sus: Map، errs: Map(id ← خطأ)، reached: -1}
let tsLog = [];
// سجل الجلسات (قد يأتي من ملف مستورد، فيُنقّى): {t، k: hifz|read، r، n، m، e: [أخطاء]، p: [ملاحظات نطق]}
const cleanTsItems = xs => Array.isArray(xs) ? xs.filter(y => y && int(y.i, 0, TOTAL - 1) !== null && int(y.n, 1, 300) !== null)
  .slice(0, 30).map(y => ({ i: +y.i, n: +y.n, c: String(y.c || '').slice(0, 30), w: String(y.w || '').slice(0, 60), f: y.f ? 1 : 0, ...(y.d ? { d: String(y.d).slice(0, 120) } : {}), ...(cleanSim(y.a) ? { a: cleanSim(y.a) } : {}) })) : [];
try {
  tsLog = (JSON.parse(localStorage.getItem(KEY + '.tsm')) || []).filter(x => x && typeof x.t === 'number').slice(0, 40)
    .map(x => ({ t: x.t, k: x.k === 'read' ? 'read' : 'hifz', r: String(x.r || '').slice(0, 200), n: +x.n || 0, m: +x.m || 0, e: cleanTsItems(x.e), p: cleanTsItems(x.p) }));
} catch (e) {}
let tsLogOpen = false;
const saveTsLog = () => { try { localStorage.setItem(KEY + '.tsm', JSON.stringify(tsLog)); } catch (e) {} deskSave(); };
const tsIsOpen = () => $('tsPanel').classList.contains('open');
const tsActive = () => !!tsSession;
const ayahIdx = (s, a) => start[s] + a - 1;
const tsHide = () => $('tsHide').checked;
// نوع الجلسة: 'read' قراءة الورد بصوتك (لا يُخفى شيء، وتُسجَّل الصفحات في الورد) أو 'hifz' تسميع من الحفظ
let tsKind = 'read';
try { tsKind = localStorage.getItem(KEY + '.tskind') === 'hifz' ? 'hifz' : 'read'; } catch (e) {}
const tsReading = () => tsKind === 'read';

// الكلمة n (من ١) في مرجع المحرّك ← رقم رسمها في خط المصحف. لكل كلمة رسم، ثم علامة نهاية الآية، إلا:
// علامة الحزب ۞ في أول الآية (رسم زائد)، وعلامة الوقف في يس ٥٢، وكلمتين يُكتبان معًا («بعد ما») في أربع آيات
const WJOIN = new Map([[ayahIdx(2, 181), 3], [ayahIdx(8, 6), 4], [ayahIdx(13, 37), 8], [ayahIdx(37, 130), 3]]), W_MARK = ayahIdx(36, 52);
function tsGlyph(i, n) {
  const g = glyphCount(i), w = uWords(i).length;
  if (g === w) return n - (n > WJOIN.get(i) ? 2 : 1);
  if (g === w + 2) return i === W_MARK && n <= 6 ? n - 1 : n;
  return n - 1;
}
// والعكس: رسم الكلمة ← رقمها (والعلامة تتبع الكلمة التي بجانبها، ورقم الآية ليس كلمة)
function glyphWord(i, k) {
  if (k === endGlyph(i)) return 0;
  const w = uWords(i).length;
  for (let n = 1; n <= w; n++) if (tsGlyph(i, n) >= k) return tsGlyph(i, n) === k || n === 1 ? n : n - 1;
  return 0;
}
const tsWord = (i, n) => tsRef ? tsRef.ayahs[i].w[n - 1] || '' : '';
// ملاحظات النطق والتجويد على الكلمة (رسمها k من الآية i)، في المقطع الجاري وما قبله من الجلسة
function tsNotesAt(i, k) {
  const a = ts && ts.notes.size ? [...ts.notes.values()] : [], b = tsAll && tsAll.notes || [];
  return a.length || b.length ? a.concat(b).filter(x => x.i === i && x.k === k && !x.fixed) : [];
}

// رقم رسم علامة نهاية الآية (آخر رسومها)، أو -١ إن لم تزد رسومها على كلماتها
const endGlyph = i => HAS_S && glyphCount(i) > AYAT_S[i].split(' ').length ? glyphCount(i) - 1 : -1;
// صنف الكلمة في رسم الصفحة (للبحث والتسميع)
function wordCls(i, k) {
  let c = '';
  if (sHit && sHit.i === i && sHit.w.has(k)) c += ' found';
  if (ts && ts.ids.has(i) && k !== endGlyph(i)) {   // علامة نهاية الآية (رقمها) تبقى ظاهرة دائمًا
    c += ' tp';
    if ((ts.rv.get(i) ?? -1) >= k) c += ' rv';
    if (ts.hold && ts.hold.x.i === i && ts.hold.x.k === k) c += ' hold';   // موضع التوقف
    else if (ts.bad.get(i)?.has(k)) c += ' bad'; else if (ts.sus.get(i)?.has(k)) c += ' sus';
    if (ts.back && ts.back.far && ts.at && ts.at.i === i && ts.at.k === k) c += ' here';   // موضعك الذي رجعتَ عنه
  }
  if (ts && ts.cur && ts.cur.i === i && ts.cur.k === k) c += ' cur';   // آخر ما قرأتَ: يتنقّل معك كلمة كلمة
  if (ts && tsNotesAt(i, k).length) c += ' note';
  if (mis[i] && mis[i].some(x => tsGlyph(i, x.n) === k) && !tsMastered(i)) c += ' mis';
  if (wSay && wSay.i === i && wSay.k === k) c += ' say';   // تُنطق الآن وحدها
  if (aud && aud.i === i) c += ' play';   // الآية التي تُتلى الآن
  return c;
}
function ayCls(i) {
  const p = aud && aud.i === i ? ' play' : '';
  if (!ts || !ts.ids.has(i)) return p;
  return ' tp' + (ts.rv.has(i) ? ' rv' : '') + (ts.bad.get(i)?.size ? ' bad' : '') + p;
}
const tsSpans = (i, k) => document.querySelectorAll(k === undefined ? `#book [data-i="${i}"], #mtext [data-i="${i}"]` : `#book .w[data-i="${i}"][data-k="${k}"], #mtext .w[data-i="${i}"][data-k="${k}"]`);
function tsPaint(i) {   // يُحدِّث كلمات آية واحدة دون إعادة رسم الصفحة
  tsSpans(i).forEach(el => {
    const k = el.classList.contains('w') ? +el.dataset.k : null;
    el.classList.remove('rv', 'bad', 'sus', 'tp', 'hold', 'mis', 'play', 'note', 'cur', 'here', 'say');
    (k === null ? ayCls(i) : wordCls(i, k)).trim().split(/\s+/).filter(Boolean).forEach(c => el.classList.add(c));
  });
}

// كلمة عليها خطأ أو ملاحظة: الضغط عليها يُسمعك نطقها. والمخفية في التسميع لا تُنطق فتنكشف
const canSay = w => w.matches('.w.note, .w.bad, .w.hold, .w.mis') &&
  !($('reader').classList.contains('tsm-hide') && w.matches('.tp:not(.rv)') && (!w.matches('.bad') || w.matches('.hold')));
function wTipAt(w, html) {
  const tip = $('wTip');
  tip.innerHTML = html; tip.hidden = false;
  const r = w.getBoundingClientRect(), t = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(r.left + r.width / 2 - t.width / 2, innerWidth - t.width - 8)) + 'px';
  tip.style.top = (r.top - t.height - 8 < 8 ? r.bottom + 8 : r.top - t.height - 8) + 'px';
}
// بطاقة الملاحظة: حين تمرّ على كلمة فيها خطأ أو ملاحظة نطق
['book', 'mtext'].forEach(id => {
  $(id).addEventListener('mouseover', e => {
    const w = e.target.closest('.w');
    if (!w || !canSay(w)) { $('wTip').hidden = true; return; }
    const i = +w.dataset.i, k = +w.dataset.k, xs = tsNotesAt(i, k);
    const er = ts && [...ts.errs.values()].find(x => x.i === i && x.k === k) || (mis[i] || []).find(x => tsGlyph(i, x.n) === k);
    const c = er && (er.cls || er.c);
    wTipAt(w, (er && er.a ? `<b class="red">${simSay(er.a)}</b>` : c && TS_ERR[c] ? `<b class="red">${TS_ERR[c][1]}</b>` : '') +
      xs.map(x => `<b>${pronTxt(x.cls)}</b>${x.d ? `<span>${escHtml(x.d)}</span>` : ''}`).join('') + `<em>${icon('speaker')}</em>`);
  });
  $(id).addEventListener('mouseleave', () => { $('wTip').hidden = true; });
});

// ---------- نطق الكلمة وحدها ----------
// ملف لكل كلمة من Quran.com، ورقمه رقم الكلمة في الآية (وبيانات الموقع تعدّ علامات الوقف، أما الملفات نفسها فلا)
const wordAt = (i, n) => [suraOf[i], ayahOf(i), n - (n > WJOIN.get(i) ? 1 : 0)].map(pad3).join('_') + '.mp3';
// الكلمة المكررة برسمها وضبطها نطقها واحد: يكفيها ملف أول مواضعها، فتصير كلمات المصحف نحو ربع ملفاتها
let wordMap = null;
const wordKey = (w, n, j) => (n === j || n === j + 1 ? w[j - 1] + ' ' + w[j] : w[n - 1]).replace(/[\u06D6-\u06DB\u06DE\u06E9]/g, '');
function wordFiles() {
  if (!wordMap) {
    wordMap = new Map();
    for (let i = 0; i < TOTAL; i++) { const w = uWords(i), j = WJOIN.get(i) || 999; for (let n = 1; n <= w.length; n++) { const k = wordKey(w, n, j); if (!wordMap.has(k)) wordMap.set(k, wordAt(i, n)); } }
  }
  return wordMap;
}
// ثلاث كلمات لا ملف لها في الموقع: «خفّف» الأنفال ٦٦، و«ووجدوا» الكهف ٤٩، و«غرقًا» النازعات ١
const WORD_NONE = new Set(['008_066_002.mp3', '018_049_020.mp3', '079_001_002.mp3']);
const wordList = () => [...new Set(wordFiles().values())].filter(f => !WORD_NONE.has(f));
const wordFile = (i, n) => wordFiles().get(wordKey(uWords(i), n, WJOIN.get(i) || 999));
const wordGet = async f => AUD && AUD.word ? AUD.word(f) : 'https://audio.qurancdn.com/wbw/' + f;
const wordReady = (i, n) => { if (AUD && AUD.word && !WORD_NONE.has(wordFile(i, n))) AUD.word(wordFile(i, n)).catch(() => {}); };   // يُجهَّز حين تظهر الملاحظة، فيُسمع فور الضغط
const wsEl = new Audio();
let wsT = null;
// الميكروفون يُكتم أثناء النطق، وإلا سمع المحرّك الكلمة كأنك قرأتَها
let tsStream = null;
const tsMicOn = on => { if (tsStream) tsStream.then(s => s.getAudioTracks().forEach(t => { t.enabled = on; })).catch(() => {}); };
async function sayWord(i, k) {
  const n = glyphWord(i, k); if (!n) return;
  const old = wSay, me = wSay = { i, k };
  if (old && old.i !== i) tsPaint(old.i);
  tsPaint(i); wsEl.pause();
  if (aud && !audEl.paused) audEl.pause();
  if (ts) { ts.fix = { i, n }; tsWhere(); }   // ترجع إلى آيتها فتعيدها، ولو كانت بعيدة عن موضعك
  tsMicOn(false);
  clearTimeout(wsT); wsT = setTimeout(() => { if (wSay === me) wsDone(true); }, 12000);
  if (WORD_NONE.has(wordFile(i, n))) { wsDone('none'); return; }
  const url = await wordGet(wordFile(i, n)).catch(() => null);
  if (wSay !== me) return;
  if (!url) { wsDone(true); return; }
  wsEl.src = url;
  wsEl.play().catch(e => { if (wSay === me && e.name !== 'AbortError') wsDone(true); });
}
function wsDone(err) {
  const o = wSay; if (!o) return;
  wSay = null; clearTimeout(wsT); wsEl.pause();
  tsPaint(o.i);
  setTimeout(() => { if (!wSay) tsMicOn(true); }, 250);   // بعد أن يهدأ صداها
  const w = err && [...tsSpans(o.i, o.k)].find(x => x.offsetWidth);
  if (w) { wTipAt(w, err === 'none' ? '<b class="red">لا يتوفر نطق هذه الكلمة وحدها</b><span>لتسمعها في آيتها: الزر الأيمن على الآية، ثم الاستماع.</span>' : '<b class="red">تعذّر تشغيل النطق</b><span>يحتاج سماع الكلمة أول مرة إلى الإنترنت. ولتعمل كلها دونه نزّلها من الإعدادات.</span>'); setTimeout(() => { $('wTip').hidden = true; }, 5000); }
}
wsEl.addEventListener('ended', () => wsDone());
wsEl.addEventListener('error', () => { if (wSay && wsEl.getAttribute('src')) wsDone(true); });

// ---------- المقطع ----------
// مقاطع متصلة داخل سورة واحدة (المحرّك يتابع مقطعًا من سورة واحدة في كل مرة)
function segsOf(ids) {
  const out = [];
  [...new Set(ids)].sort((a, b) => a - b).forEach(i => {
    const s = suraOf[i], a = ayahOf(i), l = out[out.length - 1];
    if (l && l.s === s && l.to === a - 1) l.to = a; else out.push({ s, from: a, to: a });
  });
  return out;
}
const segIds = g => Array.from({ length: g.to - g.from + 1 }, (_, k) => ayahIdx(g.s, g.from + k));
const segTxt = g => `${SURAS[g.s - 1][0]} ${g.from === g.to ? ar(g.from) : `${ar(g.from)}–${ar(g.to)}`}`;
// المقطع الافتراضي: ورد اليوم في جلسة الحفظ أو المراجعة، وإلا آيات الصفحة الظاهرة
function defaultSegs() {
  if (readerMode === 'hifz' && hifzToday.length) return segsOf(hifzToday);
  if (readerMode === 'lvl' && lvNext.length) return segsOf(pageAyat(lvNext).filter(i => lvl[i] === 1));
  if (readerMode === 'rev' && revToday.length) {
    const ids = [];
    revToday.forEach(p => { for (let i = pageB[p - 1][0]; i <= pageB[p - 1][1]; i++) if (state[i] & 1) ids.push(i); });
    if (ids.length) return segsOf(ids);
  }
  return segsOf(visibleAyat()).slice(0, 1);
}
function readSegs() {
  const left = Math.max(0, wird - readCount(today())) || wird;
  const f = lastAyah >= 0 ? lastAyah : pageB[lastPage - 1][0];
  const t = pageB[Math.min(PAGES_N, lastPage + left - 1) - 1][1];
  return segsOf(Array.from({ length: t - f + 1 }, (_, k) => f + k));
}
function drawTsRead() {
  const left = Math.max(0, wird - readCount(today()));
  const vis = visiblePages();
  $('tsReadInfo').innerHTML = vis.includes(lastPage)
    ? `<b>${lastAyah >= 0 ? posName(lastAyah) : `صفحة ${ar(lastPage)}`}</b><span title="بقي من ورد اليوم">${left ? safahat(left) : '✓'}</span>`
    : `<b>صفحة ${ar(Math.min(...vis))}</b><span>قراءة حرة</span>`;
}
// موضع وردك في لوحة الصوت: تذكير إن كنتَ ستبدأ بعده بقليل، وطريق إليه في القراءة الحرة
function drawTsWird() {
  const b = $('tsWird'), r = tsReading(), man = tsManual() && tsSegs.length, here = !man && visiblePages().includes(lastPage);
  const s = man ? ayahIdx(tsSegs[0].s, tsSegs[0].from) : pageB[Math.min(...visiblePages()) - 1][0], d = here ? -1 : wirdNear(s, !r);
  b.hidden = tsActive() || tsBusy || (d < 0 && (!r || here));
  b.classList.toggle('near', d >= 0);
  b.innerHTML = icon('bookmark') + (d >= 0 ? nearTxt(d) : `وردك: ${wirdPosTxt()}`);
  b.title = d >= 0 ? 'ابدأ من موضع وردك ليُحسب لك معه' : 'انتقل إلى موضع وردك';
}
$('tsWird').onclick = () => {
  if (tsActive() || tsBusy) return;
  if (!tsReading()) $('tsManual').checked = false;   // من موضع الورد إلى حيث تقف، لا الآيات المحددة وحدها
  openReader(lastPage, tsReading() ? 'read' : readerMode); drawTsKind();
};
function drawTsKind() {
  const r = tsReading();
  $('tsTabs').querySelectorAll('[data-k]').forEach(b => { b.classList.toggle('on', b.dataset.k === tsKind); b.disabled = tsActive() || tsBusy; });
  $('tsHideRow').hidden = $('tsManualRow').hidden = r;
  $('tsRange').hidden = r || !$('tsManual').checked;
  $('tsAutoInfo').hidden = r || $('tsManual').checked;
  $('tsReadInfo').hidden = !r;
  $('tsManual').disabled = $('tsPron').disabled = tsActive() || tsBusy;
  if (r) drawTsRead(); else if (tsSegs.length) drawTsRange();
  drawTsWird();
}
$('tsManual').onchange = () => {
  try { localStorage.setItem(KEY + '.tsmanual', $('tsManual').checked ? '1' : '0'); } catch (e) {}
  if ($('tsManual').checked && !tsSegs.length) tsSegs = defaultSegs();
  drawTsKind(); if ($('tsManual').checked) drawTsRange();
};
$('tsPron').onchange = () => { try { localStorage.setItem(KEY + '.tspron', $('tsPron').checked ? '1' : '0'); } catch (e) {} };
try { $('tsPron').checked = localStorage.getItem(KEY + '.tspron') === '1'; } catch (e) {}
$('tsTabs').addEventListener('click', e => {
  const b = e.target.closest('[data-k]'); if (!b || tsActive() || tsBusy || b.dataset.k === tsKind) return;
  tsKind = b.dataset.k;
  try { localStorage.setItem(KEY + '.tskind', tsKind); } catch (err) {}
  if (!tsReading() && !tsSegs.length) tsSegs = defaultSegs();
  $('tsList').innerHTML = ''; $('tsSum').innerHTML = '';
  drawTsKind(); tsStatus();
});
function drawTsRange() {
  const g = tsSegs[0];
  $('tsSura').value = g.s;
  $('tsFrom').max = $('tsTo').max = SURAS[g.s - 1][1];
  $('tsFrom').value = g.from; $('tsTo').value = g.to;
  $('tsMore').textContent = tsSegs.length > 1 ? `ثم: ${tsSegs.slice(1).map(segTxt).join('، ')}` : '';
  $('tsRange').querySelectorAll('select,input').forEach(x => { x.disabled = tsActive() || tsBusy; });
  $('tsTabs').querySelectorAll('[data-k]').forEach(b => { b.disabled = tsActive() || tsBusy; });
  $('tsManual').disabled = $('tsPron').disabled = tsActive() || tsBusy;
}
function tsRangeChanged() {
  const s = +$('tsSura').value, n = SURAS[s - 1][1];
  let f = Math.min(n, Math.max(1, +$('tsFrom').value || 1)), t = Math.min(n, Math.max(1, +$('tsTo').value || f));
  if (t < f) t = f;
  tsSegs = [{ s, from: f, to: t }];
  drawTsRange(); drawTsLast(); drawTsWird();
}
$('tsSura').innerHTML = SURAS.map((x, k) => `<option value="${k + 1}">${ar(k + 1)}. ${x[0]}</option>`).join('');
$('tsSura').onchange = () => { $('tsFrom').value = 1; $('tsTo').value = SURAS[+$('tsSura').value - 1][1]; tsRangeChanged(); };
$('tsFrom').onchange = $('tsTo').onchange = tsRangeChanged;

// ---------- اللوحة ----------
function openTasmee(segs, kind) {
  if (tsActive()) return;
  if (!$('audBar').hidden) audStop(true);   // التلاوة تُسمع في الميكروفون
  if (kind || (segs && segs.length)) tsKind = kind || 'hifz';
  // مقطع محدد (من ورد الحفظ أو المراجعة أو «سمّع من هذه الآية»)، وإلا فما اخترتَه آخر مرة
  try { $('tsManual').checked = segs && segs.length ? true : localStorage.getItem(KEY + '.tsmanual') === '1'; } catch (e) {}
  if (screen !== 'reader') openReader(tsReading() ? lastPage : page, tsReading() ? 'read' : undefined);
  tsSegs = segs && segs.length ? segs : defaultSegs();
  if (tfIsOpen()) {   // اللوحتان في المكان نفسه
    $('tfPanel').classList.remove('open'); $('tfPanel').setAttribute('aria-hidden', 'true');
    tfStyle.textContent = ''; tfAyah = -1; bandAll();
  }
  $('tsPanel').classList.add('open'); $('tsPanel').setAttribute('aria-hidden', 'false');
  if (!$('reader').classList.contains('tf-open')) slideReader(() => { $('reader').classList.add('tf-open'); relayoutReader(); });
  $('tsList').innerHTML = ''; $('tsSum').innerHTML = '';
  drawTsRange(); drawTsLast(); drawTsKind(); tsStatus();
}
async function closeTasmee() {
  if (tsActive()) await tsStop(tsReading());   // القراءة: يُحفظ موضعك عند الإغلاق كذلك
  tsClear();
  $('tsPanel').classList.remove('open'); $('tsPanel').setAttribute('aria-hidden', 'true');
  if (!tfIsOpen()) slideReader(() => { $('reader').classList.remove('tf-open'); relayoutReader(); });
}
$('tsClose').onclick = () => closeTasmee();
$('tsBtn').onclick = () => tsIsOpen() ? closeTasmee() : openTasmee();
document.addEventListener('keydown', e => { if (e.key === 'Escape' && tsIsOpen() && cur < 0 && $('ctx').hidden) closeTasmee(); });

function drawTsLast() {
  const xs = tsLog.slice(0, 12);
  if (!xs.length) { $('tsLast').innerHTML = ''; return; }
  $('tsLast').innerHTML = `<details class="tslog"${tsLogOpen ? ' open' : ''}><summary>السجل</summary>` + xs.map(x =>
    `<div class="tlg"><div class="tlh">${icon(x.k === 'read' ? 'book' : 'mic')}${escHtml(x.r || '')}<span>${x.m ? `<b title="أخطاء">${ar(x.m)}</b>` : icon('check')}${agoTxt(x.t)}</span></div>` +
    (x.e || []).map(y => y.a ? simPair(y.i, y.a, false, !!y.f) : `<button class="tse${y.f ? ' ok' : ''}" data-i="${y.i}" title="${tsErrName(y.c)}">${errMark(y.c, y.w || '', y.f)}<em>${ayahRef(y.i)}</em></button>`).join('') +
    (x.p || []).map(y => `<button class="tse pn${y.f ? ' ok' : ''}" data-i="${y.i}" title="${escHtml(y.d || '')}">${y.f ? icon('check') : ''}<q>${escHtml(y.w || '')}</q><span>${pronTxt(y.c)}</span><em>${ayahRef(y.i)}</em></button>`).join('') + '</div>').join('') + '</details>';
}
$('tsLast').addEventListener('toggle', e => { tsLogOpen = e.target.open; }, true);
$('tsLast').addEventListener('click', e => {
  const b = e.target.closest('.tse, .simr[data-k]'); if (!b) return;
  const i = +b.dataset.i;
  if (!visiblePages().includes(pageOf[i])) openReader(pageOf[i], readerMode);
});
async function tsStatus(msg) {
  const el = $('tsState');
  if (msg !== undefined) { el.innerHTML = msg; return; }
  if (tsActive()) return;
  const have = await tsHaveModel(); if (tsActive()) return;   // بدأتَ أثناء الانتظار
  tsGoSet(have ? 'mic' : 'update', have ? (tsReading() ? 'ابدأ القراءة' : 'ابدأ التسميع') : 'نزّل نموذج التعرّف وابدأ');
  el.innerHTML = have ? '' : `<span class="muted">تنزيل ${ar(TS_MB)} م.ب مرة واحدة</span>`;
}
// الزر الكبير: ميكروفون تبدأ به، ومربع تنهي به، وسهم لتنزيل النموذج أول مرة
function tsGoSet(ic, name) {
  const b = $('tsGo'); b.innerHTML = icon(ic); b.title = name; b.setAttribute('aria-label', name);
  b.classList.remove('held'); b.style.removeProperty('--lv');
  $('tsPanel').classList.toggle('live', ic === 'stop');
}

// ---------- المحرّك ----------
function loadTilawa() {
  return tsLoading ||= (async () => {
    tsLib ||= await import('./vendor/tilawa/tilawa.mjs');
    tsRef ||= await (await fetch('vendor/tilawa/ref-v3.json')).json();
    tsEngine = await tsLib.createTilawa({
      reference: tsRef, tier: 'full', providers: ['wasm'], recordEvidence: true, telemetry: false,   // لا يُرسل شيء عن الاستعمال
      storage: DESK && DESK.tilawa ? DESK.tilawa : undefined,
      wasmPaths: new URL('vendor/tilawa/ort/', location.href).href,
      onProgress: p => {
        if (p.stage === 'model' && !p.fromCache) tsStatus(`<div class="muted">${pct(Math.round((p.fraction || 0) * 100), 100)}</div><div class="prog"><span style="width:${Math.round((p.fraction || 0) * 100)}%"></span></div>`);
        else if (p.stage === 'warmup') tsStatus('<i class="tsdots"><i></i><i></i><i></i></i>');
      },
    });
    simX ||= QMSim.index(tsRef);
    // نماذج الإصدارات السابقة لم تعد تُستعمل: تُحذف من الجهاز
    if (DESK && DESK.tilawa) (await DESK.tilawa.keys()).filter(k => !TS_KEEP.some(m => k.startsWith(m))).forEach(k => DESK.tilawa.delete(k));
    return tsEngine;
  })().catch(e => { tsLoading = null; throw e; });
}

// ---------- الجلسة ----------
function tsBegin(g) { tsBeginIds(segIds(g)); ts.seg = g; }
// ids آيات متتالية بترتيب المصحف (قد تعبر السور). auto: تسميع حر لم يُعرف موضعه بعد (anchored)
function tsBeginIds(ids, auto = false) {
  const W = ids.map(i => tsRef ? tsRef.ayahs[i].w.length : glyphCount(i) - 1), base = [];
  let tot = 0; W.forEach(w => { base.push(tot); tot += w; });
  const old = ts;
  ts = { ids: new Set(ids), order: ids, rv: new Map(), bad: new Map(), sus: new Map(), errs: new Map(), notes: new Map(), reached: -1, seg: null,
    W, base, total: tot, L: 0, heard: 0, hold: null, auto, anchored: !auto, cand: null, back: null, fix: null, at: null, rev: null, s0: -1, top: 0 };   // rev: موضعك قبل أن ترجع عنه كثيرًا، وs0: حيث رجعتَ، وtop: أبعد ما سُمع
  $('reader').classList.remove('tsm-far');
  if (old) old.order.forEach(i => { if (!ts.ids.has(i)) tsPaint(i); });
  $('reader').classList.toggle('tsm-hide', !tsReading() && tsHide());
  $('reader').classList.toggle('tsm-read', tsReading());
  paintVer++; repaintPages(); startReadTimer();
  if (!visiblePages().includes(pageOf[ids[0]])) openReader(pageOf[ids[0]], readerMode);
}
function tsClear() {
  ts = null; tsAll = null; tsGap = null; sim = null; simBuf = [];
  $('reader').classList.remove('tsm-hide', 'tsm-read', 'tsm-far');
  paintVer++; if (screen === 'reader') { repaintPages(); startReadTimer(); }
}
let tsAll = null;   // نتيجة الجلسة كلها عبر المقاطع: {done: Set، bad: Set، errs: []}
$('tsGo').onclick = () => tsActive() ? tsStop(true) : tsStart();
async function tsStart() {
  if (tsBusy) return;
  tsBusy = true; drawTsRange();
  $('tsGo').disabled = true; $('tsList').innerHTML = ''; $('tsSum').innerHTML = '';
  const mic = tsLib && tsLib.prepareMicrophone ? (() => { try { return tsLib.prepareMicrophone(); } catch (e) { return null; } })() : null;
  try {
    await loadTilawa();
    tsAll = { done: new Set(), bad: new Set(), errs: [], pages: 0, pron: tsPronOn() }; tsGap = null;
    if (tsReading()) { if (readerMode !== 'read') openReader(visiblePages().includes(lastPage) ? lastPage : Math.min(...visiblePages()), 'read'); tsSegs = readSegs(); }
    tsSeg = 0;
    await tsRun(mic);
  } catch (e) {
    mic && mic.release();
    tsSession = null; tsMic = null;
    tsStatus(`<span class="terr">${tsErrText(e)}</span>`);
    tsGoSet('mic', 'أعد المحاولة');
  } finally {
    tsBusy = false; $('tsGo').disabled = false; drawTsRange();
  }
}
function tsErrText(e) {
  const code = e && e.reason;
  if (code === 'denied') return 'لم يُسمح للتطبيق باستخدام الميكروفون. من إعدادات ويندوز: الخصوصية والأمان ← الميكروفون، فعّل «السماح لتطبيقات سطح المكتب بالوصول إلى الميكروفون».';
  if (code === 'unavailable') return 'لم يُعثر على ميكروفون. صِل ميكروفونًا ثم أعد المحاولة.';
  if (!navigator.onLine && !tsEngine) return 'تعذّر تنزيل نموذج التسميع: لا اتصال بالإنترنت. يحتاج التنزيل الأول فقط إلى الإنترنت.';
  return 'تعذّر بدء التسميع: ' + escHtml(String(e && e.message || e)).slice(0, 200);
}
// آيات المتابعة الحرة من الآية f: ثلاثون صفحة بعدها، ويُعاد بناؤها إن انتقلتَ إلى موضع آخر
const tsRunIds = f => { const t = pageB[Math.min(PAGES_N, pageOf[f] + 29) - 1][1]; return Array.from({ length: t - f + 1 }, (_, k) => f + k); };
const tsPolicy = () => tsPronOn() ? { pronunciation: true } : {};
async function tsRun(prepared) {
  if (!tsManual()) {   // تسميع حر: القراءة من موضع الورد مبدئيًا، والحفظ من الصفحة الظاهرة (مخفية)، حتى يُعرف موضعك
    const vis = visiblePages();   // القراءة: من موضع الورد إن كان أمامك، وإلا فقراءة حرة من الصفحة الظاهرة
    tsBeginIds(tsReading() ? tsRunIds(pageB[(vis.includes(lastPage) ? lastPage : Math.min(...vis)) - 1][0]) : visibleAyat(), true);
    sim = null; simBuf = [];
    tsSession = tsEngine.startFreeRecitation(tsPolicy());
  } else {
    const g = tsSegs[tsSeg];
    tsBegin(g); simBegin(ayahIdx(g.s, g.from), 1);
    tsSession = tsEngine.startMemorization({ surah: g.s, fromAyah: g.from, toAyah: g.to }, tsPolicy());
  }
  tsSession.subscribe(tsHandle);
  tsGoSet('stop', tsReading() ? 'أنهِ القراءة' : 'أنهِ التسميع');
  tsStatus('<span id="tsWhere"></span>');
  tsWhere();
  $('tsHint').hidden = tsReading();
  const mic = prepared || (tsLib.prepareMicrophone ? tsLib.prepareMicrophone() : null);
  tsStream = mic && mic.stream;   // لنكتمه أثناء نطق كلمة
  tsMic = await tsEngine.listen(tsSession, { prepared: mic || undefined, onLevel: db => $('tsGo').style.setProperty('--lv', Math.max(0, Math.min(1, (db + 60) / 50)).toFixed(2)) }).catch(e => { mic && mic.release(); throw e; });
}
// أحداث المحرّك (وتُستعمل في الاختبار مباشرة)
// يتابعك التطبيق بترتيب الآيات: لا يُظهر كلمة ولا يتقدّم إلا من موضعك. إن اختلفت كلمة، أو انتقلتَ إلى آية
// بعدها قبل أن تُتمّ آيتك (كأن تدمج آيتين)، يتوقف عند موضع الخطأ ولا يكمل حتى تعيده صحيحًا.
// المواضع تُعدّ بالكلمات على امتداد المقطع: ts.L عدد ما قرأتَه منها، وts.base[p] أول كلمات الآية p
const TS_LAG = 3;   // كلمات قد تفوت أحداثَ المحرّك عند الانتقال إلى الآية التالية، فلا تُعدّ تجاوزًا
const tsMark = (m, i, k, on) => { if (on) { if (!m.has(i)) m.set(i, new Set()); m.get(i).add(k); } else m.get(i)?.delete(k); };
const tsAyahAt = L => { let p = ts.order.length - 1; while (p > 0 && ts.base[p] >= L) p--; return p; };   // الآية التي فيها الكلمة L
let tsJumps = 0;
function tsHandle(e) {
  if (!ts) return;
  tsSimFeed();
  if (e.type === 'position') {
    const c = e.observed && e.observed[0];
    if (!c || e.state !== 'locked') return;
    const i = ayahIdx(c.word.surah, c.word.ayah);
    if (tsSimOn(i, c.word.word)) return;
    tsNotesHeard(i, c.word.word); tsRunOn(i, c.word.word);
    if (tsGoBack(i, c.word.word, c)) return;
    if (ts.auto && tsAutoPos(i, c.word.word, c)) return;
    const p = ts.order.indexOf(i);
    if (p >= 0) tsFollow(ts.base[p] + Math.min(c.word.word, ts.W[p]));
  } else if (e.type === 'checker') {
    if (ts.auto && !ts.anchored) return;
    const i = ayahIdx(e.location.surah, e.location.ayah), p = ts.order.indexOf(i);
    if (p < 0) return;
    const n = Math.min(e.location.word, ts.W[p]), k = tsGlyph(i, n), at = ts.base[p] + n;
    // رجعتَ أبعد من آية فنبّهناك: ما يُسمع هناك لا يُحكم عليه حتى تعود إلى موضعك أو تواصل من هناك
    if (ts.back && (ts.back.far || i > ts.back.i) && !ts.errs.has(e.id) && !ts.notes.has(e.id)) return;
    if (e.state === 'confirmed' && at > ts.top + TS_LAG && !ts.errs.has(e.id)) return;   // لم تصل إليه بعد: ظنّ من المحرّك
    if (!TS_ERR[e.errorClass]) { tsPronNote(e, i, n, k); return; }   // نطق أو تجويد: لا يوقف المتابعة
    // «suspected» حالة عمل للمحرّك لا تُعرض، إلا الكلمة الناقصة بعد أن تجاوزتَها (due): كلمة ما زالت عليك
    if (e.state === 'suspected') { tsMark(ts.sus, i, k, !!e.due && !ts.hold); tsPaint(i); return; }
    tsMark(ts.sus, i, k, false);
    // أعدتَ كلمة فسمعها المحرّك ناقصة وحسبها كلمة زائدة: ليست خطأً
    // وكذلك إن كانت الحروف المسموعة مطابقة للآية: يُقدَّم ما سُمع على حكم المحرّك
    if (e.state === 'confirmed' && !ts.errs.has(e.id) && e.errorClass !== 'skipped_passage' && simX) {
      const g = tsAbs(i, n) - 1, add = e.errorClass === 'added_word';
      if ((add && e.observed && QMSim.again(simX, e.observed, g) <= TS_AGAIN) || (sim && sim.s.right(g, e.expected, add))) { tsPaint(i); return; }
    }
    if (e.state === 'confirmed') {
      if (ts.errs.has(e.id) || (ts.hold && at > ts.hold.at)) { tsPaint(i); return; }   // ما بعد موضع التوقف يُعاد على كل حال
      if (ts.hold && ts.hold.x.sim && (!ts.hold.back || e.errorClass === 'skipped_passage')) return;   // نبّهك إليها فحص المتشابهات قبله، وما قبلها قرأتَه صحيحًا
      const prev = [...ts.errs.values()].find(x => x.i === i && x.n === n);
      if (prev && prev.sim && prev.fixed && sim && sim.s.now - prev.tf < 75) return;   // حكم متأخر على ما صحّحتَه قبل ثوانٍ
      if (prev) ts.errs.delete(prev.id);
      // تكرار الخطأ في الموضع نفسه، أو تجاوز مقطع: خطأ يُحفظ لتعود إليه
      const x = { id: e.id, i, n, k, cls: e.errorClass, big: e.errorClass === 'skipped_passage' || !!prev, fixed: false };
      ts.errs.set(e.id, x);
      tsHoldAt(at, x);
    } else if (ts.errs.has(e.id)) {   // resolved أو uncertain: صحّحتَ، أو لم يتأكد المحرّك منه
      const x = ts.errs.get(e.id);
      if (x.sim) { if (e.state === 'resolved' && ts.hold && ts.hold.x === x && ts.hold.back) tsRelease('read'); return; }   // أثبته فحص المتشابهات: لا يسقط بتراجع المحرّك
      if (ts.hold && ts.hold.x === x) { tsRelease('engine'); if (ts.heard > ts.L) tsFollow(ts.heard); }
      if (!x.big) { ts.errs.delete(e.id); tsMark(ts.bad, x.i, x.k, false); }
      tsPaint(x.i);
    }
    drawTsErrs();
  }
}
// الرجوع: إن أعدتَ شيئًا من آيتك أو من التي قبلها (أو رجعتَ إلى كلمة ضغطتَ عليها لتصلحها) تبعك المؤشر، وبقي ما وصلتَ إليه.
// وإن رجعتَ أبعد من ذلك نبّهك التطبيق إلى موضعك، فإن واصلتَ من هناك بالترتيب تابعك منه. يُعاد true إن عولج الموضع هنا
const TS_AGAIN = 0.26;   // أقصى فرق تُعدّ معه الكلمة الزائدة إعادةً لما قبلها
const TS_BACK_ON = 8, TS_NEAR = 20;   // كلمات بالترتيب تكفي ليتابعك من موضع سابق، وأبعد ما يُعدّ رجوعًا (آيات) لا انتقالًا
function tsGoBack(i, w, c) {
  if (!ts.L || (ts.auto && !ts.anchored)) return false;
  const p = ts.order.indexOf(i), o = p < 0 ? -1 : ts.base[p] + Math.min(w, ts.W[p]), b = ts.back;
  if (p < 0 ? i > ts.order[0] : o >= ts.L) {   // عند موضعك أو بعده
    if (o > ts.L) ts.fix = null;
    if (b) { ts.back = null; tsCursor(ts.at); tsFarShow(); if (!ts.hold) tsWhere(); }
    return false;
  }
  const li = ts.order[tsAyahAt(Math.max(1, ts.L - 1))];   // آيتك (وقد يسبقك المحرّك إلى أول كلمة من التي بعدها)
  const on = b && (i === b.i ? w >= b.w : i === b.i + 1);   // تواصل من حيث رجعتَ
  const ok = i >= (ts.rev != null ? ts.s0 : li - 1) || (on && !b.far) || (!!ts.fix && Math.abs(i - ts.fix.i) <= 1);
  if (!ok && (li - i > TS_NEAR || pageOf[li] - pageOf[i] > 2)) return false;   // موضع آخر من المصحف: انتقال لا رجوع
  if (p >= 0) ts.heard = o;
  // حين ترجع قد يظن المحرّك أنك تجاوزتَ ما أمامك قبل أن يعرف موضعك: يسقط الخطأ إن لم يُسمع منك بعده إلا كلمة أو كلمتان
  if (ts.hold && (ts.hold.x.cls === 'skipped_passage' ? ts.top <= ts.hold.at + 2 : !ok && ts.top < ts.hold.at)) {
    const x = ts.hold.x; tsRelease('engine'); ts.errs.delete(x.id); tsMark(ts.bad, x.i, x.k, false); tsPaint(x.i); drawTsErrs();
  }
  if (ok && ts.hold) ts.hold.back = true;   // رجعتَ إلى ما قبل موضع الخطأ لتعيده
  ts.cand = null;
  const n = !on ? 1 : b.n + (i !== b.i || w > b.w);
  ts.back = { i, w, n, far: !ok, c: on ? b.c : c, s: on ? b.s : i };
  if (!ok && ts.auto && n >= (ts.rev == null && ts.L - (ts.L1 || 0) < 4 ? 2 : TS_BACK_ON)) {   // أو ثبت المحرّك على موضع خطأ أول الأمر
    const rev = ts.rev ?? (n >= TS_BACK_ON ? ts.order[tsAyahAt(Math.max(1, ts.L + 1))] : null), s0 = Math.min(i, ts.back.s);
    tsRelocate(i, w, c, ts.back.c); ts.rev = rev; ts.s0 = s0; tsWhere(); return true;
  }
  const W = p < 0 ? uWords(i).length : ts.W[p];
  tsCursor({ i, k: tsGlyph(i, Math.min(w, W)) });
  tsFarShow(); tsWhere();
  // تُقلب الصفحة إلى ما تعيده إن واصلتَ فيه (لا لكلمة أو كلمتين)، وإلى ما بعده حين تُتمّ آيته
  const q = w >= W && i < li ? i + 1 : i;
  if (n >= 3 && !visiblePages().includes(pageOf[q])) openReader(pageOf[q], readerMode);
  return true;
}
function tsFarShow() {
  const far = !!(ts.back && ts.back.far);
  if ($('reader').classList.contains('tsm-far') === far) return;
  $('reader').classList.toggle('tsm-far', far);
  if (ts.at) tsPaint(ts.at.i);
}
// المؤشر على كلمة بعينها
function tsCursor(c) {
  const old = ts.cur, same = (x, y) => x && y && x.i === y.i && x.k === y.k;
  ts.cur = c;
  if (old && !same(old, c)) tsPaint(old.i);
  if (c && !same(old, c)) tsPaint(c.i);
}
// ملاحظة نطق رجعتَ إلى كلمتها وقرأتَها وما بعدها بالترتيب ولم يعدها المحرّك: صحّحتَها، فتزول علامتها
const TS_PAST = 3;   // كلمات بعدها يكون المحرّك قد حكم فيها على قراءتك الجديدة
let tsCum = null, tsNow = 0;
const tsAbs = (i, n) => {   // رقم الكلمة في المصحف كله
  if (!tsCum) { tsCum = new Uint32Array(TOTAL + 1); tsRef.ayahs.forEach((x, j) => { tsCum[j + 1] = tsCum[j] + x.w.length; }); }
  return tsCum[i] + n;
};
const tsAllNotes = () => [...(ts ? ts.notes.values() : []), ...(tsAll && tsAll.notes || [])];
function tsNotesHeard(i, w) {
  const g = tsNow = tsAbs(i, w);
  let done = false;
  for (const x of tsAllNotes()) {
    if (x.fixed) continue;
    const at = tsAbs(x.i, x.n);
    if (g <= at && x.top - g >= 2 && at - g <= 60) x.re = g;             // رجعتَ إليها أو إلى ما قبلها
    else if (x.re != null) x.re = g >= x.re && g - x.re <= TS_PAST ? g : null;   // وتقرأ بالترتيب دون قفز
    x.top = Math.max(x.top, g);
    if (x.re != null && x.re >= at + TS_PAST) { x.fixed = true; x.re = null; done = true; tsPaint(x.i); }
  }
  if (done) drawTsErrs();
}
// التسميع الحر: أول موضع ثابت يحدد المقطع، والانتقال البعيد (أبعد من آيتين، أو إلى سورة أخرى) يبدأ مقطعًا جديدًا
// بعد أن يثبت عليه المحرّك. يُعاد true إن عولج الموضع هنا، وfalse ليُتابَع بترتيب الآيات كالمعتاد
const TS_FAR = 2;
function tsAutoPos(i, w, c) {
  if (!ts.anchored) { tsAnchor(i, w, c); return true; }
  const p = ts.order.indexOf(i), pe = tsAyahAt(Math.min(ts.total, ts.L + 1));
  // في القراءة: ما بعد موضعك في الصفحة نفسها أو التي تليها يُتابَع بالترتيب (وقد يكون المحرّك لم يسمع بعض ما قرأت)
  const ahead = tsReading() ? p >= 0 && pageOf[i] > pageOf[ts.order[pe]] + 1 : p > pe + TS_FAR;
  if (p >= 0 && !ahead && p >= pe - TS_FAR) { ts.cand = null; return false; }
  const cd = ts.cand;
  if (cd && i >= cd.i && i <= cd.i + 1 && (i > cd.i || w >= cd.w)) { cd.n++; cd.i = i; cd.w = w; } else ts.cand = { i, w, n: 1, c };
  if (ts.cand.n >= 2) tsRelocate(i, w, c, ts.cand.c);
  return true;
}
// القراءة: يبدأ المقطع من حيث بدأتَ فعلًا، ولا يُعلَّم ما قبله. إن بدأتَ عند موضع وردك أو بعده بآية (قد يفوت المحرّكَ أولُ ما قرأتَ)
// فمن موضعك. وإن بدأتَ في الصفحة التي تليه انتقل إليها موضع الورد، ولا تُحسب صفحة موضعك إلا إن قلتَ إنك قرأتَها
let tsGap = null;   // {wp: موضع الورد، s: حيث بدأتَ، lp وla: موضع الورد قبل أن ينتقل}
function tsReadFrom(s) {
  const g = tsGap;
  if (g && s < g.s && lastPage === pageOf[g.s]) { lastPage = g.lp; lastAyah = g.la; tsGap = null; afterReadChange(true); drawTsGap(); }   // رجعتَ إلى ما تركتَه
  const f = pageB[lastPage - 1][0], wp = lastAyah >= 0 ? lastAyah : f;
  if (s < f || pageOf[s] > lastPage + 1) return s;   // خارج موضع الورد
  if (s <= wp + 1) return Math.min(s, wp);
  if (pageOf[s] > lastPage) {
    tsGap = { wp, s, lp: lastPage, la: lastAyah };
    lastPage = pageOf[s]; lastAyah = pageB[lastPage - 1][0] === s ? -1 : s;
    afterReadChange(true); drawTsGap();
  }
  return s;
}
function drawTsGap() {
  const g = tsGap;
  $('tsSum').innerHTML = g ? `<div class="tschips"><span>الصفحة ${ar(g.lp)} لم تُحسب</span><button class="lnk" id="tsGapOk">قرأتُها</button></div>` : '';
}
// أول ما يُعرف موضعك: يبدأ المقطع منه. القراءة في صفحة موضع وردك أو التي تليها وردٌ
// المحرّك يثبت على موضعك بعد كلمات (أو آية إن تشابهت مع غيرها)، ومعه ما سمعه قبلها (span): فيبدأ المقطع من حيث بدأتَ
function tsSpanStart(c, i) {
  const st = c && c.span && c.span.start; if (!st) return null;
  const j = ayahIdx(st.surah, st.ayah);
  return j >= 0 && j <= i && i - j <= 10 ? { j, w: st.word } : null;
}
function tsAnchor(i, w, c) {
  let sp = tsSpanStart(c, i);
  const here = tsSimHere(i, sp); if (here) ({ i, w, sp } = here);
  const s = sp ? sp.j : i;
  tsBeginIds(tsRunIds(tsReading() ? tsReadFrom(s) : s), true);
  const p = ts.order.indexOf(i);
  ts.anchored = true; ts.cand = null; if (tsAll) tsAll.first = s;
  tsSetL(ts.L1 = ts.base[p] + Math.min(w, ts.W[p]));
  tsFrom(sp, true);
  const cells = simBuf; simBuf = [];
  simBegin(s, sp ? sp.w : w, cells);
  drawTsErrs();
}
// التسميع: لا تُعدّ الآية الأولى مسمَّعة إن بدأتَ من وسطها. وأول الآية إن تشابه مع آيات أخرى لا يثبت عليه المحرّك،
// فإن كنتَ بدأتَ لتوّك أو أتممتَ آيتك قبلها وثبت في نصفها الأول، فقد بدأتَها من أولها
const TS_LOCK_WORDS = 5;
function tsFrom(sp, fresh) {
  const q = sp ? ts.order.indexOf(sp.j) : -1;
  ts.L0 = tsReading() ? 0 : q < 0 ? Math.max(0, ts.L - TS_LOCK_WORDS)
    : fresh && sp.w <= Math.max(2, Math.ceil(ts.W[q] / 2)) ? ts.base[q] : Math.max(0, ts.base[q] + sp.w - 2);
}
// انتقلتَ إلى موضع آخر: تُجمع نتيجة ما قبله، ويبدأ مقطع جديد من حيث أنت
function tsRelocate(i, w, c, c0) {
  clearTimeout(tsReveal.t);
  if (ts.hold) { ts.hold.x.big = true; ts.hold = null; }   // تركتَ موضع التوقف دون أن تعيده: يُحفظ لتعود إليه
  const fresh = ts.order.some((j, q) => Math.abs(ts.L - ts.base[q] - ts.W[q]) <= 1);   // كنتَ عند آخر آية
  tsCollect();
  const a = tsSpanStart(c0, i), b = tsSpanStart(c, i);   // أبكر ما سُمع من الموضع الجديد
  const sp = a && b ? (a.j < b.j || (a.j === b.j && a.w <= b.w) ? a : b) : a || b;
  const s = sp ? sp.j : i;
  if (tsAll && i > ts.order[tsAyahAt(Math.max(1, ts.L))]) tsAll.first = s;   // إلى ما بعده
  tsBeginIds(tsRunIds(tsReading() ? tsReadFrom(s) : s), true);
  ts.anchored = true;
  const p = ts.order.indexOf(i);
  tsSetL(ts.L1 = ts.base[p] + Math.min(w, ts.W[p]));
  tsFrom(sp, fresh);
  simBegin(i, w);
  drawTsErrs();
}
// ---------- الكلمة المنسية والمتشابهات ----------
// المحرّك يتساهل مع كلمة لها شبيه في موضع آخر («تسطع» مكان «تستطع» في الكهف) فيُكمل دون تنبيه، وقد ينتقل إلى الآية الشبيهة.
// فيُقارَن ما سمعه حرفًا حرفًا بنص آيتك (mutashabih.js)، ويُبحث عن الموضع الذي توافقه قراءتك في المصحف كله
let simX = null, sim = null, simBuf = [];   // sim: {s: جلسة الفحص، t: زمن التوقف، far: مواضع بعيدة بعده}، وsimBuf: ما سُمع قبل أن يُعرف موضعك
const SIM_CLS = { swap: 'wrong_word', add: 'added_word', omit: 'omitted_word', drift: 'drift' };
const SIM_PAST = 8, SIM_LAG = 10, SIM_AWAY = 12;   // كلمات بعد موضع التوقف تكفي للمتابعة، وأحرف لم توافق آيتك بعد، ومواضع في آية أخرى تعني أنك تركتَ آيتك
function simBegin(i, n, cells = []) {
  sim = null; if (!simX) return;
  const N = cells.reduce((t, c) => t + c.phonemes.length, 0);
  sim = { s: QMSim.session(simX, tsAbs(i, n) - 1, [], Math.max(40, N)), t: -1, far: 0 };
  if (N) { sim.s.push(cells); tsSimCheck(); }
}
const tsSimO = g => { const i = simX.ay[g], p = ts.order.indexOf(i); return p < 0 ? -1 : ts.base[p] + Math.min(g - simX.start[i] + 1, ts.W[p]); };
function tsSimFeed(end) {
  if (!tsSession || !simX || !tsSession.evidence) return;
  const cells = tsSession.evidence().splice(0);   // يُفرَّغ أولًا بأول، وإلا كبر مع طول الجلسة
  if (ts.auto && !ts.anchored) {
    simBuf.push(...cells);
    const f = c => c.posteriors ? c.posteriors.startFrame : 0;
    while (simBuf.length > 1 && f(simBuf[simBuf.length - 1]) - f(simBuf[0]) > 1000) simBuf.shift();   // آخر أربعين ثانية
    return;
  }
  if (!sim || (!cells.length && !end)) return;
  sim.s.push(cells); tsSimCheck(end);
}
function tsSimCheck(end) {
  const S = sim.s;
  for (const f of S.check(end)) if (tsSimErr(f, end)) break;   // ما بعد التوقف يُعاد على كل حال
  if (end) return;
  const h = ts.hold, P = S.pos;
  if (h && P) {
    const g = tsAbs(h.x.i, h.x.n) - 1;
    if ((h.back || h.x.sim || h.x.cls !== 'added_word') && S.read(g, g + (h.x.sim ? h.x.len : 1) - 1, sim.t)) { tsRelease('read'); tsSetL(Math.max(h.at, tsSimO(P.last))); }
    else if (P.last < g) h.back = true;
  } else if (S.heard.length > 320 && (!P || P.lag > 60)) S.at(Math.min(simX.n - 1, tsAbs(ts.order[tsAyahAt(ts.L + 1)], 1) - 1));   // كلام ليس من الآية
}
// المحرّك في آية أخرى: إن كان ما يُسمع يوافق آيتك فهي شبيهتها، والمتابعة في آيتك. ويُعاد true إن عولج الموضع هنا
function tsSimOn(i, w) {
  if (!sim || (ts.auto && !ts.anchored)) return false;
  const p = ts.order.indexOf(i), P = sim.s.pos;
  if (p >= 0 && Math.abs(p - tsAyahAt(ts.L + 1)) <= 1) {   // في آيتك: وإن ضاع الفحص عاد إلى موضعك
    if (!ts.hold && sim.s.heard.length > 40 && (!P || P.lag > 40)) sim.s.at(tsAbs(i, Math.min(w, ts.W[p])) - 1);
    sim.far = 0; return false;
  }
  if (P && P.lag <= SIM_LAG && Math.abs(tsSimO(P.last) - ts.L) <= 30) {
    const o = tsSimO(P.last); sim.far = 0;
    if (!ts.hold && o > ts.L && o - ts.L <= SIM_PAST) tsSetL(o);
    return true;
  }
  return !!(ts.hold && ts.hold.x.sim && ++sim.far < SIM_AWAY);   // نبّهك التطبيق إلى أنك في آية شبيهة: ينتظرك قبل أن يتابعك هناك
}
// أول ما يثبت المحرّك قد يثبت على آية بعيدة تشبه ما في الصفحة أمامك (أخطأتَ في كلمة فوافقتها): الصفحة أولى إن وافقتها قراءتك إلا قليلًا
function tsSimHere(i, sp) {
  if (!simX || !simBuf.length) return null;
  const pg = visiblePages(), p0 = Math.max(1, Math.min(...pg) - 1), p1 = Math.min(PAGES_N, Math.max(...pg) + 1);   // والتي قبلها وبعدها
  const vis = Array.from({ length: pageB[p1 - 1][1] - pageB[p0 - 1][0] + 1 }, (_, k) => pageB[p0 - 1][0] + k), H = simBuf.flatMap(c => c.phonemes).filter(p => p.p !== '|' && simX.chars.has(p.p));
  if (vis.includes(i) || H.length < 12) return null;
  const free = Math.max(40, H.length), room = Math.ceil(H.length / 3) + 14, from = j => tsAbs(j, 1) - 1;
  const cost = j => QMSim.align(simX, H, from(j), from(j), Math.min(simX.n, from(j) + room), free).cost;
  let b = null; for (const j of vis) { const c = cost(j); if (!b || c < b.c) b = { j, c }; }
  if (!b || b.c > H.length * 0.2 || b.c > cost(sp ? sp.j : i) + 7) return null;
  const s = QMSim.session(simX, from(b.j), [], free); s.push(simBuf); s.check();
  const P = s.pos; if (!P) return null;
  const at = g => ({ j: simX.ay[g], w: g - simX.start[simX.ay[g]] + 1 }), e = at(P.g);
  return { i: e.j, w: e.w, sp: at(P.first) };
}
function tsBub() {
  const x = ts && ts.hold && ts.hold.x, a = x && x.a; if (!a) return '';
  const m = Math.min(a.m, 3), said = m ? uWords(a.i).slice(a.n - 1, a.n - 1 + m).join(' ') + (m < a.m ? ' …' : '') : '';
  return `${said ? `<q>${escHtml(said)}</q>` : ''}<small>${icon('twin')}${ayahRef(a.i)}</small>`;
}
const errW = x => x.len > 1 ? uWords(x.i).slice(x.n - 1, x.n - 1 + Math.min(x.len, 4)).join(' ') + (x.len > 4 ? ' …' : '') : tsWord(x.i, x.n);   // الكلمة أو الكلمات الناقصة
function simSay(a) {
  const said = `«<q>${escHtml(uWords(a.i).slice(a.n - 1, a.n - 1 + a.m).join(' '))}</q>»`, at = ayahRef(a.i);
  return a.k === 'swap' ? `قرأتَ ${said} كما في ${at}` : a.k === 'add' ? `زدتَ ${said} كما في ${at}`
    : a.k === 'omit' ? `تركتَ ${plural(a.y, 'كلمة', 'كلمتين', 'كلمات', 'كلمة')}، فوافقت قراءتك ${at}` : `أكملتَ من ${at}`;
}
// الموضعان معًا: الصواب في آيتك، وما وافقته قراءتك، والفرق معلَّم فيهما. veil: لا تُكشف الكلمة المخفية وأنت تحاول تذكّرها
function simPair(i, a, veil, ok) {
  const side = (i, n, m, cls, hide) => {
    const W = uWords(i), f = Math.max(0, n - 5), t = Math.min(W.length, n + m + 2), txt = (x, y) => escHtml(W.slice(x, y).join(' '));
    const mark = hide ? `<mark class="${cls}">؟</mark>` : m ? `<mark class="${cls}">${txt(n - 1, n - 1 + m)}</mark>` : '<mark class="gap"></mark>';
    return `<p>${f ? '… ' : ''}${txt(f, n - 1)} ${mark} ${hide ? '…' : txt(n - 1 + m, t) + (t < W.length ? ' …' : '')}</p>`;
  };
  const o = a.o || [], more = o.length ? ` <u title="${o.map(ayahRef).join('، ')}">+${ar(o.length)}</u>` : '';
  return `<div class="simp${ok ? ' ok' : ''}"><div class="simr" data-i="${i}"${veil ? '' : ` data-k="${tsGlyph(i, a.x)}"`}>${side(i, a.x, a.y, 'ok', veil)}<em>${ok ? icon('check') : ''}${ayahRef(i)}</em></div>` +
    `<div class="simr" data-sim="${a.i}" data-n="${a.n}" data-m="${a.m}">${side(a.i, a.n, a.k === 'drift' ? Math.min(a.m, 4) : a.m, 'no')}<em>${ayahRef(a.i)}${more}</em></div></div>`;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-sim]'); if (!b) return;
  const i = +b.dataset.sim, n = +b.dataset.n, ks = Array.from({ length: Math.max(1, +b.dataset.m) }, (_, j) => tsGlyph(i, n + j));
  if (screen !== 'reader' || !visiblePages().includes(pageOf[i])) openReader(pageOf[i], screen === 'reader' ? readerMode : 'read');
  setTimeout(() => tsSpans(i).forEach(el => { if (ks.includes(+el.dataset.k)) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); } }), 400);
});
// ما وجده الفحص: خطأ يوقف المتابعة كغيره، ومعه الموضع المشابه إن وُجد (a)
function tsSimErr(f, end) {
  const i = simX.ay[f.x], n = f.x - simX.start[i] + 1, p = ts.order.indexOf(i), h = ts.hold;
  if (p < 0 || (ts.back && ts.back.far) || (ts.fix && ts.fix.i !== i)) return;
  const at = ts.base[p] + n, len = f.y - f.x + 1, back = () => sim.s.at(Math.max(simX.start[i], f.x - 1));
  let a = null;
  if (f.alt) {
    const j = simX.ay[f.alt.q], o = [...new Set(f.alt.places.map(g => simX.ay[g]))].filter(y => y !== j && y !== i);
    a = { k: f.kind, x: n, y: len, i: j, n: f.alt.q - simX.start[j] + 1, m: f.alt.m, o: o.slice(0, 6) };
  }
  if (h && !h.x.sim && Math.abs(at - h.at) <= 2) {   // نبّهك إليها المحرّك قبل قليل: يُضاف إليها شبيهها
    if (a) h.x.a = a;
    tsSpans(h.x.i, h.x.k).forEach(w => bandSoon(w.parentElement));
    drawTsErrs(); return;
  }
  if (h && at > h.at) return;   // ما بعد موضع التوقف يُعاد على كل حال
  const prev = [...ts.errs.values()].find(x => x.i === i && x.n === n);
  if (end && prev) return;
  if (prev) ts.errs.delete(prev.id);
  const x = { id: 's' + (++tsJumps), i, n, k: tsGlyph(i, n), cls: SIM_CLS[f.kind], big: !!prev, fixed: false, sim: true, len, a };
  ts.errs.set(x.id, x);
  if (end) { tsMark(ts.bad, i, x.k, true); tsPaint(i); drawTsErrs(); return; }
  if (ts.L < at - 1 && at - 1 - ts.L <= 15) tsSetL(at - 1);   // ما قبلها سُمع صحيحًا
  tsHoldAt(at, x); back(); drawTsErrs(); return true;
}
// ملاحظة نطق أو تجويد: تظهر على الكلمة (بخط متموّج، وتفاصيلها حين تمرّ عليها) وفي القائمة، ولا توقف المتابعة
const TS_VOW = { a: 'الفتحة', i: 'الكسرة', u: 'الضمة', A: 'مدّ الألف', I: 'مدّ الياء', U: 'مدّ الواو' };
const TS_MADD = { muttasil: 'المدّ المتصل', munfasil: 'المدّ المنفصل', lazim: 'المدّ اللازم', aarid: 'المدّ العارض للسكون', leen: 'مدّ اللين', tabii: 'المدّ الطبيعي', badal: 'مدّ البدل', silah: 'مدّ الصلة' };
const harakat = n => plural(n, 'حركة واحدة', 'حركتين', 'حركات', 'حركة');
function tsPronDetail(e) {
  const m = e.madd;
  if (m && m.expected) {
    const r = String(m.rule || '').replace(/_waqf$/, ''), lo = m.expected.min, hi = m.expected.max;
    const h = Math.max(1, Math.round(m.held || 0)), want = lo === hi ? harakat(lo) : `${ar(lo)} إلى ${harakat(hi)}`;
    return `${TS_MADD[r] ? TS_MADD[r] + ': ' : ''}مددتَها نحو ${harakat(h)}، وحقّها ${want}`;
  }
  const x = String(e.expected || ''), y = e.observed == null ? null : String(e.observed);
  if (e.errorClass === 'short_vowel' && x && y !== null) {
    let j = 0; while (j < x.length && x[j] === y[j]) j++;
    if (y.length < x.length && y.slice(j) === x.slice(j + 1) && TS_VOW[x[j]]) return `سقطت ${TS_VOW[x[j]]}`;
    if (TS_VOW[x[j]] && TS_VOW[y[j]]) return `قرأتَها ب${TS_VOW[y[j]]}، والصواب ${TS_VOW[x[j]]}`;
  }
  return '';
}
const TS_LATE = 12;
function tsPronNote(e, i, n, k) {
  // والملاحظة تأتي بعد كلمتها بقليل: ما كان أمام ما سُمع منك، أو بعيدًا خلفه (تعيد شيئًا لم يعرف موضعه بعد)، لا يُعتدّ به
  const far = tsNow - tsAbs(i, n);
  if (!ts.notes.has(e.id) && ((tsAll && i < tsAll.first) || far < 0 || far > TS_LATE)) return;
  if (e.state === 'confirmed') {
    // أعدتَ الكلمة وبقيت الملاحظة: واحدة لكل كلمة لا اثنتان
    for (const [id, x] of ts.notes) if (x.i === i && x.n === n && x.cls === e.errorClass) ts.notes.delete(id);
    if (tsAll && tsAll.notes) tsAll.notes = tsAll.notes.filter(x => !(x.i === i && x.n === n && x.cls === e.errorClass));
    ts.notes.set(e.id, { id: e.id, i, n, k, cls: e.errorClass, d: tsPronDetail(e), top: Math.max(tsNow, tsAbs(i, n)), re: null });
    wordReady(i, n);
  } else if (e.state !== 'suspected') ts.notes.delete(e.id);
  tsPaint(i); drawTsErrs();
}
// موضع مسموع (رقم كلمته على امتداد المقطع)
function tsFollow(o) {
  ts.heard = o; ts.top = Math.max(ts.top, o);
  const h = ts.hold;
  if (h) {
    if (o < h.at) { h.back = true; return; }   // رجعتَ إلى ما قبل موضع الخطأ لتعيده
    // تجاوز الآية: يكفي أن تعود إلى موضعك. الكلمة المختلفة: أن تعيدها من قبلها ثم تتجاوزها
    const jump = h.x.cls === 'jump' || h.x.cls === 'skipped_passage';
    if ((jump && o <= h.at + TS_LAG) || (!jump && h.back && !(h.x.sim && sim && o < h.at + SIM_PAST))) { tsRelease('read'); tsSetL(o); return; }
    if (tsReading() && jump && o > (h.fwd || 0)) { h.fwd = o; if (++h.go >= TS_GO_ON) tsUnheard(); }
    return;
  }
  if (o <= ts.L) return;   // تكرار أو رجوع
  const pe = tsAyahAt(ts.L + 1), p = tsAyahAt(o);
  if (p === pe || o - ts.L - 1 <= TS_LAG) { tsSetL(o); return; }   // داخل آيتك (والكلمة الناقصة يعلّمها المحرّك)، أو بعد آخر كلماتها
  // دخلتَ في آية بعدها قبل أن تُتمّ آيتك: يتوقف عند أول كلمة لم تقرأها
  const at = ts.L + 1, i = ts.order[pe], n = at - ts.base[pe];
  if (sim && sim.s.passed(tsAbs(i, n) - 1, tsAbs(i, ts.W[pe]) - 1)) { tsSetL(o); return; }   // قرأتَها وفات المحرّكَ تتبّعُها
  const x = { id: 'j' + (++tsJumps), i, n, k: tsGlyph(i, n), cls: 'jump', big: true, fixed: false };
  ts.errs.set(x.id, x);
  tsHoldAt(at, x);
  drawTsErrs();
}
// يقف عند الكلمة at: يرجع الظاهر إلى ما قبلها، ولا يتقدّم حتى تعيدها
function tsHoldAt(at, x) {
  clearTimeout(tsReveal.t);
  if (ts.hold) tsMark(ts.bad, ts.hold.x.i, ts.hold.x.k, !!(ts.hold.x.big || !ts.hold.x.fixed));
  ts.hold = { at, x, back: false, go: 0, fwd: 0 };
  if (sim) { sim.t = sim.s.now; sim.far = 0; }
  tsMark(ts.bad, x.i, x.k, true); wordReady(x.i, x.n);
  if (ts.L >= at) tsSetL(at - 1);
  tsPaint(x.i);
  if (!visiblePages().includes(pageOf[x.i])) openReader(pageOf[x.i], readerMode);
  tsWhere();
}
// how: read أعدتَها صحيحة، engine تراجع المحرّك عن الخطأ، hint أو skip تجاوزتَه (فيُحفظ موضعه)
function tsRelease(how) {
  const h = ts.hold; if (!h) return;
  ts.hold = null;
  const x = h.x; if (sim) x.tf = sim.s.now;
  if (how === 'read' || how === 'engine') { x.fixed = true; if (!x.big) tsMark(ts.bad, x.i, x.k, false); }
  else x.big = true;
  tsPaint(x.i); tsWhere(); drawTsErrs();
  if (how === 'read') setTimeout(() => tsSpans(x.i, x.k).forEach(w => { w.classList.add('okf'); setTimeout(() => w.classList.remove('okf'), 1100); }), 30);
}
// يُظهر المقطع حتى الكلمة L (ويُخفي ما بعدها)، ويقلب الصفحة مع التلاوة
function tsSetL(L) {
  ts.L = L = Math.max(0, Math.min(ts.total, L)); ts.top = Math.max(ts.top, L);
  ts.order.forEach((i, p) => {
    const w = Math.max(0, Math.min(ts.W[p], L - ts.base[p]));
    const k = w === 0 ? -1 : w === ts.W[p] ? glyphCount(i) - 1 : tsGlyph(i, w);   // آخر كلمة: ومعها علامة نهاية الآية
    if (k < 0) { if (ts.rv.has(i)) { ts.rv.delete(i); tsPaint(i); } }
    else if (ts.rv.get(i) !== k) { ts.rv.set(i, k); tsPaint(i); }
  });
  const p = tsAyahAt(Math.max(1, L)), done = L >= ts.base[p] + ts.W[p];
  ts.reached = L ? p : -1;
  // المؤشر: آخر كلمة قرأتَها (لا علامة نهاية الآية)
  const ci = L ? ts.order[p] : -1;
  let ck = ci >= 0 ? ts.rv.get(ci) : undefined;
  if (ck !== undefined && ck === endGlyph(ci)) ck--;
  ts.back = null; tsFarShow();
  ts.at = ck !== undefined && ck >= 0 ? { i: ci, k: ck } : null;
  tsCursor(ts.at);
  const next = ts.order[done && p + 1 < ts.order.length ? p + 1 : p];
  if (!visiblePages().includes(pageOf[next])) openReader(pageOf[next], readerMode);
  if (!ts.hold) tsWhere();
  if (tsReading()) tsReadProgress(); else tsWirdProgress();
  // آخر كلمة في المقطع: يُنهى بعد لحظة، ثم يبدأ المقطع التالي إن وُجد
  clearTimeout(tsReveal.t);
  if (L === ts.total && !ts.hold && !ts.auto) tsReveal.t = setTimeout(() => tsSegEnd(), 1800);
}
// إظهار ما سُمِّع حتى الكلمة n من الآية i
function tsReveal(i, n) { const p = ts.order.indexOf(i); if (p >= 0) tsSetL(ts.base[p] + n); }
// سطر الحالة: أين أنت، أو أين توقفتَ ولماذا
function tsWhere() {
  const el = $('tsWhere'), h = ts && ts.hold, b = ts && !h && ts.back, far = !!(b && b.far);
  $('tsSkip').hidden = !h;
  $('tsGoOn').hidden = !(h && tsReading() && (h.x.cls === 'jump' || h.x.cls === 'skipped_passage'));
  $('tsHint').title = h ? 'أظهر الكلمة' : 'أظهر الكلمة التالية';
  $('tsState').classList.toggle('held', !!h); $('tsState').classList.toggle('far', far);
  $('tsGo').classList.toggle('held', !!h); $('reader').classList.toggle('tsm-held', !!h);
  if (!el || !ts) return;
  if (!h && ts.auto && !ts.anchored) { el.innerHTML = '<i class="tsdots"><i></i><i></i><i></i></i>'; el.title = 'أسمعك، ولم أعرف موضعك بعد'; return; }
  const pos = ayahRef(ts.order[tsAyahAt(Math.max(1, ts.L + 1))]);
  // رجعتَ كثيرًا، أو تقرأ بترتيب معكوس: سهم إلى موضعك
  if (far) { el.innerHTML = icon('turn') + (ts.rev != null ? ayahRef(ts.rev) : pos); el.title = ts.rev != null ? 'تقرأ بترتيب معكوس: ارجع إلى موضعك أو أكمل من هنا' : 'رجعتَ أكثر من آية: هذا موضعك'; return; }
  el.textContent = h ? ayahRef(h.x.i) : b ? ayahRef(b.i) : ts.fix ? ayahRef(ts.fix.i) : pos;
  el.title = h ? 'أعدها من الكلمة التي قبلها' : '';
}
// القراءة بصوتك: كل صفحة من الورد قُرئت آيتها الأخيرة تُسجَّل فورًا ويتقدّم موضع الورد
function tsReadProgress() {
  if (!ts) return;
  for (;;) {
    const p = lastPage, end = pageB[p - 1][1];
    if (!ts.ids.has(end) || (ts.rv.get(end) ?? -1) < glyphCount(end) - 1) break;
    const was = readOn(today()).includes(p);
    readPage(p);
    if (tsAll && !was) tsAll.pages++;
    if (lastPage === p) break;   // آخر المصحف
  }
}
// التسميع من الحفظ يمرّ بموضع الورد: ما أتممتَه منه متصلًا من موضعه يُحسب قراءةً، ويقف الموضع حيث انتهيتَ.
// فإن بدأتَ بعد الموضع لم يُحسب شيء (وقد يفوت المحرّكَ أولُ آية)
const tsHas = i => {
  if (tsAll.done.has(i)) return true;
  const p = ts ? ts.order.indexOf(i) : -1;
  return p >= 0 && ts.L >= ts.base[p] + ts.W[p] && ts.base[p] >= (ts.L0 || 0);
};
const tsW0 = () => tsAll.w0 ||= { lp: lastPage, la: lastAyah, r: readLog[today()] ? [...readLog[today()]] : null, t: today() };   // للتراجع
function tsWirdProgress() {
  if (!wAuto || !ts || !tsAll) return;
  for (;;) {
    const p = lastPage, w = wirdFrom(), end = pageB[p - 1][1];
    if (!tsHas(end)) break;
    let all = true;
    for (let i = w; i < end && all; i++) all = tsHas(i) || (i === w && end - w > 1);
    if (!all) break;
    tsW0();
    if (!readOn(today()).includes(p)) tsAll.wp = (tsAll.wp || 0) + 1;
    readPage(p);
    if (lastPage === p) break;   // آخر المصحف
  }
}
function tsWirdStop() {   // توقفتَ في وسط صفحة الورد: الموضع بعد آخر آية أتممتَها
  if (!wAuto || !tsAll) return;
  tsWirdProgress();
  const end = pageB[lastPage - 1][1]; let j = wirdFrom();
  if (!tsHas(j) && j < end && tsHas(j + 1)) j++;
  while (j <= end && tsHas(j)) j++;
  if (j > end || j <= wirdFrom() || !tsHas(j - 1)) return;
  tsW0(); lastAyah = j; tsAll.ws = j - 1;
  afterReadChange(true);
}
function drawTsErrs() {
  const list = [...(tsAll ? tsAll.errs : []), ...(ts ? ts.errs.values() : [])], live = tsActive();
  const veil = x => ts && ts.hold && ts.hold.x === x && !tsReading() && tsHide();   // لا تُكشف الكلمة المخفية وأنت تحاول تذكّرها
  const notes = [...(tsAll && tsAll.notes ? tsAll.notes : []), ...(ts ? ts.notes.values() : [])];
  const order = xs => live ? xs.reverse() : xs;   // أثناء التسميع: الأحدث أولًا
  $('tsList').innerHTML = order(list.map(x => {
    const ok = x.fixed && !x.big;
    return x.a ? simPair(x.i, x.a, veil(x), ok) : `<button class="tse${ok ? ' ok' : ''}" data-i="${x.i}"${veil(x) ? '' : ` data-k="${x.k}"`} title="${tsErrName(x.cls)}">${errMark(x.cls, veil(x) ? '؟' : errW(x), ok)}<em>${ayahRef(x.i)}</em></button>`;
  })).join('') + order(notes.map(x =>
    `<button class="tse pn${x.fixed ? ' ok' : ''}" data-i="${x.i}" data-k="${x.k}" title="${escHtml(x.d || '')}">${x.fixed ? icon('check') : ''}<q>${escHtml(tsWord(x.i, x.n))}</q><span>${pronTxt(x.cls)}</span><em>${ayahRef(x.i)}</em></button>`)).join('');
}
const tsErrName = c => TS_ERR[c] ? TS_ERR[c][1] : c === 'unheard' ? 'لم تُسمع' : 'خطأ';
// شكل الخطأ يدل على نوعه: المختلفة حمراء، والناقصة في إطار متقطع، والزائدة بعلامة +، والمصحَّحة بعلامة صح
function errMark(c, w, ok) {
  const miss = ['omitted_word', 'jump', 'skipped_passage', 'unheard'].includes(c), long = c === 'jump' || c === 'skipped_passage';
  return (ok ? icon('check') : '') + `<q class="${miss ? 'miss' : ''}${c === 'added_word' ? ' plus' : ''}">${escHtml(w)}${long ? ' …' : ''}</q>`;
}
$('tsList').addEventListener('click', e => {
  const b = e.target.closest('.tse, .simr[data-k]'); if (!b) return;
  const i = +b.dataset.i;
  if (!visiblePages().includes(pageOf[i])) openReader(pageOf[i], readerMode);
  if (b.dataset.k != null) sayWord(i, +b.dataset.k);
  if (b.dataset.k != null) setTimeout(() => tsSpans(i).forEach(el => { if (+el.dataset.k === +b.dataset.k) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); } }), 60);
});
// تلميح: يُظهر الكلمة التالية إن نسيتَها، أو الكلمة التي توقفتَ عندها (فيُحفظ موضعها خطأً)
$('tsHint').onclick = () => {
  if (!ts) return;
  ts.hints = (ts.hints || 0) + 1;
  const hp = ts.base.findIndex((b, p) => ts.L < b + ts.W[p]);
  if (hp >= 0 && tsAll) (tsAll.hint ||= []).push(ts.order[hp]);
  if (ts.hold) { const at = ts.hold.at; tsRelease('hint'); tsSetL(at); drawTsErrs(); return; }
  tsSetL(ts.L + 1);
};
// تجاوز موضع التوقف: تُظهر بقية الآية، ويُحفظ الموضع في أخطائك لتعود إليه
$('tsSkip').onclick = () => {
  if (!ts || !ts.hold) return;
  const p = ts.order.indexOf(ts.hold.x.i);
  tsRelease('skip'); tsSetL(ts.base[p] + ts.W[p]); drawTsErrs();
};
// القراءة: قرأتَ الآية ولم يسمعك المحرّك، فتتابع من حيث وصلتَ دون أن يُعدّ خطأ
const TS_GO_ON = 3;   // مواضع متتالية بعد موضع التوقف تكفي ليتابعك وحده
function tsUnheard() {
  if (!ts || !ts.hold || !['jump', 'skipped_passage'].includes(ts.hold.x.cls)) return;
  const x = ts.hold.x; x.cls = 'unheard'; x.big = false;
  for (const [id, y] of ts.errs) if (y !== x && y.cls === 'unheard' && y.i === x.i) { if (y.n <= x.n) { ts.errs.delete(x.id); break; } ts.errs.delete(id); }   // موضع واحد لكل آية
  tsRelease('read'); tsMark(ts.bad, x.i, x.k, false); tsPaint(x.i);
  tsSetL(Math.max(ts.heard, ts.L)); drawTsErrs();
}
$('tsGoOn').onclick = tsUnheard;
// جمع نتيجة المقطع ثم الانتقال إلى التالي
function tsCollect() {
  if (!ts) return;
  ts.order.forEach((i, p) => { if (ts.L >= ts.base[p] + ts.W[p] && ts.base[p] >= (ts.L0 || 0)) tsAll.done.add(i); });
  ts.errs.forEach(x => { if (!x.fixed || x.big) tsAll.bad.add(x.i); tsAll.errs.push(x); });
  (tsAll.notes ||= []).push(...ts.notes.values());
  ts.errs = new Map(); ts.notes = new Map();   // لا يُجمع المقطع مرتين
}
// أداء التجويد في الجلسة: سليم فيما سُمع، أو عدد ملاحظاته (إن كان التنبيه على النطق مفعّلًا)
function tsPronLine() {
  const all = tsAll.notes || [], n = all.filter(x => !x.fixed).length;
  return n ? `تجويد ${ar(n)}` : all.length || (tsAll.pron && tsAll.done.size) ? 'تجويد ✓' : '';
}
// ما سُمع منك، وأخطاؤه
function tsChips(done, m, pages, more = []) {
  if (!done.length && !m) return '<span class="muted">لم أسمع شيئًا</span>';
  return `<div class="tschips">${done.length ? `<span class="big yes">${icon('check')}${pages ? safahat(pages) : ayat(done.length)}</span>` : ''}` +
    (m ? `<span class="big no">${plural(m, 'خطأ واحد', 'خطآن', 'أخطاء', 'خطأ')}</span>` : '') + more.filter(Boolean).map(x => `<span>${x}</span>`).join('') + '</div>';
}
// مواضع أخطائك: ما تجاوزتَه أو تكرر خطؤك فيه يُحفظ، وما أتممتَه بلا خطأ في هذه الجلسة تُزال علاماته
function tsKeepMistakes() {
  let added = 0, mastered = 0;
  const errAyat = new Set(tsAll.errs.map(x => x.i)), changed = new Set();
  tsAll.errs.forEach(x => { if (x.big && misAdd(x.i, x.n, x.k, x.cls, x.a)) { added++; changed.add(x.i); } });
  tsAll.done.forEach(i => { if (mis[i] && !errAyat.has(i)) { delete mis[i]; mastered++; changed.add(i); } });
  if (added || mastered) save();
  changed.forEach(tsPaint);   // تظهر العلامات الجديدة وتزول القديمة فورًا، دون انتظار إغلاق التسميع
  return { added, mastered };
}
// آية فيها خطأ محفوظ وأتممتَها في هذه الجلسة بلا خطأ: تزول علامتها من المصحف فورًا، وتُحذف من مواضع أخطائك عند انتهاء الجلسة
function tsMastered(i) {
  if (!ts || !tsAll) return false;
  for (const x of tsAll.errs) if (x.i === i) return false;
  for (const x of ts.errs.values()) if (x.i === i) return false;
  if (tsAll.done.has(i)) return true;
  const p = ts.order.indexOf(i);
  return p >= 0 && ts.L >= ts.base[p] + ts.W[p] && ts.base[p] >= (ts.L0 || 0);
}
async function tsSegEnd() {
  if (!tsSession || tsBusy) return;
  tsBusy = true;
  try {
    const m = tsMic; tsMic = null;
    if (m) await m.stop();
    tsSimFeed(true);
    tsSession = null;
    tsCollect();
    if (++tsSeg < tsSegs.length) { await tsRun(null); return; }
    tsFinish();
  } finally { tsBusy = false; drawTsRange(); }
}
async function tsStop(show) {
  clearTimeout(tsReveal.t);
  const m = tsMic; tsMic = null;
  try { if (m) await m.stop(); } catch (e) {}
  if (show && ts) tsSimFeed(true);
  tsSession = null;
  if (show) { tsCollect(); tsFinish(); } else { if (ts && !tsReading()) tsWirdStop(); tsAll = null; }   // أُغلقت اللوحة: ما قرأتَه من وردك يبقى
}
// سجل الجلسات: ما سمّعتَه أو قرأتَه (بالمقاطع)، وأخطاؤه وملاحظات النطق، يُحفظ تلقائيًا
function tsLogAdd(kind, done) {
  const errs = tsAll.errs, notes = tsAll.notes || [];   // وما لم يسمعه المحرّك يُذكر دون أن يُعدّ خطأ
  if (!done.length && !errs.length) return;
  const segs = segsOf([...new Set([...done, ...errs.map(x => x.i)])].sort((a, b) => a - b));   // وما أخطأتَ فيه ولم تُتمّه
  tsLog.unshift({ t: Date.now(), k: kind, r: segs.length ? segs.slice(0, 4).map(segTxt).join('، ') + (segs.length > 4 ? ' …' : '') : '', n: done.length,
    m: errs.filter(x => !x.fixed || x.big).length,
    e: errs.slice(0, 30).map(x => ({ i: x.i, n: x.n, c: x.cls, w: errW(x), f: x.fixed && !x.big ? 1 : 0, ...(x.a ? { a: x.a } : {}) })),
    p: notes.slice(0, 30).map(x => ({ i: x.i, n: x.n, c: x.cls, w: tsWord(x.i, x.n), f: x.fixed ? 1 : 0, d: x.d || '' })) });
  tsLog = tsLog.slice(0, 40); saveTsLog();
}
// النتيجة: الآيات السليمة تُسجَّل مراجعةً (أو حفظًا جديدًا)، وما فيه خطأ يعود للمراجعة غدًا
let tsResult = null;
function tsFinish() {
  $('tsHint').hidden = $('tsSkip').hidden = $('tsGoOn').hidden = true;
  $('tsState').classList.remove('held', 'far');
  const kept = tsKeepMistakes();
  if (ts && ts.hold) { const x = ts.hold.x; ts.hold = null; tsPaint(x.i); }   // الكلمة التي توقفتَ عندها: تُكشف بعد انتهاء الجلسة
  drawTsErrs();
  $('reader').classList.remove('tsm-held');
  tsGoSet('mic', tsReading() ? 'تابع القراءة' : 'سمّع مرة أخرى');
  if (tsReading()) { tsReadFinish(kept); return; }
  const done = [...tsAll.done], bad = done.filter(i => tsAll.bad.has(i)).concat([...tsAll.bad].filter(i => !tsAll.done.has(i)));
  const clean = done.filter(i => !tsAll.bad.has(i));
  const t = today();
  const old = i => lvl[i] !== 1;   // ما لم يُثبَّت بعد: حاله من اختيارك تحت النتيجة
  tsResult = { review: clean.filter(i => old(i) && (state[i] & 1) && rev[i] !== t), learn: clean.filter(i => old(i) && !(state[i] & 1)), again: [...new Set(bad)].filter(i => old(i) && (state[i] & 1)) };
  const m = tsAll.errs.filter(x => !x.fixed || x.big).length;
  tsLogAdd('hifz', done);
  drawTsLast();
  tsStatus(tsChips(done, m, tsAll.pages));
  const r = tsResult, lines = [];
  if (r.review.length) lines.push(`مراجعة ${ar(r.review.length)}`);
  if (r.learn.length) lines.push(`حفظ ${ar(r.learn.length)}`);
  if (r.again.length) lines.push(`للغد ${ar(r.again.length)}`);
  if (kept.mastered) lines.push(`أتقنتَ ${ar(kept.mastered)}`);
  const pl = tsPronLine(); if (pl) lines.push(pl);
  const act = r.review.length || r.learn.length || r.again.length;
  if (act) tsApplyResult();   // تُسجَّل تلقائيًا، ولك أن تتراجع
  tsWirdStop();
  const w0 = tsAll.w0;
  if (w0) {
    if (!act) { tsResult = null; tsUndoSnap = { ids: [], h: hifzLog[t] ? [...hifzLog[t]] : null, v: revLog[t], t }; }
    tsUndoSnap.w = w0;
    lines.push(`${icon('book')}وردك ${tsAll.wp ? safahat(tsAll.wp) : `حتى ${ayahRef(tsAll.ws)}`}`);
  }
  $('tsSum').innerHTML = lines.length ? `<div class="tschips">${lines.map(x => `<span>${x}</span>`).join('')}${act || w0 ? '<button class="lnk" id="tsUndo">تراجع</button>' : ''}</div>` : '';
  lvRows(lvSuggest());
  drawTsWird();
}
// تسجيل النتيجة، مع ما يلزم للتراجع عنها
let tsUndoSnap = null;
function tsApplyResult() {
  const r = tsResult, t = today(); if (!r) return;
  const ids = [...r.review, ...r.learn, ...r.again];
  tsUndoSnap = { ids: ids.map(i => [i, state[i], rev[i], ivl[i], lvl[i]]), h: hifzLog[t] ? [...hifzLog[t]] : null, v: revLog[t], t };
  if (r.review.length) applyReview(r.review);
  if (r.learn.length) applyAct(r.learn, 1);
  r.again.forEach(i => { if (lvl[i] === 4) lvl[i] = 3; rev[i] = Math.min(rev[i], t - cyc(i) + 1); });   // تستحق المراجعة غدًا
  save(); refreshAll();
}
// نهاية القراءة بصوتك: إن توقفتَ في وسط صفحة يُحفظ موضعك بعد آخر آية أتممتَها (وتُحسب الصفحة حين تُتمّها)
function tsReadFinish(kept) {
  const done = [...tsAll.done].sort((a, b) => a - b), m = tsAll.errs.filter(x => !x.fixed || x.big).length;
  const last = done.length ? done[done.length - 1] : -1;
  tsLogAdd('read', done); drawTsLast();
  let moved = false;
  if (last >= 0 && last < TOTAL - 1 && pageOf[last] === lastPage && last !== pageB[lastPage - 1][1] && last + 1 > lastAyah) {
    lastAyah = last + 1; moved = true;
    afterReadChange(true);
  }
  const out = done.length && !tsAll.pages && !moved && pageOf[done[0]] > lastPage + 1, pl = tsPronLine();
  tsStatus(tsChips(done, m, tsAll.pages, [out ? 'خارج الورد' : '', kept.mastered ? `أتقنتَ ${ar(kept.mastered)}` : '', pl]));
  drawTsGap();
  drawTsRead(); drawTsWird();
}
$('tsSum').addEventListener('click', e => {
  if (e.target.closest('#tsGapOk') && tsGap) {   // صفحة موضع الورد قرأتَها من قبل: تُحسب في ورد اليوم
    const g = tsGap; tsGap = null;
    for (let q = g.lp; q < pageOf[g.s]; q++) markRead(q);
    afterReadChange(true);
    e.target.closest('.tschips').innerHTML = `<span class="yes">${icon('check')}الصفحة ${ar(g.lp)}</span>`;
    return;
  }
  if (!e.target.closest('#tsUndo') || !tsUndoSnap) return;
  const u = tsUndoSnap; tsUndoSnap = null; tsResult = null;
  u.ids.forEach(([i, s, v, c, l]) => { state[i] = s; rev[i] = v; ivl[i] = c; lvl[i] = l; });
  if (u.h) hifzLog[u.t] = u.h; else delete hifzLog[u.t];
  if (u.v) revLog[u.t] = u.v; else delete revLog[u.t];
  if (u.w) {   // والورد إلى موضعه قبل الجلسة
    lastPage = u.w.lp; lastAyah = u.w.la;
    if (u.w.r) readLog[u.w.t] = u.w.r; else delete readLog[u.w.t];
    afterReadChange(true);
  }
  save(); refreshAll();
  e.target.closest('.tschips').innerHTML = '<span>لم تُسجَّل</span>';
});
$('tsHide').onchange = () => { $('reader').classList.toggle('tsm-hide', tsHide() && !!ts); bandAll(); try { localStorage.setItem(KEY + '.tshide', tsHide() ? '1' : '0'); } catch (e) {} };
try { $('tsHide').checked = localStorage.getItem(KEY + '.tshide') !== '0'; } catch (e) {}

// مداخل التسميع: الشريط، والزر الأيمن على آية، وبطاقتا الحفظ والمراجعة
$('hHifzTs').onclick = $('wHifzTs').onclick = () => { if (!hifzToday.length) return; openReader(pageOf[hifzToday[0]], 'hifz'); openTasmee(segsOf(hifzToday)); };
$('hLvTs').onclick = $('lvTs').onclick = () => { if (!lvNext.length) return; openReader(lvNext[0], 'lvl'); openTasmee(null, 'hifz'); };
$('hRevTs').onclick = $('wRevTs').onclick = () => { if (!revToday.length) return; openReader(revToday[0], 'rev'); openTasmee(null, 'hifz'); };
$('hReadTs').onclick = $('wReadTs').onclick = () => openTasmee(null, 'read');

// نموذج التسميع في الإعدادات
async function drawTsModel() {
  if (!DESK || !DESK.tilawa) { $('tsModelRow').hidden = true; return; }
  const n = await DESK.tilawa.size(), have = await tsHaveModel();
  $('tsModelInfo').textContent = have ? `النموذج ${ar(Math.round(n / 1e6))} م.ب: يعمل على جهازك ولا يُرسل صوتك، وقد يخطئ أحيانًا.` : n > 30e6 ? 'لديك نموذج من إصدار سابق؛ يُنزَّل الجديد عند أول تسميع ويُحذف القديم.' : 'لم يُنزَّل بعد. يُنزَّل عند أول تسميع.';
  drawTwVer();
  $('tsModelDel').hidden = !(n > 30e6);
}
// إصدار المحرّك، وهل صدر أحدث منه (يُسأل عنه سجل npm مرة في اليوم، ولا يُرسل شيء عنك)
async function twVersions() {
  const mine = await fetch('vendor/tilawa/version.json').then(r => r.json()).then(j => j.core).catch(() => '');
  let c = null; try { c = JSON.parse(localStorage.getItem(KEY + '.twlatest')); } catch (e) {}
  if (!c || Date.now() - c.t > 864e5) {
    const v = await fetch('https://registry.npmjs.org/@tilawa/core/latest', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(j => j && j.version).catch(() => null);
    if (v) { c = { v, t: Date.now() }; try { localStorage.setItem(KEY + '.twlatest', JSON.stringify(c)); } catch (e) {} }
  }
  return { mine, latest: c && c.v || '' };
}
const verGt = (a, b) => { const x = a.split(/[.-]/).map(Number), y = b.split(/[.-]/).map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
// أحدث ما قورن بالحالي على مئات التسجيلات فكان الحالي أدقّ (3.2.0: يمسك أخطاء أكثر قليلًا، لكنه يوقف القراءة الصحيحة أكثر بكثير)
const TW_TRIED = '3.2.0';
const twVerHtml = (mine, latest) => `المحرّك: Tilawa ${escHtml(mine)}` + (latest && verGt(latest, mine)
  ? verGt(latest, TW_TRIED) ? ` · <b class="twnew">صدر ${escHtml(latest)}، ويصل مع تحديث قادم للتطبيق</b>` : ` · جُرّب ${escHtml(latest)}، وهذا أدقّ`
  : latest ? ' · أحدث إصدار ✓' : '');
async function drawTwVer() {
  const { mine, latest } = await twVersions();
  $('twVer').innerHTML = mine ? twVerHtml(mine, latest) : '';
}
$('tsModelDel').onclick = async () => {
  if (tsActive()) return;
  if (tsEngine) { await tsEngine.dispose().catch(() => {}); tsEngine = null; tsLoading = null; }
  await DESK.tilawa.clear(); drawTsModel();
};

// ---------- القائمة السريعة بالزر الأيمن على آية ----------
let ctxI = -1;
// القائمة: أزرار الآية في صف واحد، ثم حالها (محفوظة، قرأتَ تفسيرها، رُوجعت)، ثم ما يخص الورد، والمرجعيات مطويّة.
// «بصوتك» يفتح خيارين: تسميع من حفظك من هذه الآية، أو قراءة وردك بصوتك
let ctxVoice = false, ctxRefs = false;
function openCtx(i, x, y, keep) {
  if (!keep) { ctxVoice = false; ctxRefs = false; }
  ctxI = i;
  const m = $('ctx');
  const h = state[i] & 1, f = state[i] & 2, t = today(), busy = tsActive(), inRefs = refCats(i);
  const tile = (act, ic, txt, dis) => `<button class="ctile" data-act="${act}"${dis ? ' disabled' : ''}><span>${ic}</span>${txt}</button>`;
  const chip = (act, on, txt, title, dis) => `<button class="cchip${on ? ' on' : ''}" data-act="${act}" title="${title}"${dis ? ' disabled' : ''}>${txt}</button>`;
  m.innerHTML = `<div class="ch">${ayahRef(i)}</div>` +
    `<div class="ctiles">${tile('tafsir', '📖', 'التفسير')}${tile('listen', '🔊', 'استمع', busy)}${tile('voice', '🎙️', 'بصوتك', busy)}${tile('copy', '📋', 'نسخ')}</div>` +
    (ctxVoice ? `<div class="cvoice"><button class="ci" data-act="tsm">🧠 سمّع من حفظك من هذه الآية</button><button class="ci" data-act="tsread">📖 اقرأ وردك بصوتك</button></div>` : '') +
    `<div class="cchips">${chip('hifz', h, h ? '✓ محفوظة' : 'حفظتُها', h ? 'إلغاء الحفظ' : 'سجّلها محفوظة')}` +
    (h ? chip('rev', rev[i] === t, rev[i] === t ? '✓ رُوجعت اليوم' : 'راجعتُها', 'راجعتُها اليوم', rev[i] === t) : '') +
    chip('fahm', f && tfAge(i) < TF_FADE, f ? (tfAge(i) >= TF_FADE ? 'قرأتُ تفسيرها مجددًا' : '✓ قرأتُ تفسيرها') : 'قرأتُ تفسيرها', f && tfAge(i) < TF_FADE ? 'إلغاء «قرأتُ التفسير»' : 'سجّل أنك قرأتَ تفسيرها') + '</div>' +
    (canEndAt(i) || mis[i] ? '<div class="csep"></div>' : '') +
    (canEndAt(i) ? `<button class="ci" data-act="end">🏁 انتهى وردي عند هذه الآية</button>` : '') +
    (mis[i] ? '<button class="ci" data-act="unmis">🧹 أزل علامة الخطأ</button>' : '') +
    '<div class="csep"></div>' +
    `<button class="ci cfold${ctxRefs ? ' open' : ''}" data-act="refs">🔖 المرجعيات${inRefs.length ? `<em>${escHtml(inRefs.map(c => (refs.cats.find(x => x.id === c) || {}).name).filter(Boolean).join('، '))}</em>` : ''}</button>` +
    (ctxRefs ? `<div class="rchips">${refChips(i)}</div>` : '') +
    '<button class="ci" data-act="page">📋 تفاصيل الصفحة</button>';
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(x - r.width, innerWidth - r.width - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
}
const closeCtx = () => { $('ctx').hidden = true; ctxI = -1; };
['book', 'mtext'].forEach(id => $(id).addEventListener('contextmenu', e => {
  const w = e.target.closest('.w, .ay'); if (!w) return;
  e.preventDefault();
  openCtx(+w.dataset.i, e.clientX, e.clientY);
}));
// الزر الأيمن على نص محدَّد في لوحة التفسير: نسخ المحدَّد
let ctxText = '';
$('tfPanel').addEventListener('contextmenu', e => {
  const s = String(getSelection() || '').trim();
  if (!s || !e.target.closest('.tfa,.tfb')) return;
  e.preventDefault();
  ctxText = s; ctxI = -1;
  const m = $('ctx');
  m.innerHTML = '<button class="ci" data-act="copySel">📋 نسخ النص المحدَّد</button>';
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(e.clientX, innerWidth - r.width - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(e.clientY, innerHeight - r.height - 8)) + 'px';
});
$('ctx').addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a || a.disabled) return;
  if (a.dataset.act === 'voice' || a.dataset.act === 'refs') {   // يُفتح داخل القائمة
    if (a.dataset.act === 'voice') ctxVoice = !ctxVoice; else ctxRefs = !ctxRefs;
    const r = $('ctx').getBoundingClientRect(); openCtx(ctxI, r.right, r.top, true); return;
  }
  const i = ctxI; closeCtx();
  const act = a.dataset.act, after = () => { save(); refreshAll(); renderPage(); if (tfAyah === i) drawTafsir(); };
  if (act === 'copySel') copyText(ctxText);
  else if (act === 'tafsir') openTafsir(i);
  else if (act === 'copy') copyText(ayahCopyText(i));
  else if (act === 'hifz') { applyAct([i], 1); after(); }
  else if (act === 'rev') { applyReview([i]); after(); }
  else if (act === 'fahm') { if ((state[i] & 2) && tfAge(i) >= TF_FADE) tfd[i] = today(); else applyAct([i], 2); after(); }
  else if (act === 'end') endWirdAt(i);
  else if (act === 'tsm') {   // من الآية إلى آخر الصفحات الظاهرة في سورتها
    const vis = visiblePages(), last = pageB[Math.max(...vis, pageOf[i]) - 1][1];
    let to = i; while (to < last && suraOf[to + 1] === suraOf[i]) to++;
    openTasmee([{ s: suraOf[i], from: ayahOf(i), to: ayahOf(to) }], 'hifz');
  }
  else if (act === 'tsread') { if (!visiblePages().includes(pageOf[i])) openReader(pageOf[i], 'read'); openTasmee(null, 'read'); }
  else if (act === 'page') openGroup('pages', pageOf[i] - 1);
  else if (act === 'unmis') { delete mis[i]; after(); }
  else if (act === 'listen') audStart(i);
});
// نص الآية للنسخ: بالرسم العثماني وتشكيله كما هو، بين القوسين المزخرفين، ثم اسم السورة ورقم الآية
const ayahCopyText = i => `﴿${AYAT[i]}﴾ [${SURAS[suraOf[i] - 1][0]}: ${ar(ayahOf(i))}]`;
function copyText(text) {
  const fallback = () => {
    const t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.append(t); t.select();
    try { document.execCommand('copy'); } catch {}
    t.remove();
  };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).catch(fallback);
  else fallback();
}
bindRefChips($('ctx'), () => ctxI, focusNew => {
  const i = ctxI, r = $('ctx').getBoundingClientRect();
  if (tfAyah === i) drawTfRefs();
  if (screen === 'refs') refsScreen();
  openCtx(i, r.right, r.top, true);        // تُعاد القائمة مكانها لترى التغيير
  if (focusNew) $('ctx').querySelector('.rnew input').focus();
});
document.addEventListener('mousedown', e => { if (!$('ctx').hidden && !e.target.closest('#ctx')) closeCtx(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('ctx').hidden) closeCtx(); });
addEventListener('blur', closeCtx);

// ---------- قسم المرجعيات ----------
let rcSel = 0;   // ٠ = كل المرجعيات، -١ = آخر ما قرأت
const RC_IDEAS = ['آيات الرجاء', 'آيات الدعاء', 'آيات تستوقفني', 'آيات الصبر'];
function refCard(x, showCat) {
  return `<div class="ri" data-i="${x.i}" data-c="${x.c}">
      <div class="rih"><b>${ayahRef(x.i)}</b><span>صفحة ${ar(pageOf[x.i])} · الجزء ${ar(juzOf[x.i])}</span>${showCat ? `<span class="rtag">${escHtml(catName(x.c))}</span>` : ''}</div>
      <div class="rtxt">${escHtml(AYAT[x.i])} <span class="anum">﴿${ar(ayahOf(x.i))}﴾</span></div>
      <textarea class="rnote" maxlength="1000" rows="1" placeholder="✎ ما الذي استوقفك في هذه الآية؟ (اختياري)">${escHtml(x.note)}</textarea>
      <div class="rif"><span class="muted">أُضيفت ${ayyam(today() - x.t)}</span>
        <button class="btn sm" data-go="open">📖 افتح في المصحف</button><button class="btn sm" data-go="tafsir">التفسير</button><button class="ib" data-go="del" title="إزالة من التصنيف">✕</button></div>
    </div>`;
}
function refsScreen() {
  if (rcSel > 0 && !refs.cats.some(c => c.id === rcSel)) rcSel = 0;
  const n = id => refs.items.filter(x => !id || x.c === id).length;
  $('rStats').innerHTML = refs.items.length || refs.cats.length
    ? `<span><b>${ar(refs.items.length)}</b> ${refs.items.length === 1 ? 'آية' : 'آيات'}</span><span><b>${ar(refs.cats.length)}</b> ${refs.cats.length === 1 ? 'تصنيف' : 'تصنيفات'}</span>` : '';
  $('rcList').innerHTML = [{ id: 0, name: 'كل المرجعيات' }, ...refs.cats].map(c =>
    `<button class="rc${c.id === rcSel ? ' on' : ''}" data-rc="${c.id}"><i>${c.id ? '🔖' : '📚'}</i><span>${escHtml(c.name)}</span><b>${ar(n(c.id))}</b></button>`).join('');
  $('rcRecent').innerHTML = `<button class="rc${rcSel === -1 ? ' on' : ''}" data-rc="-1"><i>🕘</i><span>آخر ما قرأت</span><b>${ar(recent.length)}</b></button>` +
    `<button class="rc${rcSel === -2 ? ' on' : ''}" data-rc="-2"><i>🔴</i><span>مواضع أخطائي</span><b>${ar(misN())}</b></button>`;
  if (rcSel === -1) { recentList(); return; }
  if (rcSel === -2) { misList(); return; }
  const cat = refs.cats.find(c => c.id === rcSel);
  $('rcTitle').value = cat ? cat.name : 'كل المرجعيات';
  $('rcTitle').readOnly = !cat;
  $('rcTools').hidden = !cat;
  const list = refs.items.filter(x => !rcSel || x.c === rcSel).sort((a, b) => a.i - b.i || a.c - b.c);
  $('rcCount').textContent = list.length ? ayat(list.length) : '';
  if (!refs.items.length && !cat) {   // لا شيء بعد: كيف تبدأ، واقتراحات لتصنيفات
    $('riList').innerHTML = `<div class="rempty">
      <div class="rei">🔖</div>
      <h3>اجمع الآيات التي تستوقفك</h3>
      <p>صنّف الآيات بأسماء تختارها أنت، واكتب مع كل آية ما استوقفك فيها، لتعود إليها متى شئت.</p>
      <ol class="rsteps">
        <li><b>١</b><span>اضغط بالزر الأيمن على أي آية في المصحف، أو اضغط عليها مرتين لتفتح لوحة التفسير</span></li>
        <li><b>٢</b><span>اختر تصنيفًا من «🔖 أضف إلى المرجعيات»، أو أنشئ تصنيفًا جديدًا</span></li>
        <li><b>٣</b><span>تجدها هنا مرتّبة، ومعها ملاحظتك</span></li>
      </ol>
      ${refs.cats.length ? '' : `<div class="rideas"><span class="muted">ابدأ بتصنيف:</span>${RC_IDEAS.map(x => `<button class="rchip" data-idea="${x}">＋ ${x}</button>`).join('')}</div>`}
    </div>`;
    return;
  }
  if (!list.length) {
    $('riList').innerHTML = `<div class="rempty sm"><div class="rei">🔖</div><p>لا آيات في «${escHtml(cat.name)}» بعد.<br>اضغط بالزر الأيمن على آية في المصحف واختر هذا التصنيف لتُضاف هنا.</p></div>`;
    return;
  }
  if (cat) { $('riList').innerHTML = `<div class="rgridc">${list.map(x => refCard(x, false)).join('')}</div>`; return; }
  // كل المرجعيات: مجمّعة بحسب التصنيف
  $('riList').innerHTML = refs.cats.map(c => {
    const xs = list.filter(x => x.c === c.id);
    return xs.length ? `<div class="rsec"><button class="rsech" data-rc="${c.id}">🔖 ${escHtml(c.name)} <span>${ayat(xs.length)}</span></button><div class="rgridc">${xs.map(x => refCard(x, false)).join('')}</div></div>` : '';
  }).join('');
}
// مواضع أخطائي: الآيات التي حُفظت فيها أخطاء التسميع، بترتيب المصحف، لتسمّعها حتى تُتقنها
function misList() {
  $('rcTitle').value = 'مواضع أخطائي'; $('rcTitle').readOnly = true; $('rcTools').hidden = true;
  const ids = Object.keys(mis).map(Number).sort((a, b) => a - b);
  $('rcCount').textContent = ids.length ? `${ayat(ids.length)} تنتظر الإتقان` : '';
  if (!ids.length) {
    $('riList').innerHTML = '<div class="rempty sm"><div class="rei">✨</div><p>لا مواضع أخطاء محفوظة.<br>حين تتجاوز آية في التسميع أو القراءة بصوتك، أو تدمج آيتين، أو يتكرر خطؤك في كلمة، يُحفظ موضعها هنا ويبقى أحمر في المصحف حتى تُتمّ آيته بلا خطأ في تسميع لاحق.</p></div>';
    return;
  }
  $('riList').innerHTML = `<div class="mihead"><span class="muted">تبقى الكلمات حمراء في المصحف حتى تُتمّ آيتها بلا خطأ في تسميع لاحق، أو تزيل علامتها.</span><button class="btn pri" data-mi="all">🎙️ سمّعها كلها</button></div>` +
    `<div class="rgridc">${ids.map(i => {
      const xs = mis[i], t = Math.min(...xs.map(x => x.t));
      return `<div class="ri mi" data-i="${i}">
      <div class="rih"><b>${ayahRef(i)}</b><span>صفحة ${ar(pageOf[i])} · الجزء ${ar(juzOf[i])}</span><span class="rtag bad">${plural(xs.length, 'موضع واحد', 'موضعان', 'مواضع', 'موضعًا')}</span></div>
      <div class="rtxt">${escHtml(AYAT[i])} <span class="anum">﴿${ar(ayahOf(i))}﴾</span></div>
      <div class="miw">${xs.map(x => `<span>${TS_ERR[x.c] ? TS_ERR[x.c][1] : 'خطأ'}${x.w ? ` «<q>${escHtml(x.w)}</q>»` : ` · الكلمة ${ar(x.n)}`}${x.x ? ` · <b>تكرّر ${plural(x.x, 'مرة', 'مرتين', 'مرات', 'مرة')}</b>` : ''}</span>`).join('')}</div>${xs.map(x => x.a ? simPair(i, x.a) : '').join('')}
      <div class="rif"><span class="muted">${t >= today() ? 'من اليوم' : `منذ ${ayyam(today() - t).replace('قبل ', '')}`}</span>
        <button class="btn sm pri" data-mi="tsm">🎙️ سمّعها</button><button class="btn sm" data-mi="open">📖 افتح في المصحف</button><button class="ib" data-mi="del" title="أزل علامة الخطأ">✕</button></div>
    </div>`;
    }).join('')}</div>`;
}
$('riList').addEventListener('click', e => {
  const b = e.target.closest('[data-mi]'); if (!b) return;
  if (b.dataset.mi === 'all') { const ids = Object.keys(mis).map(Number); if (ids.length) { openReader(pageOf[Math.min(...ids)], 'read'); openTasmee(segsOf(ids), 'hifz'); } return; }
  const i = +b.closest('.ri').dataset.i;
  if (b.dataset.mi === 'del') { delete mis[i]; save(); refsScreen(); return; }
  openReader(pageOf[i], 'read');
  if (b.dataset.mi === 'tsm') openTasmee([{ s: suraOf[i], from: ayahOf(i), to: ayahOf(i) }], 'hifz');
});
// آخر ما قرأت: آخر ثلاثة مواضع قرأتها خارج الورد، ولكل موضع سورته وجزؤه وأول آية في صفحته
function recentList() {
  $('rcTitle').value = 'آخر ما قرأت'; $('rcTitle').readOnly = true; $('rcTools').hidden = true;
  $('rcCount').textContent = recent.length ? `آخر ${safahat(recent.length)} قرأتها خارج الورد` : '';
  if (!recent.length) {
    $('riList').innerHTML = '<div class="rempty sm"><div class="rei">🕘</div><p>لم تقرأ شيئًا خارج وردك بعد.<br>كل صفحة تبقى عليها في المصحف عشر ثوانٍ فأكثر بعيدًا عن موضع الورد تظهر هنا (آخر ثلاثة مواضع).</p></div>';
    return;
  }
  $('riList').innerHTML = '<div class="rgrid3">' + recent.map(x => {
    const f = pageB[x.p - 1][0];
    return `<div class="ri rvi" data-p="${x.p}">
      <div class="rvt"><b>${pageSura(x.p)}</b><button class="ib" data-gp="del" title="إزالة من القائمة">✕</button></div>
      <div class="rvm">صفحة ${ar(x.p)} · الجزء ${ar(juzOf[f])}${x.t ? ` · ${agoTxt(x.t)}` : ''}</div>
      <div class="rtxt rfirst">${escHtml(AYAT[f])} <span class="anum">﴿${ar(ayahOf(f))}﴾</span></div>
      <button class="btn pri" data-gp="open">📖 تابع من هذه الصفحة</button>
    </div>`;
  }).join('') + '</div><div class="row rclear"><button class="lnk" data-gp="clear">مسح القائمة كلها</button></div>';
}
$('riList').addEventListener('click', e => {
  const b = e.target.closest('[data-gp]'); if (!b) return;
  const p = +b.closest('[data-p]')?.dataset.p;
  if (b.dataset.gp === 'open') { openReader(p); return; }
  if (b.dataset.gp === 'del') recent = recent.filter(x => x.p !== p);
  if (b.dataset.gp === 'clear') { if (!confirm('مسح قائمة «آخر ما قرأت» كلها؟')) return; recent = []; }
  try { localStorage.setItem(KEY + '.recent', JSON.stringify(recent)); } catch (err) {}
  deskSave(); refsScreen();
});
$('refs').addEventListener('click', e => {
  const b = e.target.closest('[data-rc]');
  if (b) { rcSel = +b.dataset.rc; refsScreen(); scrollTo(0, 0); return; }
  const idea = e.target.closest('[data-idea]');
  if (idea) { const id = addCat(idea.dataset.idea); if (id) { rcSel = 0; refsScreen(); } }
});
$('rcNew').addEventListener('submit', e => {
  e.preventDefault();
  const id = addCat($('rcNew').querySelector('input').value);
  $('rcNew').querySelector('input').value = '';
  if (id) { rcSel = id; refsScreen(); }
});
$('rcTitle').addEventListener('change', e => {
  const c = refs.cats.find(c => c.id === rcSel), v = e.target.value.trim().slice(0, 40);
  if (!c || !v || refs.cats.some(o => o.name === v && o.id !== c.id)) { refsScreen(); return; }
  c.name = v; save(); refsScreen();
});
$('rcDel').onclick = () => {
  const c = refs.cats.find(c => c.id === rcSel); if (!c) return;
  const n = refs.items.filter(x => x.c === c.id).length;
  if (!confirm(`حذف التصنيف «${c.name}»${n ? ` وإزالة ${ayat(n)} منه` : ''}؟ لا يمكن التراجع.`)) return;
  refs.cats = refs.cats.filter(o => o.id !== c.id);
  refs.items = refs.items.filter(x => x.c !== c.id);
  rcSel = 0; save(); refsScreen();
};
let noteT = null;
$('riList').addEventListener('input', e => {
  const t = e.target.closest('.rnote'); if (!t) return;
  const card = t.closest('.ri'), x = refs.items.find(o => o.i === +card.dataset.i && o.c === +card.dataset.c);
  if (!x) return;
  x.note = t.value.slice(0, 1000);
  clearTimeout(noteT); noteT = setTimeout(save, 500);
});
$('riList').addEventListener('click', e => {
  const b = e.target.closest('[data-go]'); if (!b) return;
  const card = b.closest('.ri'), i = +card.dataset.i;
  if (!card.dataset.i) return;
  if (b.dataset.go === 'del') { toggleRef(i, +card.dataset.c); refsScreen(); return; }
  openReader(pageOf[i]);
  setTimeout(() => openTafsir(i), 350);
});

// ======================================================================
//  المنبهات (في تطبيق سطح المكتب)
// ======================================================================
// تفحص الواجهة كل نصف دقيقة: إذا حلّ وقت منبّه في يوم من أيامه، تطلب من التطبيق إظهار نافذة التنبيه
// (ومنبّه الورد لا يظهر إن اكتمل الورد). «بعد ١٥ دقيقة» يعيده بعدها؛ وتركه دون اختيار يعيده كذلك حتى ثلاث مرات؛
// و«ليس اليوم» يوقفه لليوم. سجلّ اليوم (remLog) مفاتيحه أرقام المنبهات
let remLog = { day: 0, sent: {}, snooze: {}, auto: {} };
try { const o = JSON.parse(localStorage.getItem(KEY + '.remlog')); if (o && o.day === today()) remLog = { sent: {}, snooze: {}, auto: {}, ...o }; } catch (e) {}
// سجلّ الإصدارات السابقة كان بنوع الورد: يُنقل إلى رقم المنبّه حتى لا يتكرر تنبيه ظهر اليوم
['read', 'hifz', 'rev'].forEach(k => ['sent', 'snooze', 'auto'].forEach(f => {
  if (!(k in remLog[f])) return;
  const r = remind.find(x => x.kind === k);
  if (r) remLog[f][r.id] = remLog[f][k];
  delete remLog[f][k];
}));
const saveRemLog = () => { try { localStorage.setItem(KEY + '.remlog', JSON.stringify(remLog)); } catch (e) {} };
const suraName = s => SURAS[s - 1][0];
function remBody(r) {
  const t = today();
  if (r.kind === 'read') { const n = readCount(t); return n < wird ? `بقي ${safahat(wird - n)} من وردك اليوم، تبدأ من ${wirdPosTxt()}.` : null; }
  if (r.kind === 'hifz') {
    const ids = hifzPortion(), ps = lvPlan().now;
    return [ps.length ? `للتسميع: ${describePages(ps)}.` : '', ids.length ? `ورد اليوم: ${describeAyat(ids)}.` : ''].filter(Boolean).join(' ') || null;
  }
  if (r.kind === 'rev') { const ps = reviewPortion(); return ps.length ? `ورد اليوم: ${describePages(ps)}.` : null; }
  if (r.kind === 'sura') return `حان وقت قراءة سورة ${suraName(r.sura)}.`;
  return r.text || 'تذكير من «صاحبُك القرآن».';
}
const remTitle = r => r.kind === 'sura' ? `📗 سورة ${suraName(r.sura)}` : r.kind === 'note' ? `⏰ ${r.text || 'تذكير'}` : REM_KINDS[r.kind];
function checkReminders() {
  if (!DESK) return;
  const t = today(), now = new Date(), hm = now.getHours() * 60 + now.getMinutes(), wd = now.getDay();
  if (remLog.day !== t) remLog = { day: t, sent: {}, snooze: {}, auto: {} };
  for (const r of remind) {
    if (!r.on || (r.days.length && !r.days.includes(wd))) continue;
    const [h, m] = r.time.split(':').map(Number);
    if (hm < h * 60 + m) continue;
    const snoozed = remLog.snooze[r.id];
    if (remLog.sent[r.id] && !(snoozed && Date.now() >= snoozed)) continue;
    remLog.sent[r.id] = true; delete remLog.snooze[r.id];
    const body = remBody(r);
    if (body) DESK.showReminder({ kind: 'r' + r.id, title: remTitle(r), body, ...zadFor(r.kind) });
  }
  saveRemLog();
}
function openForRem(r) {
  dashboard();   // يحسب مقدار الحفظ والمراجعة الحالي
  if (!r) { showScreen('home'); return; }
  if (r.kind === 'hifz' && lvToday.length) openReader(lvToday[0], 'lvl');
  else if (r.kind === 'hifz' && hifzToday.length) openReader(pageOf[hifzToday[0]], 'hifz');
  else if (r.kind === 'rev' && revToday.length) openReader(revToday[0], 'rev');
  else if (r.kind === 'sura') openReader(pageOf[start[r.sura]]);
  else if (r.kind === 'note') showScreen('home');
  else openReader(lastPage);
}
if (DESK) {
  DESK.onReminderAction(({ kind, action }) => {
    const id = +String(kind).replace(/^r/, ''), r = remind.find(x => x.id === id);
    if (action === 'snooze') remLog.snooze[id] = Date.now() + 15 * 60000;
    if (action === 'auto' && (remLog.auto[id] = (remLog.auto[id] || 0) + 1) <= 3) remLog.snooze[id] = Date.now() + 15 * 60000;
    if (action === 'open') openForRem(r);
    saveRemLog();
  });
  setTimeout(checkReminders, 5000);
  setInterval(checkReminders, 30000);
  $('autoStart').checked = DESK.getAutostart();
  $('autoStart').onchange = e => DESK.setAutostart(e.target.checked);
  $('keepTray').checked = DESK.getKeepInTray();
  $('keepTray').onchange = e => DESK.setKeepInTray(e.target.checked);
}

// ---------- قائمة المنبهات في الإعدادات ----------
const WDAYS = [[6, 'س', 'السبت'], [0, 'ح', 'الأحد'], [1, 'ن', 'الاثنين'], [2, 'ث', 'الثلاثاء'], [3, 'ر', 'الأربعاء'], [4, 'خ', 'الخميس'], [5, 'ج', 'الجمعة']];
const suraOptsAll = SURAS.map((x, k) => `<option value="${k + 1}">${ar(k + 1)}. ${x[0]}</option>`).join('');
function drawRemList() {
  const box = $('remList');
  if (!remind.length) { box.innerHTML = '<div class="remempty">لا منبهات بعد. أضف منبّهًا لورد القراءة أو الحفظ أو المراجعة، أو لسورة بعينها (كالكهف يوم الجمعة)، أو تذكيرًا تكتبه.</div>'; return; }
  box.innerHTML = remind.map(r => `<div class="remi${r.on ? '' : ' off'}" data-id="${r.id}">
      <input type="checkbox" class="tog" data-f="on" ${r.on ? 'checked' : ''} aria-label="تشغيل المنبّه">
      <select data-f="kind" aria-label="نوع المنبّه">${Object.entries(REM_KINDS).map(([k, v]) => `<option value="${k}"${k === r.kind ? ' selected' : ''}>${v}</option>`).join('')}</select>
      ${r.kind === 'sura' ? `<select data-f="sura" aria-label="السورة">${suraOptsAll}</select>` : ''}
      ${r.kind === 'note' ? `<input type="text" data-f="text" maxlength="80" placeholder="نص التذكير، مثل: أذكار المساء" value="${escHtml(r.text)}">` : ''}
      <input type="time" data-f="time" value="${r.time}" aria-label="الوقت">
      <span class="days" aria-label="الأيام">${WDAYS.map(([d, s, n]) => `<button type="button" data-day="${d}" class="${r.days.includes(d) ? 'on' : ''}" title="${n}">${s}</button>`).join('')}<em>${r.days.length ? '' : 'كل يوم'}</em></span>
      <button class="ib" data-f="del" title="حذف المنبّه">✕</button>
    </div>`).join('');
  remind.forEach(r => { if (r.kind === 'sura') box.querySelector(`[data-id="${r.id}"] [data-f="sura"]`).value = r.sura; });
  if (!DESK) box.querySelectorAll('input,select,button').forEach(x => { x.disabled = true; });
}
// أي تعديل في منبّه يُعيد إتاحة تنبيهه اليوم
function remChanged(r, redraw = true) {
  delete remLog.sent[r.id]; delete remLog.snooze[r.id]; delete remLog.auto[r.id]; saveRemLog();
  save(); if (redraw) drawRemList();
}
const remOf = el => remind.find(x => x.id === +el.closest('[data-id]').dataset.id);
$('remList').addEventListener('change', e => {
  const f = e.target.dataset.f; if (!f) return;
  const r = remOf(e.target);
  if (f === 'on') r.on = e.target.checked;
  else if (f === 'kind') r.kind = e.target.value;
  else if (f === 'sura') r.sura = +e.target.value;
  else if (f === 'time' && okTime(e.target.value)) r.time = e.target.value;
  else if (f === 'text') r.text = e.target.value.trim().slice(0, 80);
  remChanged(r, f !== 'text');
});
$('remList').addEventListener('click', e => {
  const b = e.target.closest('[data-day],[data-f="del"]'); if (!b) return;
  const r = remOf(b);
  if (b.dataset.f === 'del') { remind = remind.filter(x => x !== r); save(); drawRemList(); return; }
  const d = +b.dataset.day;
  r.days = r.days.includes(d) ? r.days.filter(x => x !== d) : [...r.days, d].sort();
  if (r.days.length === 7) r.days = [];   // كل الأيام = كل يوم
  remChanged(r);
});
$('remAdd').onclick = () => {
  const used = new Set(remind.map(r => r.kind));
  const kind = ['read', 'hifz', 'rev'].find(k => !used.has(k)) || 'read';
  const id = Math.max(0, ...remind.map(r => r.id)) + 1;
  remind.push({ id, kind, on: true, time: { read: '20:00', hifz: '06:00', rev: '17:00' }[kind], days: [], sura: 18, text: '' });
  remChanged(remind[remind.length - 1]);
  $('remList').lastElementChild.querySelector('input[type=time]').focus();
};

// ======================================================================
//  الشاشات
// ======================================================================
let screen = 'home';
try { screen = localStorage.getItem(KEY + '.screen') || 'home'; } catch (e) {}
let prevScreen = 'home';
function showScreen(s) {
  if (s === 'settings' && screen !== 'settings') prevScreen = screen;
  screen = s;
  document.body.classList.toggle('in-settings', s === 'settings');   // أقسام الإعدادات مكان أقسام التطبيق في الشريط الجانبي
  $('setTabs').hidden = s !== 'settings';
  try { localStorage.setItem(KEY + '.screen', s); } catch (e) {}
  document.querySelectorAll('.screen').forEach(el => el.classList.toggle('on', el.id === s));
  document.querySelectorAll('#tabs button, #tabs2 button').forEach(b => b.classList.toggle('on', b.dataset.s === s));
  if (s !== 'mapScreen') setPicking(false);
  tip.style.display = 'none';
  if (s === 'reader') renderPage();
  else { rfStop(); clearInterval(readTimer); readTimer = null; if (typeof tsIsOpen === 'function' && tsIsOpen()) closeTasmee(); if (typeof audStop === 'function' && aud) audStop(true); }
  if (s === 'wird') wirdScreen();
  if (s === 'home') { dashboard(); reviewCard(); }
  if (s === 'refs') refsScreen();
  lvPopShut(); if (s === 'level') { lvEdit = false; levelScreen(); }
  if (s === 'settings') { settingsScreen(); if (!audDl) wdRefresh(); }
  scrollTo(0, 0);
}
$('tabs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  // تبويب المصحف يعود دائمًا إلى موضع القراءة
  if (b.dataset.s === 'reader' && readerMode !== 'read') { readerMode = 'read'; page = lastPage; }
  showScreen(b.dataset.s);
});
$('tabs2').addEventListener('click', e => { const b = e.target.closest('button'); if (b) showScreen(b.dataset.s); });
document.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => { if (b.dataset.gsec) setSec = b.dataset.gsec; showScreen(b.dataset.goto); });

function refreshAll() {
  drawMapBy();
  const by = byLvl(); blkEls.forEach((_, k) => paintBlock(k, by));
  dashboard(); reviewCard(); refreshBulk(); backupCard();
  if (screen === 'wird') wirdScreen();
  if (screen === 'refs') refsScreen();
  if (screen === 'level') levelScreen();
}

// ======================================================================
//  النسخة الاحتياطية
// ======================================================================
function exportBackup() {
  const data = { app: 'quran-map', v: 4, date: new Date().toISOString(), state: state.join(''), rev: [...rev], cycle, readLog, wird, lastPage, khatmaStart, khatmaPre, hifzLog, revLog, hGoal, hDir, refs, lastAyah, ivl: ivl.join(''), hUnit, hGoalP, tfd: [...tfd], lvl: lvl.join(''), lp };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `sahibak-al-quran-${new Date().toISOString().slice(0, 10)}.json`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  backupDay = today(); save(); backupCard();
}
$('exp').onclick = exportBackup;
$('bkNow').onclick = exportBackup;
$('bkLater').onclick = () => { backupSnooze = today(); save(); backupCard(); };

// يُرفض الملف كله إن كان أي حقل فيه غير صالح، فلا يُستورد نصفه
function parseBackup(d) {
  if (!d || d.app !== 'quran-map') return null;
  const s = cleanState(d.state);
  if (!s) return null;
  const opt = (v, clean, def) => v === undefined ? def : clean(v);
  const out = {
    state: s,
    rev: opt(d.rev, cleanRev, []),
    cycle: opt(d.cycle, oneOf(CYCLES), cycle),
    readLog: opt(d.readLog, cleanLog, {}),
    wird: opt(d.wird, oneOf(WIRDS), wird),
    lastPage: opt(d.lastPage, v => int(v, 1, PAGES_N), 1),
    khatmaStart: opt(d.khatmaStart, day, today()),
    khatmaPre: opt(d.khatmaPre, v => int(v, 0, PAGES_N), 0),
    refs: opt(d.refs, cleanRefs, { cats: [], items: [] }),
    hifzLog: opt(d.hifzLog, cleanHLog, {}),
    revLog: opt(d.revLog, cleanRLog, {}),
    hGoal: opt(d.hGoal, oneOf(HGOALS), hGoal),
    hDir: opt(d.hDir, cleanDir, hDir),
    lastAyah: opt(d.lastAyah, v => int(v, -1, TOTAL - 1), -1),
    ivl: opt(d.ivl, cleanIvl, '0'.repeat(TOTAL)),
    hUnit: opt(d.hUnit, v => v === 'a' || v === 'p' ? v : null, hUnit),
    hGoalP: opt(d.hGoalP, oneOf(HGOALPS), hGoalP),
    tfd: opt(d.tfd, cleanRev, []),
    lvl: opt(d.lvl, cleanLvl, '0'.repeat(TOTAL)),
    lp: opt(d.lp, cleanLp, LP0()),
  };
  if (Object.values(out).includes(null)) return null;
  out.date = typeof d.date === 'string' ? d.date : null;
  return out;
}
$('imp').onclick = () => $('file').click();
$('file').onchange = async e => {
  const f = e.target, file = f.files[0];
  f.value = '';
  if (!file) return;
  let d = null;
  try { d = parseBackup(JSON.parse(await file.text())); } catch (err) {}
  if (!d) { alert('هذا الملف ليس نسخة صحيحة من «صاحبُك القرآن»، ولم يُغيَّر شيء من بياناتك.'); return; }
  let h = 0, fh = 0;
  for (const c of d.state) { if (c & 1) h++; if (c & 2) fh++; }
  const pages = Object.values(d.readLog).reduce((n, p) => n + p.length, 0);
  const when = d.date && !isNaN(new Date(d.date)) ? new Date(d.date).toLocaleDateString('ar-EG') : 'غير معروف';
  if (!confirm(`نسخة بتاريخ ${when}:\n• الحفظ: ${ayat(h)}\n• قراءة التفسير: ${ayat(fh)}\n• سجل القراءة: ${safahat(pages)}\n\nسيُستبدل تقدّمك الحالي بهذه النسخة. هل تريد المتابعة؟`)) return;
  const t = today();
  for (let i = 0; i < TOTAL; i++) {
    state[i] = +d.state[i];
    rev[i] = d.rev[i] || 0; ivl[i] = +d.ivl[i]; tfd[i] = d.tfd[i] || 0; lvl[i] = +d.lvl[i];
    if ((state[i] & 1) && !rev[i]) rev[i] = t;
    if ((state[i] & 2) && !tfd[i]) tfd[i] = t;
  }
  ({ cycle, readLog, wird, lastPage, lastAyah, khatmaStart, khatmaPre, hifzLog, revLog, hGoal, hDir, refs, hUnit, hGoalP, lp } = d);
  fixLvl(); lvSnap.clear(); lvEdit = false;
  if (lastAyah >= 0 && pageOf[lastAyah] !== lastPage) lastAyah = -1;
  save(); syncControls(); renderMap(); refreshAll();
};

// ---------- تذكير النسخة الاحتياطية ----------
function backupCard() {
  const t = today(), since = t - backupDay;
  // نسخة سطح المكتب تحفظ نسخة احتياطية تلقائية كل يوم، فلا حاجة إلى التذكير
  const need = !DESK && hasData() && since >= 7 && t - backupSnooze >= 3;
  $('bkCard').hidden = !need;
  if (DESK) { $('bkInfo').textContent = ''; return; }
  $('bkWhen').textContent = backupDay ? `آخر نسخة احتياطية حفظتها كانت ${ayyam(since)}.` : 'لم تحفظ أي نسخة احتياطية بعد.';
  $('bkInfo').textContent = backupDay ? `(آخر نسخة: ${ayyam(since)})` : '';
}

// ---------- مزامنة النوافذ المفتوحة: نافذة قديمة لا تكتب فوق تغييرات نافذة أحدث ----------
function syncControls() {
  $('cycle').value = cycle; $('wirdSel').value = wird;
  $('hGoalSel').value = hGoal; $('hDirSel').value = hDir;
  $('hUnitSel').value = hUnit; $('hGoalPSel').value = hGoalP;
  $('hGoalSel').hidden = hByPage(); $('hGoalPSel').hidden = !hByPage();
  $('wAuto').checked = wAuto; $('wNear').checked = wNear;
  $('rModeSel').value = readMode; $('dwellSel').value = dwell; $('dwellSel').hidden = readMode !== 'timer';
  $('zoomSel').value = zoom; applyZoom();
}
let syncT = null;
window.addEventListener('storage', e => {
  if (e.key !== null && (!e.key.startsWith(KEY) || /\.(screen|view|rescue)/.test(e.key))) return;
  clearTimeout(syncT);
  syncT = setTimeout(() => {
    load(); syncControls(); refreshAll();
    if (screen === 'reader') renderPage();
  }, 80);
});

// ---------- بداية يوم جديد والتطبيق مفتوح ----------
let shownDay = today();
function checkDay() {
  if (today() === shownDay) return;
  shownDay = today();
  refreshAll();
  if (screen === 'reader') renderPage();
}
setInterval(checkDay, 60e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDay(); });

// ---------- سطح المكتب: النسخ التلقائية والتحديثات ----------
if (DESK) {
  $('deskBk').hidden = false;
  $('openBk').hidden = false;
  $('openBk').onclick = () => DESK.openBackups();
  $('appVer').textContent = `الإصدار ${DESK.version}`;
  DESK.onUpdateReady(v => {
    $('updTxt').textContent = `تحديث جديد (${v}) جاهز، ويُثبَّت تلقائيًا بصمت حين تُغلق النافذة.`;
    $('updBar').hidden = updDlgOpen();
  });
  $('updNow').onclick = () => { deskSave(); if (deskT) { clearTimeout(deskT); DESK.writeDataSync(deskSnapshot()); } DESK.installUpdate(); };
}

// نافذة التحديث: تظهر حين تفتح التطبيق (أو تُظهره من جوار الساعة) وفيه تحديث، فتعرض الإصدارين والجديد فيه ونسبة التنزيل،
// ثم يُعاد فتح التطبيق وحده بعد ثوانٍ. وإن كنتَ في تسميع أو استماع فلا يُعاد فتحه حتى تضغط «حدِّث الآن».
// تُغلق بـ«أكمل في الخلفية» فيُثبَّت التحديث حين تُغلق النافذة. والتحديث الذي يُكتشف وأنت تستعمل التطبيق يبقى في الشريط بهدوء
const UPD_OPEN_MS = 90 * 1000;   // ما يُكتشف خلال هذه المدة من فتح التطبيق يُعرض في النافذة
let updOpenAt = Date.now(), updSkip = '', updCount = null, updLast = null;
const updDlgOpen = () => $('updDlg').classList.contains('open');
const updBusy = () => tsActive() || !!aud;
function updNotes(html) {   // عناوين ملاحظات الإصدار (أو بنودها)، نصًّا فقط
  if (!html) return [];
  const d = new DOMParser().parseFromString(html, 'text/html');
  let t = [...d.querySelectorAll('h3')].map(e => e.textContent.trim()).filter(Boolean);
  if (!t.length) t = [...d.querySelectorAll('li')].map(e => e.textContent.trim()).filter(Boolean);
  return t.slice(0, 5).map(x => x.length > 90 ? x.slice(0, 88) + '…' : x);
}
function updDraw(u) {
  updLast = u;
  $('udCur').textContent = 'v' + (u.cur || (DESK && DESK.version) || '');
  $('udNew').textContent = 'v' + (u.version || '');
  const n = updNotes(u.notes);
  $('udNotes').innerHTML = n.length ? `<b>الجديد في هذا الإصدار</b><ul>${n.map(x => `<li>${escHtml(x)}</li>`).join('')}</ul>` : '';
  const ready = u.status === 'ready';
  $('udBar').style.width = (ready ? 100 : u.percent || 0) + '%';
  clearInterval(updCount); updCount = null;
  $('udNow').hidden = !ready; $('udLater').textContent = ready ? 'لاحقًا' : 'أكمل في الخلفية';
  if (!ready) {
    $('udState').textContent = `جارٍ التنزيل… ${ar(u.percent || 0)}٪`;
    $('udHint').textContent = 'سيُغلق التطبيق تلقائيًا ثم يُفتح من جديد بعد التحديث';
  } else if (updBusy()) {
    $('udState').textContent = 'اكتمل التنزيل ✓';
    $('udHint').textContent = 'أنهِ ما تفعله ثم اضغط «حدِّث الآن»، أو يُثبَّت وحده حين تُغلق النافذة.';
  } else {
    let s = 3;
    const tick = () => {
      if (updBusy()) { updDraw(u); return; }
      if (s <= 0) { clearInterval(updCount); updCount = null; $('udHint').textContent = 'جارٍ التثبيت…'; $('updNow').click(); return; }
      const n = s--;
      $('udState').textContent = 'اكتمل التنزيل ✓';
      $('udHint').textContent = `يُعاد فتح التطبيق خلال ${n === 1 ? 'ثانية' : n === 2 ? 'ثانيتين' : ar(n) + ' ثوانٍ'}…`;
    };
    tick(); updCount = setInterval(tick, 1000);
  }
}
function updShow(u) {
  if (!u || !['downloading', 'ready'].includes(u.status) || updSkip === u.version || document.hidden) return;
  updDraw(u);
  if (!updDlgOpen()) { $('updDlg').classList.add('open'); $('updBar').hidden = true; }
}
function updHide() {
  clearInterval(updCount); updCount = null;
  const u = updLast;
  updSkip = u && u.version || '';
  $('updDlg').classList.remove('open');
  if (u && u.status === 'ready') $('updBar').hidden = false;
}
// حالة التحديث من التطبيق: تُحدِّث النافذة إن كانت ظاهرة، أو تُظهرها إن كان التطبيق قد فُتح لتوّه
function updOnStatus(u) {
  if (updDlgOpen()) { if (['downloading', 'ready'].includes(u.status)) updDraw(u); else updHide(); return; }
  if (Date.now() - updOpenAt < UPD_OPEN_MS) updShow(u);
}
$('udX').onclick = $('udLater').onclick = updHide;
$('udNow').onclick = () => { clearInterval(updCount); updCount = null; $('udHint').textContent = 'جارٍ التثبيت…'; $('updNow').click(); };
$('updDlg').addEventListener('keydown', e => { if (e.key === 'Escape') updHide(); });
if (DESK && DESK.onUpdateStatus) {
  DESK.onUpdateStatus(updOnStatus);
  // أظهرتَ التطبيق من جوار الساعة: يُعرض التحديث الجاري، أو يُبحث عن تحديث إن مضت مدة على آخر بحث
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    updOpenAt = Date.now();
    const u = DESK.getUpdate();
    if (['downloading', 'ready'].includes(u.status)) updShow(u);
    else if (!['checking', 'dev'].includes(u.status) && Date.now() - (u.at || 0) > 10 * 60 * 1000) DESK.checkUpdate();
  });
}

setPicking(false);
renderMap();
backupCard();
// ======================================================================
//  الإعدادات
// ======================================================================
let theme = 'auto';
try { theme = ['light', 'dark'].includes(localStorage.getItem(KEY + '.theme')) ? localStorage.getItem(KEY + '.theme') : 'auto'; } catch (e) {}
function applyTheme() {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}
applyTheme();
const UPD_TXT = {
  dev: () => 'نسخة تطوير: التحديث التلقائي يعمل في النسخة المثبّتة فقط.',
  idle: () => 'لم يُبحث عن تحديث بعد.',
  checking: () => 'جارٍ البحث عن تحديث…',
  latest: () => 'لديك أحدث إصدار ✓',
  error: () => 'تعذّر البحث عن تحديث؛ تحقّق من الاتصال بالإنترنت ثم أعد المحاولة.',
  downloading: u => `جارٍ تنزيل الإصدار ${u.version || ''} في الخلفية… ${ar(u.percent || 0)}٪`,
  ready: u => `الإصدار ${u.version} جاهز ✓ ويُثبَّت تلقائيًا حين تُغلق النافذة، أو الآن من الزر فيُعاد فتح التطبيق مباشرة.`,
};
function drawUpd(u) {
  $('updState').textContent = (UPD_TXT[u.status] || UPD_TXT.idle)(u);
  $('updProg').hidden = u.status !== 'downloading';
  $('updProg').firstElementChild.style.width = (u.percent || 0) + '%';
  $('updInstall').hidden = u.status !== 'ready';
  $('updCheck').disabled = ['checking', 'downloading', 'dev'].includes(u.status);
}
// قسم واحد ظاهر من الإعدادات، يُختار من الشريط الجانبي
let setSec = 'sAlarm';
try { setSec = localStorage.getItem(KEY + '.setsec') || 'sAlarm'; } catch (e) {}
function showSec(id) {
  if (!document.querySelector(`.scard#${id}`)) id = 'sAlarm';
  setSec = id;
  try { localStorage.setItem(KEY + '.setsec', id); } catch (e) {}
  document.querySelectorAll('.scard').forEach(c => c.classList.toggle('on', c.id === id));
  document.querySelectorAll('#setTabs [data-sec]').forEach(b => b.classList.toggle('on', b.dataset.sec === id));
  scrollTo(0, 0);
}
$('setTabs').addEventListener('click', e => { const b = e.target.closest('[data-sec]'); if (b) showSec(b.dataset.sec); });
$('setBack').onclick = () => showScreen(prevScreen === 'settings' ? 'home' : prevScreen);
function settingsScreen() {
  showSec(setSec);
  syncControls();
  $('mStyle').value = mStyle;
  $('zoomSel').value = zoom;
  $('themeSel').value = theme;
  drawRemList();
  drawTsModel();
  setHints();
  if (DESK) { $('setVer').textContent = `الإصدار ${DESK.version}`; drawUpd(DESK.getUpdate()); }
  else {
    $('setVer').textContent = 'نسخة المتصفح';
    $('updState').textContent = 'التحديثات التلقائية في تطبيق سطح المكتب.';
    $('updCheck').disabled = true;
    $('remCard').querySelectorAll('input,select,button').forEach(i => { i.disabled = true; });
    $('remAdd').disabled = true;
  }
}
// شروح تحت كل إعداد بحسب القيمة المختارة
function setHints() {
  $('wirdHint').textContent = `تختم به القرآن كل ${ayyamN(Math.ceil(PAGES_N / wird))} تقريبًا`;
  $('rModeHint').textContent = readMode === 'timer'
    ? 'تُحسب صفحة الورد مقروءة إذا بقيت مفتوحة هذه المدة'
    : 'يظهر بجانب رقم كل صفحة من صفحات الورد زر «قرأتُ الصفحة» تضغطه حين تُتمّها';
  $('hGoalHint').textContent = hByPage()
    ? 'تُقسَّم الصفحة على آياتها بأطوالها، ويقف ورد اليوم عند أقرب نهاية آية للمقدار'
    : 'عدد الآيات الجديدة التي تحفظها كل يوم';
  let n = 0; const by = {};
  for (let i = 0; i < TOTAL; i++) if ((state[i] & 1) && ivl[i]) { n++; by[ivl[i]] = (by[ivl[i]] || 0) + 1; }
  $('ivlInfo').textContent = n ? `مواعيد خاصة: ${Object.entries(by).map(([k, c]) => `${ayat(c)} ${cycleName(RCYC[k])}`).join('، ')}` : '';
}
$('zoomSel').onchange = e => { zoom = +e.target.value; save(); applyZoom(); };
$('mStyle').onchange = e => {
  mStyle = e.target.value;
  try { localStorage.setItem(KEY + '.mstyle', mStyle); } catch (err) {} deskSave();
};
$('dwellSel').onchange = e => { dwell = +e.target.value; save(); if (screen === 'reader') startReadTimer(); };
$('wAuto').onchange = e => { wAuto = e.target.checked; save(); };
$('wNear').onchange = e => { wNear = e.target.checked; save(); };
$('rModeSel').onchange = e => { readMode = e.target.value; save(); syncControls(); setHints(); };
$('hUnitSel').onchange = e => { hUnit = e.target.value; save(); syncControls(); setHints(); refreshAll(); };
$('hGoalPSel').onchange = e => { hGoalP = +e.target.value; save(); refreshAll(); };
['wirdSel', 'cycle'].forEach(id => $(id).addEventListener('change', () => setHints()));
$('themeSel').onchange = e => {
  theme = e.target.value;
  try { localStorage.setItem(KEY + '.theme', theme); } catch (err) {} deskSave();
  applyTheme();
};
if (DESK) {
  DESK.onUpdateStatus(u => { if (screen === 'settings') drawUpd(u); });
  $('updCheck').onclick = () => { DESK.checkUpdate(); drawUpd({ status: 'checking' }); };
  $('updInstall').onclick = () => $('updNow').click();
}

showScreen(['home', 'reader', 'wird', 'mapScreen', 'level', 'refs', 'settings'].includes(screen) ? screen : 'home');
