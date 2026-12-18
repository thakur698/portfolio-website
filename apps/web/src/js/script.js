(() => {
  const TOTAL_FRAMES = 240;
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  const loader = document.getElementById('loader');
  const loaderBar = document.getElementById('loader-bar');

  // Image storage and loading state
  const frames = new Array(TOTAL_FRAMES);
  const isLoaded = new Array(TOTAL_FRAMES).fill(false);
  let loadedCount = 0;

  // Animation & interpolation state
  let targetProgress = 0;
  let currentProgress = 0;
  const ease = 0.085; // Butter-smooth interpolation coefficient
  let currentFrameIndex = -1;
  let needsRedraw = false;

  // Build frame file path
  function getFramePath(index) {
    const frameNum = String(index + 1).padStart(3, '0');
    return `assets/frames/ezgif-frame-${frameNum}.jpg`;
  }

  // Cover image draw calculation
  function drawCoverImage(img) {
    if (!img) return;

    const cw = canvas.width;
    const ch = canvas.height;
    const iw = img.naturalWidth || img.width || 1920;
    const ih = img.naturalHeight || img.height || 1080;

    const scale = Math.max(cw / iw, ch / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (cw - dw) * 0.5;
    const dy = (ch - dh) * 0.5;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, dx, dy, dw, dh);
  }

  // Fallback to nearest loaded frame if current index is still buffering
  function getBestAvailableFrame(index) {
    if (isLoaded[index]) return frames[index];
    for (let offset = 1; offset < TOTAL_FRAMES; offset++) {
      const prev = index - offset;
      if (prev >= 0 && isLoaded[prev]) return frames[prev];
      const next = index + offset;
      if (next < TOTAL_FRAMES && isLoaded[next]) return frames[next];
    }
    return null;
  }

  function renderFrame(index) {
    const frame = getBestAvailableFrame(index);
    if (frame) {
      drawCoverImage(frame);
    }
  }

  // Handle window resizing and retina displays
  function handleResize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    needsRedraw = true;
  }

  window.addEventListener('resize', handleResize, { passive: true });
  handleResize();

  // Preload all frames
  function preloadImages() {
    // 1. Immediately load frame 0 for instant initial visual feedback
    const firstImg = new Image();
    firstImg.src = getFramePath(0);
    frames[0] = firstImg;
    firstImg.onload = () => {
      isLoaded[0] = true;
      loadedCount++;
      renderFrame(0);
      currentFrameIndex = 0;
    };

    // 2. Load all remaining frames
    for (let i = 0; i < TOTAL_FRAMES; i++) {
      if (i === 0) continue;

      const img = new Image();
      img.src = getFramePath(i);
      frames[i] = img;

      img.onload = () => {
        isLoaded[i] = true;
        loadedCount++;

        const percent = Math.round((loadedCount / TOTAL_FRAMES) * 100);
        if (loaderBar) {
          loaderBar.style.width = `${percent}%`;
        }

        if (loadedCount === TOTAL_FRAMES) {
          setTimeout(() => {
            if (loader) loader.classList.add('hidden');
          }, 250);
        }
      };

      img.onerror = () => {
        console.warn(`Failed to load frame ${i + 1}`);
      };
    }
  }

  // Compute scroll progress: cut the scroll animation where the footer ends
  function updateScrollTarget() {
    const footer = document.getElementById('site-footer');
    let maxAnimScroll;

    if (footer) {
      // Scroll animation completes smoothly at frame 240 as the user reaches the footer
      const footerTop = footer.offsetTop;
      maxAnimScroll = Math.max(1, footerTop - (window.innerHeight * 0.3));
    } else {
      maxAnimScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    }

    const scrollY = window.scrollY || window.pageYOffset || 0;
    targetProgress = Math.min(1, Math.max(0, scrollY / maxAnimScroll));
  }

  window.addEventListener('scroll', updateScrollTarget, { passive: true });

  // Main 60/120fps Animation Loop with linear interpolation (Lerp)
  function loop() {
    updateScrollTarget();

    const diff = targetProgress - currentProgress;
    if (Math.abs(diff) > 0.00002) {
      currentProgress += diff * ease;
    } else {
      currentProgress = targetProgress;
    }

    const frameIndex = Math.min(
      TOTAL_FRAMES - 1,
      Math.max(0, Math.round(currentProgress * (TOTAL_FRAMES - 1)))
    );

    if (frameIndex !== currentFrameIndex || needsRedraw) {
      renderFrame(frameIndex);
      currentFrameIndex = frameIndex;
      needsRedraw = false;
    }

    requestAnimationFrame(loop);
  }

  // Selected work: each image drifts slightly inside its frame as it crosses the viewport
  function initHomeProjectsParallax() {
    const items = Array.from(document.querySelectorAll('.work-item'));
    if (!items.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const states = items.map((item) => ({ media: item.querySelector('.work-media'), img: item.querySelector('.work-img'), y: 0 }));
    let visible = new Set();
    let rafId = 0;

    function frame() {
      rafId = 0;
      const vh = window.innerHeight;
      let moving = false;
      states.forEach((st) => {
        if (!visible.has(st.media)) return;
        const r = st.media.getBoundingClientRect();
        const progress = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2)));
        const target = progress * r.height * 0.06;
        st.y += (target - st.y) * 0.14;
        if (Math.abs(target - st.y) > 0.1) moving = true;
        st.img.style.transform = `translate3d(0, ${st.y.toFixed(2)}px, 0)`;
      });
      if (moving) rafId = requestAnimationFrame(frame);
    }

    const wake = () => { if (!rafId && visible.size) rafId = requestAnimationFrame(frame); };

    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => (e.isIntersecting ? visible.add(e.target) : visible.delete(e.target)));
      wake();
    }, { rootMargin: '120px 0px' });
    states.forEach((st) => io.observe(st.media));
    window.addEventListener('scroll', wake, { passive: true });
  }

  // Real-time Jaipur / IST studio clock in footer
  function updateStudioClock() {
    const timeEl = document.getElementById('studio-time-text');
    if (!timeEl) return;
    try {
      const now = new Date();
      const timeStr = now.toLocaleTimeString('en-US', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      });
      timeEl.textContent = `Jaipur Time: ${timeStr} IST`;
    } catch (e) {
      // fallback
    }
  }

  updateStudioClock();
  setInterval(updateStudioClock, 1000);

  // ====================================================
  // CONTACT FORM HANDLER (API INTEGRATION)
  // ====================================================
  function initContactForm() {
    const form = document.getElementById('contact-form');
    if (!form) return;

    const status = document.getElementById('form-status');
    const submitBtn = form.querySelector('.btn-submit');
    const submitLabel = form.querySelector('.btn-submit-label');
    const fields = {
      name: document.getElementById('scale-name'),
      email: document.getElementById('scale-email'),
      building: document.getElementById('scale-building'),
      timeline: document.getElementById('scale-timeline'),
      summary: document.getElementById('scale-summary')
    };

    function setStatus(text, kind) {
      status.textContent = text;
      status.classList.toggle('is-error', kind === 'error');
      status.classList.toggle('is-success', kind === 'success');
    }

    function validate() {
      const problems = [];
      const checks = [
        [fields.name, fields.name.value.trim() !== '', 'your name'],
        [fields.email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email.value.trim()), 'a valid email'],
        [fields.summary, fields.summary.value.trim() !== '', 'a few words about the project']
      ];
      checks.forEach(([field, ok, label]) => {
        field.setAttribute('aria-invalid', ok ? 'false' : 'true');
        if (!ok) problems.push({ field, label });
      });
      return problems;
    }

    Object.values(fields).forEach((field) => {
      field.addEventListener('input', () => field.removeAttribute('aria-invalid'));
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const problems = validate();
      if (problems.length) {
        setStatus(`Please add ${problems.map((p) => p.label).join(', ')}.`, 'error');
        problems[0].field.focus();
        return;
      }

      const message = [
        `What it is: ${fields.building.value}`,
        `When: ${fields.timeline.value}`,
        '',
        fields.summary.value.trim()
      ].join('\n');

      submitBtn.disabled = true;
      submitLabel.textContent = 'Sending…';
      setStatus('', null);

      try {
        // Local dev runs the Express backend on :5000; production uses the Vercel function
        const apiUrl = window.location.hostname === 'localhost' ? 'http://localhost:5000/api/contact' : '/api/contact';
        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: fields.name.value.trim(),
            email: fields.email.value.trim(),
            subject: `Portfolio: ${fields.building.value}`,
            message
          })
        });
        const data = await response.json().catch(() => ({}));

        if (response.ok && data.success) {
          setStatus('Thanks, your message is on its way. I usually reply within a day.', 'success');
          form.reset();
        } else {
          setStatus('The message didn’t send. Please try again, or email therealthakur.10@gmail.com.', 'error');
        }
      } catch (err) {
        setStatus('Couldn’t reach the server. Check your connection, or email therealthakur.10@gmail.com.', 'error');
      } finally {
        submitBtn.disabled = false;
        submitLabel.textContent = 'Send message';
      }
    });
  }

  // Mobile menu and back-to-top
  function initNavigation() {
    const toggle = document.getElementById('nav-toggle');
    const links = document.getElementById('nav-links');
    if (toggle && links) {
      const setOpen = (open) => {
        links.classList.toggle('is-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      };
      toggle.addEventListener('click', () => setOpen(!links.classList.contains('is-open')));
      links.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && links.classList.contains('is-open')) {
          setOpen(false);
          toggle.focus();
        }
      });
    }

    const backToTop = document.getElementById('back-to-top');
    if (backToTop) backToTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  // Initialize
  preloadImages();
  requestAnimationFrame(loop);
  initHomeProjectsParallax();
  initContactForm();
  initNavigation();
})();
