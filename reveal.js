/* Entrance animations, inspired by varen.framer.website:
 *  - headlines: each word rises in from blurred, low and slightly rotated
 *  - cards & media: fade in while rising 60px, staggered among siblings
 *  - text blocks: a gentler 30px rise
 *  - small badges / logos / tags: pop in from small with a little spin
 *
 * Everything is temporary: once an element has played, its classes and any
 * word wrappers are removed again, so translations (fa.js), hover states and
 * the existing layout behave exactly as before. Visitors who ask for reduced
 * motion see the page without any of this.
 */
(() => {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!("IntersectionObserver" in window)) return;

  const SKIP = ".site-header, .mobile-nav, .hero-magnifier, .video-lightbox, .skills-ticker, .site-image-viewer, [aria-hidden='true'], .visually-hidden";

  const GROUPS = [
    // [selector, effect]
    ["main h1, main h2:not(.works-card h2):not(.faq-item h2), .footer-cta h2", "words"],
    [".works-card, .faq-item, .experience-timeline > li, .showcase-card, .archive-card, .contact-card, .contact-links a, main figure, .case-hero-media, .about-portrait, .process-figure", "rise"],
    ["main p, .section-index, .hero-actions, .works-controls, .works-sort-bar, .footer-cta > p, .footer-cta-action, main h3, main h4, main li:not(.experience-timeline > li)", "soft"],
    [".hero-avatar, .tools-list > li, .capability-tags > li, .tag-list > li, .footer-spin-badge, .footer-cta-bubble, .case-hero-statement > span", "pop"],
  ];

  const claimed = new Set();
  const targets = [];
  for (const [selector, effect] of GROUPS) {
    document.querySelectorAll(selector).forEach((el) => {
      if (claimed.has(el) || el.closest(SKIP)) return;
      // nested inside something that already animates as a whole: let the parent carry it
      for (const other of claimed) if (other.contains(el) && other !== el) return;
      claimed.add(el);
      targets.push([el, effect]);
    });
  }

  // Stagger siblings that enter together.
  const siblingIndex = (el) => {
    const parent = el.parentElement;
    if (!parent) return 0;
    let i = 0;
    for (const child of parent.children) {
      if (child === el) break;
      if (claimed.has(child)) i++;
    }
    return Math.min(i, 6);
  };

  const POP_ROTATIONS = [-24, 18, -12, 28, -30, 12, 20, -8];

  const splitWords = (el) => {
    // Swap each text node for one span per word; keep the original nodes so
    // they can be put back untouched afterwards.
    const swaps = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.nodeValue.trim() && !n.parentElement.closest("video, svg, [aria-hidden='true']") ? 1 : 2),
    });
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
    let w = 0;
    for (const node of nodes) {
      const frag = document.createDocumentFragment();
      const spans = [];
      node.nodeValue.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.append(part); return; }
        const s = document.createElement("span");
        s.className = "rv-word";
        s.textContent = part;
        s.style.transitionDelay = `${Math.min(w, 14) * 55}ms`;
        w++;
        spans.push(s);
        frag.append(s);
      });
      const marker = document.createComment("rv");
      node.replaceWith(marker);
      marker.after(frag);
      swaps.push({ node, marker, spans });
    }
    return { swaps, count: w };
  };

  const restoreWords = (swaps) => {
    for (const { node, marker, spans } of swaps) {
      // remove the spans and any whitespace between them, then put the original back
      let next = marker.nextSibling;
      const last = spans[spans.length - 1];
      while (next) {
        const after = next.nextSibling;
        const done = next === last;
        next.remove();
        if (done) break;
        next = after;
      }
      marker.replaceWith(node);
    }
  };

  const prepare = (el, effect) => {
    const delay = siblingIndex(el) * 90;
    if (effect === "words") {
      const { swaps, count } = splitWords(el);
      if (!count) { el.classList.add("rv", "rv-soft"); el.style.setProperty("--rv-delay", `${delay}ms`); return { el, effect: "soft" }; }
      el.classList.add("rv-words");
      return { el, effect, swaps, duration: 900 + Math.min(count, 14) * 55 };
    }
    el.classList.add("rv", `rv-${effect}`);
    el.style.setProperty("--rv-delay", `${delay}ms`);
    if (effect === "pop") el.style.setProperty("--rv-rot", `${POP_ROTATIONS[siblingIndex(el) % POP_ROTATIONS.length]}deg`);
    return { el, effect, duration: delay + (effect === "pop" ? 900 : 1000) };
  };

  const finish = (state) => {
    const { el, effect, swaps } = state;
    if (effect === "words") {
      restoreWords(swaps);
      el.classList.remove("rv-words", "rv-in");
    } else {
      el.classList.remove("rv", `rv-${effect}`, "rv-in");
      el.style.removeProperty("--rv-delay");
      el.style.removeProperty("--rv-rot");
    }
  };

  const states = new Map();
  // Hold everything while the preloader covers the page; it fires
  // `preloader:done` as it lifts, and whatever is on screen then plays.
  const isCovered = () => document.documentElement.classList.contains("is-preloading");
  window.addEventListener("preloader:done", () => schedule());
  const play = (target) => {
    if (isCovered()) return;
    const state = states.get(target);
    if (!state || state.played) return;
    state.played = true;
    io.unobserve(target);
    target.classList.add("rv-in");
    setTimeout(() => finish(state), (state.duration || 1000) + 200);
  };
  const io = new IntersectionObserver((entries) => {
    entries.forEach(({ target, isIntersecting }) => { if (isIntersecting) play(target); });
  }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });

  // Safety net: fast scrolling or jumping to a section can skip past an
  // element without it ever being reported as visible. Anything that is on
  // screen or already above it gets revealed.
  let pending = false;
  const sweep = () => {
    pending = false;
    const limit = window.innerHeight * 0.94;
    for (const [el, state] of states) {
      if (state.played || el.closest("[hidden]")) continue;
      const r = el.getBoundingClientRect();
      if (r.height && r.top < limit) play(el);
    }
  };
  const schedule = () => { if (!pending) { pending = true; setTimeout(sweep, 120); } };
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  window.addEventListener("hashchange", schedule);
  window.addEventListener("load", schedule);

  document.documentElement.classList.add("rv-ready");
  for (const [el, effect] of targets) {
    const state = prepare(el, effect);
    states.set(el, state);
    io.observe(el);
  }
  schedule();

  // Elements revealed while hidden (e.g. cards in another works tab) would
  // never intersect; show them straight away when their tab opens.
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".works-tab")) return;
    setTimeout(() => {
      document.querySelectorAll(".works-card.rv:not(.rv-in)").forEach((card) => {
        if (!card.hidden) { io.unobserve(card); io.observe(card); }
      });
      schedule();
    }, 0);
  });
})();
