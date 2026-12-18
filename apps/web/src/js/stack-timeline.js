// Stack timeline: tracks are areas of work, clips are tools, the caption
// track carries skills. Page scroll is the single source of truth for the
// playhead; dragging or keyboard input scrolls the page to match.
(() => {
  const section = document.getElementById('stack');
  if (!section) return;

  const viewport = document.getElementById('timeline-viewport');
  const content = document.getElementById('timeline-content');
  const ruler = document.getElementById('ruler');
  const captionTrack = document.getElementById('caption-track');
  const playhead = document.getElementById('playhead');
  const subtitle = document.getElementById('stack-subtitle');
  const timecodeEl = document.getElementById('timecode');
  const countEl = document.getElementById('clip-count');

  const tracks = Array.from(section.querySelectorAll('.track'));
  const trackLabels = Array.from(section.querySelectorAll('.track-label'))
    .filter((el) => !el.classList.contains('track-label--ruler') && !el.classList.contains('track-label--captions'));
  const clips = Array.from(section.querySelectorAll('.clip'));

  const FPS = 24;          // 1px on the timeline = 1 frame
  const MARK_EVERY = 240;  // ruler label every 10 seconds

  const desktopQuery = window.matchMedia('(min-width: 900px)');
  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ---------- One-time DOM preparation ----------
  if (countEl) countEl.textContent = String(clips.length);

  clips.forEach((clip) => {
    const label = document.createElement('span');
    label.textContent = clip.textContent.trim();
    clip.textContent = '';
    clip.append(label);
  });

  // Media track clips read as audio: give them a deterministic waveform
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  section.querySelectorAll('.track--audio .clip').forEach((clip) => {
    const bars = 48;
    let rects = '';
    for (let i = 0; i < bars; i++) {
      const h = 3 + Math.round(Math.pow(rand(), 0.7) * 17);
      rects += `<rect x="${i * 4}" y="${(20 - h) / 2}" width="2" height="${h}" rx="1"/>`;
    }
    clip.insertAdjacentHTML('afterbegin',
      `<svg class="wave" viewBox="0 0 ${bars * 4} 20" preserveAspectRatio="none" aria-hidden="true" fill="currentColor">${rects}</svg>`);
  });

  // Caption track: one caption clip per track, text from that track's skills line
  const caps = tracks.map((track) => {
    const cap = document.createElement('div');
    cap.className = 'cap';
    cap.textContent = track.querySelector('.track-skills').textContent.trim();
    captionTrack.append(cap);
    return cap;
  });

  // ---------- Timeline geometry ----------
  let geo = null;          // measured layout, timeline mode only
  let target = 0;          // progress from scroll, 0..1
  let current = 0;         // eased progress
  let rafId = 0;
  let inView = false;
  let dragging = false;
  let activeCap = -1;
  let litCount = -1;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function timecode(frames) {
    const f = Math.max(0, Math.round(frames));
    const ff = f % FPS;
    const ss = Math.floor(f / FPS) % 60;
    const mm = Math.floor(f / (FPS * 60)) % 60;
    const hh = Math.floor(f / (FPS * 3600));
    return [hh, mm, ss, ff].map((n) => String(n).padStart(2, '0')).join(':');
  }

  function measure() {
    const origin = parseFloat(getComputedStyle(content).paddingLeft) || 0;

    const clipRanges = clips.map((clip) => ({
      el: clip,
      track: tracks.indexOf(clip.closest('.track')),
      start: clip.offsetLeft,
      end: clip.offsetLeft + clip.offsetWidth
    }));
    const end = Math.max(...clipRanges.map((c) => c.end));

    // Spread caption clips evenly across the whole edit
    const gap = 4;
    const capWidth = (end - origin - gap * (caps.length - 1)) / caps.length;
    caps.forEach((cap) => { cap.style.width = `${capWidth}px`; });
    const capRanges = caps.map((cap) => ({ el: cap, start: cap.offsetLeft, end: cap.offsetLeft + cap.offsetWidth }));

    // Ruler marks
    ruler.querySelectorAll('.ruler-mark').forEach((m) => m.remove());
    for (let x = 0; x <= end - origin + MARK_EVERY; x += MARK_EVERY) {
      const mark = document.createElement('span');
      mark.className = 'ruler-mark';
      mark.style.left = `${x}px`;
      mark.textContent = timecode(x).slice(3); // MM:SS:FF
      ruler.append(mark);
    }

    // Scroll distance scales with the length of the edit
    const travel = clamp(end * 1.15, 1600, 3400);
    section.style.setProperty('--stack-height', `${window.innerHeight + travel}px`);

    geo = {
      origin,
      end,
      clipRanges,
      capRanges,
      contentWidth: content.scrollWidth,
      viewWidth: viewport.clientWidth
    };
    activeCap = -1;
    litCount = -1;
  }

  function scrollProgress() {
    const travel = section.offsetHeight - window.innerHeight;
    if (travel <= 0) return 0;
    return clamp(-section.getBoundingClientRect().top / travel, 0, 1);
  }

  function setSubtitle(index) {
    subtitle.textContent = '';
    if (index < 0) return;
    const box = document.createElement('span');
    box.className = 'subtitle-box';
    caps[index].textContent.split(/\s+/).forEach((word, i, all) => {
      const w = document.createElement('span');
      w.className = 'w';
      w.textContent = word;
      box.append(w);
      if (i < all.length - 1) box.append(' ');
    });
    subtitle.append(box);
    subtitle.classList.remove('is-swapping');
    void subtitle.offsetWidth; // restart the entrance
    subtitle.classList.add('is-swapping');
  }

  function render(p) {
    if (!geo) return;
    const { origin, end, clipRanges, capRanges, contentWidth, viewWidth } = geo;
    const x = origin + p * (end - origin);

    // Follow the playhead like an editor in page-scroll mode
    const offset = clamp(x - viewWidth * 0.42, 0, Math.max(0, contentWidth - viewWidth));
    content.style.transform = `translate3d(${-offset}px, 0, 0)`;
    playhead.style.transform = `translate3d(${x - offset}px, 0, 0)`;

    const activeTracks = new Set();
    clipRanges.forEach((c) => {
      const active = x >= c.start && x < c.end;
      const passed = x >= c.end;
      c.el.classList.toggle('is-active', active);
      c.el.classList.toggle('is-passed', passed && !active);
      if (active) activeTracks.add(c.track);
    });
    trackLabels.forEach((label, i) => label.classList.toggle('is-active', activeTracks.has(i)));

    // Caption under the playhead (the last one holds at the very end)
    let capIndex = capRanges.findIndex((c) => x >= c.start && x < c.end);
    if (capIndex === -1 && p >= 0.999) capIndex = capRanges.length - 1;
    capRanges.forEach((c, i) => {
      c.el.classList.toggle('is-active', i === capIndex);
      c.el.classList.toggle('is-passed', x >= c.end && i !== capIndex);
    });

    trackLabels.forEach((label, i) => label.classList.toggle('is-captioned', i === capIndex));
    tracks.forEach((track, i) => track.classList.toggle('is-captioned', i === capIndex));

    if (capIndex !== activeCap) {
      activeCap = capIndex;
      litCount = -1;
      setSubtitle(capIndex);
    }

    // Word-level timing: each word owns an equal slice of its caption clip
    if (capIndex >= 0) {
      const c = capRanges[capIndex];
      const words = subtitle.querySelectorAll('.w');
      const frac = p >= 0.999 ? 1 : clamp((x - c.start) / (c.end - c.start), 0, 1);
      const lit = Math.min(words.length, Math.floor(frac * words.length) + 1);
      if (lit !== litCount) {
        litCount = lit;
        words.forEach((w, i) => {
          w.classList.toggle('is-lit', i < lit - 1 || (frac >= 1 && i < lit));
          w.classList.toggle('is-now', i === lit - 1 && frac < 1);
        });
      }
    }

    const tc = timecode(x - origin);
    timecodeEl.textContent = tc;
    playhead.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    playhead.setAttribute('aria-valuetext', tc);
  }

  function tick() {
    rafId = 0;
    target = scrollProgress();
    const diff = target - current;
    current = Math.abs(diff) < 0.0004 || dragging ? target : current + diff * 0.2;
    render(current);
    if (inView || Math.abs(target - current) > 0.0004) rafId = requestAnimationFrame(tick);
  }

  function wake() {
    if (!rafId && section.classList.contains('is-timeline')) rafId = requestAnimationFrame(tick);
  }

  // ---------- Playhead input: scroll the page to the requested time ----------
  function seekTo(p) {
    const travel = section.offsetHeight - window.innerHeight;
    const top = section.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + clamp(p, 0, 1) * travel, behavior: 'instant' });
    wake();
  }

  function progressFromPointer(clientX) {
    const rect = viewport.getBoundingClientRect();
    const offset = -new DOMMatrixReadOnly(getComputedStyle(content).transform).m41 || 0;
    const x = clientX - rect.left + offset;
    return (x - geo.origin) / (geo.end - geo.origin);
  }

  function onPointerDown(e) {
    if (!geo || e.button !== 0) return;
    dragging = true;
    playhead.classList.add('is-dragging');
    e.currentTarget.setPointerCapture(e.pointerId);
    seekTo(progressFromPointer(e.clientX));
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!dragging) return;
    seekTo(progressFromPointer(e.clientX));
  }

  function onPointerUp() {
    dragging = false;
    playhead.classList.remove('is-dragging');
  }

  [playhead, ruler].forEach((el) => {
    el.addEventListener('pointerdown', onPointerDown);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', onPointerUp);
  });

  playhead.addEventListener('keydown', (e) => {
    const steps = { ArrowRight: 0.02, ArrowUp: 0.02, ArrowLeft: -0.02, ArrowDown: -0.02, PageUp: 0.1, PageDown: -0.1 };
    let next = null;
    if (e.key in steps) next = scrollProgress() + steps[e.key];
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = 1;
    if (next === null) return;
    e.preventDefault();
    seekTo(next);
  });

  // ---------- Static mode: a single playhead sweep per track as it arrives ----------
  const sweepObserver = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      sweepObserver.unobserve(entry.target);
      entry.target.querySelectorAll('.clip').forEach((clip, i) => {
        setTimeout(() => clip.classList.add('is-active'), i * 70);
        setTimeout(() => clip.classList.remove('is-active'), i * 70 + 320);
      });
    });
  }, { threshold: 0.45 }) : null;

  // ---------- Mode switching ----------
  function clearStates() {
    section.querySelectorAll('.is-active, .is-passed, .is-captioned').forEach((el) => el.classList.remove('is-active', 'is-passed', 'is-captioned'));
    content.style.transform = '';
    playhead.style.transform = '';
    subtitle.textContent = '';
    activeCap = -1;
  }

  function applyMode() {
    const timeline = desktopQuery.matches && !reducedQuery.matches;
    section.classList.toggle('is-timeline', timeline);
    clearStates();

    if (timeline) {
      if (sweepObserver) sweepObserver.disconnect();
      measure();
      current = target = scrollProgress();
      render(current);
      wake();
    } else {
      geo = null;
      section.style.removeProperty('--stack-height');
      if (sweepObserver && !reducedQuery.matches) tracks.forEach((t) => sweepObserver.observe(t));
    }
  }

  const inViewObserver = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    inView = entries[0].isIntersecting;
    if (inView) wake();
  }) : null;
  if (inViewObserver) inViewObserver.observe(section);
  else inView = true;

  window.addEventListener('scroll', wake, { passive: true });

  // Re-measure on resize; only switch modes when the breakpoint actually changes
  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (section.classList.contains('is-timeline')) {
        measure();
        render(current);
      }
    }, 150);
  });
  desktopQuery.addEventListener('change', applyMode);
  reducedQuery.addEventListener('change', applyMode);

  // Clip widths depend on the webfont, so measure once it is ready
  applyMode();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(applyMode);
})();
