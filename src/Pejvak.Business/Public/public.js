(() => {
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];

  for (const frame of all('iframe.cms-studio')) {
    let observer;
    function fit() {
      const studio = frame.contentDocument?.getElementById('studio');
      if (!studio || !window.ResizeObserver) return;
      observer?.disconnect();
      observer = new ResizeObserver(() => {
        frame.style.height = Math.ceil(studio.getBoundingClientRect().height + studio.offsetTop) + 'px';
      });
      observer.observe(studio);
    }
    frame.addEventListener('load', fit);
    fit();
  }

  for (const part of all('.study-series details')) {
    const player = part.querySelector('video');
    if (!player) continue;
    part.addEventListener('toggle', () => { if (!part.open) player.pause(); });
    player.addEventListener('error', () => {
      const message = document.createElement('p');
      message.setAttribute('role', 'alert');
      message.textContent = 'ویدیو پخش نشد. اتصال را بررسی کن و برای دریافت پیوند تازه صفحه را دوباره باز کن.';
      player.after(message);
    }, { once: true });
    const next = part.nextElementSibling;
    if (next) {
      const button = document.createElement('button');
      button.textContent = 'گام بعدی: ' + next.querySelector('summary').textContent;
      button.onclick = () => {
        part.open = false;
        next.open = true;
        next.querySelector('summary').focus();
        next.scrollIntoView({block:'start'});
      };
      part.append(button);
    }
  }
  if (!$('#home.instrument')) return;
  if (window.pejvakContent) {
    delete window.pejvakContent.title;
    delete window.pejvakContent.labels;
  }
  document.documentElement.classList.add('ready');
  for (const button of all('[data-dialog]')) button.onclick = () => {
    button.focus({preventScroll: true});
    document.getElementById(button.dataset.dialog).showModal();
  };
  for (const dialog of all('dialog')) {
    dialog.querySelector('.exit').onclick = () => dialog.close();
    dialog.addEventListener('click', event => {
      if (event.target.closest('a')) all('dialog[open]').forEach(d => d.close());
    });
  }
  const normalize = s => s.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\s\u200cٔ]/g, '');
  const choices = all('#navigation a,main .pad a,main details[id] summary');
  function search() {
    const q = normalize($('#query').value);
    const results = $('#matches');
    results.replaceChildren();
    for (const choice of choices) {
      if (!normalize(choice.textContent).includes(q)) continue;
      const hit = document.createElement('a');
      hit.textContent = choice.querySelector('h3')?.textContent || choice.textContent;
      hit.href = choice.href || '#' + choice.parentElement.id;
      results.append(hit);
    }
    if (!results.children.length) results.textContent = 'موردی پیدا نشد.';
  }
  $('#query').oninput = search;
  search();
  function reveal(hash) {
    const target = document.getElementById(hash.slice(1));
    if (target?.tagName === 'DETAILS') target.open = true;
  }
  addEventListener('hashchange', () => reveal(location.hash));
  document.addEventListener('click', event => {
    const hash = event.target.closest('a')?.hash;
    if (hash) reveal(hash);
  });
  reveal(location.hash);

  for (const button of all('#ages button')) button.onclick = () => {
    all('#ages button').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    const age = Number(button.dataset.age);
    const group = age < 7 ? 'under-seven' : 'seven-plus';
    all('[data-group]').forEach(a => a.classList.toggle('suggested', a.dataset.group === group));
    $('#age-tip').textContent = 'برای ' + button.textContent + ' سالگی، ' + (age < 6
      ? 'یک بار آرام و یک بار بلند دست بزنید و به نوبت تکرار کنید.' : age < 8
      ? 'نام کودکتان را به هجاها تقسیم کنید و برای هر هجا یک ضربه بزنید.'
      : 'یک ریتم چهار ضربی بسازید و از کودکتان بخواهید پایان آن را تغییر دهد.');
  };
  const catalog = $('#catalog');
  const toggleFamilies = $('#all-families');
  if (toggleFamilies) {
    const families = all('#class-list .family');
    const expanded = () => families.every(item => item.open);
    const update = () => {
      toggleFamilies.textContent = expanded() ? 'بستن همهٔ خانواده‌ها' : 'نمایش همهٔ سازها';
    };
    toggleFamilies.hidden = false;
    toggleFamilies.onclick = () => {
      const open = !expanded();
      for (const item of families) item.open = open;
      update();
    };
    for (const item of families) item.addEventListener('toggle', update);
    update();
  }
  const modes = all('.modes a');
  const free = $('#free-lessons');
  if (modes.length && (catalog || free)) {
    const label = catalog?.firstChild.textContent;
    function select(a) {
      const lessons = a.hash === '#free-lessons';
      modes.forEach(mode => mode.removeAttribute('aria-current'));
      a.setAttribute('aria-current', 'true');
      if (free) {
        free.hidden = !lessons;
        $('#class-list').hidden = lessons;
      }
      if (!lessons && catalog && !a.hash) {
        catalog.href = a.href;
        catalog.firstChild.textContent = label === 'همهٔ سازها و دوره‌ها' ? 'همهٔ دوره‌های ' + a.textContent : label;
      }
    }
    for (const a of modes) a.onclick = event => {
      if (!catalog && !a.hash) return;
      event.preventDefault();
      select(a);
      if (free) history.replaceState(null, '', a.hash || '#' + $('#course-list').parentElement.id);
    };
    const restore = () => select(free && location.hash === '#free-lessons' ? modes.at(-1) : modes[0]);
    restore();
    addEventListener('hashchange', restore);
  }
  if (window.IntersectionObserver) {
    document.documentElement.classList.add('defer-art');
    const art = new IntersectionObserver(rows => {
      for (const row of rows) if (row.isIntersecting) {
        row.target.classList.add('near');
        art.unobserve(row.target);
      }
    }, {rootMargin: '240px'});
    all('.children').forEach(section => art.observe(section));
  }

  const rail = $('#latest');
  const cards = all('#latest > li');
  if (!rail || cards.length < 2) return;
  const previous = $('#previous-story'), next = $('#next-story');
  const marks = cards.map(() => $('.story-position').appendChild(document.createElement('i')));
  const step = () => cards[0].offsetLeft - cards[1].offsetLeft;
  function update() {
    const stride = step();
    if (!stride) return;
    const count = Math.min(cards.length, Math.round((rail.clientWidth - cards[0].offsetWidth) / stride) + 1);
    const start = Math.max(0, Math.min(cards.length - count, Math.round(-rail.scrollLeft / stride)));
    previous.disabled = start === 0;
    next.disabled = start + count >= cards.length;
    marks.forEach((mark, i) => mark.classList.toggle('visible', i >= start && i < start + count));
    const number = n => n.toLocaleString('fa-IR');
    const range = number(start + 1) + (count > 1 ? ' تا ' + number(start + count) : '') + ' از ' + number(cards.length);
    if ($('#story-range').textContent !== range) $('#story-range').textContent = range;
  }
  previous.onclick = () => rail.scrollBy({left: step()});
  next.onclick = () => rail.scrollBy({left: -step()});
  rail.addEventListener('scroll', update);
  addEventListener('resize', update);
  if (window.ResizeObserver) new ResizeObserver(update).observe(rail);
  update();
})();
