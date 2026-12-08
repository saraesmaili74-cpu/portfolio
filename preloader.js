/* Preloader, after mutoscope.framer.website: on the first page of a visit the
 * site's own name is written by hand across the middle of the hero's paper
 * grid, a pen nib (the accent blue) riding the stroke; then the role settles
 * in at the bottom and the whole sheet lifts away to reveal the page.
 *
 * The <head> of every page adds `is-preloading` to <html> before anything
 * paints (only on the first page of a visit, and never for reduced motion),
 * so the cover is up from the first frame; this file draws on top of it and
 * takes it down again. reveal.js waits for the `preloader:done` event.
 */
(() => {
  const root = document.documentElement;
  if (!root.classList.contains("is-preloading")) return;

  const fa = root.lang === "fa";
  const name = fa ? "سارا اسماعیلی" : "Sara Esmaeili";
  const role = fa ? "طراح محصول · پورتفولیو ۲۰۲۶" : "Product designer · Portfolio 2026";

  const el = document.createElement("div");
  el.className = "preloader";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `
    <div class="preloader-sig">
      <img class="preloader-avatar" src="assets/sara-avatar-full.webp" alt="" width="256" height="256" />
      <div class="preloader-pen"><span>${name}</span><i class="preloader-nib"></i></div>
    </div>
    <div class="preloader-role">${role}</div>
    <div class="preloader-line"><i></i></div>`;
  document.body.append(el);

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    try { sessionStorage.setItem("pl-seen", "1"); } catch {}
    el.classList.add("is-leaving");
    root.classList.remove("is-preloading");
    window.dispatchEvent(new Event("preloader:done"));
    setTimeout(() => el.remove(), 1100);
  };

  // Write once the handwriting font is in (never wait more than 0.9s for it).
  const fontReady = document.fonts && !fa
    ? Promise.race([document.fonts.load('600 64px "Caveat"'), new Promise((r) => setTimeout(r, 900))])
    : Promise.resolve();
  const loaded = new Promise((r) => (document.readyState === "complete" ? r() : window.addEventListener("load", r, { once: true })));

  fontReady.then(() => {
    el.classList.add("is-writing"); // 1.5s stroke, see CSS
    setTimeout(() => el.classList.add("is-said"), 1300);
    // hold the finished signature a beat, but not past a slow page much
    Promise.all([new Promise((r) => setTimeout(r, 2300)), Promise.race([loaded, new Promise((r) => setTimeout(r, 1800))])]).then(finish);
  });

  // Never trap anyone behind the cover.
  setTimeout(finish, 5000);
  el.addEventListener("click", finish);
})();
