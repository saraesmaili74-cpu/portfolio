(() => {
  const tabs = Array.from(document.querySelectorAll(".works-tab"));
  const cards = Array.from(document.querySelectorAll(".works-card"));
  const panel = document.querySelector(".works-collection");
  const grid = document.querySelector(".works-grid");
  const sortBar = document.querySelector(".works-sort-bar");
  const dateSort = document.querySelector("#works-date-sort");
  if (!tabs.length || !cards.length) return;

  const isWorksPage = document.body.classList.contains("works-page");

  const visualVideos = Array.from(document.querySelectorAll("[data-visual-loop]"));
  // Visual concept videos autoplay whenever their tab is open; they pause when
  // another tab is chosen or the browser tab is hidden. Clicking a video
  // pauses / resumes it, so visitors can always stop the motion.
  const userPaused = new WeakSet();
  const syncVisualVideos = () => {
    visualVideos.forEach((video) => {
      const card = video.closest(".works-card");
      const shouldPlay = card && !card.hidden && !document.hidden && !userPaused.has(video) && !(lightbox && lightbox.open);
      if (shouldPlay) {
        video.muted = true;
        if (video.preload !== "auto") video.preload = "auto";
        const attempt = video.play();
        if (attempt) attempt.catch(() => video.addEventListener("canplay", () => syncVisualVideos(), { once: true }));
      } else {
        video.pause();
      }
    });
  };
  // Clicking a visual concept opens it larger in a lightbox.
  let lightbox = null;
  const openLightbox = (video) => {
    const card = video.closest(".works-card");
    const title = card?.querySelector("h2")?.textContent.trim() || "";
    if (!lightbox) {
      lightbox = document.createElement("dialog");
      lightbox.className = "video-lightbox";
      lightbox.setAttribute("aria-label", "Visual concept");
      lightbox.innerHTML = `<div class="video-lightbox-frame">
        <button type="button" class="video-lightbox-close" aria-label="Close">×</button>
        <video muted loop playsinline autoplay controls></video>
        <p class="video-lightbox-title"></p>
      </div>`;
      document.body.append(lightbox);
      const cleanup = () => {
        if (!document.documentElement.classList.contains("has-video-lightbox")) return; // already done
        const big = lightbox.querySelector("video");
        big.pause();
        big.removeAttribute("src");
        big.load();
        document.documentElement.classList.remove("has-video-lightbox");
        syncVisualVideos();
        lightbox.returnFocus?.focus();
      };
      const close = () => { if (lightbox.open) lightbox.close(); cleanup(); };
      lightbox.querySelector(".video-lightbox-close").addEventListener("click", close);
      // click on the dark backdrop (outside the frame) closes
      lightbox.addEventListener("click", (event) => { if (event.target === lightbox) close(); });
      // Esc
      lightbox.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
      lightbox.addEventListener("close", cleanup);
    }
    const big = lightbox.querySelector("video");
    big.src = video.currentSrc || video.querySelector("source")?.src || "";
    big.poster = video.poster;
    big.dataset.shape = card?.dataset.shape || "";
    const ratio = (Number(video.getAttribute("width")) || 16) / (Number(video.getAttribute("height")) || 9);
    big.style.setProperty("--ar", String(ratio));
    lightbox.querySelector(".video-lightbox-title").textContent = title;
    lightbox.returnFocus = video.closest(".visual-concept-media");
    visualVideos.forEach((v) => v.pause()); // only the big one plays
    document.documentElement.classList.add("has-video-lightbox");
    lightbox.showModal();
    big.currentTime = video.currentTime || 0;
    big.play().catch(() => {});
  };

  if (visualVideos.length) {
    visualVideos.forEach((video) => {
      const media = video.closest(".visual-concept-media");
      const title = video.closest(".works-card")?.querySelector("h2")?.textContent.trim() || "visual concept";
      media.setAttribute("role", "button");
      media.setAttribute("tabindex", "0");
      media.setAttribute("aria-label", `Open ${title} larger`);
      media.addEventListener("click", () => openLightbox(video));
      media.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openLightbox(video); }
      });
    });
    document.addEventListener("visibilitychange", syncVisualVideos);
  }

  const originalOrder = new Map(cards.map((card, index) => [card, index]));

  const sortCards = () => {
    if (!grid || !dateSort) return;
    const direction = dateSort.value === "newest" ? -1 : 1;
    const caseStudies = cards.filter((card) => card.dataset.workCategory === "case-study" && !card.classList.contains("works-card-empty"));
    caseStudies.sort((a, b) => {
      const aStart = Number(a.dataset.workStartYear);
      const bStart = Number(b.dataset.workStartYear);
      if (!aStart || !bStart) return aStart ? -1 : bStart ? 1 : originalOrder.get(a) - originalOrder.get(b);
      if (aStart !== bStart) return (aStart - bStart) * direction;
      const endYear = (card) => card.dataset.workEndYear === "present" ? Infinity : Number(card.dataset.workEndYear || card.dataset.workStartYear);
      return (endYear(a) - endYear(b)) * direction || originalOrder.get(a) - originalOrder.get(b);
    });
    const templates = cards.filter((card) => card.dataset.workCategory === "template");
    const placeholders = cards.filter((card) => card.classList.contains("works-card-empty"));
    const visuals = cards.filter((card) => card.dataset.workCategory === "visual-concept");
    grid.append(...caseStudies, ...templates, ...visuals, ...placeholders);
  };

  const labels = {
    "case-study": "case studies",
    template: "templates",
    "visual-concept": "visual concepts"
  };

  const applyFilter = (filter, updateHash = true) => {
    const selected = labels[filter] ? filter : "case-study";
    tabs.forEach((tab) => {
      const isSelected = tab.dataset.filter === selected;
      tab.classList.toggle("is-active", isSelected);
      tab.setAttribute("aria-selected", String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
    });
    cards.forEach((card) => {
      card.hidden = card.dataset.workCategory !== selected;
    });
    if (sortBar) sortBar.hidden = selected !== "case-study";
    if (grid) grid.classList.toggle("is-visual-concepts", selected === "visual-concept");
    syncVisualVideos();
    if (panel) panel.setAttribute("aria-labelledby", `works-tab-${selected}`);
    // Only the standalone works page keeps the tab in its URL.
    if (updateHash && isWorksPage) history.replaceState(null, "", `#${selected}`);
  };

  // "See related projects" on the timeline: show only that role's projects,
  // with a small bar to go back to everything.
  const relatedBar = document.createElement("div");
  relatedBar.className = "works-related-bar";
  relatedBar.hidden = true;
  relatedBar.innerHTML = '<span class="works-related-text"><span>Related to</span> <b></b></span><button type="button" class="works-related-clear">Show all projects</button>';
  if (grid) grid.before(relatedBar);
  relatedBar.querySelector(".works-related-clear").addEventListener("click", () => {
    relatedBar.hidden = true;
    applyFilter("case-study", false);
  });
  const cardKey = (card) => card.querySelector(".works-card-media")?.getAttribute("href") || "";
  const showRelated = (list, label) => {
    const wanted = list.split(",").map((s) => s.trim()).filter(Boolean);
    if (!wanted.length) { relatedBar.hidden = true; applyFilter("case-study", false); return; }
    tabs.forEach((tab) => { tab.classList.remove("is-active"); tab.setAttribute("aria-selected", "false"); tab.tabIndex = tab.dataset.filter === "case-study" ? 0 : -1; });
    cards.forEach((card) => {
      card.hidden = card.classList.contains("works-card-empty") || !(wanted.includes(cardKey(card)) || wanted.includes(card.dataset.workCategory));
    });
    if (sortBar) sortBar.hidden = true;
    if (grid) grid.classList.remove("is-visual-concepts");
    const faLabel = document.documentElement.lang === "fa" && window.SITE_FA && window.SITE_FA[label];
    relatedBar.querySelector("b").textContent = faLabel || label;
    relatedBar.hidden = false;
    syncVisualVideos();
  };
  document.querySelectorAll(".timeline-cta[data-related]").forEach((cta) => {
    cta.addEventListener("click", (event) => {
      event.preventDefault();
      showRelated(cta.dataset.related, cta.dataset.relatedLabel || "");
      document.getElementById("works")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    });
  });
  // choosing a tab again ends the related view
  tabs.forEach((tab) => tab.addEventListener("click", () => { relatedBar.hidden = true; }));

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => applyFilter(tab.dataset.filter));
    tab.addEventListener("keydown", (event) => {
      let next;
      if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
      else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = tabs.length - 1;
      else return;
      event.preventDefault();
      tabs[next].focus();
      applyFilter(tabs[next].dataset.filter);
    });
  });
  if (dateSort) dateSort.addEventListener("change", sortCards);
  window.addEventListener("hashchange", () => {
    const hash = window.location.hash.slice(1);
    if (labels[hash]) applyFilter(hash, false);
  });
  sortCards();
  applyFilter(isWorksPage ? window.location.hash.slice(1) : "case-study", false);
})();
