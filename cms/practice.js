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
  const ringing = new Map();
  function silence() {
    pending = null;
    for (const string of ringing.values()) string.stop();
    ringing.clear();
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

  // A short pluck excites a damped delay line. Compensate the averaging filter's
  // half-sample delay and interpolate the fractional period, including koron.
  function pluck(tone, string, position, strength) {
    const rate = audio.sampleRate;
    const period = rate / (440 * 2 ** ((tone - 9) / 12)) - .5;
    const length = Math.floor(period), fraction = period - length;
    const buffer = audio.createBuffer(1, Math.ceil(rate * 2.6), rate);
    const data = buffer.getChannelData(0);
    const pick = Math.round(length * (.28 - .23 * position));
    const noise = new Float32Array(length);
    for (let i = 0; i < length; i++) noise[i] = Math.random() * 2 - 1;
    for (let i = 0; i < length; i++) {
      const displacement = i < pick ? i / pick : (length - i) / (length - pick);
      data[i] = displacement - .5 + .56 * (noise[i] - noise[(i + pick) % length]);
    }
    let previous = data[length - 1];
    for (let i = length; i < data.length; i++) {
      const j = i - length;
      const delayed = data[j] * (1 - fraction) + data[j ? j - 1 : length - 1] * fraction;
      data[i] = .496 * (delayed + previous);
      previous = delayed;
    }
    const source = audio.createBufferSource(), gain = audio.createGain(), body = audio.createBiquadFilter();
    source.buffer = buffer;
    body.type = 'lowpass';
    body.frequency.value = 1800 + position * 6600;
    source.connect(body).connect(gain).connect(audio.destination);
    const now = audio.currentTime;
    const level = .28 * strength;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + .002);
    gain.gain.exponentialRampToValueAtTime(.0001, now + buffer.duration);
    // A new strike damps only this string. The other three keep resonating.
    ringing.get(string)?.stop();
    const note = {stop() {
      if (gain.gain.cancelAndHoldAtTime) gain.gain.cancelAndHoldAtTime(audio.currentTime);
      else gain.gain.cancelScheduledValues(audio.currentTime);
      gain.gain.setTargetAtTime(0, audio.currentTime, .006);
      source.stop(audio.currentTime + .04);
    }};
    ringing.set(string, note);
    source.onended = () => { if (ringing.get(string) === note) ringing.delete(string); };
    source.start();
  }

  function sound(tones, instrument, duration) {
    const piano = instrument === 'piano';
    const partials = piano ? [1, .32, .09, .04] : [1, .4, .17];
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

  const strings = ['بم', 'مشتاق', 'زرد', 'سفید'];
  const openTones = [-12, 0, -5, 0];
  const stringNotes = ['دو', 'دو', 'سل', 'دو'];
  const shortcuts = '1234567890';

  function setar(choices) {
    const flower = `<svg class="pv-flower" viewBox="-52 -52 104 104" aria-hidden="true">
      ${Array.from({length: 12}, (_, i) => `<g transform="rotate(${30 * i})">
        <path d="M0-12Q-12-23 0-35Q12-23 0-12Z" fill="none" stroke="currentColor"/>
        <circle cy="-24" r="3.5"/><circle cy="-40" r="1.8"/><circle cx="9" cy="-33" r="2"/>
      </g>`).join('')}<circle r="8"/></svg>`;
    return `<div class="pv-setar" dir="ltr">
      <div class="pv-board" role="group" aria-label="سیم‌های سه‌تار">
        <div class="pv-bowl" aria-hidden="true">${flower}${flower}</div>
        <div class="pv-neck" aria-hidden="true"></div><div class="pv-bridge" aria-hidden="true"></div>
        ${strings.map((name, i) => `<button type="button" class="pv-wire" data-string="${i}" aria-keyshortcuts="${'ASDF'[i]}">
          <svg viewBox="0 -25 1000 50" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0H1000" vector-effect="non-scaling-stroke"/></svg>
          <span dir="rtl">${fa(4 - i)}<b>${stringNotes[i]}</b></span>
          ${i === 3 ? `<i class="pv-inlays" aria-hidden="true">${choices.map(t => `<i>${label(t)}</i>`).join('')}</i>` : ''}</button>`).join('')}
      </div>
      <div class="pv-frets" role="group" aria-label="پرده‌های سیم اول">${choices.map((t, i) =>
        `<button type="button" dir="rtl" data-token="${t}" aria-keyshortcuts="${shortcuts[i]}" aria-label="${label(t)}، سیم اول، کلید ${fa(shortcuts[i])}">${label(t)}<small>${fa(shortcuts[i])}</small></button>`).join('')}</div>
    </div>`;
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
    let index = 0, held = 'C4', playing = false, guided = false, repeat = false, finished = false;
    let timer, deadline, release, tremolo;
    const widget = {pause};
    const panel = document.createElement('div');
    panel.className = lute ? 'pv-panel pv-lute' : 'pv-panel';
    panel.lang = 'fa';
    panel.dir = 'rtl';
    const help = lute ? 'کوک و کُرُن تقریبی‌اند. جای پرده‌ها برای لمس آسان‌تر ساده شده است.'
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
        <div class="pv-art">${lute ? setar(choices) : solo ? '' : instrument === 'piano' ? keyboard() : guitar()}</div>
        ${lute ? `<div class="pv-instructions">نت‌های سیم اول را با لمس یا کشیدن عوض کن.<span>سیم‌ها از بالا: <bdi dir="ltr">A S D F</bdi> · پرده‌ها: کلیدهای ۱ تا ۰</span></div>` :
          `<div class="pv-bank" role="group" aria-label="${solo ? 'نت‌ها' : 'آکوردها'}" dir="ltr">${choices.map(t =>
            `<button type="button" dir="rtl" data-token="${t}">${markup(t)}</button>`).join('')}</div>`}
        <div class="pv-hint">${help}</div>
        <div class="pv-audio" role="status"></div>
      </div>`;

    const $ = selector => panel.querySelector(selector);
    const play = $('.pv-play'), loop = $('.pv-loop'), mute = $('.pv-mute'), guide = $('.pv-guide');
    const range = $('input'), trail = $('.pv-trail'), stage = $('.pv-stage');
    const pads = [...panel.querySelectorAll('[data-token]')];
    const inlays = [...panel.querySelectorAll('.pv-inlays i')];
    const keys = [...panel.querySelectorAll(lute ? '.pv-wire' : '.pv-art button')];
    const message = $('.pv-message'), warning = $('.pv-audio');
    if (lute) {
      panel.prepend(stage);
      panel.append($('.pv-hint'));
      $('.pv-heading').insertBefore(message, guide);
      $('.pv-heading').append(mute);
    }

    function draw(t) {
      $('.pv-now strong').innerHTML = lute ? label(t) : markup(t);
      if (lute) {
        if (playing && t !== '-') held = t;
        keys[3].querySelector('b').textContent = label(held);
        keys.forEach((key, i) => key.setAttribute('aria-label', `سیم ${fa(4 - i)}، ${strings[i]}، ${i === 3 ? label(held) : stringNotes[i]}، کلید ${'ASDF'[i]}`));
      }
      for (const [i, pad] of pads.entries()) {
        pad.setAttribute('aria-pressed', pad.dataset.token === (lute ? held : t));
        if (lute) {
          const target = guided && pad.dataset.token === t;
          pad.classList.toggle('pv-target', target);
          inlays[i].classList.toggle('pv-held', pad.dataset.token === held);
          inlays[i].classList.toggle('pv-target', target);
        }
      }
      if (!solo) {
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
      guide.textContent = lute ? guided ? 'پایان تمرین' : 'تمرین با راهنما' : guided && t === '-' ? 'یک ضرب سکوت' : 'نوبت من';
      const prompt = lute && guided ? t === '-' ? 'یک ضرب صبر کن…' : `روی سیم اول «${label(t)}» را بزن.` : '';
      message.textContent = text || prompt || (guided ? `ضرب ${fa(index + 1)}؛ ${t === '-' ? '«یک ضرب سکوت» را بزن.' : `«${label(t)}» را پیدا کن.`}`
        : playing ? index + 1 < steps.length ? `بعدی: ${label(steps[index + 1])}` : 'ضرب آخر'
        : lute ? 'برای ریز زدن، یک سیم را نگه دار.'
        : 'برای تمرین قدم‌به‌قدم «نوبت من» را بزن.');
      if (lute && guided && t === '-') {
        clearTimeout(timer);
        timer = setTimeout(() => {
          advance();
          if (guided) update();
        }, 60000 / bpm);
      }
      if (lute && !playing && !guided && !finished && !text) showString(3);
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
      clearTimeout(tremolo);
      clearStrike();
      if (active === widget) silence();
      if (lute) {
        for (const key of keys) {
          cancelAnimationFrame(key.frame);
          key.querySelector('path').setAttribute('d', 'M0 0H1000');
          key.classList.remove('pv-ringing');
        }
        if (guided) {
          guided = false;
          update();
        }
      }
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

    function engage(manual = false) {
      if (active !== widget) interrupt();
      active = widget;
      if (!manual || playing) pause();
      if (!muted) enableAudio();
    }

    function strike(tones, picked, string = 3, position = .48, strength = 1) {
      if (!lute || !tones.length) silence();
      clearStrike();
      if (!tones.length) return;
      if (!muted && audio) {
        const start = performance.now();
        const render = () => {
          if (performance.now() - start > 200) return;
          try {
            if (lute) pluck(tones[0], string, position, strength);
            else sound(tones, instrument, playing ? Math.min(1.6, 60 / bpm) : 1.5);
          }
          catch { warning.textContent = silentNotice; }
        };
        if (audio.state === 'running') render();
        else pending = render;
      }
      if (playing && (muted || audio?.state !== 'running')) return;
      if (lute) return vibrate(keys[string], position, strength);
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

    function showString(i) {
      $('.pv-now small').textContent = `سیم ${fa(4 - i)} · ${strings[i]}`;
      $('.pv-now strong').textContent = i === 3 ? label(held) : stringNotes[i];
    }

    function vibrate(key, position, strength) {
      cancelAnimationFrame(key.frame);
      const path = key.querySelector('path'), start = performance.now();
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      key.classList.add('pv-ringing');
      function frame(now) {
        const ms = now - start;
        if (ms >= 470) {
          key.classList.remove('pv-ringing');
          path.setAttribute('d', 'M0 0H1000');
          return;
        }
        if (!still) {
          const y = 15 * strength * Math.exp(-ms / 140) * Math.sin(ms * .065);
          path.setAttribute('d', `M0 0 Q${position * 1000} ${y} 1000 0`);
        }
        key.frame = requestAnimationFrame(frame);
      }
      key.frame = requestAnimationFrame(frame);
    }

    function pick(i, token, position, strength) {
      engage(true);
      if (token) held = token;
      const target = steps[index];
      strike([i === 3 ? notes[held][0] : openTones[i]], null, i, position, strength);
      if (!guided) {
        draw(held);
        showString(i);
        message.textContent = token ? 'برای تکرار نت، روی کاسه سیم اول را بزن.' : 'برای ریز زدن، یک سیم را نگه دار.';
      } else if (target !== '-' && i === 3 && held === target) {
        advance();
        if (guided) update();
      } else {
        update(target === '-' ? 'این بار یک ضرب سکوت کن…' : i !== 3 ? `سیم اول، پایین‌ترین سیم را بزن.` : `«${label(held)}» زدی. حالا «${label(target)}» را بزن.`);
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
      held = 'C4';
      finished = guided = false;
      update();
    };
    loop.onclick = () => loop.setAttribute('aria-pressed', repeat = !repeat);
    guide.onclick = () => {
      if (!lute && guided && steps[index] === '-') return choose('-');
      const next = !guided;
      if (active !== widget) interrupt();
      active = widget;
      pause();
      if (finished) index = 0;
      finished = false;
      guided = next;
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
        engage(lute);
        index = i;
        finished = false;
        if (lute && !guided && steps[i] !== '-') held = steps[i];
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
    if (lute) {
      const neck = $('.pv-inlays');
      function hold(i, position = .48) {
        clearTimeout(tremolo);
        if (guided) return;
        let up = false;
        function alternate() {
          if (active !== widget || !root.isConnected || document.hidden || !document.hasFocus() || playing || guided) return;
          up = !up;
          strike([i === 3 ? notes[held][0] : openTones[i]], null, i, position, up ? .68 : .92);
          tremolo = setTimeout(alternate, 110);
        }
        tremolo = setTimeout(alternate, 400);
      }
      function fretAt(x) {
        const box = neck.getBoundingClientRect();
        return box.width && x >= box.left && x < box.right ? Math.floor((x - box.left) * choices.length / box.width) : -1;
      }
      // Interpolate skipped rows on quick strokes. Capture per pointer so a
      // second finger can change the melody while the first brushes the strings.
      for (const surface of [$('.pv-board'), $('.pv-frets')]) {
        const board = surface.classList.contains('pv-board');
        const buttons = board ? keys : pads;
        const strokes = new Map();
        for (const [i, button] of buttons.entries()) {
          button.onclick = event => {
            if (!event.detail) pick(board ? i : 3, button.dataset.token);
          };
        }
        surface.onpointerdown = event => {
          if (event.button !== 0) return;
          const button = event.target.closest('button');
          if (!button) return;
          surface.setPointerCapture(event.pointerId);
          const box = surface.getBoundingClientRect();
          const i = buttons.indexOf(button);
          const position = Math.max(0, Math.min(1, (event.clientX - box.left) / (box.width * .9)));
          const fret = board && i === 3 ? fretAt(event.clientX) : -1;
          strokes.set(event.pointerId, {box, i, fret, time: event.timeStamp});
          const free = !guided;
          pick(board ? i : 3, choices[fret] || button.dataset.token, board ? position : .48);
          if (board && free) hold(i, position);
        };
        surface.onpointermove = event => {
          const stroke = strokes.get(event.pointerId);
          if (!stroke) return;
          const {box, i, time} = stroke;
          const x = (event.clientX - box.left) / box.width;
          const y = (event.clientY - box.top) / box.height;
          if (x < 0 || x >= 1) return;
          if (board) {
            const first = keys[0].getBoundingClientRect();
            const row = Math.max(0, Math.min(3, Math.floor((event.clientY - first.top) / first.height)));
            if (row === 3 && i === row && stroke.fret >= 0) {
              const fret = fretAt(event.clientX);
              if (fret >= 0 && fret !== stroke.fret) {
                stroke.fret = fret;
                pick(3, choices[fret], x / .9);
              }
            }
            if (row !== i) {
              clearTimeout(tremolo);
              stroke.fret = -1;
            }
            const strength = Math.min(1.45, .6 + Math.abs(row - i) * 52 / Math.max(1, event.timeStamp - time));
            while (stroke.i !== row) {
              stroke.i += Math.sign(row - i);
              pick(stroke.i, null, Math.min(1, x / .9), strength);
            }
          } else if (y >= 0 && y < 1) {
            const pad = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-token]');
            if (!pads.includes(pad)) return;
            stroke.i = pads.indexOf(pad);
            if (stroke.i !== i) pick(3, pad.dataset.token);
          }
          if (stroke.i !== i) stroke.time = event.timeStamp;
        };
        surface.onlostpointercapture = event => {
          strokes.delete(event.pointerId);
          if (board) clearTimeout(tremolo);
        };
      }
      const wireCodes = ['KeyA', 'KeyS', 'KeyD', 'KeyF'];
      panel.onkeydown = event => {
        if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
        const string = wireCodes.indexOf(event.code);
        const fret = shortcuts.indexOf(event.key);
        if (string >= 0) {
          const free = !guided;
          pick(string);
          if (free) hold(string);
        } else if (fret >= 0) pick(3, choices[fret]);
        else return;
        event.preventDefault();
      };
      panel.onkeyup = event => { if (wireCodes.includes(event.code)) clearTimeout(tremolo); };
      panel.onfocusout = () => clearTimeout(tremolo);
    } else {
      for (const pad of pads) pad.onclick = () => choose(pad.dataset.token);
    }
    if (!solo) {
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
