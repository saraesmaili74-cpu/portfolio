/* Water ripple on image hover, after the work cards on mutoscope.framer.website:
 * the pointer drags through a sheet of water lying over the picture, the
 * waves spread and settle, and the image is refracted through them.
 *
 * One WebGL2 canvas serves every image: it moves onto whichever image the
 * pointer is over, runs a small wave simulation (two ping-pong height
 * textures), and fades out once the water has gone still. Mouse/trackpad only;
 * nothing runs for touch screens, reduced motion, or browsers without WebGL2
 * float render targets.
 */
(() => {
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const SELECTOR = [
    ".works-card-media img",
    ".about-feature-media img",
    ".showcase-mockup img",
    ".visual-card img",
    ".case-page main figure img",
    ".case-page .case-hero img",
  ].join(",");
  const SIM_W = 300, SIM_H = 188;

  const canvas = document.createElement("canvas");
  canvas.className = "ripple-canvas";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: false, alpha: true, antialias: false });
  if (!gl || !gl.getExtension("EXT_color_buffer_float")) return;

  const VS = `#version 300 es
  in vec2 a; out vec2 v;
  void main(){ v = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }`;
  // wave step: height in .r, previous height in .g
  const SIM = `#version 300 es
  precision highp float;
  in vec2 v; out vec4 o;
  uniform sampler2D st; uniform vec2 texel; uniform vec4 seg; uniform float amp, asp;
  float segDist(vec2 p, vec2 a, vec2 b){
    vec2 pa = (p - a) * vec2(asp, 1.0), ba = (b - a) * vec2(asp, 1.0);
    float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
    return length(pa - ba * h);
  }
  void main(){
    vec2 s = texture(st, v).rg;
    float l = texture(st, v - vec2(texel.x, 0.0)).r, r = texture(st, v + vec2(texel.x, 0.0)).r;
    float u = texture(st, v + vec2(0.0, texel.y)).r, d = texture(st, v - vec2(0.0, texel.y)).r;
    float nh = (l + r + u + d) * 0.5 - s.g;
    nh *= 0.974;
    if (amp > 0.0) { float dd = segDist(v, seg.xy, seg.zw); nh -= amp * exp(-dd * dd / 0.0019); }
    o = vec4(nh, s.r, 0.0, 1.0);
  }`;
  // draw the picture refracted through the water
  const DRAW = `#version 300 es
  precision highp float;
  in vec2 v; out vec4 o;
  uniform sampler2D st, img; uniform vec2 texel, uvS, uvO; uniform float k, hov, t;
  void main(){
    float l = texture(st, v - vec2(texel.x, 0.0)).r, r = texture(st, v + vec2(texel.x, 0.0)).r;
    float u = texture(st, v + vec2(0.0, texel.y)).r, d = texture(st, v - vec2(0.0, texel.y)).r;
    vec2 g = vec2(r - l, u - d);
    vec2 br = vec2(sin(v.y * 8.0 + t * 0.7), cos(v.x * 6.0 - t * 0.55)) * 0.0007 * hov;
    vec2 uv = clamp(v + g * k + br, 0.0, 1.0);
    vec3 c = texture(img, uv * uvS + uvO).rgb;
    float sh = clamp(1.0 + (g.x + g.y) * 0.6, 0.94, 1.06);
    o = vec4(c * sh, 1.0);
  }`;
  const prog = (fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, "a");
    gl.linkProgram(p);
    return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
  };
  const sim = prog(SIM), draw = prog(DRAW);
  if (!sim || !draw) return;
  const U = (p, n) => gl.getUniformLocation(p, n);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const tex = [], fbo = [];
  for (let i = 0; i < 2; i++) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16F, SIM_W, SIM_H);
    for (const [p, val] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, p, val);
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return;
    tex.push(t); fbo.push(f);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

  const imgTex = gl.createTexture();
  let loadedSrc = "";
  const clearWater = () => {
    for (const f of fbo) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  let active = null;      // the <img> the water is on
  let cur = 0, raf = 0, hover = 0, still = 0;
  let last = null, next = null; // pointer in uv
  let fit = { s: [1, 1], o: [0, 0] };

  const coverFit = (img, w, h) => {
    // object-fit: cover, centered
    const iw = img.naturalWidth || w, ih = img.naturalHeight || h;
    const scale = Math.max(w / iw, h / ih);
    const sw = (w / scale) / iw, sh = (h / scale) / ih;
    return { s: [sw, sh], o: [(1 - sw) / 2, (1 - sh) / 2] };
  };

  const place = () => {
    if (!active) return;
    const parent = active.offsetParent || active.parentElement;
    if (canvas.parentElement !== parent) parent.append(canvas);
    const cs = getComputedStyle(active);
    canvas.style.left = active.offsetLeft + "px";
    canvas.style.top = active.offsetTop + "px";
    canvas.style.width = active.offsetWidth + "px";
    canvas.style.height = active.offsetHeight + "px";
    canvas.style.borderRadius = cs.borderRadius;
    canvas.style.transform = cs.transform === "none" ? "" : cs.transform;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(active.offsetWidth * dpr)), h = Math.max(1, Math.round(active.offsetHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    fit = cs.objectFit === "cover" ? coverFit(active, active.offsetWidth, active.offsetHeight) : { s: [1, 1], o: [0, 0] };
  };

  const attach = (img) => {
    if (active === img) return;
    if (!img.complete || !img.naturalWidth) return;
    try {
      gl.bindTexture(gl.TEXTURE_2D, imgTex);
      if (loadedSrc !== img.currentSrc) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        loadedSrc = img.currentSrc;
      }
    } catch { return; } // e.g. a cross-origin picture: leave it alone
    active = img;
    clearWater();
    last = next = null;
    place();
    canvas.classList.add("is-wet");
    if (!raf) raf = requestAnimationFrame(frame);
  };

  const frame = (now) => {
    raf = 0;
    if (!active) return;
    place();
    gl.viewport(0, 0, SIM_W, SIM_H);
    gl.useProgram(sim);
    gl.uniform2f(U(sim, "texel"), 1 / SIM_W, 1 / SIM_H);
    gl.uniform1f(U(sim, "asp"), active.offsetWidth / Math.max(1, active.offsetHeight));
    // two steps per frame keeps the waves lively at 60fps
    for (let step = 0; step < 2; step++) {
      const from = cur, to = 1 - cur;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo[to]);
      gl.bindTexture(gl.TEXTURE_2D, tex[from]);
      gl.uniform1i(U(sim, "st"), 0);
      if (step === 0 && next) {
        const a = last || next;
        gl.uniform4f(U(sim, "seg"), a[0], a[1], next[0], next[1]);
        const moved = Math.hypot(next[0] - a[0], next[1] - a[1]);
        gl.uniform1f(U(sim, "amp"), Math.min(0.22, 0.03 + moved * 3));
        last = next;
      } else {
        gl.uniform1f(U(sim, "amp"), 0);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      cur = to;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(draw);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex[cur]); gl.uniform1i(U(draw, "st"), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, imgTex); gl.uniform1i(U(draw, "img"), 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(U(draw, "texel"), 1 / SIM_W, 1 / SIM_H);
    gl.uniform2f(U(draw, "uvS"), fit.s[0], fit.s[1]);
    gl.uniform2f(U(draw, "uvO"), fit.o[0], fit.o[1]);
    gl.uniform1f(U(draw, "k"), 0.45);
    gl.uniform1f(U(draw, "hov"), hover);
    gl.uniform1f(U(draw, "t"), now / 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // once the pointer has left and the water is calm, step aside
    if (!hover) {
      still += 1;
      if (still > 90) { canvas.classList.remove("is-wet"); setTimeout(() => { if (!hover) { active = null; canvas.remove(); } }, 250); return; }
    } else still = 0;
    raf = requestAnimationFrame(frame);
  };

  const toUv = (img, e) => {
    const r = img.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height];
  };

  document.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const host = e.target.closest?.(SELECTOR.split(",").map((s) => s.replace(/ img$/, "")).join(","));
    let img = null;
    if (e.target.matches?.(SELECTOR)) img = e.target;
    else if (host) img = host.querySelector("img");
    else if (e.target === canvas) img = active;
    if (!img || !img.matches(SELECTOR) || img.closest("[aria-hidden='true'], .hero-magnifier")) {
      hover = 0;
      return;
    }
    if (img !== active) attach(img);
    if (img !== active) return;
    hover = 1;
    still = 0;
    next = toUv(img, e);
    if (!raf) raf = requestAnimationFrame(frame);
  }, { passive: true });
  document.addEventListener("pointerleave", () => { hover = 0; });
  window.addEventListener("scroll", () => { if (active) hover = 0; }, { passive: true });
})();
