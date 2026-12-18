(() => {
  const DATA = JSON.parse(document.getElementById('project-data').textContent);
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cards = Array.from(document.querySelectorAll('.case'));
  const filterButtons = Array.from(document.querySelectorAll('.filter-tab-btn'));
  const emptyNote = document.getElementById('projects-empty');

  // ---------- Pinned stacking: the card underneath shrinks and darkens as the next one arrives ----------
  const PIN_TOP = 104;
  let ticking = false;

  function updateStack() {
    ticking = false;
    const pinned = window.innerWidth > 768 && !reducedMotion;
    const visible = cards.filter((c) => !c.hidden);
    visible.forEach((card, i) => {
      card.style.zIndex = String(10 + i);
      const next = visible[i + 1];
      if (!pinned || !next) {
        card.style.transform = '';
        card.style.setProperty('--card-shade', '0');
        return;
      }
      const distance = next.getBoundingClientRect().top - PIN_TOP;
      const zone = window.innerHeight - PIN_TOP;
      const progress = Math.min(1, Math.max(0, 1 - distance / zone));
      card.style.transform = `scale(${(1 - progress * 0.05).toFixed(4)})`;
      card.style.setProperty('--card-shade', (progress * 0.45).toFixed(3));
    });
  }

  function requestStack() {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(updateStack);
    }
  }

  window.addEventListener('scroll', requestStack, { passive: true });
  window.addEventListener('resize', requestStack, { passive: true });
  updateStack();

  // ---------- Filters ----------
  function countFor(filter) {
    return cards.filter((c) => filter === 'all' || c.dataset.category.split(' ').includes(filter)).length;
  }

  filterButtons.forEach((btn) => {
    const count = countFor(btn.dataset.filter);
    btn.querySelector('.filter-count').textContent = String(count);
    if (!count) btn.hidden = true;

    btn.addEventListener('click', () => {
      const filter = btn.dataset.filter;
      filterButtons.forEach((b) => {
        const on = b === btn;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      let shown = 0;
      cards.forEach((card) => {
        const match = filter === 'all' || card.dataset.category.split(' ').includes(filter);
        card.hidden = !match;
        if (match) shown++;
      });
      emptyNote.hidden = shown > 0;
      requestStack();
    });
  });

  // ---------- Detail dialog ----------
  const overlay = document.getElementById('case-modal-overlay');
  const dialog = overlay.querySelector('.case-modal-card');
  const closeBtn = document.getElementById('modal-close-btn');
  const el = (id) => document.getElementById(id);
  let lastTrigger = null;

  function fillList(list, items, className) {
    list.textContent = '';
    items.forEach((text) => {
      const li = document.createElement('li');
      if (className) li.className = className;
      li.textContent = text;
      list.append(li);
    });
  }

  function openProject(id, trigger) {
    const data = DATA[id];
    if (!data) return;
    lastTrigger = trigger || null;

    el('modal-header-img').src = data.image;
    el('modal-header-img').alt = data.alt;
    el('modal-title').textContent = data.title;
    el('modal-meta').textContent = `${data.role} · ${data.year}`;
    el('modal-desc').textContent = data.overview;
    el('modal-impact').textContent = data.how;
    fillList(el('modal-tags'), data.pieces);
    fillList(el('modal-stack'), data.stack, 'clip');

    const link = el('modal-link');
    if (data.link) {
      link.href = data.link.href;
      link.textContent = data.link.label;
      link.hidden = false;
    } else {
      link.hidden = true;
    }

    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => overlay.classList.add('active'));
    dialog.scrollTop = 0;
    dialog.focus();
  }

  function closeProject() {
    if (overlay.hidden) return;
    overlay.classList.remove('active');
    document.body.style.overflow = '';
    const finish = () => {
      overlay.hidden = true;
      if (lastTrigger) lastTrigger.focus();
    };
    if (reducedMotion) finish();
    else setTimeout(finish, 250);
  }

  cards.forEach((card) => {
    const button = card.querySelector('.case-open');
    card.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      openProject(card.dataset.project, button);
    });
  });

  closeBtn.addEventListener('click', closeProject);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) closeProject(); });

  document.addEventListener('keydown', (e) => {
    if (overlay.hidden) return;
    if (e.key === 'Escape') {
      closeProject();
      return;
    }
    // Keep Tab inside the dialog
    if (e.key === 'Tab') {
      const focusables = Array.from(dialog.querySelectorAll('button, a[href]:not([hidden])'));
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  // ---------- Arriving from a home-page card (projects.html#carpool) ----------
  const target = location.hash && document.getElementById(location.hash.slice(1));
  if (target && target.classList.contains('case')) {
    target.classList.add('is-target');
    setTimeout(() => target.classList.remove('is-target'), 2400);
  }

  // ---------- Shared chrome: mobile menu, back to top, IST clock ----------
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
  if (backToTop) backToTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' }));

  const clock = document.getElementById('studio-time-text');
  function updateClock() {
    const time = new Date().toLocaleTimeString('en-US', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true });
    clock.textContent = `Jaipur time: ${time} IST`;
  }
  if (clock) {
    updateClock();
    setInterval(updateClock, 30000);
  }
})();
