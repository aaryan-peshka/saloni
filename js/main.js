/* =========================================================
   Saloni Studio — interactions
   Scroll-driven reveals, pinned gallery, ritual, reviews.
   ========================================================= */
(() => {
  'use strict';

  const doc = document;
  const root = doc.documentElement;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  /* ── split display type into word masks ─────────────── */
  function splitWords(el) {
    const base = parseInt(el.dataset.delay || '0', 10);
    el.style.setProperty('--base', `${base}ms`);
    let i = 0;
    const frag = doc.createDocumentFragment();

    Array.from(el.childNodes).forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        node.textContent.split(/(\s+)/).forEach((chunk) => {
          if (!chunk.trim()) {
            if (chunk) frag.appendChild(doc.createTextNode(' '));
            return;
          }
          const word = doc.createElement('span');
          word.className = 'word';
          const inner = doc.createElement('span');
          inner.textContent = chunk;
          inner.style.setProperty('--i', String(i++));
          word.appendChild(inner);
          frag.appendChild(word);
        });
      } else {
        frag.appendChild(node.cloneNode(true));
      }
    });

    el.replaceChildren(frag);
  }

  doc.querySelectorAll('[data-split]').forEach(splitWords);

  /* ── scroll reveal ──────────────────────────────────── */
  const revealTargets = doc.querySelectorAll('.reveal, [data-reveal], [data-split]');

  revealTargets.forEach((el) => {
    const delay = el.dataset.d;
    if (delay) el.style.setProperty('--d', `${delay}ms`);
  });

  let pendingReveals = Array.from(revealTargets);

  if (reduceMotion) {
    pendingReveals.forEach((el) => el.classList.add('is-in'));
    pendingReveals = [];
  } else if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        });
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.08 }
    );
    revealTargets.forEach((el) => io.observe(el));
  }

  /* geometry sweep: keeps reveals working even if an observer callback is
     delayed (or the document is backgrounded while it loads) */
  function sweepReveals() {
    if (!pendingReveals.length) return;
    const h = window.innerHeight;
    if (h < 120) return;
    pendingReveals = pendingReveals.filter((el) => {
      const r = el.getBoundingClientRect();
      // still below the fold: wait for its turn
      if (r.top > h * 0.92) return true;
      // in view, or already scrolled past: never leave content hidden
      el.classList.add('is-in');
      return false;
    });
  }

  /* ── header, progress, active nav ───────────────────── */
  const header = doc.getElementById('siteHeader');
  const bar = doc.getElementById('scrollBar');
  const navLinks = Array.from(doc.querySelectorAll('.nav a'));
  const sections = navLinks
    .map((a) => doc.querySelector(a.getAttribute('href')))
    .filter(Boolean);

  let lastY = window.scrollY;
  let ticking = false;

  function onScroll() {
    const y = window.scrollY;

    header.classList.toggle('is-scrolled', y > 24);
    if (!doc.body.classList.contains('nav-open')) {
      header.classList.toggle('is-hidden', y > 480 && y > lastY + 4);
      if (y < lastY - 4 || y < 480) header.classList.remove('is-hidden');
    }
    lastY = y;

    const max = root.scrollHeight - window.innerHeight;
    if (bar) bar.style.transform = `scaleX(${max > 0 ? clamp(y / max, 0, 1) : 0})`;

    let current = null;
    const probe = y + window.innerHeight * 0.42;
    sections.forEach((sec) => {
      if (sec.offsetTop <= probe) current = sec;
    });
    navLinks.forEach((a) => {
      a.classList.toggle('is-current', current && a.getAttribute('href') === `#${current.id}`);
    });

    tick();
  }

  /* ── parallax ───────────────────────────────────────── */
  const parallaxEls = Array.from(doc.querySelectorAll('[data-parallax]')).map((el) => ({
    el,
    speed: parseFloat(el.dataset.parallax) || 0,
  }));

  function applyParallax() {
    if (reduceMotion || window.innerWidth < 720) return;
    const vh = window.innerHeight;
    parallaxEls.forEach(({ el, speed }) => {
      const rect = el.getBoundingClientRect();
      if (rect.bottom < -200 || rect.top > vh + 200) return;
      const mid = rect.top + rect.height / 2 - vh / 2;
      el.style.transform = `translate3d(0, ${(-mid * speed).toFixed(1)}px, 0)`;
    });
  }

  /* ── ritual steps ───────────────────────────────────── */
  const ritualImages = Array.from(doc.querySelectorAll('.ritual-stack img'));
  const ritualStepEls = Array.from(doc.querySelectorAll('.ritual-step'));
  const ritualIndex = doc.getElementById('ritualIndex');
  const ritualSection = doc.getElementById('ritual');
  let ritualCurrent = 0;

  function setRitual(idx) {
    if (idx === ritualCurrent) return;
    ritualCurrent = idx;
    ritualStepEls.forEach((s, i) => s.classList.toggle('is-active', i === idx));
    ritualImages.forEach((img, i) => img.classList.toggle('is-active', i === idx));
    if (ritualIndex) ritualIndex.textContent = String(idx + 1).padStart(2, '0');
  }

  function syncRitual() {
    if (!ritualStepEls.length || !ritualSection) return;
    const r = ritualSection.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) return;
    const mid = window.innerHeight * 0.5;
    let best = ritualCurrent;
    let bestDist = Infinity;
    ritualStepEls.forEach((step, i) => {
      const b = step.getBoundingClientRect();
      const d = Math.abs(b.top + b.height / 2 - mid);
      if (d < bestDist) { bestDist = d; best = i; }
    });
    setRitual(best);
  }

  /* ── pinned horizontal gallery ──────────────────────── */
  const stage = doc.getElementById('galleryStage');
  const track = doc.getElementById('galleryTrack');
  const gProgress = doc.getElementById('galleryProgress');
  let galleryDistance = 0;
  let galleryPinned = false;

  function sizeGallery() {
    if (!stage || !track) return;
    galleryPinned = window.innerWidth > 900 && !reduceMotion;
    if (!galleryPinned) {
      stage.style.height = '';
      track.style.transform = '';
      if (gProgress) gProgress.style.transform = 'scaleX(0)';
      galleryDistance = 0;
      return;
    }
    galleryDistance = Math.max(0, track.scrollWidth - window.innerWidth);
    stage.style.height = `${Math.round(window.innerHeight + galleryDistance)}px`;
  }

  function moveGallery() {
    if (!galleryPinned || !stage || !track) return;
    const rect = stage.getBoundingClientRect();
    const total = stage.offsetHeight - window.innerHeight;
    if (total <= 0) return;
    const p = clamp(-rect.top / total, 0, 1);
    track.style.transform = `translate3d(${(-p * galleryDistance).toFixed(1)}px, 0, 0)`;
    if (gProgress) gProgress.style.transform = `scaleX(${p})`;
  }

  /* ── counters ───────────────────────────────────────── */
  const counters = Array.from(doc.querySelectorAll('[data-count]'));

  function runCounter(el) {
    const target = parseFloat(el.dataset.count);
    const decimals = parseInt(el.dataset.decimals || '0', 10);
    const start = performance.now();
    const dur = 1400;

    function step(now) {
      const t = clamp((now - start) / dur, 0, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      const value = target * eased;
      el.textContent =
        decimals > 0
          ? value.toFixed(decimals)
          : Math.round(value).toLocaleString('en-IN');
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  if ('IntersectionObserver' in window && !reduceMotion) {
    const cIO = new IntersectionObserver(
      (entries, obs) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          runCounter(entry.target);
          obs.unobserve(entry.target);
        });
      },
      { threshold: 0.6 }
    );
    counters.forEach((el) => cIO.observe(el));
  }

  /* ── rAF loop for scroll-linked effects ─────────────── */
  function tick() {
    if (doc.hidden) {
      applyParallax();
      moveGallery();
      sweepReveals();
      syncRitual();
      return;
    }
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      applyParallax();
      moveGallery();
      sweepReveals();
      syncRitual();
      ticking = false;
    });
  }

  /* ── reviews carousel ───────────────────────────────── */
  const revTrack = doc.getElementById('reviewTrack');
  const revPrev = doc.getElementById('revPrev');
  const revNext = doc.getElementById('revNext');

  if (revTrack) {
    const cardStep = () => {
      const card = revTrack.querySelector('.review');
      if (!card) return 320;
      const gap = parseFloat(getComputedStyle(revTrack).columnGap || '16') || 16;
      return card.getBoundingClientRect().width + gap;
    };

    const scrollByCard = (dir) => {
      revTrack.scrollBy({ left: dir * cardStep(), behavior: reduceMotion ? 'auto' : 'smooth' });
    };

    revPrev?.addEventListener('click', () => scrollByCard(-1));
    revNext?.addEventListener('click', () => scrollByCard(1));
    revTrack.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); scrollByCard(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); scrollByCard(-1); }
    });

    let dragging = false;
    let startX = 0;
    let startScroll = 0;
    let moved = 0;

    revTrack.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      dragging = true;
      moved = 0;
      startX = e.clientX;
      startScroll = revTrack.scrollLeft;
      revTrack.classList.add('is-dragging');
      revTrack.setPointerCapture(e.pointerId);
    });

    revTrack.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      moved = Math.abs(dx);
      revTrack.scrollLeft = startScroll - dx;
    });

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      revTrack.classList.remove('is-dragging');
      if (e && e.pointerId !== undefined && revTrack.hasPointerCapture(e.pointerId)) {
        revTrack.releasePointerCapture(e.pointerId);
      }
    };
    revTrack.addEventListener('pointerup', endDrag);
    revTrack.addEventListener('pointercancel', endDrag);
    revTrack.addEventListener('pointerleave', endDrag);
    revTrack.addEventListener('click', (e) => {
      if (moved > 6) { e.preventDefault(); e.stopPropagation(); }
    });
  }

  /* ── magnetic buttons ───────────────────────────────── */
  if (finePointer && !reduceMotion) {
    doc.querySelectorAll('.magnetic').forEach((btn) => {
      let raf = null;
      btn.addEventListener('pointermove', (e) => {
        const r = btn.getBoundingClientRect();
        const x = (e.clientX - r.left - r.width / 2) * 0.18;
        const y = (e.clientY - r.top - r.height / 2) * 0.28;
        if (raf) cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          btn.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        });
      });
      btn.addEventListener('pointerleave', () => {
        if (raf) cancelAnimationFrame(raf);
        btn.style.transform = '';
      });
    });
  }

  /* ── nav overlay ────────────────────────────────────── */
  const burger = doc.getElementById('burger');
  const overlay = doc.getElementById('navOverlay');
  const overlayClose = doc.getElementById('overlayClose');
  const overlayLinks = Array.from(overlay ? overlay.querySelectorAll('a') : []);

  const isOpen = () => doc.body.classList.contains('nav-open');

  function openNav() {
    doc.body.classList.add('nav-open', 'is-locked');
    burger.setAttribute('aria-expanded', 'true');
    burger.setAttribute('aria-label', 'Close menu');
    overlay.removeAttribute('inert');
    window.setTimeout(() => overlayLinks[1]?.focus({ preventScroll: true }), 420);
  }

  function closeNav(restoreFocus = true) {
    if (!isOpen()) return;
    doc.body.classList.remove('nav-open', 'is-locked');
    burger.setAttribute('aria-expanded', 'false');
    burger.setAttribute('aria-label', 'Open menu');
    overlay.setAttribute('inert', '');
    if (restoreFocus) burger.focus({ preventScroll: true });
  }

  burger?.addEventListener('click', () => (isOpen() ? closeNav() : openNav()));
  overlayClose?.addEventListener('click', () => closeNav());

  overlayLinks.forEach((link) => {
    link.addEventListener('click', () => {
      if (link.getAttribute('href')?.startsWith('#')) closeNav(false);
    });
  });

  doc.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeNav();
    if (e.key !== 'Tab' || !isOpen()) return;
    const focusables = overlay.querySelectorAll('a[href], button');
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && doc.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && doc.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth > 1024 && isOpen()) closeNav(false);
  });

  /* ── misc ───────────────────────────────────────────── */
  const year = doc.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  /* ── boot ───────────────────────────────────────────── */
  let resizeTimer = null;
  const handleResize = () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      sizeGallery();
      tick();
    }, 150);
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', handleResize);

  if ('ResizeObserver' in window && track) {
    const ro = new ResizeObserver(() => {
      sizeGallery();
      tick();
    });
    ro.observe(track);
  }

  if (doc.fonts?.ready) {
    doc.fonts.ready.then(() => {
      sizeGallery();
      tick();
    });
  }

  window.addEventListener('load', () => {
    sizeGallery();
    onScroll();
    window.setTimeout(sweepReveals, 260);
  });

  sizeGallery();
  onScroll();
  window.setTimeout(sweepReveals, 120);

  // safety net: whatever happens with observers or scroll events, never leave
  // content hidden after a jump, an anchor load or a very quick scroll
  const revealSweep = window.setInterval(() => {
    sweepReveals();
    if (!pendingReveals.length) window.clearInterval(revealSweep);
  }, 400);
  window.setTimeout(() => window.clearInterval(revealSweep), 12000);
  window.addEventListener('hashchange', () => {
    window.setTimeout(() => { sweepReveals(); tick(); }, 320);
  });
  if (window.location.hash) window.setTimeout(sweepReveals, 500);
})();
