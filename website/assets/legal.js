/* Nivrok Legal & Trust Centre — TOC scroll-spy & responsive helpers */
(() => {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));

  const tocLinks = $$('.legal-toc a[href^="#"], .toc-mobile a[href^="#"]');
  const seenIds = new Set();
  const sections = tocLinks
    .map((a) => {
      const id = a.getAttribute('href')?.slice(1);
      if (!id || seenIds.has(id)) return null;
      const el = document.getElementById(id);
      if (el) seenIds.add(id);
      return el;
    })
    .filter(Boolean);

  if (sections.length && 'IntersectionObserver' in window) {
    const byId = new Map();
    tocLinks.forEach((a) => {
      const id = a.getAttribute('href')?.slice(1);
      if (id) {
        const list = byId.get(id) || [];
        list.push(a);
        byId.set(id, list);
      }
    });

    let activeId = sections[0]?.id || '';
    const paint = (id) => {
      if (!id || id === activeId && $(`.legal-toc a[aria-current="location"]`)) return;
      activeId = id;
      tocLinks.forEach((a) => a.removeAttribute('aria-current'));
      (byId.get(id) || []).forEach((a) => a.setAttribute('aria-current', 'location'));
    };
    paint(activeId);

    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((en) => en.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length) paint(visible[0].target.id);
      },
      { rootMargin: '-96px 0px -55% 0px', threshold: [0, 0.25] }
    );
    sections.forEach((sec) => io.observe(sec));

    window.addEventListener(
      'scroll',
      () => {
        if (window.scrollY < 160 && sections[0]) paint(sections[0].id);
      },
      { passive: true }
    );
  }

  // Collapse mobile TOC drawer cleanly after picking a section
  const mobileToc = $('.toc-mobile');
  if (mobileToc) {
    mobileToc.addEventListener('click', (e) => {
      if (e.target.closest('a[href^="#"]')) {
        mobileToc.removeAttribute('open');
      }
    });
  }
})();
