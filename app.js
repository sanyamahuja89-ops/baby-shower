"use strict";
(() => {
if (top !== self) { document.body.textContent = ""; return; } // never run inside someone else's page

const $ = id => document.getElementById(id), stage = $("stage"), film = $("film"), root = document.documentElement, scenes = [...document.querySelectorAll(".sc")];
let still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = (a, b, x) => (x = clamp((x - a) / (b - a), 0, 1), x * x * (3 - 2 * x));
let at = -1, auto = false, open = false;

root.classList.add("js"); root.classList.toggle("still", still); $("full").hidden = !still;
$("door").hidden = false; $("fonts").media = "all"; // fonts must never hold up the page
scenes.forEach(s => s.inert = true);
scenes[0].classList.add("live"); // painted behind the doors, so they open without a stall
const ready = s => s ? Promise.all([...s.querySelectorAll("img")].map(i => i.decode().catch(() => 0))) : 0;

/* ---- words write themselves, as if by a pen; screen readers still get whole lines ---- */
for (const s of scenes) {
  let n = 0;
  for (const p of s.querySelectorAll(".say,.name,.big,.cap,.det,.deva")) {
    const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), nodes = [];
    while (walk.nextNode()) if (!walk.currentNode.parentNode.closest("a")) nodes.push(walk.currentNode);
    for (const t of nodes) {
      const f = document.createDocumentFragment(), sr = document.createElement("span");
      sr.className = "sr"; sr.textContent = t.data; f.append(sr);
      for (const w of t.data.split(/(\s+)/)) {
        if (!w.trim()) { f.append(w); continue; }
        const o = document.createElement("span"); o.className = "wd"; o.ariaHidden = "true"; o.textContent = w;
        o.style.setProperty("--i", n); o.style.setProperty("--l", w.length); n += w.length; f.append(o);
      }
      t.replaceWith(f);
    }
    n += 5;
  }
  s.dataset.n = n;
}

/* ---- long names or a small phone: shrink the words a little, then the picture, until both fit ---- */
function fit() {
  for (const s of scenes) {
    const t = s.querySelector(".tx"), w = s.querySelector(".who,.jh"), H = s.clientHeight, free = w && +getComputedStyle(w).getPropertyValue("--free") || 0, head = () => w.offsetTop + w.offsetHeight * free, end = () => { const e = t.lastElementChild; return t.offsetTop + e.offsetTop + e.offsetHeight; };
    const words = [...t.querySelectorAll(".wd")], room = t.clientWidth - 2 * parseFloat(getComputedStyle(t).paddingLeft);
    let f = 1;
    s.style.removeProperty("--f"); s.style.removeProperty("--p");
    const over = () => words.some(w => w.offsetWidth > room * 1.04) || end() > (w ? head() + w.offsetHeight * .04 * (1 - free) : H * .86);
    while (over() && f > .8) s.style.setProperty("--f", f -= .04);
    if (w && end() > head()) s.style.setProperty("--p", Math.max(.5, (H - end()) / (H - head())));
    while (over() && f > .6) s.style.setProperty("--f", f -= .04);
  }
  measure();
}
document.fonts?.ready.then(fit); document.fonts?.addEventListener?.("loadingdone", fit); addEventListener("resize", fit);

/* ---- one walk through all scenes: the scroll position is the place on the walk, in seconds ---- */
const TURN = 2.8, last = scenes.length - 1, hold = scenes.map((s, i) => i === last ? 2.5 : (i ? 3 : 5.6) + s.dataset.n * .042), begin = [0], isReady = [];
hold.forEach((h, i) => begin.push(begin[i] + h + TURN));
const END = begin[last] + hold[last], len = () => roadLength;
$("road").style.height = END * 17.5 + "svh";
let roadLength = 1, X = 0, layers = [], running = false, before = 0, glide = null, quiet = 0, way = 1, finger = false, intro = 0, reach = null, pace = 0;

/* ---- the pictures are drawn on one canvas by the graphics chip; each has a depth (--z in the style sheet) and grows by its own amount as the guest walks ----
   without WebGL, or when the device asks for less movement, the plain pictures of the page simply fade into each other */
const cv = $("cv"), tex = {}, SWAY = [[".pl.b, .pl.d, .pl.f", 1.4, 8.5, 3], [".pl, .bn", 1.4, 7, 0], [".bo, .vi", 1.4, 6, 0], [".to", 2.2, 5, 0], [".la.m", 2.2, 3.2, 1.4], [".la.r", 2.2, 3.2, 2.3], [".la, .bk", 2.2, 3.2, 0], [".pea", .7, 6, 0]];
let gl = null, U, sharp = 1, slow = 0, beat = 0;
function measure() {
  const W = stage.clientWidth, H = stage.clientHeight;
  roadLength = film.scrollHeight - film.clientHeight; if (open) film.scrollTop = X / END * roadLength; // same place after the phone is turned
  layers = scenes.map(s => {
    const cy = H * (s.classList.contains("arch") ? .55 : .46);
    return [...s.querySelectorAll(".set > img, .set > .glow, .who, .tx")].map(e => {
      const c = getComputedStyle(e), [ox, oy] = c.transformOrigin.split(" ").map(parseFloat), w = e.offsetWidth, h = e.offsetHeight, x = e.offsetLeft - (e.matches(".who, .jh") ? w / 2 : 0), y = e.offsetTop;
      const top = y < H * .05, low = y + h > H * .9, full = e.matches(".wall") ? w * e.naturalHeight / e.naturalWidth : h; // the wall may be cropped at the sides, like object-fit: cover
      return { e, w, h, order: +c.zIndex || 0, name: e.matches(".glow") ? "glow" : (e.src || "").split("/").pop(), z: +c.getPropertyValue("--z") || 1, ox: x + ox, oy: y + oy, mx: w / 2 - ox, my: h / 2 - oy, cy, cy0: low ? Math.max(H, y + h) : top ? 0 : cy,
        min: top && low ? 1 : w > W ? .95 : 0, flip: e.matches(".r:not(.pea, .la, .ur, .sm), .pea.l") ? -1 : 1, u: full < h ? full / h : 1, lamp: e.matches(".la"),
        fade: e.matches(".tx") ? 2 : e.matches(".who, .jh, .glow, .far") ? 1 : 0, dim: e.matches(".far") ? .34 : 1, sway: SWAY.find(q => e.matches(q[0])) };
    }).sort((p, q) => p.order - q.order);
  });
  if (gl) { cv.width = W * sharp; cv.height = H * sharp; gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(U.S, W, H); }
  render();
}
function quad(name, x, y, w, h, turn, alpha, u = 1) {
  const t = tex[name]; if (!t || alpha < .004) return;
  gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform4f(U.B, x, y, w / 2, h / 2); gl.uniform4f(U.R, Math.cos(turn), Math.sin(turn), alpha, u); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
function render() {
  let now = 0; const draw = [];
  scenes.forEach((s, i) => {
    const t = X - begin[i], into = i ? clamp(t / TURN + 1, 0, 1) : 1, out = i < last ? clamp((t - hold[i]) / TURN, 0, 1) : 0, n = ease(0, 1, into), e = ease(0, 1, out), live = into > 0 && out < 1;
    if (into >= .5) now = i;
    if (into > .5 && !s.classList.contains("lit")) s.classList.toggle("quick", pace > 2.5); // scrolling fast: words appear with the scene instead of being written
    s.classList.toggle("live", live); s.classList.toggle("lit", open && (s.classList.contains("lit") && !fresh || into > .5));
    if (!live) return;
    s.style.opacity = gl ? "" : 1 - ease(.1, .9, e);
    if (gl) draw.push([i, e, -.35 * (i ? 1 - n : 1 - ease(0, 3.4, intro)) + .006 * clamp(t, 0, hold[i]) + .68 * e]);
    const l = layers[i].find(l => l.fade === 2), o = (i ? ease(.45, .8, into) : 1) * (1 - ease(.02, .24, e)), k = gl ? 1.2 / (1.2 - Math.min(.3, .68 * e)) : 1;
    l.e.style.visibility = o ? "" : "hidden"; l.e.style.opacity = o === 1 ? "" : o; l.e.style.transform = k > 1.001 ? "scale(" + k + ")" : "";
  });
  if (gl) for (const [i, e, cam] of draw.reverse()) { // the farther scene first
    const all = 1 - ease(.84, 1, e), W = stage.clientWidth, H = stage.clientHeight;
    quad("bg" + (i === 4 ? 1 : i === 6 ? 2 : 0), W / 2, H / 2, W, H, 0, 1 - ease(.2, .5, e));
    for (const l of layers[i]) {
      if (l.fade === 2) continue;
      const room = l.z - cam, k = room < .12 ? 9 : Math.max(l.min, l.z / room), al = all * l.dim * (l.fade ? 1 - ease(.06, .36, e) : 1 - ease(2.6, 5, k)), [, by, T, late] = l.sway || [0, 0, 1, 0];
      const r = -by * Math.cos((beat + late) / T * Math.PI) * Math.PI / 180 * l.flip, x = l.ox + (l.ox - W / 2) * (k - 1), y = l.oy + (l.oy - (k < 1 ? l.cy0 : l.cy)) * (k - 1), mx = l.mx * l.flip * k, my = l.my * k, C = Math.cos(r), S = Math.sin(r), gx = x + mx * C - my * S, gy = y + mx * S + my * C;
      if (l.lamp) quad("glow", gx, gy, l.w * k * 3, l.w * k * 3, 0, al * (.75 + .15 * Math.sin(beat * 2.2 + l.ox)));
      quad(l.name, gx, gy, l.w * k * l.flip, l.h * k, r, al, l.u);
    }
  }
  fresh = false;
  if (now !== at && open) {
    at = now; scenes.forEach((s, i) => { s.classList.toggle("on", i === at); s.inert = i !== at; });
    dots.forEach((d, k) => d.toggleAttribute("aria-current", k === at));
    if (pace < 2.5) setTimeout(petals, at ? 500 : 1500, at ? 10 : 16);
  }
}
/* start the canvas, then load the pictures scene by scene, one at a time */
let atDoor, turn = Promise.resolve();
const pictures = new Promise(r => atDoor = r);
async function paint() {
  const flat = () => { gl = null; root.classList.remove("gl"); scenes.forEach((s, i) => ready(s).then(() => isReady[i] = true)); atDoor(ready(scenes[0])); measure(); };
  try {
    if (still || !(gl = cv.getContext("webgl2", { alpha: false, antialias: false, powerPreference: "high-performance" }))) return flat();
    cv.addEventListener("webglcontextlost", flat);
    const p = gl.createProgram();
    for (const [k, src] of [[gl.VERTEX_SHADER, "#version 300 es\nuniform vec2 S;uniform vec4 B,R;out vec2 v;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1),q=(c*2.-1.)*B.zw;v=vec2(.5+(c.x-.5)*R.w,c.y);q=B.xy+vec2(q.x*R.x-q.y*R.y,q.x*R.y+q.y*R.x);gl_Position=vec4(q/S*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);}"],
      [gl.FRAGMENT_SHADER, "#version 300 es\nprecision mediump float;uniform sampler2D T;uniform vec4 R;in vec2 v;out vec4 o;void main(){o=texture(T,v,-.4)*R.z;}"]]) { const s = gl.createShader(k); gl.shaderSource(s, src.replace("uniform vec4 R;in", "uniform highp vec4 R;in")); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return flat();
    gl.useProgram(p); U = Object.fromEntries(["S", "B", "R"].map(n => [n, gl.getUniformLocation(p, n)]));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const put = (name, src, w) => {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); tex[name] = t;
    };
    const light = (name, sx, sy, cy, stops) => { const c = document.createElement("canvas"), x = c.getContext("2d"); c.width = c.height = 256; x.setTransform(256 * sx, 0, 0, 256 * sy, 128, 256 * cy); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); stops.forEach(([o, k]) => g.addColorStop(o, k)); x.fillStyle = g; x.fillRect(-9, -9, 18, 18); put(name, c); };
    light("bg0", .9, .5, .38, [[.2, "#fbfaf0"], [.7, "#eaf0da"], [1, "#d8e3c0"]]); light("bg1", .8, .46, .36, [[.15, "#fffaf0"], [.6, "#ffeed3"], [1, "#f8d8ae"]]); light("bg2", .9, .5, .4, [[.2, "#fcfbf1"], [.7, "#edf2de"], [1, "#d7e2bf"]]);
    light("glow", .5, .5, .5, [[0, "rgba(255,240,200,.85)"], [.9, "rgba(255,227,161,0)"]]);
    sharp = Math.min(devicePixelRatio, 2.5); root.classList.add("gl"); measure();
    for (const [i, s] of scenes.entries()) {
      const need = new Set([...s.querySelectorAll(".set > img, .who")].map(e => e.src).filter(u => !tex[u.split("/").pop()]));
      await Promise.all([...need].map(async u => { // unpacked side by side, away from the main thread, then handed over one per frame
        try { const b = await createImageBitmap(await (await fetch(u)).blob()); await (turn = turn.then(() => { if (gl) put(u.split("/").pop(), b); b.close(); return open && new Promise(requestAnimationFrame); })); } catch { } // a missing picture leaves a gap, never a stop
      }));
      if (!gl) return;
      isReady[i] = true; if (!open) render(); if (!i) atDoor();
    }
  } catch { flat(); }
}
let fresh = false;
function frame(ms) {
  const dt = Math.min(.05, (ms - before) / 1000 || 0); before = ms; // after a hiccup or a pause the walk goes on from the same place
  if (intro < 3.4) intro += dt;
  if (auto || glide) pace = 0;
  if (auto) {
    const i = begin.findLastIndex(b => b <= X), edge = begin[i] + hold[i];
    X = Math.min(X + dt, END); if (i < last && X > edge && X - dt <= edge && !isReady[i + 1]) X = edge; // never walk into an unfinished picture
    if (X >= END) auto = false;
    film.scrollTop = X / END * len();
  } else if (glide) {
    glide.t += dt / glide.d; X = glide.a + (glide.b - glide.a) * ease(0, 1, glide.t); film.scrollTop = X / END * len();
    if (glide.t >= 1) glide = null;
  } else {
    let to = clamp(film.scrollTop / len(), 0, 1) * END;
    if (reach && to !== clamp(to, ...reach)) film.scrollTop = (to = clamp(to, ...reach)) / END * len(); // even a hard flick goes one scene, never past one unseen
    const d = to - X, X0 = X;
    if (d) way = Math.sign(d);
    X = Math.abs(d) < .003 ? to : X + d * (1 - Math.exp(-dt * 9)); // soft follow, so wheel notches become one movement
    pace += (Math.abs(X - X0) / (dt || .016) - pace) * .2;
    quiet = finger || X !== to ? 0 : quiet + dt;
    if (quiet > .16) { // stopped between two scenes: finish the step
      const i = begin.findLastIndex(b => b <= X), p = (X - begin[i] - hold[i]) / TURN;
      if (i < last && p > .02 && p < .98) glideTo((aim = i + 1, p > (way > 0 ? .15 : .85)) ? begin[i + 1] + .1 : begin[i] + hold[i] - .1, 1.2);
    }
  }
  beat += dt; render();
  if (gl && open) { slow += dt > .03 ? 1 : slow > 0 ? -.5 : 0; if (slow > 30 && sharp > 1.2) { slow = 0; sharp *= .8; measure(); } } // a weaker phone: fewer dots, same movement
  if (gl || auto || glide || finger || intro < 3.4 || quiet < .3) requestAnimationFrame(frame); else running = false;
}
function wake() { quiet = 0; if (!running && open) { running = true; before = performance.now(); requestAnimationFrame(frame); } }
function glideTo(b, least = 1.5) { glide = { a: X, b, t: 0, d: still ? .01 : clamp(Math.abs(b - X) * .2, least, 2.8) }; wake(); }
const nav = $("nav"), dots = scenes.map((s, i) => { const b = document.createElement("button"); b.type = "button"; b.ariaLabel = s.getAttribute("aria-label"); b.onclick = () => { stop(); goto(i); }; nav.append(b); return b; });
let aim = 0;
const goto = i => { if (scenes[i]) { aim = i; glideTo(begin[i] + (i ? .1 : 0)); } }, step = d => { const from = glide ? aim : at; stop(); goto(from + d); };
const stop = () => { auto = false; glide = reach = null; $("cue").classList.remove("show"); };

film.addEventListener("scroll", wake, { passive: true });
film.addEventListener("wheel", e => { if (open && e.deltaY) stop(); }, { passive: true });
let x0 = 0, y0 = 0;
film.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; if (open && !e.target.closest("button, a")) { finger = true; stop(); reach = [at ? begin[at - 1] + .3 : 0, at < last ? begin[at + 1] + .6 : END]; wake(); } }, { passive: true });
for (const t of ["touchend", "touchcancel"]) film.addEventListener(t, e => {
  if (!finger) return; finger = false;
  const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
  if (t === "touchend" && Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? 1 : -1); // sideways swipe: a whole scene
}, { passive: true });
addEventListener("keydown", e => {
  const d = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 }[e.key];
  if (!d || !open) return; e.preventDefault(); step(d);
});
$("again").hidden = false; $("again").onclick = async () => {
  stop(); stage.classList.add("dip"); await sleep(still ? 0 : 600);
  film.scrollTop = X = 0; fresh = true; auto = !still; wake(); await sleep(60); stage.classList.remove("dip");
};
fit(); paint();

