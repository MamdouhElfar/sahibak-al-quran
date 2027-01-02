// يُنفَّذ داخل نافذة التطبيق في اختبار الشاشة؛ آخر قيمة هي النتيجة المُرسلة إلى tests/smoke.js
(async () => {
  const errors = [];
  addEventListener('error', e => errors.push(e.message));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const checks = {};
  try {
    const h = () => state.reduce((n, x) => n + (x & 1), 0);
    checks['نسخة سطح المكتب متصلة'] = !!window.qmDesktop && !!DESK;
    checks['استُرجعت البيانات من data.json'] = h() === 7 && readOn(today()).includes(1);
    checks['خطوط الواجهة محلية'] = await document.fonts.load('16px Tajawal').then(f => f.length > 0);
    checks['خط الصفحة ٧٧ محلي'] = await loadQcf(77);
    checks['مكتبة التقليب محمّلة'] = typeof St !== 'undefined' && !!St.PageFlip;

    // المصحف
    rfOn = false;   // النافذة هنا مخفية: حركة فرّ الورق تُختبر وحدها بإطارات ندفعها بأنفسنا
    openReader(77, 'rev'); await wait(1500);
    const mt = bookOn ? bookEls[idxOf(77)].querySelector('.mtext') : $('mtext');
    checks['المصحف يعرض ١٥ سطرًا'] = mt.querySelectorAll('.ml').length === 15;
    if (bookOn) {
      const rd = document.querySelector('#reader .reader'), clip = () => getComputedStyle(rd).overflowY;
      turn(1); const mid = clip(), z = getComputedStyle(rd).zIndex;
      await wait(1300); checks['التقليب إلى الصفحة التالية'] = visiblePages().includes(79);
      checks['الورقة تعلو كل شيء أثناء التقليب'] = mid === 'visible' && z === '10' && clip() === 'clip' && !$('reader').classList.contains('turning');
    }
    if (bookOn) {   // الانتقال البعيد يفرّ الورق، والصفحة في مكانها من أول لحظة
      const until = async (f, ms = 7000) => { const t = performance.now(); while (!f() && performance.now() - t < ms) { await wait(8); if (rf) { cancelAnimationFrame(rf.raf); rfFrame(performance.now()); } } return !!f(); }, px = v => parseFloat($('book').style.getPropertyValue(v));
      const go = async p => { openReader(p); const q = rf, at = visiblePages().includes(p), on = $('reader').classList.contains('riffling'); const ran = await until(() => !q || q.t0 != null), done = await until(() => !rf);
        return { q, ok: at && on && ran && done && !document.querySelector('.rfx') && !$('reader').classList.contains('riffling') && !!bookEls[idxOf(p)].querySelector('.w') && !bookEls[idxOf(p)].querySelector('.loading') }; };
      rfOn = true; await wait(300); const f = await go(601), edge = [px('--er'), px('--el')], b = await go(4), edge2 = [px('--er'), px('--el')], one = await go(5);
      checks['الانتقال البعيد يفرّ الورق إلى الأمام والخلف'] = f.ok && b.ok && one.ok && f.q.fwd && !b.q.fwd && f.q.n >= 8 && one.q.n === 1;
      checks['سمك المصحف بقدر ما فات وما بقي'] = edge[0] > 5 * edge[1] && edge2[1] > 5 * edge2[0];
      // في التسميع المخفي لا يُرسم نص الآيات على الأوراق المارّة
      const ink = cv => { const d = cv.getContext('2d').getImageData(0, cv.height * .2 | 0, cv.width, cv.height * .6 | 0).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] + d[k + 1] + d[k + 2] < 240) n++; return n; };
      const faces = async p => { openReader(p); const q = rf; await until(() => !rf); return q.leaves.slice(1, -1).filter(x => q.face.has(x.l)).map(x => ink(q.face.get(x.l))); };
      const seen = await faces(300); $('reader').classList.add('tsm-hide'); const hid = await faces(77); $('reader').classList.remove('tsm-hide');
      checks['الأوراق المارّة لا تكشف نصًا مخفيًا'] = seen.length > 3 && hid.length > 3 && Math.min(...seen) > 2000 && Math.max(...hid) < 300;
      openReader(200); await wait(40); showScreen('home'); await wait(50); checks['ترك المصحف يوقف الحركة'] = !rf && !document.querySelector('.rfx') && !document.documentElement.style.scrollbarGutter;
      rfOn = false; openReader(77, 'rev'); await wait(600);
    }

    // التفسير
    openTafsir(start[2] + 1); await wait(1500);
    checks['التفسير الميسر يظهر'] = $('tfBody').textContent.length > 40 && tfIsOpen();
    checks['إصدار المحرّك: الأحدث، أو جُرّب الأحدث فكان هذا أدقّ'] = twVerHtml('2.5.1', '2.5.1').includes('✓') && twVerHtml('2.5.1', '3.2.0').includes('أدقّ') && twVerHtml('2.5.1', '3.3.0').includes('صدر 3.3.0') && !twVerHtml('2.5.1', '').includes('·');
    checks['نص التفسير قابل للتحديد'] = getComputedStyle($('tfBody')).userSelect === 'text' && getComputedStyle(document.body).userSelect === 'none';
    closeTafsir();

    // موضع الورد لا يتحرك بالتصفّح
    lastPage = 425; openReader(300); await wait(800);
    checks['التصفّح لا يحرّك موضع الورد'] = lastPage === 425 && readCtlText().includes('تصفّح حر');

    // المرجعيات
    const c = addCat('اختبار'); toggleRef(start[2], c); showScreen('refs'); await wait(200);
    checks['المرجعيات تُضاف وتُعرض'] = document.querySelectorAll('#riList .ri').length === 1;

    // الخريطة: الضغط المطوّل يبدأ التحديد المتعدد، والضغطة القصيرة تفتح اللوحة
    showScreen('mapScreen'); view = 'suras'; renderMap(); await wait(200);
    const tile = blkEls[1], rc = tile.getBoundingClientRect(), ev = (t, o = {}) => tile.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: rc.x + 5, clientY: rc.y + 5, button: 0, pointerType: 'mouse', ...o }));
    ev('pointerdown'); await wait(600); ev('pointerup'); tile.click();
    checks['الضغط المطوّل يبدأ التحديد المتعدد'] = picking && picked.has(1) && cur < 0;
    setPicking(false);
    tile.click(); await wait(100);
    checks['الضغطة القصيرة تفتح لوحة السورة'] = cur === 1 && sView === 'suras';
    $('close').click();
    checks['لا عرض للصفحات في الخريطة'] = !document.querySelector('#views [data-v="pages"]');

    // لوحة التفسير لا تختلط بزر التفسير في لوحة الآيات
    checks['لوحة التفسير بمعرّف فريد'] = document.querySelectorAll('#tfPanel').length === 1 && !document.getElementById('tafsir');

    // الإعدادات: الإصدار وحالة التحديث، وشكل المصحف «نص متصل»
    showScreen('settings'); await wait(200);
    checks['الإعدادات تعرض الإصدار والتحديث'] = $('setVer').textContent.includes(qmDesktop.version) && $('updState').textContent.length > 5;
    $('mStyle').value = 'plain'; $('mStyle').dispatchEvent(new Event('change'));
    openReader(50); await wait(600);
    checks['شكل «نص متصل» يعرض صفحة واحدة بخط أميري'] = !bookOn && $('mtext').querySelectorAll('.ay').length > 0;
    $('mStyle').value = 'm1441'; $('mStyle').dispatchEvent(new Event('change'));
    openReader(77); await wait(1200);
    checks['العودة إلى مصحف المدينة'] = bookOn;

    // مدة احتساب الصفحة من الإعدادات
    showScreen('settings'); $('dwellSel').value = '5'; $('dwellSel').dispatchEvent(new Event('change'));
    lastPage = 200; openReader(200); await wait(400);
    checks['مدة احتساب الصفحة تتبع الإعدادات'] = dwell === 5 && readLeft <= 5 && readCtlText().includes('ث');

    // الاحتساب اليدوي: زر «قرأتُ الصفحة» في تذييل صفحة الورد
    $('rModeSel').value = 'manual'; $('rModeSel').dispatchEvent(new Event('change'));
    lastPage = 201; openReader(201); await wait(500);
    const rb = document.querySelector('[data-rd="read"][data-p="201"]');
    if (bookOn) {   // لا يتغيّر مقاس الكتاب بين صفحة فيها الزر وصفحة بلا زر
      // حركة ظهور الشاشة (٦ بكسلات) قد لا تتقدم إن غطّت نافذة أخرى نافذة الاختبار: تُنهى قبل القياس
      const size = () => { document.getAnimations().forEach(x => { try { x.finish(); } catch (e) {} }); const r = $('book').getBoundingClientRect(); return [r.top, r.width, r.height].map(Math.round).join(); };
      const a = size(); openReader(301); await wait(500); const b = size(); openReader(201); await wait(500);
      const btn = document.querySelector('[data-rd="read"][data-p="201"]').getBoundingClientRect(), bk = $('book').getBoundingClientRect();
      checks['مقاس الكتاب ثابت مع زر القراءة وبدونه'] = a === b && a === size() && btn.bottom < bk.bottom && btn.top > bk.top;
    }
    checks['الاحتساب اليدوي يظهر زرًا تحت الصفحة'] = !!rb && !readTimer;
    document.querySelector('[data-rd="read"][data-p="201"]')?.click(); await wait(100);
    checks['زر «قرأتُها» يسجّل الصفحة ويقدّم الموضع'] = readOn(today()).includes(201) && lastPage === 202;
    $('rModeSel').value = 'timer'; $('rModeSel').dispatchEvent(new Event('change'));

    // انتهاء الورد عند نهاية سورة في وسط صفحة (سبأ ثم فاطر في ص ٤٣٤)
    lastPage = 434; lastAyah = -1; openReader(434); await wait(900);
    const sb = document.querySelector(`[data-rd="stop"][data-i="${start[35]}"]`);
    sb && sb.click(); await wait(200);
    checks['إنهاء الورد عند نهاية سورة'] = !!sb && lastPage === 434 && lastAyah === start[35] && $('wirdChip').textContent.includes('فاطر') && stoppedToday() && !readTimer;
    lastAyah = start[35]; repaintPages(); await wait(400);
    checks['علامة موضع الورد عند أول كلمة منه'] = document.querySelectorAll('#reader .wst').length === 1 && +document.querySelector('#reader .wst').dataset.i === start[35];
    // التفسير بضغطتين لا بضغطة
    {
      const w = document.querySelector(`#reader .w[data-i="${start[35]}"]`), r = w.getBoundingClientRect();
      const tap = () => ['pointerdown', 'pointerup'].forEach(n => w.dispatchEvent(new PointerEvent(n, { bubbles: true, clientX: r.left + 3, clientY: r.top + 3 })));
      tap(); await wait(50); const one = tfIsOpen(); await wait(500); tap(); await wait(50); const slow = tfIsOpen(); tap(); await wait(50);
      await wait(300); const tfb = document.querySelectorAll('#reader .band.tf');
      checks['آية التفسير شريط متصل'] = !bookOn || (tfb.length > 0 && getComputedStyle(document.querySelector(`#reader .w[data-i="${start[35]}"]`)).backgroundColor === 'rgba(0, 0, 0, 0)');
      checks['التفسير يفتح بضغطتين لا بضغطة'] = !one && !slow && tfIsOpen() && tfAyah === start[35];
      closeTafsir(); await wait(900);
      if (bookOn) {   // شريط الآية يبقى على كلماتها حين يصغر الكتاب
        const z0 = zoom, ws = [...document.querySelectorAll(`#book .w[data-i="${start[35]}"]`)]; ws.forEach(x => x.classList.add('hov')); await wait(100);
        zoom = 80; sizeBook(); window.dispatchEvent(new Event('resize')); await wait(400);
        const ml = ws[0].parentElement, xs = ws.filter(x => x.parentElement === ml).map(x => x.getBoundingClientRect()), b = ml.querySelector('.band.hov').getBoundingClientRect();
        const near = (p, q) => Math.abs(p - q) < 6;
        checks['الشريط يتبع الكلمات بعد تغيّر المقاس'] = near(b.left, Math.min(...xs.map(r => r.left))) && near(b.right, Math.max(...xs.map(r => r.right)));
        ws.forEach(x => x.classList.remove('hov')); zoom = z0; sizeBook(); window.dispatchEvent(new Event('resize')); await wait(400);
      }
      if (bookOn) { const w1 = $('book').offsetWidth; sizeBook(); await wait(100); checks['الكتاب يعود إلى مقاسه بعد إغلاق التفسير'] = Math.abs($('book').offsetWidth - w1) < 2; }
    }
    lastAyah = -1;

    // الحفظ بالصفحات: نصف صفحة
    hUnit = 'p'; hGoalP = 1; const por = hifzPortion(), sh = pagesOf(por);
    checks['ورد الحفظ بنصف صفحة'] = por.length > 0 && sh > 0.3 && sh < 0.75;
    hUnit = 'a';

    // موعد مراجعة خاص
    const mem = state.findIndex(x => x & 1); applyIvl([mem], 6);
    checks['موعد مراجعة خاص للمحفوظ'] = cyc(mem) === 90 && cyc(mem + 5000) === cycle;
    applyIvl([mem], 0);

    // المنبهات: تحويل الصيغة القديمة، وإضافة منبّه
    const old = cleanRemind({ read: { on: true, time: '07:30' }, hifz: { on: false, time: '06:00' }, rev: { on: false, time: '17:00' } });
    checks['تحويل المنبهات القديمة إلى قائمة'] = Array.isArray(old) && old.length === 3 && old[0].kind === 'read' && old[0].time === '07:30' && old[0].on;
    showScreen('settings'); const n0 = remind.length; $('remAdd').click(); await wait(50);
    checks['إضافة منبّه من الإعدادات'] = remind.length === n0 + 1 && document.querySelectorAll('#remList .remi').length === n0 + 1;
    remind.pop(); save();

    // «انتهى وردي عند هذه الآية» من القائمة بالزر الأيمن (فاطر ١١ في ص ٤٣٥ → يبدأ الورد التالي من فاطر ١٢)
    lastPage = 435; lastAyah = -1; openReader(435); await wait(700);
    const f11 = start[35] + 10; openCtx(f11, 300, 300);
    const endBtn = document.querySelector('#ctx [data-act="end"]'), hBtn = document.querySelector('#ctx [data-act="hifz"]');
    checks['القائمة بالزر الأيمن فيها الحفظ وإنهاء الورد'] = !!endBtn && !!hBtn;
    // علامة الآية شريط واحد متصل خلف كلماتها في السطر
    await document.fonts.ready;
    let bl, inLine;   // قد يُعاد رسم السطر حين يصل خط الصفحة، فنأخذ السطر الحاضر
    for (let k = 0; k < 10; k++) {
      const bw = [...document.querySelectorAll(`${bookOn ? '#book' : '#mtext'} .w[data-i="${f11}"]`)];
      bl = bw[0].parentElement; inLine = bw.filter(x => x.parentElement === bl);
      inLine.forEach(x => x.classList.add('hov')); await wait(120);
      if (bl.isConnected && bl.offsetWidth) break;   // أو لم تظهر الصفحة في الكتاب بعد
      inLine.forEach(x => x.classList.remove('hov'));
    }
    const band = bl.querySelector(':scope > .band.hov'), br = band && band.getBoundingClientRect();
    const xs = inLine.flatMap(x => { const r = x.getBoundingClientRect(); return [r.left, r.right]; });
    checks['علامة الآية شريط متصل'] = bl.querySelectorAll(':scope > .band.hov').length === 1 && !!br &&
      br.left <= Math.min(...xs) + 1 && br.right >= Math.max(...xs) - 1 && getComputedStyle(inLine[0]).backgroundColor === 'rgba(0, 0, 0, 0)';
    inLine.forEach(x => x.classList.remove('hov')); await wait(120);
    checks['الشريط يزول مع العلامة'] = !bl.querySelector(':scope > .band');
    openCtx(f11, 300, 300);
    document.querySelector('#ctx [data-act="voice"]').click();
    document.querySelector('#ctx [data-act="refs"]').click();
    checks['«بصوتك» في القائمة: تسميع أو قراءة'] = !$('ctx').hidden && !!document.querySelector('#ctx [data-act="tsm"]') &&
      !!document.querySelector('#ctx [data-act="tsread"]') && !!document.querySelector('#ctx .rchips');
    document.querySelector('#ctx [data-act="end"]')?.click(); await wait(200);
    checks['إنهاء الورد عند آية'] = lastPage === pageOf[f11 + 1] && (lastAyah === f11 + 1 || pageB[lastPage - 1][0] === f11 + 1) && readOn(today()).includes(435);
    lastAyah = -1;
    checks['لا شريط حفظ/فهم تحت المصحف'] = !document.querySelector('[data-pact]') && !!$('pOpen');

    // قراءة التفسير: تاريخها، ويبهت لونها بمرور الوقت
    applyAct([start[3]], 2); checks['تُحفظ يوم قراءة التفسير'] = tfd[start[3]] === today() && tfFade(start[3]) === 0;
    tfd[start[3]] = today() - 400; checks['تفسير مضت عليه سنة يبهت'] = tfFade(start[3]) === 1;
    applyAct([start[3]], 2);

    // الرئيسية: بطاقة المراجعة لا تظهر إن لم يكن هناك ما يُراجَع
    showScreen('home'); await wait(100);
    checks['بطاقة المراجعة تختفي إن لم يكن شيء مستحقًا'] = $('review').hidden === !count(0, TOTAL - 1).d;

    // الإعدادات: قسم واحد ظاهر، وأقسامها في الشريط الجانبي
    showScreen('settings'); showSec('sWird'); await wait(50);
    checks['الإعدادات قسمًا قسمًا من الشريط الجانبي'] = !$('setTabs').hidden && getComputedStyle($('tabs')).display === 'none' &&
      document.querySelectorAll('.scard.on').length === 1 && $('sWird').classList.contains('on') && getComputedStyle($('sAlarm')).display === 'none';
    $('setBack').click(); await wait(50);
    checks['الرجوع من الإعدادات'] = screen !== 'settings' && $('setTabs').hidden;

    // آخر ما قرأت في المرجعيات
    recent = [{ p: 300, t: Date.now() }]; rcSel = -1; showScreen('refs'); await wait(100);
    checks['آخر ما قرأت في المرجعيات'] = document.querySelectorAll('#riList .rvi').length === 1;

    // البحث في المصحف
    $('qSearch').value = 'الصلاة'; $('qSearch').dispatchEvent(new Event('input')); await wait(400);
    checks['البحث بالكلمة دون تشكيل'] = !!lastSearch && lastSearch.res.some(x => x.i === start[2] + 2) && lastSearch.res.length > 50 &&
      !$('searchPop').hidden && $('searchPop').querySelector('.sri mark') !== null;
    openHit(start[2] + 2); await wait(1500);
    const fw = [...document.querySelectorAll(bookOn ? '#book .w.found' : '#mtext .found')];
    checks['البحث يعلّم الكلمة في الصفحة'] = page === 2 || visiblePages().includes(2) ? fw.length >= 1 && fw.every(x => +x.dataset.i === start[2] + 2) : false;
    $('qSearch').value = ''; $('qSearch').dispatchEvent(new Event('input')); await wait(1200);
    checks['مسح البحث يزيل التعليم'] = !sHit && !document.querySelector('#book .w.found');

    // حجم المصحف من الإعدادات، وملء الشاشة دون تمرير
    checks['لا أزرار تكبير فوق المصحف'] = !document.getElementById('fsUp') && !!$('zoomSel');
    zoom = 100; applyZoom(); await wait(600);
    checks['المصحف يملأ الشاشة دون تمرير'] = !bookOn || document.scrollingElement.scrollHeight <= innerHeight + 1;

    // التسميع (بأحداث مصطنعة دون تنزيل النموذج)
    const T = await import('./vendor/tilawa/tilawa.mjs');
    checks['محرّك التسميع مضمّن'] = typeof T.createTilawa === 'function' && typeof T.prepareMicrophone === 'function';
    tsRef = await (await fetch('vendor/tilawa/ref-v3.json')).json();
    openReader(1); await wait(1000);
    openTasmee([{ s: 1, from: 1, to: 7 }]); await wait(400);
    checks['لوحة التسميع تفتح بالمقطع'] = tsIsOpen() && $('tsFrom').value === '1' && $('tsTo').value === '7' && $('reader').classList.contains('tf-open');
    $('tsHide').checked = true;
    for (let k = 0; k < 7; k++) rev[start[1] + k] = today() - 1;   // لم تُراجَع اليوم
    tsAll = { done: new Set(), bad: new Set(), errs: [] }; tsSegs = [{ s: 1, from: 1, to: 7 }]; tsSeg = 0;
    tsBegin(tsSegs[0]); await wait(1200);
    const hid = () => document.querySelectorAll(`${bookOn ? '#book' : '#mtext'} .w.tp:not(.rv)`).length;
    checks['التسميع يخفي آيات المقطع'] = hid() === 29 && $('reader').classList.contains('tsm-hide');
    const pos = (a, w, s = 1) => tsHandle({ type: 'position', state: 'locked', observed: [{ word: { surah: s, ayah: a, word: w } }] });
    const Wd = (s, a) => tsRef.ayahs[start[s] + a - 1].w.length;
    pos(1, Wd(1, 1)); pos(2, Wd(1, 2)); pos(3, 2);
    checks['الكلمات تظهر كلما سُمِّعت'] = hid() === 29 - 10;
    checks['رقم الآية يبقى ظاهرًا في التسميع'] = [0, 1, 2, 3, 4, 5, 6].every(k => { const i = start[1] + k, e = endGlyph(i); return e > 0 && [...tsSpans(i, e)].every(x => !x.classList.contains('tp')); });
    tsHandle({ type: 'checker', id: 'x1', state: 'confirmed', errorClass: 'wrong_word', location: { surah: 1, ayah: 3, word: 2 } });
    checks['الخطأ يوقف المتابعة عند موضعه'] = !!ts.hold && ts.L === 9 && hid() === 29 - 9 && document.querySelectorAll('.w.hold').length === 1 &&
      $('tsList').querySelector('.tse').title === 'كلمة مختلفة' && $('tsList').textContent.includes('؟') && $('tsGo').classList.contains('held') && !$('tsList').textContent.includes(tsRef.ayahs[start[1] + 2].w[1]) && $('tsState').classList.contains('held');
    pos(4, 2);   // أكمل دون أن يصحّح: لا يتقدّم شيء
    const stuck = ts.L === 9 && !!ts.hold;
    pos(3, 1); pos(3, 2); pos(4, 1);   // أعاد من قبل الكلمة ثم تجاوزها
    checks['لا يتقدّم حتى تعيد الكلمة صحيحة'] = stuck && !ts.hold && ts.L === 11 && !document.querySelector('#reader .w.bad') && !!$('tsList').querySelector('.tse.ok') && !$('tsGo').classList.contains('held');
    pos(4, 3); pos(5, 2); pos(7, 3);   // قرأ بعض الآية الخامسة ثم دخل في السابعة
    checks['دمج آيتين يوقفك عند أول ما فاتك'] = !!ts.hold && ts.hold.x.cls === 'jump' && ts.hold.x.i === start[1] + 4 && ts.hold.x.n === 3 && ts.L === 15 && !$('tsSkip').hidden;
    $('tsSkip').click(); pos(6, 3); pos(7, 9);
    tsCollect(); clearTimeout(tsReveal.t); tsFinish();
    checks['نتيجة التسميع'] = tsResult.review.length === 6 && tsResult.again.length === 1 && $('tsState').textContent.includes('خطأ واحد') &&
      !!mis[start[1] + 4] && !mis[start[1] + 2] && $('tsSum').textContent.includes('للغد ١');
    checks['تسجيل النتيجة: مراجعة السليم وإعادة الخطأ غدًا'] = rev[start[1]] === today() && rev[start[1] + 4] === today() - cyc(start[1] + 4) + 1 && tsLog.length === 1;
    await closeTasmee(); await wait(500);
    const closed = !tsIsOpen() && !ts && hid() === 0;
    // آية السجدة: آخر كلمة فيها تبقى مخفية حتى تُقرأ، ورقم الآية بعدها في سطرها
    {
      const i = start[84] + 20, was = tsSegs, cls = k => [...tsSpans(i, k)].map(x => x.classList), L = () => tsSpans(i, 5)[0];
      openReader(589); await wait(900); tsSegs = [{ s: 84, from: 19, to: 22 }]; tsSeg = 0; tsAll = { done: new Set(), bad: new Set(), errs: [] };
      openTasmee(tsSegs); await wait(300); $('tsHide').checked = true; tsBegin(tsSegs[0]); await wait(1200);
      pos(19, Wd(84, 19), 84); pos(20, Wd(84, 20), 84); pos(21, 5, 84);
      const at = cls(5).length > 0 && cls(5).every(c => c.contains('tp') && !c.contains('rv')) && cls(6).every(c => !c.contains('tp')) && cls(4).every(c => c.contains('rv'));
      const num = tsSpans(i, 6)[0], line = num.parentElement === L().parentElement && num.previousElementSibling === L();
      pos(21, 6, 84);
      checks['آية السجدة: آخر كلمة مخفية حتى تُقرأ، ورقمها بعدها'] = at && line && num.textContent === '\ufcc1' && cls(5).every(c => c.contains('rv'));
      await closeTasmee(); await wait(500); tsSegs = was;
    }
    // تخطيط المصحف كله: رسوم كل صفحة بترتيب القراءة (فرقم كل آية آخر رسومها)، والسطور التي صُحّحت مستوية العرض
    {
      let order = true; for (let p = 1; p <= PAGES_N; p++) { let c = 0; for (const r of M1441[p]) if (Array.isArray(r[0])) for (const x of r) for (const g of x[1].replace(/ /g, '')) { const n = g.codePointAt(0); if (n <= c) order = false; c = n; } }
      const cx = document.createElement('canvas').getContext('2d'); let even = true;
      for (const [p, l] of [[27, 13], [177, 10], [254, 5], [400, 4], [443, 11], [589, 12]]) {
        await loadQcf(p); cx.font = `100px qcf${p}`;
        const W = [l, l + 1].map(k => M1441[p][k].flatMap(x => x[1].split(' ')).reduce((s, g) => s + cx.measureText(g).width, 0) / 100); if (W.some(x => Math.abs(x - 15.6) > .4)) even = false;
      }
      checks['كل كلمة في المصحف في ترتيبها وسطرها'] = order && even;
    }
    checks['إغلاق التسميع يعيد الآيات'] = closed && !tsIsOpen() && !ts && hid() === 0 && !$('reader').classList.contains('tsm-hide');
    checks['موضع الخطأ يبقى أحمر في المصحف'] = document.querySelectorAll(`${bookOn ? '#book' : '#mtext'} .w.mis`).length >= 1;
    rcSel = -2; showScreen('refs'); await wait(200);
    checks['مواضع أخطائي في المرجعيات'] = $('riList').textContent.includes('تداخل آيتين') && !!$('riList').querySelector('[data-mi="tsm"]');
    tsAll = { done: new Set([start[1] + 4]), bad: new Set(), errs: [], pages: 0 };
    checks['إتمام الآية بلا خطأ لاحقًا يزيل علامتها'] = tsKeepMistakes().mastered === 1 && !mis[start[1] + 4];
    // وتزول العلامة من المصحف فور إتمام الآية صحيحة، قبل أن تُغلق التسميع
    showScreen('reader'); openReader(1); await wait(500);
    const m6 = start[1] + 5; misAdd(m6, 2, tsGlyph(m6, 2), 'wrong_word');
    tsAll = { done: new Set(), bad: new Set(), errs: [], pages: 0 }; tsSegs = [{ s: 1, from: 6, to: 7 }]; tsSeg = 0;
    openTasmee(tsSegs, 'hifz'); tsBegin(tsSegs[0]); await wait(600);
    const misOn = () => document.querySelectorAll(`${bookOn ? '#book' : '#mtext'} .w.mis[data-i="${m6}"]`).length;
    const before = misOn();
    pos(6, 2); const mid = misOn();
    pos(6, Wd(1, 6)); await wait(100);
    checks['الخطأ المحفوظ يزول فور تسميع آيته صحيحة'] = before === 1 && mid === 1 && misOn() === 0 && tsIsOpen();
    pos(7, Wd(1, 7)); tsCollect(); clearTimeout(tsReveal.t); tsFinish(); await wait(100);
    checks['ويُحذف من مواضع أخطائك'] = !mis[m6] && misOn() === 0;
    await closeTasmee(); await wait(300);
    tsAll = null; rcSel = 0; openReader(1); await wait(600);

    // القراءة بصوتك: لا يُخفى شيء، وتُسجَّل الصفحة حين تُتمّها، ويُحفظ الموضع عند التوقف في وسط صفحة
    if (readLog[today()]) readLog[today()] = readLog[today()].filter(q => q !== 1 && q !== 2);
    lastPage = 1; lastAyah = -1; openReader(1); await wait(800);
    openTasmee(null, 'read'); await wait(400);
    checks['لوحة «بصوتك» تفتح على قراءة الورد'] = tsIsOpen() && $('tsTabs').querySelector('.on').dataset.k === 'read' && $('tsRange').hidden && !$('tsReadInfo').hidden && $('tsReadInfo').querySelector('b').textContent.length > 3;
    tsAll = { done: new Set(), bad: new Set(), errs: [], pages: 0 }; tsSegs = readSegs(); tsSeg = 0;
    tsBegin(tsSegs[0]); await wait(1000);
    const w1 = document.querySelector(`${bookOn ? '#book' : '#mtext'} .w.tp`);
    checks['القراءة بصوتك لا تخفي الآيات'] = tsSegs[0].s === 1 && tsSegs[1].s === 2 && $('reader').classList.contains('tsm-read') && !$('reader').classList.contains('tsm-hide') && !!w1 && getComputedStyle(w1).color !== 'rgba(0, 0, 0, 0)';
    for (let a = 1; a <= 7; a++) pos(a, Wd(1, a));
    checks['إتمام الصفحة بالصوت يسجّلها في الورد'] = readOn(today()).includes(1) && lastPage === 2 && tsAll.pages === 1;
    tsCollect(); tsSeg = 1; tsBegin(tsSegs[1]); await wait(600);
    const b2 = start[2] + 1;
    pos(1, 1, 2); pos(2, tsRef.ayahs[b2].w.length, 2);
    tsCollect(); clearTimeout(tsReveal.t); tsFinish();
    checks['التوقف في وسط صفحة يحفظ الموضع'] = lastPage === 2 && lastAyah === b2 + 1 && !readOn(today()).includes(2) && $('tsReadInfo').textContent.includes(posName(lastAyah));
    await closeTasmee(); await wait(400); lastAyah = -1;

    // التسميع الحر: لا تحديد للمقطع، يكتشف موضعك ويتابعك إن انتقلت، ويسجّل ما سمّعته وأخطاءه تلقائيًا
    const log0 = tsLog.length, A = (s, a) => ayahIdx(s, a);
    openReader(1); await wait(500);
    openTasmee(null, 'hifz'); $('tsManual').checked = false; $('tsManual').onchange(); await wait(200);
    checks['التسميع الحر بلا اختيار سورة'] = !$('tsAutoInfo').hidden && $('tsRange').hidden && !$('tsManualRow').hidden;
    tsAll = { done: new Set(), bad: new Set(), errs: [], pages: 0 };
    tsBeginIds(visibleAyat(), true); await wait(300);
    pos(5, 3, 2);   // بدأ من البقرة ٥
    await wait(500);
    checks['يكتشف موضعك ويقلب إليه'] = ts.anchored && ts.order[0] === A(2, 5) && visiblePages().includes(pageOf[A(2, 5)]) && ts.L === 3;
    const hw = document.querySelector(`${bookOn ? '#book' : '#mtext'} .w.tp:not(.rv)`), hcs = hw && getComputedStyle(hw);
    checks['التسميع المخفي لا يُظهر إلا ما سمّعته'] = $('reader').classList.contains('tsm-hide') && !!hw && hcs.backgroundColor === 'rgba(0, 0, 0, 0)' &&
      hcs.color === 'rgba(0, 0, 0, 0)' && !!document.querySelector('.w.cur.rv') && !document.querySelector('#book .band:not(.cur), #mtext .band:not(.cur)') && !!document.querySelector('.band.cur');
    const cb1 = document.querySelector('.band.cur'), cl1 = cb1 && cb1.style.left, cw1 = document.querySelector('.w.cur');
    pos(5, 4, 2); await wait(50);
    const cw2 = document.querySelector('.w.cur'), same = cw1.parentElement === cw2.parentElement;
    checks['فقاعة المؤشر تنزلق إلى الكلمة التالية'] = !!cb1 && cw1 !== cw2 && (!same || (document.querySelector('.band.cur') === cb1 && cb1.style.left !== cl1));
    pos(5, Wd(2, 5), 2); pos(6, 2, 2); pos(6, Wd(2, 6), 2); pos(7, Wd(2, 7), 2);
    pos(10, 2, 3); const one = ts.order[0] === A(2, 5);   // موضع واحد بعيد لا يكفي
    pos(10, 4, 3); await wait(400);
    checks['ينتقل معك إلى موضع آخر'] = one && ts.order[0] === A(3, 10) && tsAll.done.has(A(2, 5)) && tsAll.done.has(A(2, 7)) && !tsAll.done.has(A(2, 8));
    tsHandle({ type: 'checker', id: 'f1', state: 'confirmed', errorClass: 'tafkheem', location: { surah: 3, ayah: 10, word: 2 } });
    checks['ملاحظة النطق لا توقف المتابعة'] = !ts.hold && ts.notes.size === 1 && $('tsList').textContent.includes('التفخيم');
    tsHandle({ type: 'checker', id: 'f2', state: 'confirmed', errorClass: 'wrong_word', location: { surah: 3, ayah: 10, word: 5 } });
    pos(11, 3, 3); pos(11, 5, 3); pos(12, 2, 3); pos(12, 4, 3);   // تركه وانتقل
    tsCollect(); clearTimeout(tsReveal.t); tsFinish();
    const L0 = tsLog[0];
    checks['يسجّل ما سمّعته وأخطاءه تلقائيًا'] = tsLog.length === log0 + 1 && L0.k === 'hifz' && L0.r.includes('البقرة') && L0.r.includes('آل عمران') &&
      L0.e.length === 1 && L0.e[0].c === 'wrong_word' && L0.p.length === 1 && !!$('tsUndo') && $('tsLast').textContent.includes('السجل');
    const r5 = rev[A(2, 5)];
    $('tsUndo').click();
    checks['التراجع عن النتيجة المسجّلة'] = rev[A(2, 5)] !== r5 || !(state[A(2, 5)] & 1);
    await closeTasmee(); await wait(300);

    // القراءة بصوتك: لا تتوقف إن فاتت المحرّك آيات وأنت تواصل القراءة
    if (readLog[today()]) readLog[today()] = readLog[today()].filter(q => q !== 2 && q !== 3);
    lastPage = 2; lastAyah = A(2, 3); openReader(2, 'read'); await wait(500);
    openTasmee(null, 'read'); await wait(200);
    tsAll = { done: new Set(), bad: new Set(), errs: [], pages: 0 };
    tsBeginIds(tsRunIds(pageB[1][0]), true); await wait(300);
    pos(2, 3, 2);   // بدأ قبل موضع وردك في الصفحة نفسها
    pos(2, Wd(2, 2), 2); pos(3, Wd(2, 3), 2); pos(4, Wd(2, 4), 2); pos(5, Wd(2, 5), 2);
    checks['القراءة من قبل موضع الورد تُحسب فيه'] = readOn(today()).includes(2) && lastPage === 3;
    pos(8, 2, 2);   // فاتت المحرّك الآيتان ٦ و٧
    const held = !!ts.hold && !$('tsGoOn').hidden;
    pos(8, 4, 2); pos(8, 6, 2); pos(8, 8, 2);
    checks['يتابعك إن واصلت القراءة ولم يسمعك'] = held && !ts.hold && ts.L >= ts.base[ts.order.indexOf(A(2, 8))] + 8 &&
      [...ts.errs.values()].some(x => x.cls === 'unheard' && !x.big);
    tsCollect(); clearTimeout(tsReveal.t); tsFinish();
    checks['ما لم يُسمع لا يُحفظ خطأً'] = !mis[A(2, 6)] && tsLog[0].k === 'read';
    await closeTasmee(); await wait(300); lastAyah = -1;

    // القراءة: البدء في الصفحة التالية لموضع الورد لا يعلّم ما قبله ولا يحسبه، إلا إن قلتَ إنك قرأتَه
    if (readLog[today()]) readLog[today()] = readLog[today()].filter(q => q !== 2 && q !== 3);
    lastPage = 2; lastAyah = -1; openReader(2, 'read'); await wait(500);
    openTasmee(null, 'read'); await wait(200);
    tsAll = { done: new Set(), bad: new Set(), errs: [], pages: 0 }; tsGap = null;
    tsBeginIds(tsRunIds(pageB[1][0]), true); await wait(300);
    pos(9, 3, 2);   // بدأ من البقرة ٩ في الصفحة التالية
    checks['البدء بعد موضع الورد لا يعلّم ما قبله'] = ts.order[0] === A(2, 9) && !ts.rv.has(A(2, 5)) && !ts.rv.has(A(2, 8)) &&
      lastPage === 3 && lastAyah === A(2, 9) && !readOn(today()).includes(2) && !!$('tsGapOk');
    for (let a = 9; a <= ayahOf(pageB[2][1]); a++) pos(a, Wd(2, a), 2);
    const p3 = readOn(today()).includes(3) && lastPage === 4 && !readOn(today()).includes(2);
    $('tsGapOk').click();
    checks['«قرأتُها» تحسب صفحة موضع الورد'] = p3 && readOn(today()).includes(2) && lastPage === 4;
    tsCollect(); clearTimeout(tsReveal.t); tsFinish();
    await closeTasmee(); await wait(300); lastAyah = -1;

    // التسميع من الحفظ يمرّ بموضع الورد: يُحسب ما قُرئ منه ويقف حيث انتهيتَ، ولا يُحسب شيء إن بدأ بعده
    {
      const keep = { st: state.slice(), rv: rev.slice(), iv: ivl.slice(), lv: lvl.slice(), rl: JSON.stringify(readLog), hl: JSON.stringify(hifzLog), vl: JSON.stringify(revLog), lp: lastPage, la: lastAyah, w: wird };
      const has = p => readOn(today()).includes(p), run = async (p, go) => {
        readLog[today()] = []; lastPage = p; lastAyah = -1; openReader(582, 'hifz'); await wait(300);
        openTasmee(null, 'hifz'); await wait(150); $('tsManual').checked = false;
        tsAll = { done: new Set(), bad: new Set(), errs: [], pages: 0 }; tsBeginIds(visibleAyat(), true); ts.anchored = false;
        go();
      };
      const say = (s, a, b) => { for (let x = a; x <= b; x++) pos(x, Wd(s, x), s); };
      const end = async () => { tsCollect(); clearTimeout(tsReveal.t); tsFinish(); await wait(50); };
      await run(583, () => { pos(25, 1, 78); say(78, 25, 40); say(79, 1, 16); });
      const live = has(583) && !has(582) && lastPage === 584;
      say(79, 17, 18); await end();
      checks['التسميع يسجّل الورد ويقف حيث انتهيت'] = live && lastPage === 584 && lastAyah === start[79] + 18 && !has(584) && $('tsSum').textContent.includes('وردك صفحة واحدة') && !!$('tsUndo');
      $('tsUndo').click();
      checks['التراجع يعيد الورد إلى موضعه'] = lastPage === 583 && lastAyah === -1 && !has(583) && !(state[start[79]] & 1 && !(keep.st[start[79]] & 1));
      await closeTasmee(); await wait(300);
      await run(583, () => { pos(1, 1, 79); say(79, 1, 20); }); await end();
      const after = lastPage === 583 && lastAyah === -1 && !has(583);
      await closeTasmee(); await wait(300);
      wAuto = false; await run(583, () => { pos(25, 1, 78); say(78, 25, 40); say(79, 1, 18); }); await end(); wAuto = true;
      checks['لا يُحسب الورد إن بدأ التسميع بعده أو أُوقف الخيار'] = after && lastPage === 583 && lastAyah === -1 && !has(583);
      await closeTasmee(); await wait(300);
      // والقراءة الحرة بالصوت كذلك: من صفحة قبل الورد إلى وسط الصفحة التي بعده
      readLog[today()] = []; lastPage = 583; lastAyah = -1; openReader(581, 'read'); await wait(400); openTasmee(null, 'read'); await wait(150);
      tsAll = { done: new Set(), bad: new Set(), errs: [], pages: 0 }; tsGap = null; tsBeginIds(tsRunIds(pageB[580][0]), true); ts.anchored = false;
      pos(25, 1, 78); say(78, 25, 40); say(79, 1, 20); await end();
      checks['القراءة الحرة بالصوت تسجّل الورد في طريقها'] = lastPage === 584 && lastAyah === start[79] + 20 && has(583) && !has(582) && !has(584);
      await closeTasmee(); await wait(300);
      // وبالعين: تقلّب الصفحات حتى تصل إلى صفحة الورد فتُحسب وحدها
      const dw = dwell, rm = readMode; dwell = 1; readMode = 'timer';
      readLog[today()] = []; lastPage = 583; lastAyah = -1; openReader(581, 'read'); await wait(1600); const before = !readOn(today()).length && lastPage === 583;
      openReader(583, 'read'); await wait(2600); checks['التصفّح الحر يسجّل الورد حين يصل إليه'] = before && has(583) && lastPage >= 584;
      dwell = dw; readMode = rm;
      // أُغلقت اللوحة أثناء الجلسة: ما قُرئ من الورد يبقى
      await run(583, () => { pos(25, 1, 78); say(78, 25, 33); }); await tsStop(false);
      checks['إغلاق التسميع يحفظ موضع الورد'] = lastPage === 583 && lastAyah === start[78] + 33;
      tsClear(); await closeTasmee(); await wait(300);
      // التذكير: قبل أن تبدأ بعد موضع الورد بقليل
      state.set(keep.st); lvl.fill(0); readLog[today()] = []; wird = 20; lastPage = 580; lastAyah = -1;
      for (let i = pageB[579][0]; i < pageB[582][0]; i++) state[i] &= ~1;
      openReader(583, 'read'); await wait(500);
      const d = Math.min(...visiblePages()) - 580, foot = readCtlText().includes('ابدأ من وردك') && $('wirdChip').classList.contains('near');
      openTasmee(null, 'hifz'); await wait(150); $('tsManual').checked = false; drawTsKind(); const no = $('tsWird').hidden;   // ليس من محفوظك
      for (let i = pageB[579][0]; i < pageB[582][0]; i++) state[i] |= 1;
      drawTsKind(); const mem = !$('tsWird').hidden && $('tsWird').textContent === nearTxt(d) && $('tsWird').classList.contains('near');
      $('tsTabs').querySelector('[data-k="read"]').click(); const rd = $('tsWird').classList.contains('near') && $('tsReadInfo').textContent.includes('قراءة حرة');
      $('tsWird').click(); await wait(500); const went = visiblePages().includes(580) && $('tsWird').hidden && !$('tsReadInfo').textContent.includes('قراءة حرة');
      await closeTasmee(); await wait(300);
      openReader(583, 'read'); await wait(500); document.querySelector('[data-rd="wird"]').click(); await wait(500); const went2 = visiblePages().includes(580);
      openReader(590, 'read'); await wait(500); const far = !readCtlText().includes('ابدأ من وردك');
      openReader(583, 'read'); wNear = false; startReadTimer(); await wait(300); const off = !readCtlText().includes('ابدأ من وردك'); wNear = true;
      checks['التذكير بالبدء من موضع الورد'] = d > 0 && foot && no && mem && rd && went && went2 && far && off;
      state.set(keep.st); rev.set(keep.rv); ivl.set(keep.iv); lvl.set(keep.lv); readLog = JSON.parse(keep.rl); hifzLog = JSON.parse(keep.hl); revLog = JSON.parse(keep.vl);
      lastPage = keep.lp; lastAyah = keep.la; wird = keep.w; save(); refreshAll();
    }

    // كلمة كلمة: لكل كلمة في المصحف رسم واحد وملف نطق
    let mapBad = 0, mapN = 0;
    for (let i = 0; i < TOTAL; i++) for (let n = 1, W = uWords(i).length; n <= W; n++) {
      const k = tsGlyph(i, n), b = glyphWord(i, k); mapN++;
      if (k < 0 || k >= glyphCount(i) - 1 || (b !== n && wordFile(i, b) !== wordFile(i, n)) || !/^\d{3}_\d{3}_\d{3}\.mp3$/.test(wordFile(i, n))) mapBad++;
    }
    checks['لكل كلمة رسمها وملف نطقها'] = mapN > 77000 && mapBad === 0 && tsGlyph(A(2, 26), 1) === 1 && wordAt(A(2, 181), 4) === '002_181_003.mp3' && wordAt(A(36, 52), 12) === '036_052_012.mp3' &&
      wordList().length === 18990 && wordFile(A(79, 1), 2) === '079_001_002.mp3' && !wordList().includes('079_001_002.mp3') && wordFile(A(1, 1), 2) === '001_001_002.mp3' && wordFile(A(110, 1), 4) === '001_001_002.mp3';

    // الرجوع: إلى آيتك أو التي قبلها يتبعك المؤشر ولا ينقص ما وصلتَ إليه، وأبعد منها تنبيه، ثم متابعة إن واصلتَ بالترتيب
    lastPage = 556; lastAyah = -1; openReader(556, 'read'); await wait(500);
    openTasmee(null, 'read'); await wait(200);
    tsAll = { done: new Set(), bad: new Set(), errs: [], pages: 0 }; tsGap = null;
    tsBeginIds(tsRunIds(pageB[555][0]), true);
    tsStatus('<span id="tsWhere"></span>');
    // حتى تستقر الصفحة: تُرسم من جديد بعد فتح اللوحة وكلما ثبت المقطع على موضع
    const drawn = async () => { for (let q = 0, ok = 0; q < 80 && ok < 5; q++) { await wait(100); ok = tsSpans(A(64, 4), 2).length ? ok + 1 : 0; } };
    await drawn();
    const P = (a, w) => pos(a, w, 64), G = (id, a, w, c) => tsHandle({ type: 'checker', id, state: 'confirmed', errorClass: c, location: { surah: 64, ayah: a, word: w } });
    const curAt = (a, w) => !!ts.cur && ts.cur.i === A(64, a) && ts.cur.k === tsGlyph(A(64, a), w), W64 = a => Wd(64, a);
    P(1, 2); await drawn();
    for (let a = 1; a <= 3; a++) { P(a, 2); P(a, W64(a)); }
    P(4, 1); P(4, 3); const Lb = ts.L;
    P(3, 5); const back1 = curAt(3, 5) && ts.L === Lb && !ts.back.far && !ts.hold && $('tsWhere').textContent === ayahRef(A(64, 3));
    P(3, W64(3)); P(4, 1); P(4, 4);
    checks['الرجوع آية يتبعك ولا يضيع موضعك'] = back1 && ts.L === Lb + 1 && curAt(4, 4) && !ts.back && !ts.errs.size;
    G('q1', 4, 5, 'skipped_passage');   // ظنّ المحرّك أنك تجاوزت ما أمامك، وأنت رجعتَ
    P(2, 1); P(2, 2);
    checks['الرجوع أكثر من آية ينبّهك'] = ts.back.far && !ts.hold && !ts.errs.size && ts.L === Lb + 1 && $('reader').classList.contains('tsm-far') && !!document.querySelector('.w.here') &&
      $('tsState').classList.contains('far') && !!$('tsWhere').querySelector('.ic') && $('tsWhere').title.includes('رجعتَ أكثر من آية');
    P(4, 5);
    checks['العودة إلى موضعك تزيل التنبيه'] = !ts.back && ts.L === Lb + 2 && !$('reader').classList.contains('tsm-far') && !document.querySelector('.w.here') && !$('tsState').classList.contains('far');
    for (let w = 1; w <= 9; w++) P(2, w);   // واصل من هناك
    const moved = ts.L === ts.base[ts.order.indexOf(A(64, 2))] + 9 && ts.rev !== null;
    await drawn(); P(1, 1); P(1, 2);
    checks['القراءة بترتيب معكوس تنبّهك'] = moved && ts.back.far && $('tsWhere').title.includes('معكوس');
    P(2, 9); P(2, W64(2)); P(3, 1); P(3, 4);
    checks['المتابعة بالترتيب تُنهي التنبيه'] = ts.rev === null && !ts.back && !$('tsState').classList.contains('far');

    // كلمة عليها ملاحظة: الضغط عليها يُنطقها وحدها، وإعادتها صحيحة تزيل علامتها
    P(3, W64(3)); P(4, 2); P(4, W64(4));
    P(4, 1); P(4, 5); G('v1', 4, 3, 'vowel_length'); P(4, W64(4));
    const nk = tsGlyph(A(64, 4), 3), nEl = () => document.querySelector(`${bookOn ? '#book' : '#mtext'} .w[data-i="${A(64, 4)}"][data-k="${nk}"]`);
    checks['طول المدّ ملاحظة لا خطأ يوقفك'] = !ts.hold && ts.notes.size === 1 && nEl().classList.contains('note') && $('tsList').textContent.includes('طول المدّ');
    const tap = el => { const r = el.getBoundingClientRect(), o = { bubbles: true, clientX: r.left + 3, clientY: r.top + 3, button: 0 }; el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); };
    let micOn = null; tsStream = Promise.resolve({ getAudioTracks: () => [{ set enabled(v) { micOn = v; } }] });
    tap(nEl()); await wait(20);
    const said = !!wSay && nEl().classList.contains('say') && micOn === false && !tfIsOpen();
    wsDone(); await wait(350);
    checks['الضغط على الكلمة يُنطقها ويكتم الميكروفون'] = said && !wSay && !nEl().classList.contains('say') && micOn === true;
    tsStream = null;
    P(4, 1); for (let w = 2; w <= 7; w++) P(4, w);
    checks['إعادة الكلمة صحيحة تزيل الملاحظة'] = !nEl().classList.contains('note') && !!$('tsList').querySelector('.tse.pn.ok');
    tsCollect(); clearTimeout(tsReveal.t); tsFinish();
    await closeTasmee(); await wait(300); lastAyah = -1;

    // تنزيل نطق الكلمات كلها من الإعدادات
    // الكلمة المنسية والمتشابهات: يُحاكى ما يسمعه المحرّك حرفًا حرفًا
    await closeTasmee(); await wait(300);
    {
      simX ||= QMSim.index(tsRef);
      const ids = new Map(tsRef.inventory.vocab.map(v => [v.char, v.id])); let fr = 0, box = [];
      const hear = (s, a, x, y) => { const g = simX.start[ayahIdx(s, a)] - 1, ph = [], idl = [], f0 = fr;
        for (let n = x; n <= y; n++) for (const c of simX.P[g + n]) { ph.push({ p: c, start: fr, end: fr + 2, conf: 1 }); idl.push(ids.get(c), ids.get(c), 0); fr += 3; }
        box.push({ phonemes: ph, posteriors: { k: 1, startFrame: f0, nFrames: idl.length, ids: idl, probs: idl.map(() => 0.98) } }); tsSimFeed(); };
      const go = (s, a, b) => { tsSegs = [{ s, from: a, to: b }]; tsAll = { done: new Set(), bad: new Set(), errs: [], pages: 0 }; tsSeg = 0; tsBegin(tsSegs[0]); box = []; tsSession = { evidence: () => box }; simBegin(ayahIdx(s, a), 1); tsStatus('<span id="tsWhere"></span>'); };
      const say = (s, a, xs) => { for (let j = 0; j < xs.length; j += 2) for (let n = xs[j]; n <= xs[j + 1]; n++) { hear(s, a, n, n); if (ts.ids.has(ayahIdx(s, a))) tsHandle({ type: 'position', state: 'locked', observed: [{ word: { surah: s, ayah: a, word: n } }] }); } }, errs = () => [...ts.errs.values()];
      tsKind = 'hifz'; $('tsHide').checked = true; openReader(pageOf[ayahIdx(18, 78)], 'hifz'); openTasmee([{ s: 18, from: 78, to: 79 }], 'hifz'); await wait(500);
      go(18, 78, 79); say(18, 78, [1, 12]); say(18, 79, [1, 8]);
      checks['القراءة الصحيحة لا يوقفها فحص المتشابهات'] = !errs().length && !ts.hold && !box.length;
      // أحكام خاطئة من المحرّك على قراءة صحيحة: كلمة أُعيدت فسُمعت ناقصة، وكلمة حروفها المسموعة مطابقة للآية
      const verdict = (id, errorClass, word, expected, observed) => tsHandle({ type: 'checker', id, state: 'confirmed', errorClass, location: { surah: 18, ayah: 78, word }, expected, observed });
      go(18, 78, 79); say(18, 78, [1, 8]); verdict('v1', 'added_word', 8, 'مA', 'بiتaوIل');
      checks['إعادة الكلمة لا تُحسب كلمة زائدة'] = !errs().length && !ts.hold && QMSim.again(simX, 'فتaبaرU', simX.start[ayahIdx(10, 75)] + 11) <= TS_AGAIN;
      verdict('v2', 'wrong_word', 7, 'بiتaءوIلi', 'بiتaءوIلa');
      checks['كلمة سُمعت حروفها صحيحة لا توقف المتابعة'] = !errs().length && !ts.hold;
      go(18, 78, 79); say(18, 78, [1, 7]); hear(2, 70, 10, 10); say(18, 78, [8, 9]); verdict('v3', 'added_word', 8, 'مA', 'لبaقaرa');
      checks['والكلمة الزائدة حقًّا توقفها'] = !!ts.hold && ts.hold.x.cls === 'added_word' && ts.hold.x.n === 8;
      go(18, 78, 79); say(18, 78, [1, 6]); hear(2, 70, 10, 10); say(18, 78, [8, 8]); verdict('v4', 'wrong_word', 7, 'بiتaءوIلi', 'لبaقaرa');
      checks['والكلمة المختلفة حقًّا توقفها'] = !!ts.hold && ts.hold.x.n === 7;
      // كلمة غريبة لا شبيه لها، ولم ينبّه إليها المحرّك
      go(18, 78, 79); say(18, 78, [1, 7]); hear(2, 70, 10, 10); say(18, 78, [8, 12]);
      checks['كلمة غريبة زيدت في الآية توقف المتابعة عندها'] = !!ts.hold && ts.hold.x.n === 8 && ts.hold.x.cls === 'added_word' && !ts.hold.x.a;
      go(18, 78, 79); say(18, 78, [1, 6]); hear(2, 70, 10, 10); say(18, 78, [8, 12]);
      checks['وكلمة غريبة مكان كلمة كذلك'] = !!ts.hold && ts.hold.x.n === 7 && ts.hold.x.cls === 'wrong_word';
      say(18, 78, [6, 8]);
      checks['وإعادتها صحيحة تُكمل المتابعة'] = !ts.hold && errs().length === 1 && errs()[0].fixed;
      go(18, 78, 79); say(18, 78, [1, 6]); hear(2, 70, 10, 10); say(18, 78, [6, 12]);
      checks['ومن رجع فصحّح نفسه لا يُوقَف'] = !ts.hold && !errs().length;
      go(18, 78, 79); say(18, 78, [1, 7]); hear(18, 78, 6, 7); say(18, 78, [8, 12]);
      checks['وإعادة كلمتين ثم المضيّ ليست زيادة'] = !ts.hold && !errs().length;
      go(18, 78, 79); say(18, 78, [1, 6]); hear(18, 78, 7, 12); say(18, 79, [1, 4]);
      checks['آخر الآية سُمع وفات المحرّكَ تتبّعه: لا يُحسب تجاوزًا'] = !errs().length && !ts.hold && ts.L >= 16;
      go(18, 78, 79); say(18, 78, [1, 6]); say(18, 79, [1, 4]);
      checks['وترك آخر الآية حقًّا يوقفها'] = !!ts.hold && ts.hold.x.n === 7 && ts.hold.x.i === ayahIdx(18, 78);
      go(18, 78, 79); say(18, 78, [1, 9]); say(18, 82, [33, 33]); say(18, 78, [11, 12]);
      for (let j = 0; j < 60 && !document.querySelector('.tsbub'); j++) await wait(50);   // تُرسم حين تظهر الصفحة، وقد تكون ما زالت تُفتح
      const bub = document.querySelector('.tsbub');
      const x = ts.hold && ts.hold.x, card = () => $('tsList').querySelector('.simp');
      checks['«تسطع» مكان «تستطع» توقف المتابعة وتُنسب إلى الكهف ٨٢'] = !!x && x.n === 10 && x.i === ayahIdx(18, 78) && x.cls === 'wrong_word' && !!x.a && x.a.i === ayahIdx(18, 82) && x.a.n === 33;
      checks['ما قلتَه يظهر تحت الكلمة نفسها'] = !!bub && bub.parentElement === document.querySelector('.w.hold').parentElement && bub.textContent.includes('الكهف ٨٢') && bub.querySelector('q').textContent === uWords(ayahIdx(18, 82))[32];
      checks['المقارنة لا تكشف الكلمة المخفية حتى تصحّحها'] = !!card() && card().querySelector('mark.ok').textContent === '؟' && card().querySelector('mark.no').textContent === uWords(ayahIdx(18, 82))[32];
      say(18, 78, [9, 12]);
      checks['إعادتها صحيحة تُكمل المتابعة'] = !ts.hold && ts.L === 12 && x.fixed && card().querySelector('mark.ok').textContent === uWords(ayahIdx(18, 78))[9];
      go(18, 78, 79); say(18, 78, [1, 3, 5, 9]);
      checks['الكلمة المنسية تُعلَّم في موضعها'] = !!ts.hold && ts.hold.x.n === 4 && ts.hold.x.cls === 'omitted_word';
      go(2, 48, 49); say(2, 48, [1, 11]); tsHandle({ type: 'position', state: 'locked', observed: [{ word: { surah: 2, ayah: 123, word: 11 } }] });
      checks['المحرّك في الآية الشبيهة: تبقى المتابعة في آيتك'] = ts.ids.has(ayahIdx(2, 48)) && ts.L === 11 && !ts.hold;
      say(2, 123, [12, 16]);
      checks['نسيان ما بين المتشابهين يُنسب إلى آيته'] = !!ts.hold && ts.hold.at === 12 && ts.hold.x.a.i === ayahIdx(2, 123);
      tsRelease('skip'); tsSession = null; const m0 = JSON.stringify(mis), l0 = tsLog.length; tsCollect(); tsFinish();
      const kept = cleanMis(JSON.parse(JSON.stringify(mis)))[ayahIdx(2, 48)];
      checks['الآية الشبيهة تُحفظ مع الخطأ وفي سجل الجلسة'] = !!kept && kept.some(o => o.a && o.a.i === ayahIdx(2, 123)) && tsLog.length === l0 + 1 && cleanTsItems(tsLog[0].e)[0].a.k === 'omit' && !!$('tsLast').querySelector('.simp');
      mis = JSON.parse(m0); tsLog.shift(); saveTsLog(); save(); await closeTasmee(); await wait(300);
    }
    showScreen('settings'); showSec('sWords'); await wdRefresh();
    const wdN = wdHave.n; wdHave = { n: 0, bytes: 0 }; wdRender();
    const wdT = () => $('wdRow').textContent, wd0 = $('sWords').offsetWidth > 0 && wdN < 50 && !!$('wdRow').querySelector('[data-wd="all"]') && !$('wdRow').querySelector('[data-wd="del"]') && wdT().includes('نزّل الكلمات كلها');
    wdHave = { n: 500, bytes: 28e6 }; wdRender(); const wd1 = wdT().includes('أكمل التنزيل') && !!$('wdRow').querySelector('[data-wd="del"]');
    audDl = { rec: 'words', done: 900, total: wordList().length, what: '' }; wdRender(); const wd2 = !!$('wdRow').querySelector('[data-wd="stop"]') && !!$('wdRow').querySelector('.prog') && wdT().includes('٩٠٠');
    audDl = null; wdHave = { n: wordList().length, bytes: 1e9 }; wdRender(); const wd3 = wdT().includes('منزَّلة كاملة') && !$('wdRow').querySelector('[data-wd="all"]');
    checks['تنزيل نطق الكلمات كلها من الإعدادات'] = wd0 && wd1 && wd2 && wd3;
    await wdRefresh(); showScreen('reader');

    // نافذة التحديث حين تفتح التطبيق وفيه تحديث، وتُغلق فلا تعود للإصدار نفسه
    updOpenAt = Date.now();
    const U = { status: 'downloading', version: '9.9.9', percent: 42, cur: '1.14.0', notes: '<h3>🎙️ تسميع حر</h3><ul><li>بند</li></ul><h3>📖 القراءة</h3><script>x</script>' };
    updOnStatus(U); await wait(100);
    checks['نافذة التحديث عند فتح التطبيق'] = updDlgOpen() && $('udNew').textContent === 'v9.9.9' && $('udCur').textContent === 'v1.14.0' &&
      $('udNotes').querySelectorAll('li').length === 2 && $('udState').textContent.includes('٤٢') && $('udBar').style.width === '42%';
    $('udLater').click(); updOnStatus({ ...U, percent: 60 });
    checks['إغلاق نافذة التحديث لا يعيدها'] = !updDlgOpen();
    updOpenAt = 0; updSkip = '';

    // الرئيسية: نسبة الحفظ بالأجزاء، وأورادك في الأيام الأخيرة، ولا «تفسير فقط»
    showScreen('home'); await wait(200);
    let wAll = 0, w30 = 0; for (let i = 0; i < TOTAL; i++) { wAll += qW[i]; if (juzOf[i] === 30) w30 += qW[i]; }
    checks['نسبة الحفظ بالأجزاء'] = Math.abs(wAll - 1) < 1e-9 && Math.abs(w30 - 1 / 30) < 1e-9;
    checks['أورادك في الأيام الأخيرة'] = $('wlog').querySelectorAll('tbody tr').length === 3 && $('wlog').querySelectorAll('tbody .dd').length === 21 &&
      !$('home').textContent.includes('تفسير فقط') && $('wlog').querySelector('thead .tday').textContent === 'اليوم';
    checks['لا «آخر ما قرأت» في شريط المصحف'] = !document.getElementById('recentBtn');
    const t0 = today(), rl0 = readLog;
    readLog = { [t0 - 1]: [1], [t0 - 3]: [2], [t0 - 4]: [3], [t0 - 6]: [4] };   // فاته يومان بينهما أقل من أسبوع
    const keep = keepOf(METRICS.read);
    readLog = { [t0]: [1], [t0 - 1]: [2], [t0 - 2]: [3] };
    checks['المداومة: يوم سماح واحد في الأسبوع'] = keep === 3 && keepOf(METRICS.read) === 3;
    readLog = rl0; refreshAll();
    const nxt = document.querySelectorAll('#home .next');
    checks['زر الخطوة التالية في الرئيسية'] = nxt.length ? nxt.length === 1 && getComputedStyle(nxt[0].querySelector('.go1')).backgroundColor !== getComputedStyle($('hReadTs')).backgroundColor : $('heroSum').textContent.includes('الثلاثة اليوم ✓');
    {   // أول ما ستقرؤه: كلمات موضع الورد نفسه، في سطرين لا أكثر
      const lp0 = lastPage, la0 = lastAyah; lastPage = pageOf[start[64] + 5]; lastAyah = start[64] + 5; refreshAll(); await wait(500);
      const vis = [...document.querySelectorAll('#hAyah span:not([hidden])')], tops = new Set(vis.map(x => Math.round(x.offsetTop / 20)));
      checks['الرئيسية تعرض أول ما ستقرؤه من وردك'] = vis.length > 4 && +vis[0].dataset.i === start[64] + 5 && $('hAyah').clientHeight < 200 && tops.size <= 2 && $('hPos').textContent.includes('التغابن');
      lastPage = lp0; lastAyah = la0; refreshAll();
    }
    {   // أشرطة المراجعة في الصفحة التي يُقلَّب إليها (التقليب نفسه لحظي في النافذة المخفية)
      const [f, z] = [pageB[436][0], pageB[437][1]], s0 = state.slice(f, z + 1), r0 = rev.slice(f, z + 1), d0 = today();
      openReader(435); await wait(700);
      for (let i = f; i <= z; i++) { state[i] |= 1; rev[i] = d0 - 60; }
      refreshAll(); renderPage(); await wait(300);
      if (bookOn) {
        const seen = () => [...document.querySelectorAll(`#book .w.due[data-i="${pageB[436][0]}"], #book .w.due[data-i="${pageB[437][0]}"]`)].map(w => w.parentElement).filter(l => l.offsetWidth);
        turn(1); let ls = [];
        for (let k = 0; k < 60 && !ls.length; k++) { await wait(20); ls = seen(); }
        await wait(80);
        checks['أشرطة المراجعة تظهر مع تقليب الصفحة'] = ls.length > 0 && ls.every(l => !!l.querySelector(':scope > .band.due'));
        await wait(900);
      }
      for (let i = f; i <= z; i++) { state[i] = s0[i - f]; rev[i] = r0[i - f]; }
      refreshAll();
    }
    {   // اسم السورة التي تبدأ في وسط الصفحة يظهر، والأسماء الطويلة لا تزيد عرض الشريط
      const fits = () => document.querySelector('.rbi').scrollWidth <= document.querySelector('.rbi').clientWidth;
      openReader(pageOf[start[36]]); await wait(700);
      checks['شريط المصحف يعرض سورة الصفحة'] = $('rSuraNow').textContent.includes('يس');
      const f0 = fits(); openReader(603); await wait(700);
      checks['شريط المصحف يتسع في سطر'] = f0 && fits() && $('rSuraNow').textContent.includes('الناس');
    }
    showScreen('home'); await wait(200);
    checks['الأجزاء الثلاثون في الرئيسية'] = $('juzStrip').children.length === 30 && !!$('memPct').textContent;
    checks['زادُك اليوم'] =$('zadTxt').textContent.length > 15 && !!$('zadSrc').textContent && zadFor('rev').quote.length > 15 && ZAD.every(z => !z.q || !!AYAT[start[z.q[0]] + z.q[1] - 1]);

    // تحديد المستوى: ما وصلتَ إليه، ثم تثبيته صفحةً صفحة في فترة محددة
    {
      const keep = { s: [...state], r: [...rev], c: [...ivl], h: JSON.stringify(hifzLog), v: JSON.stringify(revLog), d: hDir, lp: lastPage, la: lastAyah }, T = today();
      const pg = p => pageAyat([p]), is = (p, v) => pg(p).every(i => lvl[i] === v);
      state.fill(0); rev.fill(0); ivl.fill(0); hifzLog = {}; revLog = {}; hDir = 'b';
      for (const i of pg(604)) { state[i] = 1; rev[i] = T - 30; }   // مسجّلة محفوظة من قبل
      const due0 = isDue(pg(604)[0]);
      showScreen('level'); await wait(100);
      checks['المستوى يبدأ بما سجّلتَه محفوظًا'] = !$('lvPick').hidden && $('lvRun').hidden && $('lvCnt').textContent === safahat(1);
      $('lvSura').value = 78; $('lvAyah').value = 30; $('lvAyah').dispatchEvent(new Event('change'));
      const A = (s, a) => start[s] + a - 1;
      checks['«من الناس إلى النبإ ٣٠» يحدّد ما بينهما'] = lvSel[A(78, 30)] && !lvSel[A(78, 31)] && lvSel[A(79, 1)] && lvSel[A(114, 6)] && !lvSel[A(77, 1)] && $('lvWeeks').querySelectorAll('.wk').length === 4;
      $('lvSuras').querySelector('[data-s="78"]').click(); const all78 = lvSel[A(78, 40)]; $('lvSuras').querySelector('[data-s="78"]').click();
      checks['الضغط على السورة يضيفها ثم يزيلها'] = all78 && !lvSel[A(78, 1)] && lvSel[A(79, 1)];
      // سورة طويلة: جزء منها، بالآيات أو بالصفحات، مع ما حُدِّد من الناس
      const tile2 = () => $('lvSuras').querySelector('[data-s="2"]'), pops = () => !$('lvPop').hidden;
      tile2().click(); const open2 = pops() && !sCount(2) && $('lvPopG').children.length === 48;
      $('lvTo').value = 141; $('lvTo').dispatchEvent(new Event('change'));
      const part = sCount(2) === 141 && lvSel[A(2, 141)] && !lvSel[A(2, 142)] && lvSel[A(114, 1)] && tile2().textContent.includes(`${ar(1)}–${ar(141)}`);
      $('lvSura').value = 79; $('lvAyah').value = 46; $('lvAyah').dispatchEvent(new Event('change'));
      const keep2 = sCount(2) === 141 && !sCount(78) && sCount(79) === 46;
      const sq = p => $('lvPopG').querySelector(`[data-p="${p}"]`), pd = (el, t) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0 }));
      pd(sq(40), 'pointerdown'); lvDragTo(42); pd(window, 'pointerup');
      const drag2 = pg(41).every(i => lvSel[i]) && pg(42).every(i => lvSel[i]) && !lvSel[pg(43)[0]] && lvSpan(2) === null;
      $('lvNone').click(); const none2 = !sCount(2); $('lvAllS').click(); const all2 = sCount(2) === 286 && !pops();
      checks['جزء من السورة الطويلة'] = open2 && part && keep2 && drag2 && none2 && all2;
      // المدة المفتوحة: تُقترح بقدر المحفوظ، وتزيد وتنقص
      lvSel.fill(1); lvKeep = false; lvW = 0; drawLvPick(); const auto = lvW;
      $('lvWeeks').querySelector('[data-x="1"]').click(); const up = lvW === auto + 1 && lvOwn; $('lvWeeks').querySelector('[data-x="-1"]').click();
      checks['مدة مفتوحة بجانب ٢ و٣ و٤'] = auto > 4 && lvPer(604, auto) <= 10 && lvPer(604, auto - 1) > 10 && up && lvW === auto;
      sPut(2, 0); lvSel.fill(0, 0, A(79, 1)); lvSel.fill(1, A(79, 1)); lvKeep = false;
      $('lvWeeks').querySelector('[data-w="3"]').click(); $('lvStart').click(); await wait(100);
      const P = lvPlan(), np = lvPages().length;
      checks['تبدأ الفترة بنصيب يومي'] = lpOn() && lp.e === T + 20 && !$('lvRun').hidden && P.goal === Math.ceil(np / 11) && P.now.length === P.goal && P.now.includes(604) && $('lvGrid').querySelectorAll('.pg').length === np;
      checks['ما لم يُثبَّت ليس مراجعة ولا حفظًا جديدًا'] = due0 && !isDue(pg(604)[0]) && revQuota() === 0 && nextHifz(3).length === 0 && hifzPaused();
      showScreen('home'); await wait(150);
      checks['بطاقة المستوى في الرئيسية'] = !$('planLvl').hidden && $('planHifz').hidden && $('planRev').hidden && $('planLvl').querySelector('.pv').textContent.includes(safahat(P.goal));
      lastPage = 1; $('hLvOpen').click(); await wait(900);
      const btn = (p, g) => document.querySelector(`#rstat .gr[data-p="${p}"] [data-g="${g}"], #readSt .gr[data-p="${p}"] [data-g="${g}"]`);
      openReader(604, 'lvl'); await wait(500);
      btn(604, 5).click(); await wait(150);
      const ok5 = is(604, 5) && pg(604).every(i => (state[i] & 1) && rev[i] === T && cyc(i) === 14) && !revLog[T] && !hifzLog[T] && lp.log[T].includes(604) && btn(604, 5).classList.contains('on');
      btn(604, 5).click(); await wait(150);
      checks['المستوى من المصحف، والضغط مرة أخرى تراجع'] = ok5 && is(604, 1) && rev[pg(604)[0]] === T - 30 && ivl[pg(604)[0]] === 0 && !lp.log[T];
      gradePage(604, 5); gradePage(603, 3); gradePage(602, 2);
      checks['الضعيف كل ٣ أيام، والمنسي يُعاد حفظه أولًا'] = is(603, 3) && pg(603).every(i => RCYC[ivl[i]] === 3) && is(602, 2) && pg(602).every(i => !(state[i] & 1)) && pg(602).includes(nextHifz(1)[0]);
      showScreen('home'); await wait(100);
      checks['إعادة الحفظ تظهر مكان الحفظ الجديد'] = !$('planHifz').hidden && $('hHifzName').textContent === 'إعادة الحفظ' && $('heroSum').textContent.length > 5;
      const wk = pg(603), f2 = pg(602);
      wk.forEach(i => { rev[i] = T - 3; }); const dueW = isDue(wk[0]); applyReview(wk); const once = is(603, 4);
      wk.forEach(i => { rev[i] = T - 3; }); applyReview(wk); applyAct(f2, 1);
      checks['مراجعتان بلا خطأ: يصير الضعيف متقنًا'] = dueW && once && is(603, 5) && RCYC[ivl[wk[0]]] === 14 && is(602, 3);
      // التسميع بالصوت: لا يُسجَّل ما لم يُثبَّت وحده، بل يُقترح حاله
      const sAll = tsAll, sLog = tsLog.slice(), on = pg(601), er = (i, n) => ({ id: 'z' + n, i, n: 1, k: 0, cls: 'wrong_word', fixed: false, big: false });
      openReader(600, 'lvl'); await wait(500);
      tsAll = { done: new Set([...pg(600), ...on]), bad: new Set([on[0]]), errs: [er(on[0], 1), er(on[0], 2)], pages: 0 };
      const sg = lvSuggest(), before = lvl.join('') + state.join(''); tsFinish(); await wait(100);
      const row = p => $('tsSum').querySelector(`.lvr[data-p="${p}"]`), same = lvl.join('') + state.join('') === before, dash = !!row(600).querySelector('.g5.sug') && !!row(601).querySelector('.g3.sug');
      $('lvAll').click(); await wait(100);
      checks['التسميع يقترح المستوى ولا يعتمده وحده'] = sg.length === 2 && sg[0].g === 5 && sg[1].g === 3 && same && dash && is(600, 5) && is(601, 3);
      tsAll = sAll; tsLog = sLog; saveTsLog(); $('tsSum').innerHTML = ''; $('tsList').innerHTML = ''; tsStatus('');
      // الحفظ والاسترجاع
      save(); const l0 = lvl.join(''), p0 = JSON.stringify(lp); load();
      checks['المستوى والفترة يُحفظان'] = lvl.join('') === l0 && JSON.stringify(lp) === p0 && cleanLvl('9'.repeat(TOTAL)) === null && cleanLp({ s: 5, e: 2 }) === null;
      // من زاد على نصيبه خفّ ما بعده، والمنسي يُوزَّع على ما بقي من الفترة
      {
        const s0 = lvl.slice(), st = state.slice(), h0 = JSON.stringify(hifzLog), l0 = lp;
        lvl.fill(0); state.fill(0); hifzLog = {}; for (let i = pageB[544][0]; i < TOTAL; i++) lvl[i] = 1;   // ٦٠ صفحة
        lp = { ...LP0(), s: T, e: T + 13 }; lvSnap.clear();
        const d1 = lvPlan(); lvPages().slice(0, 20).forEach(p => gradePage(p, 5)); const d2 = lvPlan();
        checks['الزيادة توزَّع على بقية الأيام'] = d1.goal === 9 && d1.tom === 9 && d2.goal === 9 && d2.done === 20 && !d2.now.length && d2.next.length > 0 && d2.tom === 7 && $('planLvl').textContent.includes(safahat(7));
        const g0 = METRICS.hifz.goal(); lvPages().slice(0, 7).forEach(p => gradePage(p, 2)); const g1 = METRICS.hifz.goal(), q = hifzPortion();
        lp.e = T + 1; const g2 = METRICS.hifz.goal(), pages2 = pagesOf(hifzPortion()); lp.e = T - 1; lp.s = T - 5;
        checks['المنسي يُوزَّع على أيام الفترة'] = g0 === hBase() && g1 > g0 && q.length === g1 && q.every(i => lvl[i] === 2) && g2 > g1 && pages2 > 1.99 && pages2 < 2.6 && METRICS.hifz.goal() === hBase();
        // يوم مضى أُتمّ فيه الورد المعتاد يبقى تامًّا وإن كبر نصيب اليوم من المنسي
        lp.e = T + 1; lp.s = T; hifzLog[T - 2] = Array.from({ length: hBase() }, (_, k) => k); refreshAll();
        const dot = [...document.querySelectorAll('.dd')].filter(x => x.title.includes('حفظتَ') && !x.title.startsWith('اليوم'));
        checks['الأيام الماضية تُقاس بالورد المعتاد'] = METRICS.hifz.goal() > hBase() && dot.length === 1 && dot[0].classList.contains('done') && streakOf(METRICS.hifz) === 0;
        lvl.set(s0); state.set(st); hifzLog = JSON.parse(h0); lp = l0; lvSnap.clear(); save(); refreshAll();
      }
      // الخريطة والمستوى شيء واحد: تُلوَّن به، وتُغيّره، وما يُسجَّل محفوظًا فيها أثناء الفترة يدخل في التسميع
      {
        const k = { st: state.slice(), rv: rev.slice(), iv: ivl.slice(), lv: lvl.slice(), hl: JSON.stringify(hifzLog), vl: JSON.stringify(revLog), lp: JSON.stringify(lp) };
        lvl.fill(0); state.fill(0); for (let i = pageB[581][0]; i <= pageB[585][1]; i++) lvl[i] = 1;   // ٥ صفحات
        lp = { ...LP0(), s: T, e: T + 13 }; mapBy = null; showScreen('level'); $('lvMap').click(); await wait(200);
        const tile = s => mapEl.querySelector(`[data-g="${s - 1}"]`), on = screen === 'mapScreen' && $('mapScreen').classList.contains('bylvl') && tile(78).style.background.includes('--hatch') && !$('mapLv').hidden;
        openSheet(77); $('selAll').click(); const hid = getComputedStyle($('revBtn')).display === 'none';
        $('sheet').querySelector('[data-lg="5"]').click();
        const a78 = Array.from({ length: 40 }, (_, j) => A(78, j + 1));
        checks['الخريطة تُلوَّن بالمستوى وتغيّره'] = on && hid && a78.every(i => lvl[i] === 5 && state[i] & 1 && ivl[i] === 3) && pageLvl(582) === 5 && lvPlan().done === 1 && lvPlan().todo.length === 4 &&
          tile(78).classList.contains('full') && tile(78).style.background.includes('--tf') && !(hifzLog[T] || []).some(i => a78.includes(i));
        $('sheet').querySelector('[data-lg="1"]').disabled || 0; $('selAll').click(); $('sheet').querySelector('[data-lg="1"]').click(); const back = lvPlan().done === 0 && lvPlan().todo.length === 5;
        $('selAll').click(); $('sheet').querySelector('[data-lg="2"]').click(); const forgot = a78.every(i => lvl[i] === 2 && !(state[i] & 1)) && nextHifz(1)[0] !== undefined && lvl[nextHifz(1)[0]] === 2;
        $('selAll').click(); $('sheet').querySelector('[data-lg="0"]').click(); const none = a78.every(i => !lvl[i] && !(state[i] & 1));
        closeSheet(); document.querySelector('#mapScreen .mapby [data-m="hifz"]').click(); openSheet(66); $('selAll').click(); document.querySelector('#sheet [data-act="1"]').click();
        const join = lvl[A(67, 1)] === 1 && lvPages().includes(562) && getComputedStyle($('sheet').querySelector('.lvact')).display === 'none'; closeSheet();
        checks['المحفوظ من الخريطة يدخل في فترة التثبيت'] = back && forgot && none && join && byLvl() === false;
        state.set(k.st); rev.set(k.rv); ivl.set(k.iv); lvl.set(k.lv); hifzLog = JSON.parse(k.hl); revLog = JSON.parse(k.vl); lp = JSON.parse(k.lp); mapBy = null; localStorage.removeItem(KEY + '.mapby'); lvSnap.clear(); save(); refreshAll(); showScreen('home');
      }
      // انتهاء الفترة: يعود الحفظ الجديد، وأيام التوقّف لا تقطع المداومة
      hifzLog = { [T - 22]: [0], [T - 23]: [1] }; lp.s = T - 21; lp.e = T - 1;
      const nx = nextHifz(1)[0], kp = keepOf(METRICS.hifz);
      showScreen('level'); await wait(100);
      checks['بعد الفترة يعود الحفظ الجديد والمداومة باقية'] = !lpOn() && nx === A(78, 1) && kp === 2 && !$('lvMore').hidden && $('lvStop').hidden;
      $('lvMore').click(); checks['أسبوع آخر'] = lpOn() && lp.e === T + 6;
      $('lvStop').click(); checks['إنهاء الفترة'] = !lpOn();
      keep.s.forEach((v, i) => { state[i] = v; rev[i] = keep.r[i]; ivl[i] = keep.c[i]; }); lvl.fill(0); lp = LP0(); lvSnap.clear(); hifzLog = JSON.parse(keep.h); revLog = JSON.parse(keep.v); hDir = keep.d; lastPage = keep.lp; lastAyah = keep.la;
      save(); refreshAll(); showScreen('home'); await wait(150);
      checks['بلا فترة تبقى الرئيسية كما كانت'] = $('planLvl').hidden && !$('planHifz').hidden && $('hHifzName').textContent === 'الحفظ الجديد';
    }

    // الاستماع: الشريط يظهر وتُظلَّل الآية، والإغلاق يزيلهما (لا ننتظر الصوت: الاختبار بلا إنترنت)
    openReader(1); await wait(600);
    audStart(start[1] + 1); await wait(200);
    const playing = !$('audBar').hidden && document.querySelectorAll('#reader .w.play, #reader .ay.play').length > 0 && $('audNow').textContent.includes('الفاتحة');
    audStep(1); const stepped = aud.i === start[1] + 2;
    audStop(true);
    checks['الاستماع بصوت القارئ يظلّل الآية'] = playing && stepped && $('audBar').hidden && !document.querySelector('#reader .w.play, #reader .ay.play') && $('audRec').options.length === RECITERS.length;
    showScreen('home'); await wait(300);

    // الحفظ في الملف
    applyAct([start[114]], 1); save(); await wait(900);
    const file = qmDesktop.readData();
    checks['الحفظ يُكتب في data.json'] = !!file && file.keys['quranMap.v1'][start[114]] === '1';

    // الشاشات
    for (const s of ['home', 'wird', 'mapScreen', 'reader']) { showScreen(s); await wait(200); }
    checks['تنقّل الشاشات بلا أخطاء'] = errors.length === 0;
    return { ok: true, checks, errors };
  } catch (e) {
    return { ok: false, checks, errors, error: String(e && e.stack || e) };
  }
})();
