(() => {
  'use strict';

  // Semitones above middle C. Koron is approximated here by a quarter tone.
  const notes = {
    C4: [0, 'دو'], Dk4: [1.5, 'رِ کرن'], D4: [2, 'رِ'], Ek4: [3.5, 'می کرن'], E4: [4, 'می'],
    F4: [5, 'فا'], G4: [7, 'سل'], A4: [9, 'لا'], B4: [11, 'سی'], C5: [12, 'دوی بالا']
  };
  // Piano: white-key indices from C4. Guitar: frets and fingers, low E to high E.
  const chords = {
    C:  ['دو ماژور', [0, 2, 4], 'x32010', ' 32 1 '],
    Dm: ['رِ مینور', [1, 3, 5], 'xx0231', '   231'],
    Em: ['می مینور', [2, 4, 6], '022000', ' 23   '],
    F:  ['فا ماژور', [3, 5, 7], 'xx3211', '  3211'],
    G:  ['سل ماژور', [4, 6, 8], '320003', '21   3'],
    Am: ['لا مینور', [5, 7, 9], 'x02210', '  231 ']
  };
  const whiteKeys = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];
  const solfege = ['دو', 'رِ', 'می', 'فا', 'سل', 'لا', 'سی'];
  const tuning = [-20, -15, -10, -5, -1, 4];
  const fa = n => Number(n).toLocaleString('fa-IR');
  const label = t => t === '-' ? 'سکوت' : notes[t]?.[1] || chords[t][0];
  const markup = t => t === '-' ? 'سکوت' : `<bdi dir="ltr">${t}</bdi><span>${label(t)}</span>`;

  function pitches(t, instrument) {
    if (t === '-') return [];
    if (notes[t]) return [notes[t][0]];
    if (instrument === 'piano') return chords[t][1].map(i => whiteKeys[i]);
    return tuning.map((pitch, i) => pitch + Number(chords[t][2][i])).filter(Number.isFinite);
  }

  // One audio graph, and only one performing widget, even on a long lesson page.
  let audio, voice, active, pending;
  function silence() {
    pending = null;
    if (!voice) return;
    voice.gain.setTargetAtTime(0, audio.currentTime, .006);
    voice = null;
  }
  function interrupt() {
    active?.pause();
    active = null;
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt(); });
  window.addEventListener('pagehide', interrupt);

  function sound(tones, instrument, duration) {
    const piano = instrument === 'piano';
    const partials = piano ? [1, .32, .09, .04] : instrument === 'setar' ? [1, .55, .37, .19, .12] : [1, .4, .17];
    const bus = audio.createGain();
    voice = bus;
    bus.gain.value = .14 / Math.sqrt(tones.length);
    bus.connect(audio.destination);
    const now = audio.currentTime;
    tones.forEach((tone, i) => {
      const start = now + (instrument === 'guitar' ? .014 * i : 0);
      const hz = 440 * 2 ** ((tone - 9) / 12);
      partials.forEach((level, harmonic) => {
        const osc = audio.createOscillator(), envelope = audio.createGain();
        osc.frequency.value = hz * (harmonic + 1);
        const end = now + duration / (1 + harmonic * .32);
        envelope.gain.setValueAtTime(0, start);
        envelope.gain.linearRampToValueAtTime(level, start + (piano ? .009 : .003));
        envelope.gain.exponentialRampToValueAtTime(.0001, end);
        osc.connect(envelope).connect(bus);
        osc.start(start);
        osc.stop(end + .01);
      });
    });
  }

  const fretX = pitch => 132 + 744 * (1 - 2 ** (-pitch / 12));
  function setar() {
    const frets = [0, 1, 1.5, 2, 3, 3.5, 4, 5, 6, 6.5, 7, 8, 8.5, 9, 10, 10.5, 11, 12, 13, 13.5, 14, 15, 15.5, 16];
    return `<button type="button" class="pv-setar" aria-label="مضراب روی سیم اول سه‌تار">
      <svg viewBox="0 0 1000 224" fill="none" stroke="currentColor" aria-hidden="true">
        <g stroke-width="2.4" stroke-linejoin="round">
          <path d="M620 88C709 87 783 6 874 6C1029 6 1029 218 874 218C783 218 709 137 620 136Z"/>
          <path d="M630 94C724 88 795 15 874 15C1016 15 1016 209 874 209C795 209 724 136 630 130"/>
          <path d="M12 88H635V136H12L21 124L9 112L21 100Z"/>
          ${[35, 60, 85, 110].map((x, i) => `<g transform="translate(${x} 112) scale(1 ${i % 2 ? -1 : 1})"><path d="M0 23V42M-6 42Q-22 65 0 61Q22 65 6 42Z"/><circle r="5"/></g>`).join('')}
          ${frets.map(p => `<path stroke-width="${p ? 2 : 6}" d="M${fretX(p)} 86v52"/>`).join('')}
          <path d="M874 70h7v84h-7zM962 88v48"/>
        </g>
        <g opacity=".45">${Array.from({length: 7}, (_, i) => `<path d="M650 112Q${820 + i * 9} ${-42 + 22 * i} 970 112Q${820 + i * 9} ${266 - 22 * i} 650 112"/>`).join('')}</g>
        ${[66, 158].map(y => `<g transform="translate(805 ${y})"><circle r="6"/>${Array.from({length: 12}, (_, i) => `<circle transform="rotate(${i * 30})" cy="17" r="3"/>`).join('')}</g>`).join('')}
        ${[0, 1, 2, 3].map(i => `<path class="pv-silk" stroke-width="${1.2 + i * .38}" d="M${110 - 25 * i} 112L132 ${97 + 10 * i}H876L962 ${99 + 9 * i}"/>`).join('')}
        <g class="pv-fret"><path d="M0 60v18" stroke-width="2"/><circle cy="97" r="14" stroke-width="4"/><circle cy="97" r="6" fill="currentColor"/></g>
      </svg>
    </button>`;
  }

  function keyboard() {
    return `<div class="pv-keys" dir="ltr">${whiteKeys.map((pitch, i) =>
      `<button type="button" data-pitch="${pitch}"><span>${solfege[i % 7]}</span></button>`).join('')}</div>`;
  }

  function guitar() {
    return `<div class="pv-strings" dir="ltr">${['E', 'A', 'D', 'G', 'B', 'E'].map((name, i) =>
      `<button type="button" style="--pv-weight:${3.5 - i * .5}px"><span></span><i></i><bdi>${name}</bdi></button>`).join('')}</div>`;
  }

  const icons = {
    play: 'M7 4L20 12L7 20Z', pause: 'M8 5V19M16 5V19',
    reset: 'M4 10a8 8 0 1 1 2 8M4 4v6h6',
    loop: 'M3 11V9a3 3 0 0 1 3-3h14m-4-4 4 4-4 4M21 13v2a3 3 0 0 1-3 3H4m4 4-4-4 4-4',
    speaker: 'M3 9h4l5-4v14l-5-4H3ZM16 9q3 3 0 6M19 6q6 6 0 12',
    quiet: 'M3 9h4l5-4v14l-5-4H3ZM16 10l5 5m0-5-5 5'
  };
  const icon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[name]}"/></svg>`;

  function enhance(root) {
    const {mode, instrument} = root.dataset;
    const solo = mode === 'solo', lute = solo && instrument === 'setar';
    if (!solo && (mode !== 'chord' || !['piano', 'guitar'].includes(instrument))) return;
    const list = root.querySelector(':scope > ol');
    if (!list || !list.children.length || list.children.length > 64) return;
    const choices = Object.keys(solo ? notes : chords);
    const steps = Array.from(list.children, li => li.tagName === 'LI' && li.textContent.trim());
    if (!steps.every(t => t === '-' || choices.includes(t))) return;

    const tempo = Number(root.dataset.bpm);
    let bpm = Number.isInteger(tempo) && tempo >= 40 && tempo <= 160 ? tempo : 72;
    let muted = false;
    try { muted = localStorage.getItem('pejvakSound') === 'off'; } catch {}
    let index = 0, selected = steps[0], playing = false, guided = false, repeat = false, finished = false;
    let timer, deadline, release;
    const widget = {pause};
    const panel = document.createElement('div');
    panel.className = 'pv-panel';
    panel.lang = 'fa';
    panel.dir = 'rtl';
    const help = lute ? 'روی دسته جای نت را بگیر یا روی کاسه مضراب بزن. کرن یعنی یک ربع‌پرده بم‌تر.'
      : solo ? 'برای نواختن، نام هر نت را بزن. کرن یعنی یک ربع‌پرده بم‌تر.'
      : instrument === 'piano' ? 'برای شنیدن آکورد، نامش را بزن. روی پیانو، شماره‌ها انگشت‌های دست راست‌اند؛ از شست شروع کن.'
      : 'از چپ به راست، از سیم بم به زیر. دایره یعنی سیم آزاد و ضربدر یعنی آن سیم را نزن. عددها شمارهٔ انگشت‌اند.';
    panel.innerHTML = `
      <div class="pv-tools">
        <button type="button" class="pv-play">${icon('play')}پخش</button>
        <button type="button" class="pv-reset" title="از ابتدا" aria-label="از ابتدا">${icon('reset')}</button>
        <button type="button" class="pv-loop" title="تکرار تمرین" aria-label="تکرار تمرین" aria-pressed="false">${icon('loop')}</button>
        <button type="button" class="pv-mute"></button>
        <label class="pv-tempo">سرعت <input type="range" min="40" max="160" value="${bpm}" dir="ltr" aria-label="ضرب در دقیقه"><span></span> ضرب در دقیقه</label>
      </div>
      <div class="pv-trail" role="group" aria-label="${solo ? 'مسیر ملودی' : 'ترتیب آکوردها'}">${steps.map((t, i) => {
        const pitch = t === '-' ? 6 : solo ? notes[t][0] : whiteKeys[chords[t][1][0]];
        return `<button type="button" style="--pv-height:${pitch * 2}px" aria-label="ضرب ${fa(i + 1)}، ${label(t)}"><span>${solo || t === '-' ? label(t) : t}</span><small>${fa(i + 1)}</small></button>`;
      }).join('')}</div>
      <div class="pv-stage">
        <div class="pv-heading">
          <div class="pv-now"><small></small><strong></strong></div>
          <button type="button" class="pv-guide" aria-pressed="false">نوبت من</button>
        </div>
        <div class="pv-message" role="status"></div>
        <div class="pv-art">${lute ? setar() : solo ? '' : instrument === 'piano' ? keyboard() : guitar()}</div>
        <div class="pv-bank" role="group" aria-label="${solo ? 'نت‌ها' : 'آکوردها'}" dir="ltr">${choices.map(t =>
          `<button type="button" dir="rtl" data-token="${t}">${markup(t)}</button>`).join('')}</div>
        <div class="pv-hint">${help}</div>
        <div class="pv-audio" role="status"></div>
      </div>`;

    const $ = selector => panel.querySelector(selector);
    const play = $('.pv-play'), loop = $('.pv-loop'), mute = $('.pv-mute'), guide = $('.pv-guide');
    const range = $('input'), trail = $('.pv-trail'), stage = $('.pv-stage');
    const pads = [...$('.pv-bank').children], keys = [...panel.querySelectorAll('.pv-art button')];
    const message = $('.pv-message'), warning = $('.pv-audio');

    function draw(t) {
      selected = t;
      $('.pv-now strong').innerHTML = markup(t);
      for (const pad of pads) pad.setAttribute('aria-pressed', pad.dataset.token === t);
      if (lute) {
        const dot = $('.pv-fret');
        dot.style.display = t === '-' ? 'none' : '';
        if (t !== '-') {
          const x = fretX(notes[t][0]);
          dot.setAttribute('transform', `translate(${x} 0)`);
          $('.pv-art').style.setProperty('--pv-origin', `${x / 10}%`);
        }
        keys[0].setAttribute('aria-label', `مضراب روی سیم اول سه‌تار، ${label(t)}`);
      } else if (!solo) {
        keys.forEach((key, i) => {
          if (instrument === 'piano') {
            const finger = t === '-' ? null : [1, 3, 5][chords[t][1].indexOf(i)];
            key.dataset.finger = finger ? fa(finger) : '';
            key.setAttribute('aria-label', `${solfege[i % 7]}${i >= 7 ? 'ی بالا' : ''}${finger ? `، انگشت ${fa(finger)}` : ''}`);
          } else {
            const fret = t === '-' ? 'x' : chords[t][2][i];
            const finger = Number(fret) > 0 ? fa(chords[t][3][i]) : '';
            key.setAttribute('aria-disabled', fret === 'x');
            key.setAttribute('aria-label', `سیم ${fa(6 - i)}، ` + (finger ? `پردهٔ ${fa(fret)}، انگشت ${finger}` : fret === 'x' ? 'نزنید' : 'آزاد'));
            if (fret === 'x') delete key.dataset.pitch;
            else key.dataset.pitch = tuning[i] + Number(fret);
            key.firstElementChild.textContent = finger ? '' : fret === 'x' ? '×' : '○';
            const mark = key.querySelector('i');
            mark.textContent = finger;
            mark.style.setProperty('--pv-fret', finger ? fret : 0);
          }
        });
      }
    }

    function update(text) {
      const t = steps[index];
      draw(t);
      $('.pv-now small').textContent = `ضرب ${fa(index + 1)} از ${fa(steps.length)}`;
      play.innerHTML = playing ? `${icon('pause')}مکث` : `${icon('play')}${finished ? 'دوباره' : 'پخش'}`;
      guide.setAttribute('aria-pressed', guided);
      guide.textContent = guided && t === '-' ? 'یک ضرب سکوت' : 'نوبت من';
      message.textContent = text || (guided ? `ضرب ${fa(index + 1)}؛ ${t === '-' ? '«یک ضرب سکوت» را بزن.' : `«${label(t)}» را پیدا کن.`}`
        : playing ? index + 1 < steps.length ? `بعدی: ${label(steps[index + 1])}` : 'ضرب آخر'
        : 'برای تمرین قدم‌به‌قدم «نوبت من» را بزن.');
      Array.from(trail.children).forEach((step, i) => {
        step.tabIndex = i === index ? 0 : -1;
        step.classList.toggle('pv-past', i < index || finished);
        if (i === index) step.setAttribute('aria-current', 'step');
        else step.removeAttribute('aria-current');
      });
      const current = trail.children[index].getBoundingClientRect(), box = trail.getBoundingClientRect();
      if (current.left < box.left || current.right > box.right) trail.scrollLeft += current.left - box.left - (box.width - current.width) / 2;
    }

    function clearStrike() {
      clearTimeout(release);
      stage.classList.remove('pv-struck');
      stage.querySelector('.pv-picked')?.classList.remove('pv-picked');
    }

    function pause() {
      clearTimeout(timer);
      clearStrike();
      if (active === widget) silence();
      if (playing) {
        playing = false;
        update('مکث؛ پخش از همین ضرب ادامه پیدا می‌کند.');
      }
    }

    const silentNotice = 'صدا در دسترس نیست؛ تمرین تصویری ادامه دارد.';
    // Only a local user action can create or resume the shared context.
    function enableAudio() {
      try {
        if (!audio || audio.state === 'closed') audio = new (window.AudioContext || window.webkitAudioContext)();
        if (audio.state !== 'running') {
          warning.textContent = silentNotice;
          audio.resume().then(() => {
            if (active !== widget || muted || audio.state !== 'running') return;
            warning.textContent = '';
            pending?.();
            pending = null;
          }).catch(() => {});
        } else warning.textContent = '';
      } catch { warning.textContent = silentNotice; }
    }

    function engage() {
      if (active !== widget) interrupt();
      active = widget;
      pause();
      if (!muted) enableAudio();
    }

    function strike(tones, picked) {
      silence();
      clearStrike();
      if (!tones.length) return;
      if (!muted && audio) {
        const start = performance.now();
        const render = () => {
          if (performance.now() - start > 200) return;
          try { sound(tones, instrument, playing ? Math.min(1.6, 60 / bpm) : 1.5); }
          catch { warning.textContent = silentNotice; }
        };
        if (audio.state === 'running') render();
        else pending = render;
      }
      if (playing && (muted || audio?.state !== 'running')) return;
      if (picked) picked.classList.add('pv-picked');
      else stage.classList.add('pv-struck');
      release = setTimeout(clearStrike, 310);
    }

    function advance() {
      if (index + 1 < steps.length) index++;
      else if (repeat) index = 0;
      else {
        finished = true;
        playing = guided = false;
        update('تمرین تمام شد. از ابتدا دوباره امتحان کن.');
      }
    }

    function beat() {
      if (!root.isConnected || document.hidden) return interrupt();
      update();
      strike(pitches(steps[index], instrument));
      const period = 60000 / bpm;
      deadline += period;
      if (deadline < performance.now()) deadline = performance.now() + period;
      timer = setTimeout(() => {
        advance();
        if (playing) beat();
      }, deadline - performance.now());
    }

    function choose(t) {
      engage();
      strike(pitches(t, instrument), guided && pads.find(pad => pad.dataset.token === t));
      if (!guided) {
        draw(t);
        $('.pv-now small').textContent = 'نواختن آزاد';
        message.textContent = `${label(t)}؛ برای برگشت به تمرین «نوبت من» را بزن.`;
      } else if (t !== steps[index]) {
        message.textContent = steps[index] === '-' ? 'این ضرب سکوت است؛ «یک ضرب سکوت» را بزن.'
          : `${label(t)} را زدی؛ این بار «${label(steps[index])}» را امتحان کن.`;
      } else {
        advance();
        if (guided) update();
      }
    }

    play.onclick = () => {
      if (playing) return pause();
      engage();
      if (finished) index = 0;
      finished = guided = false;
      playing = true;
      deadline = performance.now();
      beat();
    };
    $('.pv-reset').onclick = () => {
      pause();
      index = 0;
      finished = guided = false;
      update();
    };
    loop.onclick = () => loop.setAttribute('aria-pressed', repeat = !repeat);
    guide.onclick = () => {
      if (guided && steps[index] === '-') return choose('-');
      if (active !== widget) interrupt();
      pause();
      if (finished) index = 0;
      finished = false;
      guided = !guided;
      update();
    };
    function showSound() {
      mute.innerHTML = icon(muted ? 'quiet' : 'speaker');
      mute.setAttribute('aria-label', mute.title = muted ? 'روشن کردن صدا' : 'قطع صدا');
    }
    mute.onclick = () => {
      muted = !muted;
      if (muted) {
        if (active === widget) silence();
        warning.textContent = '';
      } else if (playing) enableAudio();
      showSound();
    };
    range.oninput = () => {
      bpm = range.valueAsNumber;
      $('.pv-tempo span').textContent = fa(bpm);
      range.setAttribute('aria-valuetext', `${fa(bpm)} ضرب در دقیقه`);
    };
    Array.from(trail.children).forEach((step, i) => {
      step.onclick = () => {
        engage();
        index = i;
        finished = false;
        update();
        strike(pitches(steps[index], instrument));
      };
      step.onkeydown = event => {
        const next = {ArrowLeft: i + 1, ArrowRight: i - 1, Home: 0, End: steps.length - 1}[event.key];
        if (next === undefined) return;
        event.preventDefault();
        trail.children[next]?.focus();
      };
    });
    for (const pad of pads) pad.onclick = () => choose(pad.dataset.token);
    if (lute) {
      keys[0].onclick = event => {
        const box = keys[0].querySelector('svg').getBoundingClientRect();
        const x = (event.clientX - box.left) * 1000 / box.width;
        const distance = t => Math.abs(fretX(notes[t][0]) - x);
        if (event.detail && x < 560) choose(choices.reduce((a, b) => distance(a) < distance(b) ? a : b));
        else if (selected !== '-') choose(selected);
      };
    } else if (!solo) {
      for (const key of keys) key.onclick = () => {
        const tone = Number(key.dataset.pitch);
        if (!Number.isFinite(tone)) return;
        engage();
        strike([tone], key);
      };
    }
    range.oninput();
    showSound();
    update();
    list.hidden = true;
    list.after(panel);
  }

  document.querySelectorAll('section.pv-practice').forEach(enhance);
})();