/* ---- petals ---- */
function petals(n) {
  if (still || document.hidden) return;
  const air = $("air"), R = Math.random;
  while (n-- && air.childElementCount < 34) {
    const p = document.createElement("i"), x = R();
    p.className = "pt p" + (R() * 3 | 0);
    for (const [k, v] of [["--x", (x < .5 ? x * .36 : 1 - (1 - x) * .36) * 100 + "%"], ["--d", 5 + R() * 5 + "s"], ["--w", R() * 1.6 + "s"], ["--s", .6 + R() * .8], ["--r", R() * 720 - 360 + "deg"], ["--m", R() * 14 - 7 + "cqw"]]) p.style.setProperty(k, v);
    p.onanimationend = () => p.remove(); air.append(p);
  }
}

/* ---- music: one original lullaby, looped without a seam ---- */
const PAD = .3, LOOP = 72 * 60 / 84, raw = fetch("song.m4a").then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);
let ac, master, muted = false;
const song = (async () => { // prepared early and silent: starting the sound system on the tap would freeze the doors
  await sleep(300);
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
  return ac.decodeAudioData(await raw);
})().catch(() => null);
async function music() {
  try {
    ac?.resume();
    const b = await song; if (!b) return;
    ac.resume();
    const s = ac.createBufferSource(); s.buffer = b;
    s.loop = true; s.loopStart = PAD; s.loopEnd = PAD + LOOP; s.connect(master); s.start(0, PAD);
    if (!muted) master.gain.setTargetAtTime(.8, ac.currentTime, .6);
    $("music").hidden = false;
  } catch { } // no sound on this device: everything else still works
}
$("music").onclick = () => { muted = !muted; $("music").ariaPressed = String(!muted); master.gain.setTargetAtTime(muted ? 0 : .8, ac.currentTime, .08); if (!muted) ac.resume(); };
document.addEventListener("visibilitychange", () => {
  if (ac && at >= 0) document.hidden ? ac.suspend() : ac.resume();
});

/* ---- the doors ---- */
$("full").onclick = () => { still = false; root.classList.remove("still"); gl = null; paint(); $("open").click(); }; // the guest asks for movement although the device prefers less
$("open").onclick = async () => {
  if ($("open").disabled) return;
  $("open").disabled = true; music();
  const lbl = $("open").lastElementChild, wait = setTimeout(() => lbl.textContent = "Opening…", 400);
  await Promise.race([pictures, sleep(15000)]); clearTimeout(wait); // open onto a finished picture, but never wait for ever
  $("door").classList.add("go"); nav.hidden = false; film.classList.add("open"); film.scrollTop = 0;
  X = 0; open = true; auto = !still; $("cue").classList.add("show"); wake();
  await sleep(still ? 0 : 2600); $("door").remove();
};

/* ---- countdown ---- */
const c = $("count");
if (c) (function tick() {
  const s = Math.floor((c.dataset.at - Date.now()) / 1000);
  if (!(s > 0)) { c.hidden = true; return; }
  c.hidden = false;
  [s / 86400, s / 3600 % 24, s / 60 % 60, s % 60].forEach((v, i) => c.children[i].firstChild.textContent = String(v | 0).padStart(2, "0"));
  setTimeout(tick, 1000);
})();
})();
