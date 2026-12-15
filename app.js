(function () {
  'use strict';

  var DATA = window.QUIZ_DATA || { files: [] };
  var app = document.getElementById('app');

  /* ---------------- storage ---------------- */
  var KEYS = { settings: 'quiz-settings-v1', results: 'quiz-results-v1', layout: 'quiz-layout-v1' };
  function load(key, def) {
    try { var v = JSON.parse(localStorage.getItem(key)); return v == null ? def : v; } catch (e) { return def; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* ignore */ }
  }
  function getSettings() {
    var s = load(KEYS.settings, {});
    return { timer: !!s.timer, seconds: s.seconds > 0 ? s.seconds : 30 };
  }

  /* ---------------- utils ---------------- */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function rich(s) { return esc(s).replace(/\n/g, '<br>'); }
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function plural(n, forms) {
    var a = Math.abs(n) % 100, b = a % 10;
    var f = (a > 10 && a < 20) ? forms[2] : (b > 1 && b < 5) ? forms[1] : (b === 1) ? forms[0] : forms[2];
    return n + ' ' + f;
  }
  var W_Q = ['вопрос', 'вопроса', 'вопросов'];
  var W_T = ['тест', 'теста', 'тестов'];
  var W_A = ['попытка', 'попытки', 'попыток'];
  function scoreColor(p) { return p >= 80 ? 'var(--green)' : p >= 50 ? 'var(--amber)' : 'var(--red)'; }
  function correctIdx(opts) {
    var r = [];
    opts.forEach(function (o, i) { if (o.correct) r.push(i); });
    return r;
  }
  function reduceMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  var PRAISE = ['Верно! 🎉', 'Отлично! ✨', 'Так держать! 💪', 'Правильно! 👏', 'Блестяще! 🌟', 'В точку! 🎯'];
  var OOPS = ['Неверно 😕', 'Не совсем так 🙈', 'Ошибка — запомним! 📌', 'Мимо, но не сдавайтесь 💪', 'Увы, нет 🤔'];

  /* ---------------- state ---------------- */
  var mode = 'home';      // home | quiz | result
  var Q = null;           // current quiz session
  var timerId = null;

  /* ---------------- router ---------------- */
  function findTest(fileId, testId) {
    var file = DATA.files.filter(function (f) { return String(f.id) === fileId; })[0];
    var test = file && file.tests.filter(function (t) { return String(t.id) === testId; })[0];
    return test ? { file: file, test: test } : null;
  }
  function route() {
    stopTimer();
    var h = location.hash.replace(/^#\/?/, '');
    var m = h.match(/^test-([A-Za-z0-9]+)-([A-Za-z0-9]+)$/);
    if (m) {
      var ft = findTest(decodeURIComponent(m[1]), decodeURIComponent(m[2]));
      if (ft) { startQuiz(ft.file, ft.test); return; }
    }
    renderHome();
  }
  window.addEventListener('hashchange', route);

  /* ---------------- home ---------------- */
  function renderHome() {
    mode = 'home'; Q = null;
    var s = getSettings();
    var results = load(KEYS.results, {});
    var totalQ = 0, totalT = 0;
    DATA.files.forEach(function (f) { totalQ += f.total; totalT += f.tests.length; });

    var html = '<div class="container">' +
      '<header class="hero">' +
        '<div class="brand"><span class="brand-badge">П</span><span>Квиз-тренажёр</span></div>' +
        '<h1>Психиатрия — <em>подготовка к сессии</em></h1>' +
        '<div class="chips">' +
          '<span class="chip">📚 <b>' + plural(totalQ, W_Q) + '</b></span>' +
          '<span class="chip">🧩 <b>' + plural(totalT, W_T) + '</b></span>' +
          '<button class="chip chip-btn' + (s.timer ? ' on' : '') + '" id="timerToggle" aria-pressed="' + s.timer + '">' +
            '⏱ Таймер: <b>' + (s.timer ? s.seconds + ' с' : 'выкл') + '</b></button>' +
        '</div>' +
      '</header>';

    DATA.files.forEach(function (f) {
      html += '<section class="file">' +
        '<div class="file-head"><h2>📄 ' + esc(f.title) + '</h2>' +
        '<span class="meta">' + plural(f.total, W_Q) + ' · ' + plural(f.tests.length, W_T) + '</span></div>' +
        '<div class="grid">';
      f.tests.forEach(function (t) {
        var r = results[f.source + '#' + t.id];
        var done = r && r.attempts > 0;
        html += '<a class="card" href="#test-' + encodeURIComponent(f.id) + '-' + encodeURIComponent(t.id) + '">' +
          '<div class="card-top"><span class="card-num">' + pad2(t.id) + '</span>' +
            (done ? '<span class="badge done">✓ ' + plural(r.attempts, W_A) + '</span>'
                  : '<span class="badge">' + t.count + ' вопр.</span>') +
          '</div>' +
          '<div class="card-title">' + esc(t.title) + '</div>' +
          '<div class="card-meta">' + plural(t.count, W_Q) + ' · №' + t.from + '–' + t.to + '</div>' +
          (done ? '<div class="best"><div class="bar"><span style="width:' + r.best + '%;background:' + scoreColor(r.best) + '"></span></div>' +
                  '<div class="best-label">Лучший результат: <b>' + r.best + '%</b> · последний: ' + r.last + '%</div></div>'
                : '') +
          '<div class="card-spacer"></div>' +
          '<span class="btn ' + (done ? 'btn-ghost' : 'btn-primary') + '">' + (done ? 'Пройти ещё раз' : 'Пройти') + '</span>' +
        '</a>';
      });
      html += '</div></section>';
    });
    html += '</div>';
    app.innerHTML = html;
    window.scrollTo(0, 0);

    document.getElementById('timerToggle').addEventListener('click', function () {
      var st = getSettings(); st.timer = !st.timer; save(KEYS.settings, st); renderHome();
    });
  }

  /* ---------------- quiz ---------------- */
  function startQuiz(file, test) {
    var key = file.source + '#' + test.id;
    var layouts = load(KEYS.layout, {});
    var prev = layouts[key] || {};

    // new question order, different from the previous attempt
    var order = shuffle(test.questions);
    for (var k = 0; k < 5 && prev.order && order.length > 1 &&
      order.every(function (q, i) { return q.number === prev.order[i]; }); k++) {
      order = shuffle(test.questions);
    }

    // shuffle options; try to move the correct answer away from its previous position
    var pos = {};
    var items = order.map(function (q) {
      var opts = shuffle(q.options);
      var was = prev.pos ? prev.pos[q.number] : null;
      for (var t = 0; t < 8 && was != null && opts.length > 1 && correctIdx(opts).join(',') === was; t++) {
        opts = shuffle(q.options);
      }
      pos[q.number] = correctIdx(opts).join(',');
      var multi = !!q.multi || correctIdx(opts).length > 1;
      return { q: q, opts: opts, multi: multi };
    });
    layouts[key] = { order: order.map(function (q) { return q.number; }), pos: pos };
    save(KEYS.layout, layouts);

    Q = { file: file, test: test, key: key, items: items, i: 0, correct: 0, streak: 0,
          answers: [], answered: false, selected: [], finished: false };
    mode = 'quiz';
    renderQuestion();
  }

  function renderQuestion() {
    var it = Q.items[Q.i], n = Q.items.length;
    var s = getSettings();
    Q.answered = false; Q.selected = [];

    app.innerHTML =
      '<div class="progress"><span style="width:' + (Q.i / n * 100) + '%"></span></div>' +
      '<div class="container narrow">' +
        '<div class="quiz-top">' +
          '<button class="icon-btn" id="exitBtn" title="Выйти к тестам" aria-label="Выйти">✕</button>' +
          '<div class="counter"><b>' + (Q.i + 1) + '</b> / ' + n + '</div>' +
          '<div class="top-right">' +
            '<span class="streak' + (Q.streak >= 3 ? ' hot' : '') + '" id="streak" title="Серия верных ответов">🔥 ' + Q.streak + '</span>' +
            (s.timer ? '<div class="timer" id="timer"><svg viewBox="0 0 48 48"><circle class="t-bg" cx="24" cy="24" r="20"/>' +
              '<circle class="t-fg" cx="24" cy="24" r="20" stroke-dasharray="125.66" stroke-dashoffset="0"/></svg><span>' + s.seconds + '</span></div>' : '') +
          '</div>' +
        '</div>' +
        '<div class="q-anim">' +
          '<div class="q-label">' + esc(Q.file.title) + ' · ' + esc(Q.test.title) + ' · №' + it.q.number + ' в файле</div>' +
          '<h2 class="q-text">' + rich(it.q.text) + '</h2>' +
          (it.multi ? '<div class="q-hint">Выберите все верные ответы</div>' : '') +
          '<div class="options">' +
            it.opts.map(function (o, k) {
              return '<button class="option" data-k="' + k + '"><span class="key">' + (k + 1) + '</span>' +
                '<span class="opt-text">' + rich(o.text) + '</span><span class="mark"></span></button>';
            }).join('') +
          '</div>' +
          (it.multi ? '<div class="check-row"><button class="btn btn-primary" id="checkBtn" disabled>Проверить</button></div>' : '') +
          '<div id="feedback"></div>' +
        '</div>' +
        '<div class="kbd-hint"><kbd>1</kbd>–<kbd>' + it.opts.length + '</kbd> выбрать ответ · <kbd>Enter</kbd> далее</div>' +
      '</div>';
    window.scrollTo(0, 0);

    document.getElementById('exitBtn').addEventListener('click', exitQuiz);
    Array.prototype.forEach.call(app.querySelectorAll('.option'), function (b) {
      b.addEventListener('click', function () { choose(+b.getAttribute('data-k')); });
    });
    var check = document.getElementById('checkBtn');
    if (check) check.addEventListener('click', function () { submit(false); });

    if (s.timer) startTimer(s.seconds);
  }

  function choose(k) {
    if (Q.answered) return;
    var it = Q.items[Q.i];
    if (k < 0 || k >= it.opts.length) return;
    if (!it.multi) { Q.selected = [k]; submit(false); return; }
    var at = Q.selected.indexOf(k);
    if (at >= 0) Q.selected.splice(at, 1); else Q.selected.push(k);
    var btn = app.querySelector('.option[data-k="' + k + '"]');
    btn.classList.toggle('selected', at < 0);
    document.getElementById('checkBtn').disabled = Q.selected.length === 0;
  }

  function submit(timedOut) {
    if (Q.answered) return;
    Q.answered = true;
    stopTimer();
    var it = Q.items[Q.i];
    var right = correctIdx(it.opts);
    var sel = Q.selected.slice().sort(function (a, b) { return a - b; });
    var ok = sel.length === right.length && sel.every(function (v, i) { return v === right[i]; });

    if (ok) { Q.correct++; Q.streak++; } else { Q.streak = 0; }
    Q.answers.push({ item: it, selected: sel, ok: ok, timedOut: timedOut && sel.length === 0 });

    Array.prototype.forEach.call(app.querySelectorAll('.option'), function (b) {
      var k = +b.getAttribute('data-k');
      var isRight = right.indexOf(k) >= 0, isSel = sel.indexOf(k) >= 0;
      b.disabled = true;
      b.classList.remove('selected');
      var mark = b.querySelector('.mark');
      if (isRight && (isSel || !it.multi)) { b.classList.add('correct'); mark.textContent = '✓'; }
      else if (isRight) { b.classList.add('missed'); mark.textContent = '✓'; }
      else if (isSel) { b.classList.add('wrong'); mark.textContent = '✗'; }
      else b.classList.add('dim');
    });
    var check = document.getElementById('checkBtn');
    if (check) check.parentNode.removeChild(check);

    var st = document.getElementById('streak');
    st.textContent = '🔥 ' + Q.streak;
    st.classList.toggle('hot', Q.streak >= 3);
    if (ok) { st.classList.remove('pop'); void st.offsetWidth; st.classList.add('pop'); }

    var last = Q.i === Q.items.length - 1;
    var title = timedOut ? 'Время вышло ⏰' : ok ? pick(PRAISE) : pick(OOPS);
    var answerText = right.map(function (k) { return '<b>' + rich(it.opts[k].text) + '</b>'; }).join(', ');
    var fb = document.getElementById('feedback');
    fb.innerHTML = '<div class="feedback ' + (ok ? 'ok' : 'bad') + '">' +
      '<div class="fb-title">' + title + '</div>' +
      (ok ? '' : '<div class="fb-answer">' + (right.length > 1 ? 'Правильные ответы: ' : 'Правильный ответ: ') + answerText + '</div>') +
      (it.q.note ? '<div class="fb-note">💡 ' + rich(it.q.note) + '</div>' : '') +
      '<div class="fb-actions"><button class="btn btn-primary" id="nextBtn">' + (last ? 'Результат 🏁' : 'Следующий →') + '</button></div>' +
    '</div>';
    var next = document.getElementById('nextBtn');
    next.addEventListener('click', goNext);
    next.focus({ preventScroll: true });
    fb.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'nearest' });
  }

  function goNext() {
    if (!Q || !Q.answered) return;
    if (Q.i < Q.items.length - 1) { Q.i++; renderQuestion(); }
    else renderResult();
  }

  function exitQuiz() {
    var mid = Q && !Q.finished && (Q.answers.length > 0);
    if (mid) { askExit(); return; }
    goHome();
  }
  function goHome() {
    if (location.hash && location.hash !== '#') location.hash = '';
    else route();
  }
  function askExit() {
    if (document.getElementById('modal')) return;
    var m = document.createElement('div');
    m.id = 'modal'; m.className = 'modal';
    m.innerHTML = '<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="mTitle">' +
      '<h3 id="mTitle">Выйти из теста?</h3><p>Текущий прогресс не сохранится.</p>' +
      '<div class="modal-actions"><button class="btn btn-ghost" id="mStay">Остаться</button>' +
      '<button class="btn btn-primary" id="mLeave">Выйти</button></div></div>';
    document.body.appendChild(m);
    function close() { m.remove(); }
    m.addEventListener('click', function (e) { if (e.target === m) close(); });
    document.getElementById('mStay').addEventListener('click', close);
    document.getElementById('mLeave').addEventListener('click', function () { close(); goHome(); });
    document.getElementById('mStay').focus();
  }

  /* ---------------- timer ---------------- */
  function startTimer(seconds) {
    stopTimer();
    var el = document.getElementById('timer');
    if (!el) return;
    var fg = el.querySelector('.t-fg'), label = el.querySelector('span');
    var C = 125.66, total = seconds * 1000, start = Date.now();
    timerId = setInterval(function () {
      var left = Math.max(0, total - (Date.now() - start));
      var sec = Math.ceil(left / 1000);
      label.textContent = sec;
      fg.setAttribute('stroke-dashoffset', String(C * (1 - left / total)));
      el.classList.toggle('warn', sec <= 10 && sec > 5);
      el.classList.toggle('danger', sec <= 5);
      if (left <= 0) { stopTimer(); submit(true); }
    }, 100);
  }
  function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }

  /* ---------------- result ---------------- */
  function renderResult() {
    mode = 'result';
    Q.finished = true;
    var n = Q.items.length, c = Q.correct, p = Math.round(c / n * 100);

    var results = load(KEYS.results, {});
    var r = results[Q.key] || { best: 0, attempts: 0, last: 0 };
    results[Q.key] = { best: Math.max(r.best || 0, p), attempts: (r.attempts || 0) + 1, last: p };
    save(KEYS.results, results);

    var msg = p === 100 ? 'Блестяще! Все ответы верны 🏆'
      : p >= 85 ? 'Отличный результат! 🔥'
      : p >= 70 ? 'Хорошо! Ещё немного практики 💪'
      : p >= 50 ? 'Неплохо, но стоит повторить 📖'
      : 'Нужно подучить — попробуйте ещё раз 🙂';

    var C = 2 * Math.PI * 80;
    var mistakes = Q.answers.filter(function (a) { return !a.ok; });

    var html = '<div class="container result">' +
      '<div class="result-card">' +
        '<div class="ring-wrap"><svg viewBox="0 0 180 180">' +
          '<circle class="ring-bg" cx="90" cy="90" r="80"/>' +
          '<circle class="ring-fg" id="ringFg" cx="90" cy="90" r="80" stroke="' + scoreColor(p) + '" stroke-dasharray="' + C + '" stroke-dashoffset="' + C + '"/>' +
        '</svg><div class="ring-num"><span><span id="pct">0</span>%</span></div></div>' +
        '<h1 class="result-title">' + msg + '</h1>' +
        '<div class="result-sub">' + esc(Q.file.title) + ' · ' + esc(Q.test.title) + '</div>' +
        '<div class="stats">' +
          '<div class="stat good"><b>' + c + '</b><span>верно</span></div>' +
          '<div class="stat bad"><b>' + (n - c) + '</b><span>ошибок</span></div>' +
          '<div class="stat"><b>' + p + '%</b><span>результат</span></div>' +
          '<div class="stat"><b>' + n + '</b><span>всего</span></div>' +
        '</div>' +
        '<div class="actions">' +
          '<button class="btn btn-primary" id="againBtn">↻ Пройти ещё раз</button>' +
          '<a class="btn btn-ghost" href="#">← Вернуться к тестам</a>' +
        '</div>' +
      '</div>';

    if (mistakes.length) {
      html += '<section class="review"><h2>Разбор ошибок (' + mistakes.length + ')</h2>' +
        mistakes.map(function (a) {
          var it = a.item;
          var yours = a.timedOut || !a.selected.length
            ? '<div class="rev-row bad muted"><span class="lbl">✗</span><span>— время вышло</span></div>'
            : '<div class="rev-row bad"><span class="lbl">✗</span><span>' +
                a.selected.map(function (k) { return rich(it.opts[k].text); }).join(', ') + '</span></div>';
          var right = correctIdx(it.opts).map(function (k) { return rich(it.opts[k].text); }).join(', ');
          return '<div class="rev-item">' +
            '<div class="rev-q"><span class="rev-num">№' + it.q.number + '</span>' + rich(it.q.text) + '</div>' +
            yours +
            '<div class="rev-row good"><span class="lbl">✓</span><span>' + right + '</span></div>' +
            (it.q.note ? '<div class="fb-note">💡 ' + rich(it.q.note) + '</div>' : '') +
          '</div>';
        }).join('') + '</section>';
    } else {
      html += '<div class="all-right">Ни одной ошибки — так держать!</div>';
    }
    html += '</div>';
    app.innerHTML = html;
    window.scrollTo(0, 0);

    var q = Q;
    document.getElementById('againBtn').addEventListener('click', function () { startQuiz(q.file, q.test); });

    // animate ring + count-up
    var ring = document.getElementById('ringFg'), pct = document.getElementById('pct');
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { ring.setAttribute('stroke-dashoffset', String(C * (1 - p / 100))); });
    });
    if (reduceMotion()) { pct.textContent = p; }
    else {
      var t0 = performance.now();
      (function tick(now) {
        var k = Math.min(1, (now - t0) / 1100);
        var e = 1 - Math.pow(1 - k, 3);
        pct.textContent = Math.round(p * e);
        if (k < 1) requestAnimationFrame(tick);
      })(t0);
    }
    if (p >= 80) confetti();
  }

  /* ---------------- confetti ---------------- */
  function confetti() {
    if (reduceMotion()) return;
    var old = document.getElementById('confetti');
    if (old) old.remove();
    var cv = document.createElement('canvas');
    cv.id = 'confetti';
    document.body.appendChild(cv);
    var ctx = cv.getContext('2d');
    var dpr = window.devicePixelRatio || 1;
    function size() { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
    size();
    var colors = ['#c96442', '#4f8a5b', '#b9862a', '#e0a387', '#7fae8a', '#d9b46a'];
    var parts = [];
    for (var i = 0; i < 140; i++) {
      parts.push({
        x: innerWidth / 2 + (Math.random() - .5) * innerWidth * .3,
        y: innerHeight * .35,
        vx: (Math.random() - .5) * 14, vy: -Math.random() * 14 - 4,
        w: 6 + Math.random() * 6, h: 4 + Math.random() * 4,
        r: Math.random() * Math.PI, vr: (Math.random() - .5) * .3,
        c: colors[i % colors.length]
      });
    }
    var start = performance.now();
    (function frame(now) {
      var el = now - start;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      ctx.globalAlpha = el > 4000 ? Math.max(0, 1 - (el - 4000) / 1000) : 1;
      parts.forEach(function (p) {
        p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      });
      if (el < 5000 && document.body.contains(cv)) requestAnimationFrame(frame);
      else cv.remove();
    })(start);
  }

  /* ---------------- keyboard ---------------- */
  document.addEventListener('keydown', function (e) {
    var modal = document.getElementById('modal');
    if (modal) { if (e.key === 'Escape') modal.remove(); return; }
    if (mode !== 'quiz' || !Q || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[1-9]$/.test(e.key)) {
      if (!Q.answered) { e.preventDefault(); choose(+e.key - 1); }
    } else if (e.key === 'Enter') {
      if (Q.answered) { e.preventDefault(); goNext(); }
      else if (Q.items[Q.i].multi && Q.selected.length) { e.preventDefault(); submit(false); }
    } else if (e.key === 'Escape') {
      exitQuiz();
    }
  });

  route();
})();
