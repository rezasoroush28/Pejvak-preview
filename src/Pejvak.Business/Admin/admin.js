(() => {
  'use strict';

  const $ = selector => document.querySelector(selector);
  const editor = $('#editor');
  const library = $('#library');
  const confirmBox = $('#confirm');
  const fa = n => Number(n).toLocaleString('fa-IR');
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const pageKinds = { page: 'صفحه', instrument: 'ساز', article: 'مقاله', children: 'کودک', event: 'رویداد', course: 'دوره' };
  const blockKinds = { text: 'متن', collection: 'مجموعه صفحه‌ها', media: 'رسانه', tool: 'ساز تعاملی' };
  const sectionKinds = { courses: 'دوره‌ها', start: 'شروع یادگیری', children: 'کودکان', teachers: 'مدرسان',
    journal: 'مجله', events: 'رویدادها', about: 'درباره ما', ...blockKinds };
  const tools = { piano: 'پیانو', guitar: 'گیتار' };
  const heroes = { musical: 'موسیقایی', image: 'تصویری', plain: 'ساده', ...tools };
  const fonts = { 'Pejvak Siah': 'پژواک سیاه', Vazirmatn: 'وزیرمتن', Shabnam: 'شبنم' };
  const mediaTypes = { image: 'تصویر', audio: 'صدا', video: 'ویدیو' };
  const views = { home: 'صفحهٔ اصلی', pages: 'صفحه‌ها', media: 'رسانه‌ها', brand: 'هویت و نمای آغازین', links: 'منو و دکمه‌ها', history: 'تاریخچه' };
  const icons = {
    home: 'M3 10 12 3l9 7v10H3z M9 20v-7h6v7', pages: 'M8 3h9l4 4v12H8z M16 3v5h5 M3 7v15h13',
    media: 'M3 4h18v16H3z M3 17l5-5 4 4 4-5 5 6 M8 8h.1', brand: 'M12 21a9 9 0 1 1 9-9c0 6-8 0-7 6q1 3-2 3 M7 10h.1 M11 7h.1 M16 9h.1',
    links: 'M9 15l6-6 M7 11l-2 2a4.3 4.3 0 0 0 6 6l2-2 M17 13l2-2a4.3 4.3 0 0 0-6-6l-2 2',
    history: 'M3 5v5h5 M3 10a9 9 0 1 1 2 8 M12 7v6l3 2', logout: 'M11 4H4v16h7 M9 12h12l-4-4 M21 12l-4 4',
    preview: 'M10 5H4v15h15v-6 M13 4h7v7 M20 4l-9 9', save: 'M4 3h13l4 4v14H4z M8 3v6h8V3 M8 21v-7h9v7',
    publish: 'M12 16V3l-5 5 M12 3l5 5 M4 15v6h16v-6', edit: 'M4 20l1-5L17 3l4 4L9 19z M14 6l4 4',
    up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', back: 'M4 12h16l-6-6 M20 12l-6 6', plus: 'M4 12h16 M12 4v16',
    eye: 'M2 12Q12-3 22 12 12 27 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    hidden: 'M3 3l18 18 M7 7l-5 5q6 9 14 6 M10 5q7-1 12 7l-3 4', close: 'M6 6l12 12 M6 18 18 6',
    remove: 'M4 6h16 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7', search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
    note: 'M9 17V6l11-3v12 M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M20 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0'
  };
  const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
  const get = path => path.split('.').reduce((obj, key) => obj[key], site);
  function set(path, value) {
    const keys = path.split('.');
    const key = keys.pop();
    get(keys.join('.'))[key] = value;
  }
  const newId = prefix => `${prefix}-${Date.now().toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;
  let state, site, baseline, busy = false, dirty = false, conflict = false;
  let view = 'home', pageIndex = 0, expanded = null, toastTimer;
  let picker = '', editingMedia = null;
  const filters = { pages: { query: '', kind: '', visible: '' }, media: { query: '', kind: '', tag: '' } };

  function button(action, label, symbol = '', css = '', path = '', index = '', attrs = '') {
    const small = css.includes('square');
    return `<button type="button" class="${css}" data-action="${action}" data-path="${path}" data-index="${index}"
      ${small ? `aria-label="${escape(label)}" title="${escape(label)}"` : ''} ${attrs}>${symbol ? icon(symbol) : ''}${small ? '' : escape(label)}</button>`;
  }
  function options(entries, current) {
    return Object.entries(entries).map(([key, label]) =>
      `<option value="${escape(key)}" ${key === current ? 'selected' : ''}>${escape(label)}</option>`).join('');
  }
  function field(path, label, type = 'text', attrs = '', hint = '') {
    const value = escape(get(path));
    const limit = { title: 250, text: 50000, summary: 3000, slug: 160 }[path.split('.').pop()];
    if (limit) attrs += ` maxlength="${limit}"`;
    const input = type === 'textarea' ? `<textarea data-field="${path}" ${attrs}>${value}</textarea>`
      : `<input type="${type}" data-field="${path}" value="${value}" ${attrs}>`;
    return `<label>${label}${input}${hint ? `<small>${hint}</small>` : ''}</label>`;
  }
  function select(path, label, choices) {
    return `<label>${label}<select data-field="${path}">${options(choices, get(path))}</select></label>`;
  }
  function color(path, label) {
    const value = get(path);
    return `<label>${label}<span class="color"><input type="color" aria-label="انتخاب ${label}" data-swatch="${path}" value="${escape(value || '#ffffff')}">
      <input dir="ltr" data-field="${path}" value="${escape(value)}" maxlength="7" placeholder="پیش‌فرض"></span></label>`;
  }
  const empty = label => `<div class="empty">${label}</div>`;
  const heading = (title, hint, action = '') => `<div class="between heading"><div><h1 tabindex="-1">${escape(title)}</h1><p>${hint}</p></div>${action}</div>`;
  const panel = (title, content) => `<section class="card pad stack"><h2>${title}</h2>${content}</section>`;
  const safeAsset = url => /^\/(?![\/\\])[^\s\\]+$/.test(url) ? escape(url) : '';
  const mediaKind = item => item.type.toLowerCase().split('/')[0];
  function thumb(url, controls = false) {
    const item = state.media.find(m => m.url === url);
    const kind = item ? mediaKind(item) : 'image';
    const src = safeAsset(url);
    if (!src) return icon('media');
    if (kind === 'image') return `<img src="${src}" loading="lazy" alt="${escape(item?.alt)}">`;
    if (controls && ['audio', 'video'].includes(kind)) return `<${kind} controls preload="none" src="${src}"></${kind}>`;
    return icon('note');
  }
  function asset(path, label) {
    const url = get(path);
    const item = state.media.find(m => m.url === url);
    return `<div class="asset actions"><div class="thumb">${thumb(url)}</div><div class="grow"><strong>${label}</strong>
      <small dir="auto">${escape(item?.name || url.split('/').pop() || 'انتخاب نشده')}</small></div>
      ${button('pick', url ? 'تغییر' : 'انتخاب', 'media', '', path)}${url ? button('clear', 'برداشتن رسانه', 'close', 'square ghost', path) : ''}</div>`;
  }
  function heroSample() {
    const b = site.brand;
    const paint = (value, fallback) => /^#[\da-f]{6}$/i.test(value) ? value : fallback;
    const font = Object.keys(fonts).includes(b.font) ? b.font : 'Vazirmatn';
    const image = b.hero === 'image' && safeAsset(b.image);
    return `<svg class="sample" viewBox="0 0 500 200" role="img" aria-label="نمونهٔ رنگ و نوشته‌های نمای آغازین">
      <rect width="500" height="200" fill="${paint(b.background, '#0C1B1B')}"/>
      ${image ? `<image href="${image}" width="500" height="200" preserveAspectRatio="xMidYMid slice"/><rect width="500" height="200" fill="#000" opacity=".38"/>` : ''}
      ${safeAsset(b.logo) ? `<image href="${safeAsset(b.logo)}" x="453" y="14" width="26" height="32"/>` : ''}
      <g fill="${paint(b.color, '#FAF1DB')}" text-anchor="middle" font-family="${font}" font-weight="900">
        <text x="250" y="98" font-size="${Math.min(56, 690 / (b.title.length || 1))}">${escape(b.title)}</text>
        <text x="250" y="142" font-size="${Math.min(30, 680 / (b.slogan.length || 1))}" fill="${paint(b.accent, '#9DE4D1')}">${escape(b.slogan)}</text>
      </g></svg>`;
  }
  function brandView() {
    return heading(views.brand, 'نشان، رنگ‌ها و نخستین نمای سایت را تنظیم کنید.') +
      `<div class="brand-grid"><div class="stack">${panel('هویت آموزشگاه',
        `<div class="grid">${field('brand.name', 'نام')}${field('brand.subtitle', 'زیرعنوان')}</div>${asset('brand.logo', 'نشان آموزشگاه')}`)}
      ${panel('نمای آغازین', `<div class="grid">${field('brand.title', 'عنوان اصلی')}${field('brand.slogan', 'شعار')}
        ${select('brand.hero', 'نوع نمایش', heroes)}${field('brand.height', 'درصد ارتفاع صفحه', 'number', 'min="30" max="100"', 'از ۳۰ تا ۱۰۰')}</div>
        ${asset('brand.image', 'تصویر پس‌زمینه')}`)}
      ${panel('قلم و رنگ', `${select('brand.font', 'قلم عنوان', fonts)}<div class="grid colors">${color('brand.background', 'پس‌زمینه')}${color('brand.color', 'متن')}${color('brand.accent', 'تأکید')}</div>`)}</div>
      <div class="card sample-box"><div id="sample">${heroSample()}</div><p>نمونهٔ رنگ و نوشته‌ها</p></div></div>`;
  }
  function order(path, index, indices) {
    const pos = indices.indexOf(index);
    return ['up', 'down'].map((dir, i) => {
      const next = indices[pos + (i ? 1 : -1)];
      return button('move', i ? 'پایین‌تر' : 'بالاتر', dir, 'square ghost', path, index,
        next === undefined ? 'disabled' : `data-to="${next}"`);
    }).join('');
  }
  function controls(path, i, indices = [...get(path).keys()]) {
    const visible = get(path)[i].visible;
    return `<div class="actions compact">${order(path, i, indices)}
      ${button('visibility', visible ? 'پنهان کردن' : 'نمایش دادن', visible ? 'eye' : 'hidden', 'square ghost', path, i)}
      ${button('remove', 'حذف', 'remove', 'square ghost danger', path, i)}</div>`;
  }
  const destinations = { '/': 'صفحهٔ اصلی', '/magazine/': 'آرشیو مجله', '#home': 'بالای صفحه', '#contact': 'تماس', '#guide': 'راهنما', '#adults': 'بزرگسالان', '#orff': 'ارف' };
  function linkList(path) {
    const targets = { ...destinations };
    for (const s of site.sections) targets['#' + s.id] = `بخش: ${s.title || sectionKinds[s.kind]} (#${s.id})`;
    for (const p of site.pages) targets['page:' + p.id] = `صفحه: ${p.title || p.slug}${p.visible ? '' : ' (پنهان)'}`;
    return `<div class="stack links">${get(path).map((link, i) => {
      const key = `${path}.${i}`;
      const custom = !Object.hasOwn(targets, link.target);
      return `<div class="subcard stack"><div class="between"><strong>${fa(i + 1)} · ${link.visible ? 'نمایان' : 'پنهان'}</strong>${controls(path, i)}</div>
        <div class="grid link-grid">${field(key + '.label', 'متن پیوند', 'text', 'maxlength="150"')}
        <label>مقصد<select data-target="${key}.target">${options({ ...targets, custom: 'وب‌سایت یا تلفن' }, custom ? 'custom' : link.target)}</select></label>
        ${select(key + '.style', 'ظاهر', { plain: 'متنی', outline: 'دورخط', primary: 'توپر' })}</div>
        ${custom ? field(key + '.target', 'نشانی یا تلفن', 'text', 'dir="ltr" placeholder="https://… / tel:+98…"') : ''}</div>`;
    }).join('')}${button('link', 'افزودن پیوند', 'plus', 'add', path)}</div>`;
  }
  function linksView() {
    return heading(views.links, 'ترتیب، مقصد و ظاهر هر پیوند را مشخص کنید.') +
      panel('منوی سایت', linkList('menu')) + panel('دکمه‌های دعوت به اقدام', linkList('buttons'));
  }
  function references(path, journal) {
    const items = get(path);
    const choices = { '': 'انتخاب صفحه…' };
    for (const p of site.pages) if (!items.includes(p.id)) choices[p.id] = `${pageKinds[p.kind]} · ${p.title || p.slug}${p.visible ? '' : ' (پنهان)'}`;
    const latest = site.pages.filter(p => p.kind === 'article' && p.visible).slice(0, 5);
    return `<div class="stack refs"><div class="between"><h3>صفحه‌های برگزیده</h3>
      ${journal && items.length ? button('latest', 'بازگشت به تازه‌ترین‌ها', 'history', '', path) : ''}</div>
      ${journal ? `<p class="hint">با فهرست خالی، پنج مقالهٔ نمایان اول به ترتیب صفحه‌ها نمایش داده می‌شوند.
        ${!items.length ? latest.map(p => `<span class="pill">${escape(p.title)}</span>`).join(' ') : ''}</p>` : ''}
      ${items.map((id, i) => {
        const p = site.pages.find(page => page.id === id);
        return `<div class="actions compact subcard"><span class="grow">${fa(i + 1)} · ${escape(p ? p.title || p.slug : id)}${p?.visible ? '' : ' (پنهان یا ناموجود)'}</span>
          ${order(path, i, [...items.keys()])}${button('unlink', 'برداشتن از فهرست', 'close', 'square ghost', path, i)}</div>`;
      }).join('')}<select data-reference="${path}" aria-label="افزودن صفحه به مجموعه">${options(choices, '')}</select></div>`;
  }
  function blockFields(path, section) {
    const block = get(path);
    if (block.kind === 'original') {
      return `<p class="hint">محتوای اولیه فقط به همین صفحه تعلق دارد. می‌توانید آن را جابه‌جا، پنهان یا با یک قطعهٔ تازه جایگزین کنید.</p>
        ${block.text ? field(path + '.text', 'متن اولیه', 'textarea', 'rows="12"', `برای حفظ قالب‌بندی، تعداد سطرها (${fa(block.text.split('\n').length)}) را تغییر ندهید.`) : ''}
        <div class="actions"><select aria-label="نوع جایگزین">${options(blockKinds, 'text')}</select>${button('replace', 'جایگزینی محتوا', 'edit', '', path)}</div>`;
    }
    return `<div class="grid">${field(path + '.title', 'عنوان')}${select(path + '.kind', 'نوع محتوا', section ? sectionKinds : blockKinds)}</div>
      ${field(path + '.text', 'متن', 'textarea', 'rows="4"')}
      ${asset(path + '.media', 'تصویر، صدا یا ویدیو')}
      ${select(path + '.tool', 'ساز تعاملی', { '': 'بدون ساز', ...tools })}
      ${references(path + '.items', block.kind === 'journal')}
      <div class="grid">${color(path + '.background', 'پس‌زمینه')}${color(path + '.color', 'متن')}</div>
      <h3>پیوندها و دکمه‌ها</h3>${linkList(path + '.links')}
      ${button('expand', 'بستن ویرایشگر', 'up', 'add', path)}`;
  }
  function blockList(path) {
    const section = path === 'sections';
    const kinds = section ? sectionKinds : blockKinds;
    const blocks = get(path);
    const noun = section ? 'بخش' : 'قطعه';
    return `<section class="stack"><div class="between"><h2>${section ? 'بخش‌های صفحه' : 'محتوای صفحه'} <span class="count">${fa(blocks.length)}</span></h2>
      <div class="actions"><select aria-label="نوع ${noun} تازه">${options(kinds, 'text')}</select>${button('block', `افزودن ${noun}`, 'plus', 'tint', path)}</div></div>
      <div class="list">${blocks.map((block, i) => {
        const key = `${path}.${i}`;
        const open = expanded === block;
        const type = kinds[block.kind] || 'محتوای اولیه';
        const info = block.kind === 'journal' && !block.items.length ? 'تازه‌ترین مقاله‌ها' : block.items.length ? `${fa(block.items.length)} صفحه` : '';
        return `<article id="row-${i}" class="card ${open ? 'open' : ''}"><div class="row">
          <button type="button" class="row-title" data-action="expand" data-path="${key}" aria-expanded="${open}">
            <span class="number">${fa(i + 1)}</span><span class="grow"><strong>${escape(block.title || type)}</strong>
            <small>${escape([type, info, section ? '#' + block.id : ''].filter(Boolean).join(' · '))}</small></span>${icon(open ? 'up' : 'edit')}</button>
          ${visibility(block)}${controls(path, i)}</div>${open ? `<div class="fields stack">${blockFields(key, section)}</div>` : ''}</article>`;
      }).join('') || empty(`هنوز ${noun}ی اضافه نشده است.`)}</div></section>`;
  }
  function visibility(item) {
    return `<span class="pill ${item.visible ? 'shown' : ''}">${item.visible ? 'نمایان' : 'پنهان'}</span>`;
  }
  function homeView() {
    const b = site.brand;
    return heading(views.home, 'برای ویرایش هر بخش روی نام آن بزنید. با فلش‌ها ترتیب نمایش را تغییر دهید.') +
      `<section class="card hero"><div>${heroSample()}</div><div class="stack"><div><h2>نمای آغازین</h2>
      <p>${heroes[b.hero]} · ${fa(b.height)}٪ ارتفاع صفحه</p></div>${button('nav', 'ویرایش نمای آغازین', 'edit', '', 'brand')}</div></section>` + blockList('sections');
  }

  function filterBar(scope) {
    const pages = scope === 'pages';
    const f = filters[scope];
    const tags = [...new Set(state.media.flatMap(item => splitTags(item.tags)))].sort((a, b) => a.localeCompare(b, 'fa'));
    return `<div class="filters" data-scope="${scope}"><label class="search">${icon('search')}
      <input type="search" data-filter="query" placeholder="${pages ? 'جست‌وجوی عنوان یا نشانی' : 'جست‌وجوی نام، توضیح یا برچسب'}" aria-label="جست‌وجو" value="${escape(f.query)}"></label>
      <select data-filter="kind" aria-label="نوع" ${picker && !picker.endsWith('.media') ? 'disabled' : ''}>${options({ '': 'همهٔ نوع‌ها', ...(pages ? pageKinds : mediaTypes) }, f.kind)}</select>
      ${pages ? `<select data-filter="visible" aria-label="وضعیت نمایش">${options({ '': 'همهٔ وضعیت‌ها', true: 'نمایان', false: 'پنهان' }, f.visible)}</select>`
        : `<select data-filter="tag" aria-label="برچسب">${options({ '': 'همهٔ برچسب‌ها', ...Object.fromEntries(tags.map(tag => [tag, tag])) }, f.tag)}</select>`}</div>`;
  }
  function matches(values, query) {
    const normalize = text => text.toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ');
    return normalize(values.join(' ')).includes(normalize(query.trim()));
  }
  function pageRows() {
    const f = filters.pages;
    const indices = site.pages.flatMap((p, i) => (!f.kind || f.kind === p.kind) && (!f.visible || f.visible === String(p.visible)) &&
      matches([p.title, p.summary, p.slug], f.query) ? [i] : []);
    return indices.map(i => {
      const p = site.pages[i];
      return `<article class="card row" id="row-${i}"><button type="button" class="row-title" data-action="page" data-index="${i}">
        <span class="thumb">${thumb(p.cover)}</span><span class="grow"><strong>${escape(p.title || 'بدون عنوان')}</strong>
        <small>${pageKinds[p.kind]} · <bdi dir="ltr">/${escape(p.slug)}/</bdi></small></span>${icon('edit')}</button>
        ${visibility(p)}${controls('pages', i, indices)}</article>`;
    }).join('') || empty('صفحه‌ای پیدا نشد.');
  }
  function pagesView() {
    return heading(views.pages, 'ترتیب مقاله‌های نمایان، تازه‌ترین‌های مجله را تعیین می‌کند.', button('new', 'صفحهٔ تازه', 'plus', 'primary')) +
      filterBar('pages') + `<div class="list" id="pages-results">${pageRows()}</div>`;
  }
  function pageView() {
    const path = `pages.${pageIndex}`;
    const p = get(path);
    return `<div class="between">${button('nav', 'همهٔ صفحه‌ها', 'back', 'ghost', 'pages')}
      ${button('remove', 'حذف صفحه', 'remove', 'danger ghost', 'pages', pageIndex)}</div>` +
      heading(p.title || 'صفحهٔ تازه', `شناسهٔ ثابت: <bdi>${escape(p.id)}</bdi>`,
        button('visibility', p.visible ? 'نمایان' : 'پنهان', p.visible ? 'eye' : 'hidden', p.visible ? 'tint' : '', 'pages', pageIndex)) +
      panel('مشخصات صفحه', `<div class="grid">${field(path + '.title', 'عنوان صفحه')}${select(path + '.kind', 'نوع صفحه', pageKinds)}
        ${field(path + '.slug', 'مسیر صفحه', 'text', 'dir="ltr" spellcheck="false" placeholder="instruments/piano"', 'حروف کوچک انگلیسی، عدد و خط تیره؛ بدون / در ابتدا و انتها')}
        ${field(path + '.minutes', 'زمان مطالعه (دقیقه)', 'number', 'min="1"')}</div>
        ${field(path + '.summary', 'خلاصه', 'textarea', 'rows="3"')}${asset(path + '.cover', 'تصویر جلد')}
        ${field(path + '.alt', 'متن جایگزین تصویر جلد')}`) + blockList(path + '.blocks');
  }
  const splitTags = tags => tags.split(/[,،]/).map(tag => tag.trim()).filter(Boolean);
  function mediaRows() {
    const f = filters.media;
    return state.media.map((m, i) => {
      const kind = mediaKind(m);
      if ((f.kind && f.kind !== kind) || (f.tag && !splitTags(m.tags).includes(f.tag)) || !matches([m.name, m.tags, m.alt], f.query)) return '';
      return `<article class="card tile"><div class="art">${thumb(m.url, true)}</div>
        <div class="stack"><div><small>${mediaTypes[kind] || escape(kind)}</small><strong dir="auto">${escape(m.name)}</strong>
        <small>${escape(splitTags(m.tags).join('، '))}</small></div><div class="actions">
          ${picker ? button('choose', 'انتخاب', '', 'primary grow', '', i) : ''}${state.canPublish && !m.url.startsWith('/assets/') ? button('meta', 'ویرایش اطلاعات', 'edit', picker ? 'square' : 'grow', '', i) : ''}</div></div></article>`;
    }).join('') || empty('رسانه‌ای پیدا نشد.');
  }
  function mediaView() {
    const upload = state.canPublish ? button('upload', 'بارگذاری', 'publish', 'primary') : '';
    const title = picker ? `<div class="between"><h2 id="library-title">${filters.media.kind === 'image' ? 'انتخاب تصویر' : 'انتخاب رسانه'}</h2>
      <div class="actions">${upload}${button('close', 'بستن', 'close', 'square ghost')}</div></div>`
      : heading(views.media, 'فایل‌های عمومی سایت را پیدا و دسته‌بندی کنید.', upload);
    return title + filterBar('media') + `<div id="media-results" class="tiles">${mediaRows()}</div>`;
  }
  function mediaForm(item) {
    editingMedia = item;
    const imageOnly = picker && !picker.endsWith('.media');
    library.innerHTML = `<form id="media-form" class="stack"><div class="between"><h2 id="library-title">${item ? 'ویرایش اطلاعات رسانه' : 'بارگذاری رسانه'}</h2>
      ${button('close', 'بستن', 'close', 'square ghost')}</div>
      ${item ? `<div class="art">${thumb(item.url, true)}</div>` : `<label>فایل<input type="file" name="file" accept=".png,.jpg,.jpeg,.webp${imageOnly ? '' : ',.mp3,.wav,.mp4,.m4a'}" required>
        <small>تا ۳۲ مگابایت · <bdi>PNG, JPEG, WebP${imageOnly ? '' : ', MP3, WAV, MP4, M4A'}</bdi></small></label>`}
      <label>نام رسانه<input required maxlength="160" name="name" value="${escape(item?.name)}"></label>
      <label>متن جایگزین<input maxlength="512" name="alt" value="${escape(item?.alt)}"></label>
      <label>برچسب‌ها<input maxlength="512" name="tags" value="${escape(item?.tags)}" placeholder="پیانو، آموزش، کودکان"></label>
      <label class="approval"><input type="checkbox" name="approved" value="true" required>
        <span>اجازهٔ انتشار این فایل را دارم. می‌دانم که رسانه و اطلاعات آن بلافاصله عمومی می‌شود، حتی اگر پیش‌نویس منتشر نشود.</span></label>
      <div role="alert" id="media-error"></div><div class="actions"><button class="primary" type="submit">${item ? 'ذخیرهٔ اطلاعات' : 'بارگذاری عمومی'}</button>
      ${button('close', 'انصراف')}</div></form>`;
    if (!library.open) library.showModal();
    library.scrollTop = 0;
  }
  function historyView() {
    const labels = { save: 'ذخیره', publish: 'انتشار', restore: 'بازیابی', seed: 'نسخهٔ اولیه' };
    return heading(views.history, 'بازیابی، پیش‌نویس را تغییر می‌دهد و روی سایت منتشرشده اثری ندارد.') +
      `<div class="list">${state.history.map(h => {
        const date = new Date(h.at);
        return `<div class="card row"><div class="grow"><strong>نسخهٔ ${fa(h.version)} · ${escape(labels[h.action] || h.action)}</strong>
          <small>${escape(h.actor)} · ${escape(isNaN(date) ? h.at : date.toLocaleString('fa-IR'))}</small></div>
          ${h.version === state.version ? '<span class="pill">پیش‌نویس فعلی</span>' : ''}
          ${h.version === state.publishedVersion ? '<span class="pill shown">منتشرشده</span>' : ''}
          ${button('restore', 'بازیابی', 'history', '', '', h.version)}</div>`;
      }).join('') || empty('هنوز نسخه‌ای ثبت نشده است.')}</div>`;
  }
  function toolbar() {
    const label = busy ? 'در حال ارسال…' : conflict ? 'تداخل نسخه‌ها' : dirty ? 'ذخیره نشده' : 'ذخیره شده';
    $('#toolbar').innerHTML = `<div class="status ${dirty || conflict ? 'pending' : ''}" role="status">${label}<small>پیش‌نویس ${fa(state.version)}</small></div>
      <div class="actions">${button('preview', 'پیش‌نمایش', 'preview', 'ghost')}
      ${button('save', 'ذخیرهٔ پیش‌نویس', 'save', state.canPublish ? '' : 'primary', '', '', dirty ? '' : 'disabled')}
      ${state.canPublish ? button('publish', 'انتشار', 'publish', 'primary') : ''}</div>`;
  }
  function render() {
    const active = view === 'page' ? 'pages' : view;
    $('#navigation').innerHTML = Object.entries(views).map(([key, name]) =>
      button('nav', name, key, '', key, '', active === key ? 'aria-current="page"' : '')).join('');
    $('#account').innerHTML = `<small>${state.publishedVersion ? 'نسخهٔ منتشرشده: ' + fa(state.publishedVersion) : 'هنوز منتشر نشده'}</small>${button('logout', 'خروج', 'logout', 'ghost')}`;
    toolbar();
    editor.innerHTML = ({ home: homeView, brand: brandView, links: linksView, pages: pagesView, page: pageView, media: mediaView, history: historyView })[view]();
  }
  function navigate(next, index = 0) {
    view = next;
    pageIndex = index;
    expanded = null;
    render();
    window.scrollTo(0, 0);
    $('h1').focus({ preventScroll: true });
    $('#navigation [aria-current]').scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function changed(redraw = true) {
    const previous = dirty;
    dirty = JSON.stringify(site) !== baseline;
    if (!conflict) $('#notice').replaceChildren();
    if (redraw) render();
    else if (previous !== dirty) toolbar();
  }
  function toast(message) {
    clearTimeout(toastTimer);
    $('#toast').textContent = message;
    toastTimer = setTimeout(() => $('#toast').replaceChildren(), 4000);
  }
  function ask(title, text, action, danger = false) {
    $('#question').textContent = title;
    $('#explanation').textContent = text;
    $('#yes').textContent = action;
    $('#yes').className = danger ? 'destructive' : 'primary';
    confirmBox.returnValue = '';
    confirmBox.showModal();
    return new Promise(resolve => confirmBox.addEventListener('close', () => resolve(confirmBox.returnValue === 'yes'), { once: true }));
  }

  const allBlocks = () => [...site.sections, ...site.pages.flatMap(p => p.blocks)];
  function validate() {
    const b = site.brand;
    const validColor = c => /^#[\da-f]{6}$/i.test(c);
    if (!Number.isInteger(b.height) || b.height < 30 || b.height > 100) return 'ارتفاع نمای آغازین باید عددی بین ۳۰ و ۱۰۰ باشد.';
    if (![b.color, b.background, b.accent].every(validColor)) return 'رنگ‌های هویت را با شش رقم و علامت # وارد کنید.';
    if (b.hero === 'image' && !b.image) return 'برای نمای تصویری یک تصویر انتخاب کنید.';
    const slugs = new Set();
    for (const [i, p] of site.pages.entries()) {
      if (!p.title.trim()) return `برای صفحهٔ شمارهٔ ${fa(i + 1)} (${p.slug}) عنوان بنویسید.`;
      if (!/^[a-z0-9]+(?:[-/][a-z0-9]+)*$/.test(p.slug) || p.slug.length > 160) return `مسیر صفحهٔ «${p.title}» معتبر نیست.`;
      if (slugs.has(p.slug)) return `مسیر ${p.slug} تکراری است.`;
      slugs.add(p.slug);
    }
    const blocks = allBlocks();
    for (const block of blocks) {
      if ([block.background, block.color].some(c => c && !validColor(c))) return `رنگ «${block.title || sectionKinds[block.kind]}» معتبر نیست.`;
    }
    const internal = new Set([...Object.keys(destinations), ...site.sections.map(s => '#' + s.id), ...site.pages.map(p => 'page:' + p.id)]);
    for (const link of [...site.menu, ...site.buttons, ...blocks.flatMap(block => block.links)]) {
      if (!link.label.trim()) return `متن پیوند «${link.target}» را وارد کنید.`;
      if (!internal.has(link.target) && !/^(https:\/\/[^\s/]+\S*|tel:\+?[\d ()-]+)$/.test(link.target)) return `مقصد پیوند «${link.label}» باید داخلی، https:// یا tel: باشد.`;
    }
    return '';
  }
  function notice(message, login = false) {
    $('#notice').innerHTML = `<span>${escape(message)}</span><div class="actions">
      ${login ? '<a href="/admin/login" target="_blank" rel="noopener">ورود در زبانهٔ تازه</a>' : ''}
      ${button('reload', state ? 'دریافت آخرین نسخه' : 'تلاش دوباره', 'history')}${state && !conflict ? button('dismiss', 'بستن', 'close', 'square ghost') : ''}</div>`;
    $('#notice').scrollIntoView({ block: 'nearest' });
  }
  const conflictMessage = 'نسخهٔ دیگری ثبت شده است. تغییرات شما در این زبانه حفظ شده‌اند. پیش از دریافت نسخهٔ جدید، تغییرات خود را جداگانه نگه دارید.';
  async function request(endpoint, data) {
    const init = { cache: 'no-store', credentials: 'same-origin' };
    if (endpoint !== 'state') {
      init.method = 'POST';
      init.headers = { 'X-CSRF': state.token };
      if (data instanceof FormData) init.body = data;
      else if (data) {
        init.headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(data);
      }
    }
    const response = await fetch(endpoint === 'logout' ? '/admin/logout' : `/admin/api/${endpoint}`, init);
    if (endpoint === 'logout' && response.ok) return;
    const result = await response.json().catch(() => null);
    if (!response.ok || !result?.site) {
      const login = response.redirected || response.status === 401;
      const error = new Error(result?.error || (login ? 'نشست شما پایان یافته است.' : `پاسخ نامعتبر از سرور (${fa(response.status)})`));
      error.login = login;
      if ([409, 412].includes(response.status) && endpoint !== 'media') conflict = true;
      throw error;
    }
    return result;
  }
  function adopt(result) {
    state = result;
    site = result.site;
    baseline = JSON.stringify(site);
    dirty = conflict = false;
    $('#notice').replaceChildren();
  }
  async function run(operation) {
    if (busy) return;
    busy = true;
    $('#shell').inert = library.inert = true;
    if (state) toolbar();
    try {
      await operation();
      return true;
    } catch (error) {
      const message = error instanceof TypeError ? 'ارتباط برقرار نشد. اتصال خود را بررسی و دوباره تلاش کنید.' : error.message;
      if ($('#media-error') && library.open) $('#media-error').textContent = message;
      else notice(conflict ? conflictMessage + ' ' + message : message, error.login);
      if (!state) editor.replaceChildren();
      return false;
    } finally {
      busy = false;
      $('#shell').inert = library.inert = false;
      if (state) toolbar();
    }
  }
  async function load() {
    if (dirty && !await ask('دریافت دوباره؟', 'تمام تغییرات ذخیره‌نشده در این زبانه کنار گذاشته می‌شوند.', 'کنار گذاشتن تغییرات', true)) return;
    await run(async () => {
      adopt(await request('state'));
      navigate('home');
    });
  }
  async function commit(action) {
    const publish = action === 'publish';
    const preview = action === 'preview';
    if (publish && !state.canPublish) return;
    const save = dirty || publish;
    if (conflict) return notice(conflictMessage);
    const error = save && validate();
    if (error) return notice(error);
    const title = preview ? 'ذخیره و پیش‌نمایش' : publish ? 'ذخیره و انتشار' : 'ذخیرهٔ پیش‌نویس';
    if (save && !await ask(title, publish ? 'همهٔ تغییرات سایت، نه فقط این صفحه، ذخیره و برای عموم منتشر می‌شوند.' :
      'تغییرات همهٔ بخش‌ها در پیش‌نویس مشترک ذخیره می‌شوند. سایت عمومی تغییر نمی‌کند.', title)) return;
    let tab;
    if (preview) {
      tab = window.open('about:blank', '_blank');
      if (!tab) return notice('باز کردن زبانهٔ جدید را در مرورگر مجاز کنید.');
      tab.opener = null;
    }
    if (save) {
      const openPath = $('.open [data-action="expand"]')?.dataset.path;
      const saved = await run(async () => {
        adopt(await request('save', { site, version: state.version }));
        expanded = openPath ? get(openPath) : null;
        render();
        if (publish) {
          if (!state.canPublish) throw new Error('پیش‌نویس ذخیره شد، ولی مجوز انتشار ندارید.');
          adopt(await request('publish', { version: state.version }));
          expanded = openPath ? get(openPath) : null;
          render();
        }
        toast(publish ? 'سایت منتشر شد.' : 'پیش‌نویس ذخیره شد.');
      });
      if (!saved) return tab?.close();
    }
    if (tab) tab.location.replace(view === 'page' ? `/preview/${site.pages[pageIndex].slug}/` : '/preview/');
  }
  function closeLibrary() {
    if (picker && $('#media-form')) {
      library.innerHTML = mediaView();
    } else {
      library.close();
      library.replaceChildren();
      picker = '';
    }
    editingMedia = null;
  }
  library.addEventListener('cancel', event => {
    event.preventDefault();
    if (!busy) closeLibrary();
  });
  library.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !state.canPublish) return;
    const data = new FormData(event.target);
    if (editingMedia) data.set('url', editingMedia.url);
    data.set('tags', splitTags(data.get('tags')).join(','));
    const success = await run(async () => {
      const result = await request('media', data);
      // Media is public immediately and is not a revision of this local draft.
      state.media = result.media;
      state.token = result.token;
      state.history = result.history;
      state.publishedVersion = result.publishedVersion;
      state.canPublish = result.canPublish;
      if (state.version !== result.version) conflict = true;
      filters.media.query = filters.media.tag = '';
      filters.media.kind = picker && !picker.endsWith('.media') ? 'image' : '';
      render();
    });
    if (success) {
      closeLibrary();
      if (conflict) notice(conflictMessage);
      toast('رسانه ذخیره شد.');
    }
  });

  function newBlock(kind) {
    return { kind, title: '', text: '', visible: true, media: '', background: '', color: '', links: [], items: [], tool: kind === 'tool' ? 'piano' : '' };
  }
  async function remove(path, index) {
    const item = get(path)[index];
    const page = path === 'pages';
    const target = page ? 'page:' + item.id : path === 'sections' ? '#' + item.id : '';
    const title = item.title || item.label || (page ? 'صفحه' : 'محتوا');
    if (!await ask(`حذف «${title}»؟`, target ? 'پیوندها و ارجاع‌ها به این مورد هم از پیش‌نویس حذف می‌شوند.' : 'این مورد از پیش‌نویس برداشته می‌شود.', 'حذف', true)) return;
    get(path).splice(index, 1);
    if (target) {
      const blocks = allBlocks();
      for (const list of [site.menu, site.buttons, ...blocks.map(b => b.links)]) {
        for (let i = list.length - 1; i >= 0; i--) if (list[i].target === target) list.splice(i, 1);
      }
      if (page) for (const block of blocks) block.items = block.items.filter(id => id !== item.id);
    }
    if (expanded === item) expanded = null;
    changed(!page || view !== 'page');
    if (page && view === 'page') navigate('pages');
  }
  document.addEventListener('click', async event => {
    const btn = event.target.closest('button[data-action]');
    if (!btn || busy || confirmBox.open) return;
    const { action, path } = btn.dataset;
    const i = Number(btn.dataset.index);
    switch (action) {
      case 'nav': return navigate(path);
      case 'reload': return load();
      case 'dismiss': return $('#notice').replaceChildren();
      case 'preview': case 'publish': case 'save': return commit(action);
      case 'logout':
        if (dirty && !await ask('خروج از مدیریت؟', 'تغییرات ذخیره‌نشده از دست می‌روند.', 'خروج', true)) return;
        return run(async () => {
          await request('logout');
          dirty = false;
          location.assign('/admin/login');
        });
      case 'restore':
        if (conflict) return notice(conflictMessage);
        if (!await ask(`بازیابی نسخهٔ ${fa(i)}؟`, 'این نسخه جای پیش‌نویس فعلی را می‌گیرد. تغییرات ذخیره‌نشده از دست می‌روند و سایت عمومی تغییر نمی‌کند.', 'بازیابی پیش‌نویس', true)) return;
        return run(async () => {
          adopt(await request('restore', { version: state.version, source: i }));
          navigate('history');
          toast('نسخه به پیش‌نویس بازگردانده شد.');
        });
      case 'page': return navigate('page', i);
      case 'new': {
        const id = newId('p');
        site.pages.unshift({ id, slug: id, kind: 'page', title: '', summary: '', cover: '', alt: '', minutes: 3, visible: true, blocks: [] });
        changed(false);
        navigate('page');
        $('[data-field="pages.0.title"]').focus();
        return;
      }
      case 'expand':
        expanded = expanded === get(path) ? null : get(path);
        render();
        $(`[data-action="expand"][data-path="${path}"]`).focus();
        return;
      case 'link':
        get(path).push({ label: '', target: '/', style: 'plain', visible: true });
        changed();
        $(`[data-field="${path}.${get(path).length - 1}.label"]`).focus();
        return;
      case 'block':
        expanded = newBlock(btn.previousElementSibling.value);
        if (path === 'sections') expanded.id = newId('s');
        get(path).push(expanded);
        changed();
        $('.open').scrollIntoView({ block: 'start' });
        $('.open input').focus({ preventScroll: true });
        return;
      case 'replace': {
        const kind = btn.previousElementSibling.value;
        if (!await ask('جایگزینی محتوای اولیه؟', 'این قطعه را نمی‌توانید دوباره اضافه کنید. برای حفظ آن به‌جای جایگزینی، آن را پنهان کنید.', 'جایگزینی', true)) return;
        expanded = newBlock(kind);
        expanded.visible = get(path).visible;
        set(path, expanded);
        break;
      }
      case 'move': {
        const list = get(path);
        const to = Number(btn.dataset.to);
        [list[i], list[to]] = [list[to], list[i]];
        changed();
        const moved = $(`[data-action="move"][data-path="${path}"][data-index="${to}"]:not(:disabled)`);
        moved?.focus({ preventScroll: true });
        moved?.scrollIntoView({ block: 'nearest' });
        return;
      }
      case 'visibility': get(path)[i].visible = !get(path)[i].visible; break;
      case 'remove': return remove(path, i);
      case 'unlink': get(path).splice(i, 1); break;
      case 'latest':
        if (!await ask('نمایش تازه‌ترین مقاله‌ها؟', 'انتخاب‌های دستی این بخش برداشته می‌شوند.', 'نمایش تازه‌ترین‌ها')) return;
        set(path, []);
        break;
      case 'pick':
        picker = path;
        filters.media = { query: '', kind: path.endsWith('.media') ? '' : 'image', tag: '' };
        library.innerHTML = mediaView();
        library.showModal();
        return;
      case 'upload': if (state.canPublish) mediaForm(null); return;
      case 'meta': if (state.canPublish && !state.media[i].url.startsWith('/assets/')) mediaForm(state.media[i]); return;
      case 'close': return closeLibrary();
      case 'choose': {
        const item = state.media[i];
        if (!picker || (!picker.endsWith('.media') && mediaKind(item) !== 'image')) return;
        set(picker, item.url);
        if (picker.endsWith('.cover')) site.pages[pageIndex].alt = item.alt;
        closeLibrary();
        break;
      }
      case 'clear': set(path, ''); break;
      default: return;
    }
    changed();
  });
  document.addEventListener('input', event => {
    const input = event.target;
    const { field: path, filter, swatch, target, reference } = input.dataset;
    if (filter) {
      const scope = input.closest('[data-scope]').dataset.scope;
      filters[scope][filter] = input.value;
      $(`#${scope}-results`).innerHTML = scope === 'pages' ? pageRows() : mediaRows();
    } else if (target) {
      set(target, input.value === 'custom' ? 'https://' : input.value);
      changed();
      $(`[data-field="${target}"]`)?.focus();
    } else if (reference && input.value) {
      get(reference).push(input.value);
      changed();
    } else if (path || swatch) {
      set(path || swatch, input.type === 'number' ? Number(input.value) : input.value);
      if (swatch) $(`[data-field="${swatch}"]`).value = input.value;
      else if (/^#[\da-f]{6}$/i.test(input.value) && input.closest('.color')) $(`[data-swatch="${path}"]`).value = input.value;
      if (view === 'brand') $('#sample').innerHTML = heroSample();
      if (path?.endsWith('.kind') && input.value === 'tool' && !expanded.tool) expanded.tool = 'piano';
      changed(!!path?.endsWith('.kind'));
    }
  });
  document.addEventListener('change', event => {
    if (event.target.type !== 'file') return;
    const file = event.target.files[0];
    event.target.setCustomValidity(file?.size > 32 * 1024 * 1024 ? 'حجم فایل بیشتر از ۳۲ مگابایت است.' : '');
    const name = event.target.form.elements.namedItem('name');
    if (file && !name.value) name.value = file.name.replace(/\.[^.]+$/, '');
  });
  window.addEventListener('beforeunload', event => {
    if (dirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  load();
})();
