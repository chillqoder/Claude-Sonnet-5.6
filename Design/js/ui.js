/* Unknot — ui.js
   Всё, что можно нажать, потянуть или заполнить, и то, как это действует на шнур.
   Контактный адрес меняется здесь (константа EMAIL) и в index.html. */
(function () {
  'use strict';
  const EMAIL = 'hello@unknot.example';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const calm = () => reducedQuery.matches;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const idle = { webgl: false, setKnot() {}, setWeek() {}, setCompletion() {}, setStation() {}, lookAtElement() {}, setBoost() {}, celebrate() {}, poke() {}, on() {} };
  let scene = idle;
  try {
    scene = window.UK.createScene();
  } catch (err) {
    console.error('Unknot: the cord failed to start', err);
    document.documentElement.classList.add('no-webgl');
  }

  /* вызываем fn один раз, когда el впервые виден хотя бы на долю `ratio` */
  function onceVisible(el, ratio, fn) {
    if (!window.IntersectionObserver) return fn();
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); fn(); }
    }, { threshold: ratio });
    io.observe(el);
  }

  /* ---------- заголовки ---------- */
  $$('[data-reveal]').forEach((el) => onceVisible(el, 0.35, () => el.classList.add('in')));

  /* ---------- логотип распутывается по мере прокрутки; меню отмечает текущий раздел ---------- */
  const logo = $('#logo-path');
  const navLinks = $$('.links a');
  const sections = $$('main > section');
  const navFor = { knots: 'knots', front: 'front', back: 'front', launch: 'front', why: 'why', process: 'process' };
  let lastK = -1;

  function drawLogo(k) {
    let d = '';
    const s = 4.6 + 1.6 * k;
    for (let i = 0; i <= 96; i++) {
      const t = (i / 96) * Math.PI * 2;
      const x = ((1 - k) * Math.sin(t) + 2 * Math.sin(2 * t)) * s;
      const y = ((1 - k) * Math.cos(t) - 2 * Math.cos(2 * t)) * s;
      d += (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2);
    }
    logo.setAttribute('d', d + 'Z');
  }

  /* ---------- дрейфующие картинки ---------- */
  const stills = $$('.still');

  let queued = false;
  function onScroll() {
    queued = false;
    const vh = window.innerHeight;
    const max = document.documentElement.scrollHeight - vh;
    const k = clamp(window.scrollY / Math.max(1, max), 0, 1);
    if (Math.abs(k - lastK) > 0.004) { lastK = k; drawLogo(k); }

    let current = '';
    sections.forEach((sec) => { if (sec.getBoundingClientRect().top < vh * 0.5) current = sec.id; });
    navLinks.forEach((a) => {
      const on = a.getAttribute('href') === '#' + navFor[current];
      if (on) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });

    if (!calm()) {
      stills.forEach((img, i) => {
        const r = img.getBoundingClientRect();
        if (r.bottom < -100 || r.top > vh + 100) return;
        const o = clamp((r.top + r.height / 2 - vh / 2) / vh, -1, 1);
        img.style.setProperty('--drift', (o * -26).toFixed(1) + 'px');
        img.style.setProperty('--tilt', (o * (i % 2 ? 3 : -3)).toFixed(2) + 'deg');
      });
    }
    paintStation();
  }
  window.addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } }, { passive: true });
  window.addEventListener('resize', onScroll);

  /* ---------- мобильное меню ---------- */
  const menu = $('#menu');
  const menuBtn = $('.menu-btn');
  function setMenu(open) {
    menu.hidden = !open;
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.textContent = open ? 'Close' : 'Menu';
    document.body.style.overflow = open ? 'hidden' : '';
    $('#main').inert = open;
    if (open) menu.querySelector('a').focus();
  }
  menuBtn.addEventListener('click', () => setMenu(menu.hidden));
  $$('a', menu).forEach((a) => a.addEventListener('click', () => setMenu(false)));
  $$('.nav a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); menuBtn.focus(); } });
  window.matchMedia('(min-width: 901px)').addEventListener('change', (e) => { if (e.matches) setMenu(false); });

  /* ---------- 2 · выбор узла ---------- */
  const choices = $$('.choices button');
  const answers = $$('.answer');
  function pick(btn) {
    const key = btn.dataset.knot;
    choices.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    answers.forEach((a) => a.classList.toggle('is-current', a.dataset.for === key));
    scene.setKnot(btn.dataset.shape);
  }
  choices.forEach((b) => b.addEventListener('click', () => pick(b)));
  $$('[data-add]').forEach((b) => b.addEventListener('click', () => {
    const radio = $('#brief input[data-key="' + b.dataset.add + '"]');
    if (radio) radio.checked = true;
    updateForm();
    $('#contact').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' });
    setTimeout(() => $('#f-name').focus({ preventScroll: true }), calm() ? 0 : 900);
  }));

  /* ---------- 3 · демо бронирования ---------- */
  const daysEl = $('.days');
  const bookingOut = $('.booking-out');
  const reserve = $('[data-reserve]');
  const NIGHT = 96;
  let checkIn = null, checkOut = null;
  for (let d = 7; d <= 20; d++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = d;
    b.dataset.day = d;
    b.setAttribute('aria-label', d + ' June');
    b.setAttribute('aria-pressed', 'false');
    daysEl.appendChild(b);
  }
  function paintDays() {
    $$('button', daysEl).forEach((b) => {
      const d = +b.dataset.day;
      b.setAttribute('aria-pressed', String(d === checkIn || d === checkOut));
      b.classList.toggle('in-range', checkIn !== null && checkOut !== null && d > checkIn && d < checkOut);
    });
  }
  daysEl.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = +b.dataset.day;
    if (checkIn === null || checkOut !== null || d <= checkIn) { checkIn = d; checkOut = null; }
    else checkOut = d;
    paintDays();
    reserve.disabled = checkOut === null;
    if (checkOut === null) bookingOut.textContent = 'In on ' + checkIn + ' June. Now pick a check-out day.';
    else {
      const n = checkOut - checkIn;
      bookingOut.textContent = n + (n === 1 ? ' night, ' : ' nights, ') + checkIn + '–' + checkOut + ' June: €' + n * NIGHT + '. No booking fee.';
      scene.poke();
    }
  });
  reserve.addEventListener('click', () => {
    bookingOut.textContent = 'Demo only: no room was booked. A real build would take payment here.';
    reserve.disabled = true;
  });

  /* ---------- 4 · ночная смена пекарни ---------- */
  const logItems = $$('.log li');
  const runBtn = $('[data-run]');
  let timers = [];
  function runNight() {
    timers.forEach(clearTimeout);
    timers = [];
    logItems.forEach((li) => li.classList.add('is-pending'));
    runBtn.disabled = true;
    runBtn.textContent = 'Running…';
    scene.setBoost(5);
    logItems.forEach((li, i) => timers.push(setTimeout(() => li.classList.remove('is-pending'), 320 + i * 560)));
    timers.push(setTimeout(() => {
      scene.setBoost(1);
      runBtn.disabled = false;
      runBtn.textContent = 'Run it again';
    }, 500 + logItems.length * 560));
  }
  runBtn.addEventListener('click', runNight);
  if (!calm()) onceVisible($('.log'), 0.7, runNight);

  /* ---------- 5 · первые четыре недели ---------- */
  const week = $('#week');
  const captions = $$('.captions li');
  const weekBtns = $$('.weeks button');
  let tween = 0, tour = [];
  function setWeek(v) {
    week.value = v;
    scene.setWeek(v);
    const i = Math.round(v);
    captions.forEach((c, n) => c.classList.toggle('is-current', n === i));
    weekBtns.forEach((b, n) => (n === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
    week.setAttribute('aria-valuetext', 'Week ' + i + ': ' + captions[i].textContent);
  }
  function glide(to, ms) {
    cancelAnimationFrame(tween);
    if (calm()) return setWeek(to);
    const from = +week.value, t0 = performance.now();
    const stepFn = (now) => {
      const u = clamp((now - t0) / ms, 0, 1);
      setWeek(from + (to - from) * (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2));
      if (u < 1) tween = requestAnimationFrame(stepFn);
    };
    tween = requestAnimationFrame(stepFn);
  }
  function stopTour() { tour.forEach(clearTimeout); tour = []; cancelAnimationFrame(tween); }
  week.addEventListener('input', () => { stopTour(); setWeek(+week.value); });
  week.addEventListener('pointerdown', stopTour);
  weekBtns.forEach((b) => b.addEventListener('click', () => { stopTour(); glide(+b.dataset.week, 700); }));
  setWeek(0);
  if (!calm()) {
    onceVisible($('#launch .stage'), 0.75, () => {
      for (let i = 1; i <= 4; i++) tour.push(setTimeout(() => glide(i, 900), 500 + (i - 1) * 1700));
    });
  }

  /* ---------- 6 · глаз смотрит туда, куда вы указываете ---------- */
  $$('.promises li, .split li').forEach((li) => {
    const look = () => scene.lookAtElement(li);
    const away = () => scene.lookAtElement(null);
    li.addEventListener('pointerenter', look);
    li.addEventListener('pointerleave', away);
    li.addEventListener('focus', look);
    li.addEventListener('blur', away);
  });

  /* ---------- 7 · по этапам процесса ---------- */
  const steps = $$('.steps li');
  const processSection = $('#process');
  let held = null;
  function markStep(i) { steps.forEach((s, n) => s.classList.toggle('is-current', n === i)); }
  function paintStation() {
    if (held !== null) return;
    const r = processSection.getBoundingClientRect();
    markStep(Math.round(clamp((window.innerHeight * 0.55 - r.top) / (r.height * 0.5), 0, 1) * 3));
  }
  steps.forEach((li, i) => {
    const hold = () => { held = i; scene.setStation(i); markStep(i); };
    const free = () => { held = null; scene.setStation(null); paintStation(); };
    li.addEventListener('pointerenter', hold);
    li.addEventListener('pointerleave', free);
    li.addEventListener('focus', hold);
    li.addEventListener('blur', free);
  });

  /* ---------- 8 · завязываем (контакты) ---------- */
  const form = $('#brief');
  const loopState = $('.loop-state');
  const sent = $('.sent');
  const sentTitle = $('.sent-title');
  const sentText = $('.sent-text');
  const value = (name) => (form.elements[name].value || '').trim();
  const checks = {
    name: () => (value('name').length >= 2 ? '' : 'Tell us what to call you.'),
    email: () => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value('email')) ? '' : 'We need a working email to reply to.'),
    knot: () => (value('knot') ? '' : 'Pick the closest one. “Not sure yet” counts.'),
    story: () => (value('story').length >= 10 ? '' : 'A sentence or two is plenty.'),
  };
  const inputsFor = (name) => (name === 'knot' ? $$('input[name="knot"]', form) : [form.elements[name]]);

  function showError(name, msg) {
    $('#e-' + name).textContent = msg;
    inputsFor(name).forEach((el) => (msg ? el.setAttribute('aria-invalid', 'true') : el.removeAttribute('aria-invalid')));
  }

  let lastDone = -1;
  function updateForm() {
    const names = Object.keys(checks);
    const done = names.filter((n) => !checks[n]()).length;
    names.forEach((n) => { if ($('#e-' + n).textContent && !checks[n]()) showError(n, ''); });
    if (done === lastDone) return;
    lastDone = done;
    scene.setCompletion(done / names.length);
    loopState.textContent = done === names.length ? 'Loop closed. Send it over.' : 'Loop ' + Math.round((done / names.length) * 100) + '% closed';
  }
  form.addEventListener('input', updateForm);
  form.addEventListener('change', updateForm);

  function compose() {
    const knot = value('knot') || 'Not sure yet';
    const subject = 'Knot: ' + knot + (value('name') ? ' (' + value('name') + ')' : '');
    const body = [
      'Hi Unknot,',
      '',
      'Name: ' + value('name'),
      'Email: ' + value('email'),
      'Knot: ' + knot,
      'Budget: ' + (value('budget') || 'not said'),
      '',
      'What’s tangled:',
      value('story'),
    ].join('\r\n');
    return { subject, body };
  }

  function showSent(title, text) {
    sent.hidden = false;
    sentTitle.textContent = title;
    sentText.value = text;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    let first = null;
    Object.keys(checks).forEach((n) => {
      const msg = checks[n]();
      showError(n, msg);
      if (msg && !first) first = inputsFor(n)[0];
    });
    if (first) { sent.hidden = true; first.focus(); return; }
    const { subject, body } = compose();
    showSent('Your mail app should be opening. Nothing happened? Copy this and send it to ' + EMAIL + '.', 'To: ' + EMAIL + '\nSubject: ' + subject + '\n\n' + body.replace(/\r/g, ''));
    scene.celebrate();
    window.location.href = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  });

  $('[data-copy]').addEventListener('click', async () => {
    if (value('story').length < 1) {
      showError('story', 'Write a line about the knot first, then copy.');
      form.elements.story.focus();
      return;
    }
    const { subject, body } = compose();
    const text = 'To: ' + EMAIL + '\nSubject: ' + subject + '\n\n' + body.replace(/\r/g, '');
    showSent('', text);
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (err) {
      sentText.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    }
    sentTitle.textContent = ok ? 'Copied. Paste it into any mail or chat.' : 'Couldn’t copy automatically. Select the text below and copy it.';
  });

  updateForm();
  onScroll();
})();
