/* Program2Video project page. Vanilla JS, no dependencies. Media and content come from data.js (window.P2V). */
(() => {
  "use strict";
  const D = window.P2V;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const CAT = { Layout: "--sp-blue", Camera: "--sp-cyan", Time: "--sp-indigo", Physics: "--sp-celery", Light: "--sp-yellow",
                Lens: "--sp-seafoam", Effects: "--sp-fuchsia", Facing: "--sp-orange" };

  // ------------------------------------------------------------------------------------------------ lazy, synchronised video
  // Videos carry data-src and a poster; they load near the viewport and pause when they leave it.
  const vids = new Set();
  function video(m) {
    const v = el("video");
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = "none";
    v.controls = true; v.disablePictureInPicture = true; v.setAttribute("controlslist", "nodownload noplaybackrate noremoteplayback");
    v.setAttribute("muted", ""); v.setAttribute("playsinline", "");
    if (m) { v.dataset.poster = m.p; v.dataset.src = m.v; }   // poster and video load only near the viewport
    vids.add(v);
    return v;
  }
  function load(v) { if (v.dataset.src && !v.src) v.src = v.dataset.src; }
  function showPoster(v) { if (v.dataset.poster && !v.poster) v.poster = v.dataset.poster; }
  function play(v) { load(v); const p = v.play(); if (p) p.catch(() => {}); }
  const vio = new IntersectionObserver((es) => {
    for (const e of es) {
      const v = e.target;
      if (e.isIntersecting) {
        showPoster(v);
        if (!v.dataset.hold) play(v); else if (!v.src && v.dataset.src) { v.preload = "none"; v.src = v.dataset.src; }
      } else if (!v.paused) v.pause();
    }
  }, { rootMargin: "200px 0px" });
  function watch(root = document) { $$("video", root).forEach((v) => { if (!v.dataset.watched) { v.dataset.watched = 1; vio.observe(v); } }); }
  // keep `follow` in step with `base` (same clip length)
  const PAIRS = [];   // synced (base, follow) pairs; each group gets one fullscreen button for all its videos
  function sync(base, follow) {
    PAIRS.push([base, follow]);
    const fix = () => { if (follow.readyState > 1 && Math.abs(follow.currentTime - base.currentTime) > 0.1) follow.currentTime = base.currentTime; };
    base.controls = true; base.setAttribute("controlslist", "nodownload noplaybackrate noremoteplayback"); base.disablePictureInPicture = true;
    base.addEventListener("timeupdate", fix); base.addEventListener("seeked", fix);
    base.addEventListener("play", () => { play(follow); fix(); });
    base.addEventListener("pause", () => { follow.pause(); fix(); });
    // the follower has its own controls too: pausing, playing or scrubbing it drives the group
    follow.addEventListener("pause", () => { if (!base.paused && follow.dataset.user) base.pause(); });
    follow.addEventListener("play", () => { if (base.paused && follow.dataset.user) play(base); });
    follow.addEventListener("seeked", () => { if (follow.dataset.user && base.readyState > 1 && Math.abs(base.currentTime - follow.currentTime) > 0.1) base.currentTime = follow.currentTime; });
    for (const ev of ["pointerdown", "keydown"]) follow.addEventListener(ev, () => { follow.dataset.user = 1; setTimeout(() => delete follow.dataset.user, 1500); });
  }
  const cell = (m, tag, cls) => { const d = el("div", "media"); const v = video(m); d.append(v); if (tag) d.append(el("span", "tag " + (cls || ""), tag)); return [d, v]; };

  // ------------------------------------------------------------------------------------------------ nav highlight
  const links = $$(".nav-links a");
  function onScroll() {
    let cur = null;
    for (const a of links) { const s = $(a.getAttribute("href")); if (s && s.getBoundingClientRect().top < innerHeight * 0.35) cur = a; }
    links.forEach((a) => a.classList.toggle("active", a === cur));
  }

  // ------------------------------------------------------------------------------------------------ compiler lab
  // An illustrative 2D "compiler": the author states causes (velocities, sizes, friction, height, spin, a clock);
  // the simulation derives contacts, pots, entries and splashes, draws a control-style video and reports events.
  const lab = (() => {
    const cv = $("#labCanvas"), g = cv.getContext("2d"), W = 1280, H = 720, HZ = 240, STEP = 4;
    const COL = { white: "#f2f2f2", red: "#f75c46", yellow: "#e6c200", blue: "#4b9cf5", cyan: "#36b6ec", green: "#4bcb64", orange: "#f29423" };
    const rad = (a) => a * Math.PI / 180;
    const f2 = (v) => v.toFixed(2), f1 = (v) => v.toFixed(1), dg = (v) => `${Math.round(v)}°`;
    let preset = "dive", P = {}, sim = null, t0 = performance.now(), mode = "freeze";
    function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

    // ---- code panel helpers
    const K = (s) => `<span class="k">"${s}"</span>`, S = (s) => `<span class="s">"${s}"</span>`, N = (s) => `<span class="n">${s}</span>`;
    const C = (s) => `<span class="c">${s}</span>`, Hh = (k, s) => `<span class="hot" data-k="${k}">${s}</span>`;

    const PRESETS = {
      pool: {
        T: 5,
        params: [
          { k: "wa", label: "white · angle", min: -40, max: 40, step: 0.5, value: 3.5, fmt: (v) => f1(v) + "°" },
          { k: "ws", label: "white · speed", min: 0.4, max: 4, step: 0.05, value: 2.8, fmt: (v) => f2(v) + " m/s" },
          { k: "ra", label: "red · angle", min: 100, max: 200, step: 0.5, value: 159, fmt: (v) => f1(v) + "°" },
          { k: "rs", label: "red · speed", min: 0, max: 3, step: 0.05, value: 2.0, fmt: (v) => f2(v) + " m/s" },
          { k: "d", label: "ball diameter", min: 40, max: 100, step: 1, value: 57, fmt: (v) => v + " mm" },
          { k: "mu", label: "cloth friction", min: 0.05, max: 0.8, step: 0.01, value: 0.25, fmt: (v) => f2(v) + " m/s²" },
        ],
        quick: [],
        note: "Top view. The white and the red ball are launched from different sides; the yellow ball is at rest. The compiler simulates rolling friction, ball contacts, cushions and pockets, and reports every contact and pot.",
        code: (p) => `${C("// three balls, one table, one collision group")}
{ ${K("table")}: { ${K("size")}: [${N("2.54")}, ${N("1.27")}],
             ${K("friction")}: ${Hh("mu", f2(p.mu))} },
  ${K("collide")}: [[${S("white")}, ${S("red")}, ${S("yellow")}]],
  ${K("defaults")}: { ${K("material")}: ${S("billiard")},
                ${K("diameter")}: ${Hh("d", (p.d / 1000).toFixed(3))} },
  ${K("entities")}: [
    { ${K("id")}: ${S("white")}, ${K("from")}: [${N("-0.80")}, ${N("-0.10")}],
      ${K("velocity")}: { ${K("speed")}: ${Hh("ws", f2(p.ws))}, ${K("angle")}: ${Hh("wa", f1(p.wa))} } },
    { ${K("id")}: ${S("red")}, ${K("from")}: [${N("0.80")}, ${N("-0.40")}],
      ${K("velocity")}: { ${K("speed")}: ${Hh("rs", f2(p.rs))}, ${K("angle")}: ${Hh("ra", f1(p.ra))} } },
    { ${K("id")}: ${S("yellow")}, ${K("from")}: [${N("0.20")}, ${N("0.15")}] } ] }`,
      },
      dive: {
        T: 5,
        params: [
          { k: "h", label: "platform height", min: 0.5, max: 10, step: 0.1, value: 5, fmt: (v) => f1(v) + " m" },
          { k: "run", label: "run-up speed", min: 0, max: 3, step: 0.05, value: 1.0, fmt: (v) => f2(v) + " m/s" },
          { k: "spin", label: "spin", min: 0, max: 1.5, step: 0.01, value: 0.38, fmt: (v) => f2(v) + " rev/s" },
          { k: "jump", label: "jump (vertical)", min: 0, max: 4, step: 0.05, value: 2.2, fmt: (v) => f2(v) + " m/s" },
        ],
        quick: [],
        note: "Side view. The swimmer leaves the platform with a run-up, a jump and a spin; gravity does the rest. The angle at entry decides the splash: a vertical entry rips into the water, a flat one throws water high. Raise the platform and everything gets faster.",
        code: (p) => `${C("// a dive from a platform into water")}
{ ${K("gravity")}: ${N("9.81")},
  ${K("entities")}: [
    { ${K("id")}: ${S("platform")}, ${K("space")}: ${S("world")},
      ${K("top")}: ${Hh("h", f1(p.h))} },
    { ${K("id")}: ${S("swimmer")}, ${K("on")}: ${S("platform")},
      ${K("material")}: ${S("body")},
      ${K("segments")}: [{ ${K("t")}: [${N("0.4")}, ${N("5")}], ${K("physics")}: {
        ${K("velocity")}: [${Hh("run", f2(p.run))}, ${Hh("jump", f2(p.jump))}],
        ${K("spin")}: ${Hh("spin", f2(p.spin))} } }] },
    { ${K("id")}: ${S("pool")}, ${K("material")}: ${S("water")},
      ${K("top")}: ${N("0")} } ] }`,
      },
      hoop: {
        T: 5,
        params: [
          { k: "dist", label: "distance to hoop", min: 2, max: 9, step: 0.05, value: 6.75, fmt: (v) => f2(v) + " m" },
          { k: "a", label: "release angle", min: 30, max: 75, step: 0.25, value: 52, fmt: (v) => f1(v) + "°" },
          { k: "v", label: "release speed", min: 5, max: 12, step: 0.02, value: 8.54, fmt: (v) => f2(v) + " m/s" },
          { k: "rel", label: "release height", min: 1.6, max: 3.2, step: 0.05, value: 2.2, fmt: (v) => f2(v) + " m" },
        ],
        quick: [],
        note: "Side view. A shooter releases the ball at an angle and speed; the compiler integrates the flight and resolves contacts with the front rim, back rim and backboard, then decides whether the ball drops through the hoop.",
        code: (p) => `${C("// a jump shot")}
{ ${K("gravity")}: ${N("9.81")},
  ${K("collide")}: [[${S("ball")}, ${S("rim")}, ${S("backboard")}]],
  ${K("entities")}: [
    { ${K("id")}: ${S("hoop")}, ${K("from")}: [${Hh("dist", f2(p.dist))}, ${N("3.05")}] },
    { ${K("id")}: ${S("ball")}, ${K("material")}: ${S("basketball")},
      ${K("from")}: [${N("0")}, ${Hh("rel", f2(p.rel))}],
      ${K("segments")}: [{ ${K("t")}: [${N("0.3")}, ${N("5")}], ${K("physics")}: {
        ${K("velocity")}: { ${K("speed")}: ${Hh("v", f2(p.v))},
                      ${K("angle")}: ${Hh("a", f1(p.a))} } } }] } ] }`,
      },
      fire: {
        T: 5,
        params: [
          { k: "fuse", label: "fuse", min: 0.4, max: 3.2, step: 0.01, value: 1.9, fmt: (v) => f2(v) + " s" },
          { k: "v", label: "launch speed", min: 10, max: 26, step: 0.1, value: 19, fmt: (v) => f1(v) + " m/s" },
          { k: "a", label: "launch tilt", min: 0, max: 30, step: 0.5, value: 8, fmt: (v) => f1(v) + "°" },
          { k: "n", label: "sparks per shell", min: 8, max: 64, step: 1, value: 36, fmt: (v) => String(v) },
          { k: "burst", label: "burst speed", min: 2, max: 10, step: 0.1, value: 6, fmt: (v) => f1(v) + " m/s" },
          { k: "wind", label: "wind", min: -6, max: 6, step: 0.1, value: 0, fmt: (v) => f1(v) + " m/s" },
          { k: "gap", label: "shell B delay", min: 0, max: 1.5, step: 0.05, value: 0.6, fmt: (v) => f2(v) + " s" },
        ],
        quick: [],
        note: "Two shells are launched from both sides and burst when their fuse runs out. The compiler knows each shell's apex, so the report says whether the burst is on time; the sparks then drift with the wind and fade.",
        code: (p) => `${C("// two shells, timed bursts")}
{ ${K("gravity")}: ${N("9.81")}, ${K("wind")}: ${Hh("wind", f1(p.wind))},
  ${K("entities")}: [${S("A")}, ${S("B")}].map((id, i) => ({
    ${K("id")}: id, ${K("from")}: [i ? ${N("1.2")} : ${N("-1.2")}, ${N("0")}],
    ${K("segments")}: [
      { ${K("t")}: [${N("0.3")} + i * ${Hh("gap", f2(p.gap))}, ${N("5")}], ${K("physics")}: {
          ${K("velocity")}: { ${K("speed")}: ${Hh("v", f1(p.v))},
                        ${K("tilt")}: i ? -${Hh("a", f1(p.a))} : ${Hh("a", f1(p.a))} } } },
      { ${K("after")}: ${Hh("fuse", f2(p.fuse))}, ${K("effect")}: ${S("burst")},
        ${K("count")}: ${Hh("n", p.n)}, ${K("speed")}: ${Hh("burst", f1(p.burst))} } ] })) }`,
      },
      bullet: {
        T: 5,
        params: [
          { k: "orbit", label: "camera orbit", min: -360, max: 360, step: 5, value: 180, fmt: (v) => Math.round(v) + "°" },
          { k: "tf", label: "freeze at (world)", min: 0.6, max: 3, step: 0.01, value: 1.83, fmt: (v) => f2(v) + " s" },
          { k: "L", label: "freeze length", min: 0, max: 2.5, step: 0.05, value: 1.8, fmt: (v) => f2(v) + " s" },
          { k: "dist", label: "camera distance", min: 3, max: 12, step: 0.1, value: 6, fmt: (v) => f1(v) + " m" },
          { k: "ch", label: "camera height", min: 0.3, max: 5, step: 0.05, value: 1.5, fmt: (v) => f2(v) + " m" },
          { k: "fov", label: "field of view", min: 25, max: 100, step: 1, value: 55, fmt: (v) => Math.round(v) + "°" },
        ],
        quick: [],
        note: "A 3D world of billboards: a skater runs and jumps a bench, a lamp and a bystander stand in front, a tree behind. Time freezes mid-air while the camera orbits. The compiler projects every entity, re-sorts depth and recomputes facing each frame, and reports depth swaps, entities leaving the frame and facing changes. Top right: the camera seen from above.",
        code: (p) => `${C("// bullet time: freeze the world, orbit the camera")}
{ ${K("camera")}: { ${K("target")}: ${S("jumper")}, ${K("distance")}: ${Hh("dist", f1(p.dist))},
              ${K("height")}: ${Hh("ch", f2(p.ch))}, ${K("fov")}: ${Hh("fov", Math.round(p.fov))},
    ${K("moves")}: [{ ${K("type")}: ${S("orbit")}, ${K("degrees")}: ${Hh("orbit", Math.round(p.orbit))},
                ${K("t")}: [${Hh("tf", f2(p.tf))}, ${N(f2(p.tf + Math.max(p.L, 1.5)))}] }] },
  ${K("time")}: { ${K("freeze")}: { ${K("at")}: ${Hh("tf", f2(p.tf))}, ${K("for")}: ${Hh("L", f2(p.L))} } },
  ${K("entities")}: [
    { ${K("id")}: ${S("jumper")}, ${K("space")}: ${S("world")}, ${K("facing")}: [${N(1)}, ${N(0)}, ${N(0)}],
      ${K("segments")}: [{ ${K("t")}: [${N(0)}, ${N(5)}], ${K("run")}: ${N(3)} },
                   { ${K("t")}: [${N(1.4)}, ${N(2.26)}], ${K("jump")}: ${N(4.2)} }] },
    { ${K("id")}: ${S("bench")}, ${K("from")}: [${N(-0.6)}, ${N(0)}, ${N(0)}] },
    { ${K("id")}: ${S("tree")},  ${K("from")}: [${N(2.6)}, ${N(0)}, ${N(2.6)}] },
    { ${K("id")}: ${S("lamp")},  ${K("from")}: [${N(-3)}, ${N(0)}, ${N(-2)}] },
    { ${K("id")}: ${S("bystander")}, ${K("from")}: [${N(1.3)}, ${N(0)}, ${N(-2.3)}] } ] }`,
      },
      drones: {
        T: 6.5,
        extra: { assign: "nearest" },
        params: [
          { k: "n", label: "drones", min: 12, max: 72, step: 1, value: 64, fmt: (v) => String(v) },
          { k: "tt", label: "transition time", min: 0.5, max: 1.2, step: 0.01, value: 1.0, fmt: (v) => f2(v) + " s" },
          { k: "stg", label: "stagger", min: 0, max: 0.4, step: 0.01, value: 0, fmt: (v) => f2(v) + " s" },
        ],
        quick: [],
        note: "A drone show: one entity with a count, four layouts and a stagger. The compiler expands it into one trajectory per drone, assigns each drone a target in the next formation, and checks the separation of every pair along the way. Each drone keeps its color, i.e. its identity, across formations. Minimising squared path lengths keeps synchronised paths apart; a stagger breaks the synchrony, and the report flags the resulting conflicts. Switch to fixed-order assignment and the paths cross.",
        code: (p) => `${C("// a drone show: one entity, many instances")}
{ ${K("entities")}: [{ ${K("id")}: ${S("drone")}, ${K("count")}: ${Hh("n", Math.round(p.n))},
    ${K("color")}: ${S("by index")}, ${K("assign")}: ${Hh("assign", `"${p.assign}"`)},
    ${K("segments")}: [
      { ${K("t")}: ${N(0)},                ${K("layout")}: ${S("grid")} },
      { ${K("after")}: ${N(0.3)}, ${K("layout")}: { ${K("circle")}: ${N(6.5)} } },
      { ${K("then")}: ${S("heart")} },
      { ${K("then")}: { ${K("text")}: ${S("P2V")} } } ],
    ${K("transition")}: { ${K("duration")}: ${Hh("tt", f2(p.tt))}, ${K("stagger")}: ${Hh("stg", f2(p.stg))},
                    ${K("ease")}: ${S("in-out")}, ${K("min_separation")}: ${N(0.3)} } }] }`,
      },
      domino: {
        T: 7,
        params: [
          { k: "n", label: "dominoes", min: 4, max: 16, step: 1, value: 13, fmt: (v) => String(Math.round(v)) },
          { k: "grow", label: "growth per domino", min: 1.0, max: 1.5, step: 0.01, value: 1.3, fmt: (v) => "×" + f2(v) },
          { k: "sp", label: "spacing / height", min: 0.15, max: 1.2, step: 0.01, value: 0.55, fmt: (v) => f2(v) },
          { k: "h0", label: "first domino height", min: 0.02, max: 0.2, step: 0.005, value: 0.05, fmt: (v) => f1(v * 100) + " cm" },
          { k: "push", label: "push", min: 0.5, max: 12, step: 0.1, value: 5, fmt: (v) => f1(v) + " rad/s" },
          { k: "gapAt", label: "remove domino #", min: 0, max: 16, step: 1, value: 0, fmt: (v) => (Math.round(v) ? "#" + Math.round(v) : "none") },
        ],
        quick: [],
        note: "Each domino is larger than the one before. The compiler simulates every contact: the impulse each falling domino passes on, whether that is enough to tip the next one over its edge, and dominoes leaning on each other. Remove one or widen the spacing and the report says exactly where and why the chain stops. The camera follows the front of the chain.",
        code: (p) => `${C("// domino amplification")}
{ ${K("camera")}: { ${K("follow")}: ${S("chain front")}, ${K("fit")}: ${S("height")} },
  ${K("entities")}: [{ ${K("id")}: ${S("domino")}, ${K("count")}: ${Hh("n", Math.round(p.n))},
    ${K("material")}: ${S("wood")}, ${K("size")}: { ${K("height")}: ${Hh("h0", (p.h0).toFixed(3))},
             ${K("grow")}: ${Hh("grow", f2(p.grow))}, ${K("aspect")}: ${N(0.18)} },
    ${K("layout")}: { ${K("row")}: ${S("x")}, ${K("gap")}: ${Hh("sp", f2(p.sp))} + ${S("× height")} },
    ${K("skip")}: [${Hh("gapAt", Math.round(p.gapAt) ? Math.round(p.gapAt) : "")}] }],
  ${K("collide")}: [[${S("domino*")}]],
  ${K("events")}: [{ ${K("t")}: ${N(0)}, ${K("push")}: ${S("domino[1]")}, ${K("spin")}: ${Hh("push", f1(p.push))} }] }`,
      },
      pendula: {
        T: 8,
        extra: { play: "highlights" },
        params: [
          { k: "N", label: "pendulums", min: 6, max: 24, step: 1, value: 16, fmt: (v) => String(Math.round(v)) },
          { k: "cyc", label: "realign every Γ", min: 10, max: 90, step: 1, value: 30, fmt: (v) => Math.round(v) + " s" },
          { k: "K", label: "swings of the longest per Γ", min: 8, max: 40, step: 1, value: 15, fmt: (v) => String(Math.round(v)) },
          { k: "amp", label: "amplitude", min: 4, max: 25, step: 0.5, value: 14, fmt: (v) => f1(v) + "°" },
        ],
        quick: [],
        note: "The program states the intent, not the lengths: N pendulums that realign every Γ seconds, the k-th swinging one more time per cycle than the one before. The compiler solves each length, predicts when the row splits into four, three and two groups, and writes a time warp that plays those moments in real time and fast-forwards between them, so a 30 s cycle fits an 8 s clip.",
        code: (p) => `${C("// a pendulum wave from intent")}
{ ${K("entities")}: [{ ${K("id")}: ${S("pendulum")}, ${K("count")}: ${Hh("N", Math.round(p.N))},
    ${K("solve")}: { ${K("length")}: { ${K("period")}: ${Hh("cyc", Math.round(p.cyc))} + ${S(" / (n + k)")},
                         ${K("n")}: ${Hh("K", Math.round(p.K))} } },
    ${K("physics")}: { ${K("pendulum")}: { ${K("amplitude")}: ${Hh("amp", f1(p.amp))} } } }],
  ${K("time")}: ${p.play === "real" ? `{ ${K("speed")}: ${N(1)} }` : `{ ${K("highlight")}: [${S("Γ/4")}, ${S("Γ/3")}, ${S("Γ/2")}, ${S("Γ")}],
            ${K("hold")}: ${N(1.15)}, ${K("between")}: ${S("fast-forward")}, ${K("fit")}: ${N(8)} }`} }`,
      },
      orbit: {
        T: 7,
        params: [
          { k: "a", label: "launch angle", min: 10, max: 80, step: 0.1, value: 57, fmt: (v) => f1(v) + "°" },
          { k: "v", label: "launch speed", min: 80, max: 260, step: 0.5, value: 120, fmt: (v) => f1(v / 10) + " km/s" },
          { k: "gm", label: "planet mass (GM)", min: 0.3, max: 3, step: 0.01, value: 1.2, fmt: (v) => "×" + f2(v) },
          { k: "u", label: "planet speed", min: 0, max: 120, step: 1, value: 60, fmt: (v) => f1(v / 10) + " km/s" },
          { k: "burn", label: "burn at closest approach", min: 0, max: 200, step: 1, value: 0, fmt: (v) => (v ? "−" + f1(v / 10) + " km/s" : "off") },
        ],
        quick: [],
        note: "A probe flies past a moving planet. The compiler integrates gravity, detects the closest approach, and fires the program's rule there: a retrograde burn. Passing behind the planet steals some of its momentum (a slingshot); passing in front brakes; burning at closest approach can capture the probe into orbit. The report gives the speed change, the impact, or the resulting orbit.",
        code: (p) => `${C("// gravity assist with an event-triggered burn")}
{ ${K("gravity")}: ${S("n-body")},
  ${K("entities")}: [
    { ${K("id")}: ${S("planet")}, ${K("mass")}: ${Hh("gm", f2(p.gm))}, ${K("radius")}: ${N(34)},
      ${K("velocity")}: [${Hh("u", f1(p.u / 10))}, ${N(0)}] },
    { ${K("id")}: ${S("probe")}, ${K("from")}: [${N(-560)}, ${N(-300)}],
      ${K("velocity")}: { ${K("speed")}: ${Hh("v", f1(p.v / 10))}, ${K("angle")}: ${Hh("a", f1(p.a))} },
      ${K("rules")}: [{ ${K("when")}: ${S("closest_approach(planet)")},
                 ${K("burn")}: { ${K("retrograde")}: ${Hh("burn", f1(p.burn / 10))} } }] } ] }`,
      },
      rube: {
        T: 5.5,
        params: [
          { k: "H", label: "ramp height", min: 0.02, max: 1.2, step: 0.01, value: 0.5, fmt: (v) => f2(v) + " m" },
          { k: "sp", label: "domino spacing", min: 0.06, max: 0.34, step: 0.005, value: 0.15, fmt: (v) => f1(v * 100) + " cm" },
          { k: "kick", label: "kicker angle", min: 10, max: 75, step: 0.25, value: 60, fmt: (v) => f1(v) + "°" },
          { k: "xc", label: "bucket position", min: 4.7, max: 5.5, step: 0.01, value: 4.95, fmt: (v) => f2(v) + " m" },
          { k: "cw", label: "counterweight", min: 0.3, max: 1.0, step: 0.01, value: 0.5, fmt: (v) => f2(v) + " kg" },
        ],
        quick: [],
        note: "A Rube Goldberg machine: ramp → dominoes → ball off the shelf → chute and kicker → bucket on a pulley → rising counterweight lifts a latch → hammer → bell → lamp. Every handoff is an event the compiler detects and uses to start the next mechanism; change one number and the report shows where the chain now breaks.",
        code: (p) => `${C("// a Rube Goldberg machine: each stage starts on the previous event")}
{ ${K("entities")}: [
    { ${K("id")}: ${S("ramp")}, ${K("height")}: ${Hh("H", f2(p.H))} },
    { ${K("id")}: ${S("ball A")}, ${K("on")}: ${S("ramp.top")}, ${K("physics")}: ${S("roll")} },
    { ${K("id")}: ${S("domino")}, ${K("count")}: ${N(5)}, ${K("gap")}: ${Hh("sp", f2(p.sp))} },
    { ${K("id")}: ${S("ball B")}, ${K("on")}: ${S("shelf.end")} },
    { ${K("id")}: ${S("chute")}, ${K("kicker")}: ${Hh("kick", f1(p.kick))} },
    { ${K("id")}: ${S("bucket")}, ${K("x")}: ${Hh("xc", f2(p.xc))}, ${K("pulley")}: { ${K("counterweight")}: ${Hh("cw", f2(p.cw))} } },
    { ${K("id")}: ${S("hammer")}, ${K("held_by")}: ${S("latch")} }, { ${K("id")}: ${S("bell")} },
    { ${K("id")}: ${S("lamp")}, ${K("type")}: ${S("light")}, ${K("on")}: ${N("false")} } ],
  ${K("collide")}: [[${S("ball A")}, ${S("domino*")}, ${S("ball B")}, ${S("chute")}, ${S("bucket")}]],
  ${K("rules")}: [
    { ${K("when")}: ${S("contact(counterweight, latch)")}, ${K("do")}: ${S("release(hammer)")} },
    { ${K("when")}: ${S("contact(hammer, bell)")},       ${K("do")}: ${S("lamp.on")} } ] }`,
      },
      time: {
        T: 5,
        params: [{ k: "f", label: "freeze at", min: 0.4, max: 2.0, step: 0.01, value: 0.95, fmt: (v) => f2(v) + " s" }],
        quick: [["freeze + rewind", { mode: "freeze" }], ["slow motion", { mode: "slow" }], ["ping-pong", { mode: "pingpong" }], ["real time", { mode: "real" }]],
        note: "The physics is solved once on the world clock. A time warp then maps video time to world time, so freezing, rewinding or slowing the shatter needs no new simulation, and every fragment follows the same clock.",
        code: (p) => `${C("// one simulation, many clocks")}
{ ${K("entities")}: [{ ${K("id")}: ${S("vase")},
     ${K("material")}: ${S("glass")},
     ${K("physics")}: { ${K("from")}: [${N("0")}, ${N("1.6")}] } }],
  ${K("time")}: ${warpCode(p.f)} }`,
      },
    };
    // quick settings (tuned so each tells a different story)
    PRESETS.pool.quick = [
      ["three-way, yellow potted", { wa: 3.5, ws: 2.8, ra: 159, rs: 2, d: 57, mu: 0.25 }],
      ["white 3° higher: all miss", { wa: 6.5, ws: 2.8, ra: 159, rs: 2, d: 57, mu: 0.25 }],
      ["same, bigger balls", { wa: 6.5, ws: 2.8, ra: 159, rs: 2, d: 95, mu: 0.25 }],
      ["sticky cloth", { wa: 3.5, ws: 2.8, ra: 159, rs: 2, d: 57, mu: 0.75 }],
    ];
    PRESETS.dive.quick = [
      ["1 m board", { h: 1, run: 1.0, spin: 0.55, jump: 2.6 }],
      ["5 m, head first", { h: 5, run: 1.0, spin: 0.38, jump: 2.2 }],
      ["10 m, 1½ somersaults", { h: 10, run: 1.0, spin: 0.87, jump: 2.2 }],
      ["belly flop", { h: 5, run: 1.0, spin: 0.19, jump: 2.2 }],
    ];
    PRESETS.bullet.quick = [
      ["freeze mid-air, 180°", { orbit: 180, tf: 1.83, L: 1.8, dist: 6, ch: 1.5, fov: 55 }],
      ["full 360°", { orbit: 360, tf: 1.83, L: 2.4, dist: 6, ch: 1.5, fov: 55 }],
      ["orbit without freezing", { orbit: 180, tf: 1.2, L: 0, dist: 6, ch: 1.5, fov: 55 }],
      ["low, wide, close", { orbit: -120, tf: 1.83, L: 1.8, dist: 3.6, ch: 0.4, fov: 90 }],
    ];
    PRESETS.drones.quick = [
      ["compiler assignment", { n: 64, tt: 1.0, stg: 0, assign: "nearest" }],
      ["fixed order", { n: 64, tt: 1.0, stg: 0, assign: "index" }],
      ["72 drones + stagger wave", { n: 72, tt: 1.0, stg: 0.4, assign: "nearest" }],
      ["16 drones", { n: 16, tt: 1.0, stg: 0, assign: "nearest" }],
    ];
    PRESETS.domino.quick = [
      ["×1.3: 5 cm → 1.2 m", { n: 13, grow: 1.3, sp: 0.55, h0: 0.05, push: 5, gapAt: 0 }],
      ["remove domino #7", { n: 13, grow: 1.3, sp: 0.55, h0: 0.05, push: 5, gapAt: 7 }],
      ["×1.5, tight spacing", { n: 13, grow: 1.5, sp: 0.3, h0: 0.05, push: 5, gapAt: 0 }],
      ["spacing too wide", { n: 13, grow: 1.3, sp: 1.1, h0: 0.05, push: 5, gapAt: 0 }],
    ];
    PRESETS.pendula.quick = [
      ["compiler highlights", { play: "highlights" }],
      ["real time", { play: "real" }],
      ["24 pendulums, 60 s", { N: 24, cyc: 60, K: 30, play: "highlights" }],
      ["8 pendulums", { N: 8, cyc: 20, K: 10, play: "highlights" }],
    ];
    PRESETS.orbit.quick = [
      ["slingshot (pass behind)", { a: 57, v: 120, gm: 1.2, u: 60, burn: 0 }],
      ["pass in front: brake", { a: 27, v: 140, gm: 1.2, u: 60, burn: 0 }],
      ["same pass + burn: captured", { a: 27, v: 140, gm: 1.2, u: 60, burn: 70 }],
      ["impact", { a: 20, v: 110, gm: 1.2, u: 60, burn: 0 }],
    ];
    PRESETS.rube.quick = [
      ["complete run", { H: 0.5, sp: 0.15, kick: 60, xc: 4.95, cw: 0.5 }],
      ["kicker 8° flatter", { H: 0.5, sp: 0.15, kick: 52, xc: 4.95, cw: 0.5 }],
      ["ramp too low", { H: 0.02, sp: 0.15, kick: 60, xc: 4.95, cw: 0.5 }],
      ["dominoes too far apart", { H: 0.5, sp: 0.32, kick: 60, xc: 4.95, cw: 0.5 }],
      ["heavy counterweight", { H: 0.5, sp: 0.15, kick: 60, xc: 4.95, cw: 0.8 }],
    ];
    PRESETS.hoop.quick = [
      ["swish", { dist: 6.75, a: 52, v: 8.54, rel: 2.2 }],
      ["+0.1 m/s: rims out", { dist: 6.75, a: 52, v: 8.64, rel: 2.2 }],
      ["in off the rim", { dist: 6.75, a: 52, v: 8.6, rel: 2.2 }],
      ["bank shot", { dist: 6.75, a: 52, v: 8.92, rel: 2.2 }],
    ];
    PRESETS.fire.quick = [
      ["at the apex", { fuse: 1.9, v: 19, a: 8, n: 36, burst: 6, wind: 0, gap: 0.6 }],
      ["early fuse", { fuse: 0.8, v: 19, a: 8, n: 36, burst: 6, wind: 0, gap: 0.6 }],
      ["late fuse, too low", { fuse: 3.0, v: 19, a: 8, n: 36, burst: 6, wind: 0, gap: 0.6 }],
      ["strong wind, big bursts", { fuse: 1.9, v: 19, a: 8, n: 64, burst: 9, wind: 5, gap: 0.3 }],
    ];
    function warpCode(v) {
      if (mode === "freeze") return `[[${N(0)},${N(0)}], [${Hh("f", f2(v))},${Hh("f", f2(v))}], [${N(f2(v + 1.6))},${Hh("f", f2(v))}], [${N(5)},${N(0)}]]`;
      if (mode === "slow") return `{ ${K("slow")}: ${N("0.25")}, ${K("around")}: ${Hh("f", f2(v))} }`;
      if (mode === "pingpong") return `{ ${K("pingpong")}: ${N("true")} }`;
      return `{ ${K("speed")}: ${N("1")} }`;
    }
    function warp(t) { // video time -> world time
      if (preset !== "time") return t;
      const p = P.f, T = 5;
      if (mode === "freeze") { if (t < p) return t; if (t < p + 1.6) return p; return p * (1 - (t - p - 1.6) / (T - p - 1.6)); }
      if (mode === "slow") { const a = Math.max(0, p - 0.25); return t < a ? t : Math.min(a + (t - a) * 0.25, T); }
      if (mode === "pingpong") return t < 2.5 ? t : 5 - t;
      return t;
    }

    // ---------------------------------------------------------------- pool
    const TL = 1.27, TW = 0.635;
    const POCKETS = [[-TL, -TW, "bottom-left"], [0, -TW, "bottom-middle"], [TL, -TW, "bottom-right"], [-TL, TW, "top-left"], [0, TW, "top-middle"], [TL, TW, "top-right"]];
    function simPool(p) {
      const T = 5, dt = 1 / HZ, r = p.d / 2000, e = 0.95, ec = 0.78, PR = 0.07;
      const v = (s, a) => [s * Math.cos(rad(a)), s * Math.sin(rad(a))];
      const B = [
        { id: "white", c: COL.white, x: -0.8, y: -0.1, v: v(p.ws, p.wa) },
        { id: "red", c: COL.red, x: 0.8, y: -0.4, v: v(p.rs, p.ra) },
        { id: "yellow", c: COL.yellow, x: 0.2, y: 0.15, v: [0, 0] },
      ].map((b) => ({ id: b.id, c: b.c, x: b.x, y: b.y, vx: b.v[0], vy: b.v[1], r, rot: 0, alive: true, cush: 0, moving: Math.hypot(...b.v) > 0 }));
      const ev = [], met = {}, frames = [];
      for (let i = 0; i <= T * HZ; i++) {
        const t = i * dt;
        for (const b of B) {
          if (!b.alive) continue;
          const sp = Math.hypot(b.vx, b.vy);
          if (sp > 0) { const f = Math.max(0, sp - p.mu * dt) / sp; b.vx *= f; b.vy *= f; if (f === 0 && b.moving) { b.moving = false; b.stopT = t; } }
          b.x += b.vx * dt; b.y += b.vy * dt; b.rot += sp / r * dt;
          for (const [px, py, name] of POCKETS) if (Math.hypot(b.x - px, b.y - py) < PR) {
            b.alive = false; ev.push({ t, kind: "hit", text: `<b>${b.id}</b> potted · ${name} at ${f2(t)} s` }); break;
          }
          if (!b.alive) continue;
          if (b.x > TL - r) { b.x = TL - r; b.vx = -Math.abs(b.vx) * ec; b.cush++; }
          if (b.x < -TL + r) { b.x = -TL + r; b.vx = Math.abs(b.vx) * ec; b.cush++; }
          if (b.y > TW - r) { b.y = TW - r; b.vy = -Math.abs(b.vy) * ec; b.cush++; }
          if (b.y < -TW + r) { b.y = -TW + r; b.vy = Math.abs(b.vy) * ec; b.cush++; }
        }
        for (let a = 0; a < B.length; a++) for (let c = a + 1; c < B.length; c++) {
          const A = B[a], Bb = B[c]; if (!A.alive || !Bb.alive) continue;
          const dx = Bb.x - A.x, dy = Bb.y - A.y, d = Math.hypot(dx, dy);
          if (d < 2 * r && d > 0) {
            const nx = dx / d, ny = dy / d, rv = (A.vx - Bb.vx) * nx + (A.vy - Bb.vy) * ny;
            if (rv > 0) {
              const j = (1 + e) * rv / 2; A.vx -= j * nx; A.vy -= j * ny; Bb.vx += j * nx; Bb.vy += j * ny; A.moving = Bb.moving = true;
              const key = A.id + Bb.id;
              if (!met[key]) { met[key] = 1; ev.push({ t, kind: "hit", text: `<b>contact</b> ${A.id} ↔ ${Bb.id} at ${f2(t)} s · ${f2(rv)} m/s`, at: [(A.x + Bb.x) / 2, (A.y + Bb.y) / 2] }); }
            }
            const o = 2 * r - d; A.x -= nx * o / 2; A.y -= ny * o / 2; Bb.x += nx * o / 2; Bb.y += ny * o / 2;
          }
        }
        if (i % STEP === 0) frames.push(B.filter((b) => b.alive).map((b) => ({ id: b.id, c: b.c, x: b.x, y: b.y, r: b.r, rot: b.rot })));
      }
      if (!Object.keys(met).length) ev.push({ t: 1.0, kind: "ok", text: `<b>no contact</b> · every ball misses the others` });
      for (const b of B) if (b.alive) ev.push({ t: b.stopT || T, kind: "ok", text: `<b>${b.id}</b> ${b.stopT ? `stops at ${f2(b.stopT)} s` : "still rolling at 5 s"} · ${b.cush} cushion${b.cush === 1 ? "" : "s"}` });
      return { frames, events: ev.sort((a, b) => a.t - b.t), rate: HZ / STEP, info: { met: Object.keys(met), potted: B.filter((b) => !b.alive).map((b) => b.id) } };
    }
    const PS = 440, pPx = (x, y) => [W / 2 + x * PS, H / 2 + 22 - y * PS];
    function drawPool(fr, k, tw) {
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      const [x0, y0] = pPx(-TL, TW), [x1, y1] = pPx(TL, -TW), m = 22;
      g.fillStyle = "#123d22"; g.fillRect(x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m);
      g.fillStyle = "#0b5a2c"; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      g.strokeStyle = "rgba(255,255,255,.06)"; g.lineWidth = 1;
      for (let x = -1; x <= 1; x += 0.25) { const [px] = pPx(x, 0); g.beginPath(); g.moveTo(px, y0); g.lineTo(px, y1); g.stroke(); }
      for (let y = -0.5; y <= 0.5; y += 0.25) { const [, py] = pPx(0, y); g.beginPath(); g.moveTo(x0, py); g.lineTo(x1, py); g.stroke(); }
      for (const [px, py] of POCKETS) { const [a, b] = pPx(px, py); g.fillStyle = "#000"; g.beginPath(); g.arc(a, b, 0.07 * PS * 0.75, 0, Math.PI * 2); g.fill(); }
      tracks(sim.frames, k, pPx);
      for (const b of sim.frames[k]) ball(b, pPx, PS);
      for (const e of sim.events) if (e.at && tw >= e.t && tw < e.t + 0.35) { const [x, y] = pPx(...e.at); burst(x, y, (tw - e.t) / 0.35); }
    }

    // ---------------------------------------------------------------- dive
    const BW = 0.45, BH = 1.8;
    function simDive(p) {
      const T = 5, dt = 1 / HZ, G = 9.81, take = 0.4, rnd = rng(7);
      const s = { x: -0.35, y: p.h + BH / 2, vx: 0, vy: 0, rot: 0, w: 0 };
      let state = "stand", entry = null; const drops = [], ev = [], frames = [], path = [];
      let apex = s.y, apexT = take;
      for (let i = 0; i <= T * HZ; i++) {
        const t = i * dt;
        if (state === "stand" && t >= take) { state = "air"; s.vx = p.run; s.vy = p.jump; s.w = p.spin * 360; ev.push({ t, kind: "ok", text: `<b>take-off</b> at ${f2(t)} s · ${f2(Math.hypot(p.run, p.jump))} m/s` }); }
        if (state === "air") {
          s.vy -= G * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.w * dt; if (s.y > apex) { apex = s.y; apexT = t; }
          if (s.y <= 0.25) {
            state = "water";
            const v = Math.hypot(s.vx, s.vy), th = ((s.rot % 360) + 360) % 360, m = th % 180, dev = Math.min(m, 180 - m), head = Math.cos(rad(th)) < 0;
            const flat = Math.sin(rad(dev));
            const n = Math.round(6 + v * 0.8 + 46 * flat * Math.min(1, v / 8));
            let top = 0;
            for (let q = 0; q < n; q++) {
              const u = rnd(), side = rnd() < 0.5 ? -1 : 1;
              const vy = v * (0.22 + 0.55 * flat) * (0.45 + 0.55 * u), vx = side * (0.3 + (0.8 + 2.4 * flat) * rnd()) + s.vx * 0.3;
              drops.push({ x: s.x + side * rnd() * (0.15 + 0.6 * flat), y: 0, vx, vy, r: 0.03 + 0.05 * rnd() * (0.4 + flat), live: true });
              top = Math.max(top, vy * vy / (2 * G));
            }
            entry = { t, x: s.x, v, dev, head, top };
            const kind = dev < 15 ? "clean, vertical entry" : dev < 45 ? "angled entry" : "flat entry";
            ev.push({ t, kind: "hit", text: `<b>enters water</b> ${dev > 60 ? "flat" : head ? "head first" : "feet first"} at ${f2(t)} s · ${f1(v)} m/s · ${Math.round(dev)}° off vertical` });
            ev.push({ t: t + 0.05, kind: dev < 15 ? "ok" : "hit", text: `<b>splash</b> ${n} drops, up to ${f2(top)} m · ${kind}` });
          }
        } else if (state === "water") {
          // drag, then buoyancy brings the swimmer back up; body turns upright, head above water, and bobs
          const k = Math.exp(-3.0 * dt), rest = -0.45, up = s.y < rest ? 5.5 : -9 * (s.y - rest);
          s.vx *= k; s.vy = s.vy * Math.exp((s.vy < 0 ? -5.5 - 14 * Math.sin(rad(entry.dev)) : -2.4) * dt) + up * dt; s.w *= Math.exp(-6 * dt);
          s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.w * dt;
          const target = Math.round(s.rot / 360) * 360; if (t - entry.t > 0.5) s.rot += (target - s.rot) * Math.min(1, 2.2 * dt);
          const low = s.y - Math.abs(Math.cos(rad(s.rot))) * BH / 2 - Math.abs(Math.sin(rad(s.rot))) * BW / 2;
          if (entry.deep === undefined || low < entry.deep) entry.deep = low;
          if (!entry.up && t - entry.t > 0.25 && ((s.vy > 0 && s.y > -0.55) || (entry.dev > 45 && t - entry.t > 0.9))) { entry.up = t; ev.push({ t, kind: "ok", text: `<b>surfaces</b> at ${f2(t)} s · ${f1(-entry.deep)} m deepest` }); }
        }
        for (const d of drops) if (d.live) { d.vy -= G * dt; d.x += d.vx * dt; d.y += d.vy * dt; if (d.y < 0 && d.vy < 0) d.live = false; }
        if (i % STEP === 0) {
          frames.push({ s: { ...s }, drops: drops.filter((d) => d.live).map((d) => [d.x, d.y, d.r]), entry, t });
          path.push([s.x, s.y]);
        }
      }
      ev.push({ t: apexT, kind: "ok", text: `<b>apex</b> ${f2(apex - BH / 2)} m (feet) above the water` });
      return { frames, events: ev.sort((a, b) => a.t - b.t), rate: HZ / STEP, path, info: entry };
    }
    let DS = 48;
    const dPx = (x, y) => [330 + x * DS, 600 - y * DS];
    function drawDive(fr, k) {
      DS = Math.min(95, 470 / (P.h + 2.8));
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 1;
      for (let x = -20; x <= 40; x++) { const [px] = dPx(x, 0); g.beginPath(); g.moveTo(px, 0); g.lineTo(px, 600); g.stroke(); }
      for (let y = 0; y <= 14; y++) { const [, py] = dPx(0, y); g.beginPath(); g.moveTo(0, py); g.lineTo(W, py); g.stroke(); }
      // tower + height marker
      const [tx0, ty] = dPx(-4.5, P.h), [tx1, base] = dPx(0, 0);
      g.fillStyle = "rgba(185,185,194,.18)"; g.fillRect(tx0, ty, tx1 - tx0, base - ty);
      g.strokeStyle = "#b9b9c2"; g.lineWidth = 2; g.strokeRect(tx0, ty, tx1 - tx0, base - ty);
      g.fillStyle = "#b9b9c2"; g.fillRect(tx0, ty - 6, tx1 - tx0 + 8, 6);
      g.setLineDash([4, 6]); g.strokeStyle = "rgba(255,255,255,.4)"; g.beginPath(); g.moveTo(tx0 - 26, ty); g.lineTo(tx0 - 26, base); g.stroke(); g.setLineDash([]);
      g.save(); g.translate(tx0 - 36, (ty + base) / 2); g.rotate(-Math.PI / 2); g.font = "600 15px JetBrains Mono, monospace"; g.fillStyle = "#b9b9c2"; g.textAlign = "center"; g.fillText(`${f1(P.h)} m`, 0, 0); g.restore();
      // water
      g.fillStyle = "rgba(54,182,236,.16)"; g.fillRect(0, base, W, H - base);
      g.strokeStyle = COL.cyan; g.lineWidth = 2; g.beginPath(); g.moveTo(0, base); g.lineTo(W, base); g.stroke();
      // ripples
      if (fr.entry) {
        const age = fr.t - fr.entry.t;
        for (let q = 0; q < 3; q++) { const a = age - q * 0.35; if (a <= 0) continue; const R = (0.5 + 1.6 * a) * DS * (0.6 + 0.4 * Math.min(1, fr.entry.v / 10)), al = Math.max(0, 0.8 - a * 0.35);
          const [ex] = dPx(fr.entry.x, 0); g.strokeStyle = `rgba(54,182,236,${al})`; g.lineWidth = 2; g.beginPath(); g.ellipse(ex, base + 4, R, R * 0.12, 0, 0, Math.PI * 2); g.stroke(); }
      }
      // trajectory: compiled future (dotted) and past (solid)
      const pts = sim.path.map(([x, y]) => dPx(x, y));
      g.setLineDash([3, 9]); g.strokeStyle = COL.red + "70"; g.lineWidth = 2; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.setLineDash([]);
      g.strokeStyle = COL.red + "d0"; g.lineWidth = 2.5; g.beginPath(); pts.slice(0, k + 1).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
      // swimmer: an oriented box with a facing tick toward the head
      const s = fr.s, [sx, sy] = dPx(s.x, s.y), w = BW * DS, h = BH * DS;
      g.save(); g.globalAlpha = s.y + BH / 2 < 0 ? 0.55 : 1; g.translate(sx, sy); g.rotate(rad(s.rot));
      const grad = g.createLinearGradient(-w / 2, 0, w / 2, 0); grad.addColorStop(0, COL.red + "40"); grad.addColorStop(1, COL.red + "a0");
      g.fillStyle = grad; g.fillRect(-w / 2, -h / 2, w, h); g.strokeStyle = COL.red; g.lineWidth = 3; g.strokeRect(-w / 2, -h / 2, w, h);
      g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -h / 2); g.stroke();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(0, -h / 2 + 7, 4, 0, Math.PI * 2); g.fill();
      g.restore();
      g.font = "600 15px JetBrains Mono, monospace"; g.fillStyle = COL.red; g.textAlign = "center"; g.fillText("swimmer", sx, sy - h / 2 - 14);
      // splash
      g.fillStyle = COL.cyan;
      for (const [x, y, r] of fr.drops) { const [px, py] = dPx(x, y); g.beginPath(); g.arc(px, py, Math.max(2, r * DS), 0, Math.PI * 2); g.fill(); }
    }

    // ---------------------------------------------------------------- basketball (side view)
    const RIM_Y = 3.05, RIM_R = 0.23, BOARD = 0.38;
    function simHoop(p) {
      const T = 5, dt = 1 / HZ, G = 9.81, r = 0.12, D = p.dist, take = 0.3;
      const pts = [{ x: D - RIM_R, y: RIM_Y, name: "front rim" }, { x: D + RIM_R, y: RIM_Y, name: "back rim" }];
      const b = { x: 0.35, y: p.rel, vx: 0, vy: 0, rot: 0 }, ev = [], frames = [], hits = {};
      let state = "hold", scored = false, apex = b.y, apexT = 0, bounces = 0, contacts = [];
      for (let i = 0; i <= T * HZ; i++) {
        const t = i * dt;
        if (state === "hold" && t >= take) { state = "air"; b.vx = p.v * Math.cos(rad(p.a)); b.vy = p.v * Math.sin(rad(p.a)); ev.push({ t, kind: "ok", text: `<b>release</b> ${f1(p.v)} m/s at ${f1(p.a)}° from ${f1(D)} m` }); }
        if (state === "air") {
          const py = b.y;
          b.vy -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot -= 3 * 360 * dt;
          if (b.y > apex) { apex = b.y; apexT = t; }
          for (const q of pts) {
            const dx = b.x - q.x, dy = b.y - q.y, d = Math.hypot(dx, dy);
            if (d < r && d > 0) { const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
              if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny; b.vx *= 0.9; contacts.push(q.name);
                if (!hits[q.name] || t - hits[q.name] > 0.15) ev.push({ t, kind: "hit", text: `<b>${q.name}</b> at ${f2(t)} s`, at: [q.x, q.y] }); hits[q.name] = t; }
              b.x = q.x + nx * r; b.y = q.y + ny * r; }
          }
          const bx = D + BOARD;
          if (b.x + r > bx && b.x < bx + 0.1 && b.y > 2.9 && b.y < 4.0 && b.vx > 0) {
            b.x = bx - r; b.vx = -b.vx * 0.62; contacts.push("backboard");
            if (!hits.board || t - hits.board > 0.15) ev.push({ t, kind: "hit", text: `<b>backboard</b> at ${f2(t)} s`, at: [bx, b.y] }); hits.board = t;
          }
          if (!scored && py >= RIM_Y && b.y < RIM_Y && b.vy < 0 && b.x > D - RIM_R + 0.05 && b.x < D + RIM_R - 0.05) {
            scored = true; const how = !contacts.length ? "swish" : contacts.includes("backboard") ? "bank shot" : "off the rim";
            ev.push({ t, kind: "ok", text: `<b>scores</b> · ${how} at ${f2(t)} s`, at: [D, RIM_Y], score: true });
            b.vx *= 0.35; b.vy *= 0.6;
          }
          if (b.y < r) { b.y = r; if (b.vy < -0.6) bounces++; b.vy = -b.vy * 0.72; b.vx *= 0.85; }
        }
        if (i % STEP === 0) frames.push({ b: { ...b }, t, scored });
      }
      if (state === "air") ev.push({ t: apexT, kind: "ok", text: `<b>apex</b> ${f2(apex)} m · ${f2(apex - RIM_Y)} m above the rim` });
      if (!scored) ev.push({ t: 2.2, kind: "hit", text: `<b>miss</b> · ${contacts.length ? "touched " + [...new Set(contacts)].join(", ") : "airball"}` });
      return { frames, events: ev.sort((x, y) => x.t - y.t), rate: HZ / STEP, info: { scored, contacts: [...new Set(contacts)] } };
    }
    let HS = 80;
    const hPx = (x, y) => [150 + x * HS, 650 - y * HS];
    function drawHoop(fr, k, tw) {
      HS = Math.min(110, 1020 / (P.dist + 1.6));
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 1;
      for (let x = -2; x <= 14; x++) { const [px] = hPx(x, 0); g.beginPath(); g.moveTo(px, 0); g.lineTo(px, 650); g.stroke(); }
      for (let y = 0; y <= 7; y++) { const [, py] = hPx(0, y); g.beginPath(); g.moveTo(0, py); g.lineTo(W, py); g.stroke(); }
      const [, fy] = hPx(0, 0); g.fillStyle = "rgba(242,148,35,.12)"; g.fillRect(0, fy, W, H - fy); g.strokeStyle = COL.yellow; g.lineWidth = 2; g.beginPath(); g.moveTo(0, fy); g.lineTo(W, fy); g.stroke();
      const D = P.dist;
      // shooter box at the release point
      const [sx, sy] = hPx(0.35, P.rel - 0.95), sh = 1.9 * HS, sw = 0.5 * HS;
      g.fillStyle = COL.blue + "40"; g.fillRect(sx - sw / 2, sy - sh / 2, sw, sh); g.strokeStyle = COL.blue; g.lineWidth = 3; g.strokeRect(sx - sw / 2, sy - sh / 2, sw, sh);
      g.font = "600 15px JetBrains Mono, monospace"; g.fillStyle = COL.blue; g.textAlign = "center"; g.fillText("shooter", sx, sy - sh / 2 - 10);
      // pole, backboard, rim, net
      const [bx, b0] = hPx(D + BOARD, 2.9), [, b1] = hPx(D + BOARD, 4.0), [, base] = hPx(0, 0);
      g.fillStyle = "rgba(185,185,194,.25)"; g.fillRect(bx + 10, b1, 10, base - b1);
      g.fillStyle = "rgba(255,255,255,.12)"; g.fillRect(bx, b1, 8, b0 - b1); g.strokeStyle = "#ececef"; g.lineWidth = 2; g.strokeRect(bx, b1, 8, b0 - b1);
      const [r0, ry] = hPx(D - RIM_R, RIM_Y), [r1] = hPx(D + RIM_R, RIM_Y);
      const flash = sim.events.find((e) => e.score && tw >= e.t && tw < e.t + 0.6);
      g.strokeStyle = flash ? COL.green : COL.red; g.lineWidth = 4; g.beginPath(); g.moveTo(r0, ry); g.lineTo(bx, ry); g.stroke();
      g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 1.5;
      for (let q = 0; q <= 4; q++) { const x = r0 + (r1 - r0) * q / 4; g.beginPath(); g.moveTo(x, ry); g.lineTo(r0 + (r1 - r0) * (0.3 + 0.4 * q / 4), ry + 0.4 * HS); g.stroke(); }
      g.font = "600 14px JetBrains Mono, monospace"; g.fillStyle = "#b9b9c2"; g.textAlign = "center"; g.fillText("hoop", (r0 + r1) / 2, ry - 0.35 * HS);
      // compiled path
      const path = sim.frames.map((f) => hPx(f.b.x, f.b.y));
      g.setLineDash([3, 9]); g.strokeStyle = COL.orange + "70"; g.lineWidth = 2; g.beginPath(); path.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.setLineDash([]);
      g.strokeStyle = COL.orange + "d0"; g.lineWidth = 2.5; g.beginPath(); path.slice(0, k + 1).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
      ball({ id: "ball", c: COL.orange, x: fr.b.x, y: fr.b.y, r: 0.12, rot: rad(fr.b.rot) }, hPx, HS);
      for (const e of sim.events) if (e.at && tw >= e.t && tw < e.t + 0.35) { const [x, y] = hPx(...e.at); burst(x, y, (tw - e.t) / 0.35); }
    }

    // ---------------------------------------------------------------- fireworks (side view)
    const SPARK = ["#f05a9b", "#e6c200", "#36b6ec", "#4bcb64", "#d873e8", "#f29423"];
    function simFire(p) {
      const T = 5, dt = 1 / HZ, G = 9.81, rnd = rng(11), ev = [], frames = [];
      const shells = [0, 1].map((q) => ({ id: q ? "shell B" : "shell A", c: SPARK[q * 2], x: q ? 1.2 : -1.2, y: 0, vx: p.v * Math.cos(rad(90 + (q ? -1 : 1) * p.a)), vy: p.v * Math.sin(rad(90 + (q ? -1 : 1) * p.a)),
        t0: 0.3 + q * p.gap, fuse: p.fuse, live: false, done: false }));
      const sparks = [];
      for (const s of shells) { const apT = s.vy / G; ev.push({ t: s.t0, kind: "ok", text: `<b>${s.id}</b> launched · apex in ${f2(apT)} s, fuse ${f2(p.fuse)} s` }); }
      for (let i = 0; i <= T * HZ; i++) {
        const t = i * dt, wind = p.wind;
        for (const s of shells) {
          if (!s.live && !s.done && t >= s.t0) s.live = true;
          if (!s.live) continue;
          s.vy -= G * dt; s.vx += wind * 0.15 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
          if (t - s.t0 >= s.fuse || s.y < 0) {
            s.live = false; s.done = true;
            if (s.y < 0) { ev.push({ t, kind: "hit", text: `<b>${s.id}</b> lands unexploded · fuse longer than the flight` }); continue; }
            const apT = (s.t0 + Math.max(0, p.v * Math.sin(rad(90 - p.a)) / G));
            const rel = t - apT, where = Math.abs(rel) < 0.12 ? "at the apex" : rel < 0 ? `${f2(-rel)} s before the apex` : `${f2(rel)} s after the apex, falling`;
            ev.push({ t, kind: Math.abs(rel) < 0.12 ? "ok" : "hit", text: `<b>${s.id} bursts</b> at ${f1(s.y)} m · ${where} · ${p.n} sparks`, at: [s.x, s.y] });
            for (let q = 0; q < p.n; q++) { const a = 2 * Math.PI * q / p.n + rnd() * 0.2, sp = p.burst * (0.75 + 0.25 * rnd());
              sparks.push({ x: s.x, y: s.y, vx: s.vx * 0.5 + Math.cos(a) * sp, vy: s.vy * 0.5 + Math.sin(a) * sp, c: SPARK[(q + (s.id === "shell B" ? 3 : 0)) % SPARK.length], born: t, live: true, trail: [] }); }
          }
        }
        let low = null;
        for (const s of sparks) if (s.live) {
          const k = Math.exp(-0.9 * dt); s.vx = (s.vx - wind) * k + wind; s.vy = s.vy * k - G * 0.55 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
          if (t - s.born > 2.2) s.live = false;
          if (s.y < 0) { s.live = false; low = low || s; }
        }
        if (low && !ev.some((e) => e.ground)) ev.push({ t, kind: "hit", text: `<b>sparks reach the ground</b> at ${f2(t)} s · burst too low`, ground: true });
        if (i % STEP === 0) {
          for (const s of sparks) if (s.live) { s.trail.push([s.x, s.y]); if (s.trail.length > 10) s.trail.shift(); }
          frames.push({ shells: shells.filter((s) => s.live).map((s) => ({ ...s })), sparks: sparks.filter((s) => s.live).map((s) => ({ c: s.c, x: s.x, y: s.y, age: t - s.born, trail: s.trail.slice() })), t });
        }
      }
      return { frames, events: ev.sort((x, y) => x.t - y.t), rate: HZ / STEP };
    }
    const FS = 29, fPx = (x, y) => [W / 2 + x * FS, 650 - y * FS];
    function drawFire(fr, k, tw) {
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 1;
      for (let x = -25; x <= 25; x += 2) { const [px] = fPx(x, 0); g.beginPath(); g.moveTo(px, 0); g.lineTo(px, 650); g.stroke(); }
      for (let y = 0; y <= 26; y += 2) { const [, py] = fPx(0, y); g.beginPath(); g.moveTo(0, py); g.lineTo(W, py); g.stroke(); }
      const [, gy] = fPx(0, 0); g.fillStyle = "rgba(75,203,100,.10)"; g.fillRect(0, gy, W, H - gy); g.strokeStyle = COL.green; g.lineWidth = 2; g.beginPath(); g.moveTo(0, gy); g.lineTo(W, gy); g.stroke();
      // height ruler
      g.font = "500 15px JetBrains Mono, monospace"; g.fillStyle = "#7b7b86"; g.textAlign = "left";
      for (let y = 5; y <= 20; y += 5) { const [, py] = fPx(0, y); g.fillText(`${y} m`, 12, py + 4); }
      // wind arrow
      if (Math.abs(P.wind) > 0.05) { const L = P.wind * 18, x = W - 160, y = 60; g.strokeStyle = COL.cyan; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + L, y); g.lineTo(x + L - Math.sign(L) * 8, y - 6); g.moveTo(x + L, y); g.lineTo(x + L - Math.sign(L) * 8, y + 6); g.stroke();
        g.font = "600 15px JetBrains Mono, monospace"; g.fillStyle = COL.cyan; g.textAlign = "center"; g.fillText(`wind ${f1(P.wind)} m/s`, x, y + 26); }
      // launchers
      for (const x of [-1.2, 1.2]) { const [px, py] = fPx(x, 0); g.fillStyle = "rgba(185,185,194,.35)"; g.fillRect(px - 10, py - 18, 20, 18); }
      for (const s of fr.shells) { const [x, y] = fPx(s.x, s.y); g.fillStyle = s.c; g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill();
        g.strokeStyle = s.c + "80"; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x - s.vx * 4, y + s.vy * 4); g.stroke();
        g.font = "600 13px JetBrains Mono, monospace"; g.fillStyle = s.c; g.textAlign = "center"; g.fillText(s.id, x, y - 14); }
      for (const s of fr.sparks) {
        const al = Math.max(0, 1 - s.age / 2.2), hex = Math.round(al * 255).toString(16).padStart(2, "0");
        g.shadowColor = s.c; g.shadowBlur = 10 * al;
        g.strokeStyle = s.c + hex; g.lineWidth = 3; g.beginPath(); s.trail.forEach(([x, y], i) => { const [px, py] = fPx(x, y); i ? g.lineTo(px, py) : g.moveTo(px, py); }); const [px, py] = fPx(s.x, s.y); g.lineTo(px, py); g.stroke();
        g.fillStyle = s.c + hex; g.beginPath(); g.arc(px, py, 4.5, 0, Math.PI * 2); g.fill();
      }
      g.shadowBlur = 0;
      for (const e of sim.events) if (e.at && tw >= e.t && tw < e.t + 0.35) { const [x, y] = fPx(...e.at); burst(x, y, (tw - e.t) / 0.35); }
    }

    // ---------------------------------------------------------------- bullet time (3D world, orbiting camera, frozen clock)
    const BT_ENTS = [
      { id: "jumper", c: COL.red, w: 0.6, h: 1.8, facing: [1, 0, 0] },
      { id: "bench", c: "#b680f0", x: -0.6, z: 0, w: 1.8, h: 0.5 },
      { id: "tree", c: COL.green, x: 2.6, z: 2.6, w: 1.4, h: 3.6 },
      { id: "lamp", c: COL.yellow, x: -3.0, z: -2.0, w: 0.25, h: 3.2 },
      { id: "bystander", c: COL.blue, x: 1.3, z: -2.3, w: 0.6, h: 1.7, facing: [0, 0, -1] },
    ];
    const jumperAt = (tau) => { const x = -6 + 3 * tau, s = tau - 1.4; return [x, s > 0 && s < 0.857 ? 4.2 * s - 4.9 * s * s : 0, 0]; };
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const nrm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    function camAt(p, t) {
      const tf = p.tf, L = p.L, tau = t < tf ? t : t < tf + L ? tf : t - L;
      const Lo = Math.max(L, 1.5), u = Math.min(1, Math.max(0, (t - tf) / Lo)), e = u * u * (3 - 2 * u), az = rad(p.orbit * e);
      const J = jumperAt(tau), T = [J[0], 1.0, 0], C = [T[0] + p.dist * Math.sin(az), p.ch, T[2] - p.dist * Math.cos(az)];
      const f = nrm(sub(T, C)), r = nrm(cross(f, [0, 1, 0])), up = cross(r, f), F = (H / 2) / Math.tan(rad(p.fov) / 2);
      return { tau, az: p.orbit * e, C, f, r, up, F, J };
    }
    function proj(cam, p) { const v = sub(p, cam.C), z = dot(v, cam.f); return [W / 2 + cam.F * dot(v, cam.r) / z, H / 2 - cam.F * dot(v, cam.up) / z, z]; }
    function btBoxes(cam) {
      return BT_ENTS.map((e) => {
        const base = e.id === "jumper" ? cam.J : [e.x, 0, e.z], mid = [base[0], base[1] + e.h / 2, base[2]];
        const [x, y, z] = proj(cam, mid), s = cam.F / z;
        return { ...e, x, y, z, hw: e.w / 2 * s, hh: e.h / 2 * s, wp: base, vis: z > 0.3 && x + e.w / 2 * s > 0 && x - e.w / 2 * s < W && y + e.h / 2 * s > 0 && y - e.h / 2 * s < H };
      });
    }
    function simBullet(p) {
      const T = 5, RATE = 60, frames = [], ev = [], front = {}, vis = {}, face = {};
      if (p.L > 0) { ev.push({ t: p.tf, kind: "ok", text: `<b>time freezes</b> at world ${f2(p.tf)} s · jumper ${f2(jumperAt(p.tf)[1])} m in the air` });
                     ev.push({ t: p.tf + p.L, kind: "ok", text: `<b>time resumes</b> after ${f2(p.L)} s of video` }); }
      ev.push({ t: p.tf, kind: "ok", text: `<b>camera orbits</b> ${Math.round(p.orbit)}° over ${f2(Math.max(p.L, 1.5))} s${p.L > 0 ? "" : " while time runs"}` });
      const land = 2.257, landV = land < p.tf ? land : land + p.L; if (landV < T) ev.push({ t: landV, kind: "ok", text: `<b>jumper lands</b> at ${f2(landV)} s (world ${f2(land)} s)` });
      for (let i = 0; i <= T * RATE; i++) {
        const t = i / RATE, cam = camAt(p, t), bx = btBoxes(cam);
        for (const b of bx) {
          if (vis[b.id] !== undefined && vis[b.id] !== b.vis && i > 0) ev.push({ t, kind: b.vis ? "ok" : "hit", text: `<b>${b.id}</b> ${b.vis ? "enters" : "leaves"} the frame` });
          vis[b.id] = b.vis;
          if (b.facing) {
            const toCam = nrm([cam.C[0] - b.wp[0], 0, cam.C[2] - b.wp[2]]), d = dot(b.facing, toCam), fc = d > 0.5 ? "faces the camera" : d < -0.5 ? "faces away" : "in profile";
            if (b.vis && face[b.id] && face[b.id] !== fc) ev.push({ t, kind: "ok", text: `<b>${b.id}</b> now ${fc}` });
            face[b.id] = fc;
          }
        }
        for (let a = 0; a < bx.length; a++) for (let c = a + 1; c < bx.length; c++) {
          const A = bx[a], B = bx[c]; if (!A.vis || !B.vis) continue;
          if (Math.abs(A.x - B.x) < A.hw + B.hw && Math.abs(A.y - B.y) < A.hh + B.hh) {
            const k = A.id + "|" + B.id, fr = A.z < B.z ? A.id : B.id;
            if (front[k] && front[k].id !== fr && t - front[k].t > 0.12) ev.push({ t, kind: "hit", text: `<b>depth swap</b> ${fr} now in front of ${fr === A.id ? B.id : A.id}` });
            if (!front[k] || front[k].id !== fr) front[k] = { id: fr, t };
          }
        }
        frames.push({ cam, t });
      }
      return { frames, events: ev.sort((a, b) => a.t - b.t), rate: RATE };
    }
    function drawBullet(fr) {
      const cam = fr.cam;
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      // ground grid, clipped to points in front of the camera
      g.lineWidth = 1;
      const seg = (a, b) => { const n = 24; let prev = null; g.beginPath();
        for (let q = 0; q <= n; q++) { const P3 = [a[0] + (b[0] - a[0]) * q / n, 0, a[2] + (b[2] - a[2]) * q / n], s = proj(cam, P3);
          if (s[2] > 0.25) { prev ? g.lineTo(s[0], s[1]) : g.moveTo(s[0], s[1]); prev = s; } else prev = null; } g.stroke(); };
      for (let q = -12; q <= 12; q++) { g.strokeStyle = q === 0 ? "rgba(255,255,255,.18)" : "rgba(255,255,255,.08)"; seg([q + Math.round(cam.J[0]), 0, -12], [q + Math.round(cam.J[0]), 0, 12]); seg([-12 + cam.J[0], 0, q], [12 + cam.J[0], 0, q]); }
      // billboards, back to front
      const bx = btBoxes(cam).filter((b) => b.z > 0.3).sort((a, b) => b.z - a.z);
      for (const b of bx) {
        const grad = g.createLinearGradient(b.x - b.hw, 0, b.x + b.hw, 0); grad.addColorStop(0, b.c + "40"); grad.addColorStop(1, b.c + "b0");
        g.fillStyle = "#000"; g.fillRect(b.x - b.hw, b.y - b.hh, 2 * b.hw, 2 * b.hh);
        g.fillStyle = grad; g.fillRect(b.x - b.hw, b.y - b.hh, 2 * b.hw, 2 * b.hh);
        g.strokeStyle = b.c; g.lineWidth = 3; g.strokeRect(b.x - b.hw, b.y - b.hh, 2 * b.hw, 2 * b.hh);
        if (b.facing) { // facing: projected arrow of the entity's forward direction
          const tip = proj(cam, [b.wp[0] + b.facing[0] * 0.7, b.wp[1] + b.h * 0.75, b.wp[2] + b.facing[2] * 0.7]), [hx, hy] = [b.x, b.y - b.hh * 0.5];
          g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.moveTo(hx, hy); g.lineTo(tip[0], tip[1]); g.stroke();
          g.fillStyle = "#fff"; g.beginPath(); g.arc(tip[0], tip[1], 5, 0, Math.PI * 2); g.fill();
        }
        g.font = "600 15px JetBrains Mono, monospace"; g.fillStyle = b.c; g.textAlign = "center"; g.fillText(b.id, b.x, b.y - b.hh - 10);
      }
      // minimap (top-down): entities, camera and its orbit
      const mx = W - 250, my = 64, mw = 220, mh = 170, ms = 13, M = (x, z) => [mx + mw / 2 + (x - cam.J[0] * 0) * ms, my + mh / 2 - z * ms];
      g.fillStyle = "rgba(0,0,0,.92)"; g.fillRect(mx, my, mw, mh); g.strokeStyle = "rgba(255,255,255,.18)"; g.lineWidth = 1; g.strokeRect(mx, my, mw, mh);
      g.save(); g.beginPath(); g.rect(mx, my, mw, mh); g.clip();
      for (const e of BT_ENTS) { const [x, z] = e.id === "jumper" ? [cam.J[0], 0] : [e.x, e.z], [px, py] = M(x, z); g.fillStyle = e.c; g.fillRect(px - 4, py - 4, 8, 8); }
      const [cx, cz] = M(cam.C[0], cam.C[2]), [tx, tz] = M(cam.J[0], 0);
      g.strokeStyle = "rgba(54,182,236,.45)"; g.setLineDash([3, 5]); g.beginPath(); g.arc(tx, tz, P.dist * ms, Math.PI / 2, Math.PI / 2 - rad(P.orbit), P.orbit > 0); g.stroke(); g.setLineDash([]);
      const a = Math.atan2(-(cam.f[2]), cam.f[0]), half = rad(P.fov) / 2;
      g.fillStyle = "rgba(54,182,236,.18)"; g.beginPath(); g.moveTo(cx, cz); g.lineTo(cx + Math.cos(a - half) * 60, cz + Math.sin(a - half) * 60); g.lineTo(cx + Math.cos(a + half) * 60, cz + Math.sin(a + half) * 60); g.closePath(); g.fill();
      g.fillStyle = COL.cyan; g.beginPath(); g.arc(cx, cz, 5, 0, Math.PI * 2); g.fill();
      g.restore();
      g.font = "500 12px JetBrains Mono, monospace"; g.fillStyle = "#b9b9c2"; g.textAlign = "left"; g.fillText(`top view · camera ${Math.round(cam.az)}°`, mx + 8, my + mh + 16);
    }

    // ---------------------------------------------------------------- drone show (formations, assignment, separation)
    let TEXT_PTS = null;
    function textPoints() {
      if (TEXT_PTS) return TEXT_PTS;
      const c = document.createElement("canvas"); c.width = 300; c.height = 110; const x = c.getContext("2d");
      x.fillStyle = "#fff"; x.font = "500 112px Inter, Arial, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("P2V", 150, 58);
      const d = x.getImageData(0, 0, 300, 110).data, pts = [];
      for (let yy = 0; yy < 110; yy += 2) for (let xx = 0; xx < 300; xx += 2) if (d[(yy * 300 + xx) * 4 + 3] > 128) pts.push([(xx - 150) / 300 * 25, 9 - (yy - 55) / 110 * 9.2]);
      return (TEXT_PTS = pts);
    }
    function fps(cands, n) { // farthest-point sampling: evenly spread targets
      const out = [cands[0]], dmin = cands.map((p) => Math.hypot(p[0] - cands[0][0], p[1] - cands[0][1]));
      while (out.length < n) { let bi = 0; for (let i = 1; i < cands.length; i++) if (dmin[i] > dmin[bi]) bi = i; const q = cands[bi]; out.push(q);
        for (let i = 0; i < cands.length; i++) dmin[i] = Math.min(dmin[i], Math.hypot(cands[i][0] - q[0], cands[i][1] - q[1])); }
      return out;
    }
    function formation(kind, n) {
      if (kind === "grid") { const cols = Math.ceil(Math.sqrt(n * 2.2)); return Array.from({ length: n }, (_, i) => [(i % cols - (cols - 1) / 2) * 1.3, 0.7 + Math.floor(i / cols) * 1.3]); }
      if (kind === "circle") return Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * i / n; return [6.5 * Math.cos(a), 9 + 6.5 * Math.sin(a)]; });
      if (kind === "heart") return fps(Array.from({ length: 600 }, (_, i) => { const a = 2 * Math.PI * i / 600; return [0.42 * 16 * Math.sin(a) ** 3, 9.6 + 0.42 * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))]; }), n);
      return fps(textPoints(), n);
    }
    function assign(from, to, mode) {
      if (mode === "index") return to.slice();
      const pairs = []; for (let i = 0; i < from.length; i++) for (let j = 0; j < to.length; j++) pairs.push([(from[i][0] - to[j][0]) ** 2 + (from[i][1] - to[j][1]) ** 2, i, j]);
      pairs.sort((a, b) => a[0] - b[0]); const out = new Array(from.length), ui = new Set(), uj = new Set();
      for (const [, i, j] of pairs) { if (ui.has(i) || uj.has(j)) continue; out[i] = to[j]; ui.add(i); uj.add(j); }
      // 2-opt: swap pairs whose paths would be shorter (and uncrossed) when exchanged
      for (let pass = 0; pass < 6; pass++) for (let i = 0; i < from.length; i++) for (let j = i + 1; j < from.length; j++) {
        const d = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;   // squared: keeps synchronised straight paths apart
        if (d(from[i], out[j]) + d(from[j], out[i]) < d(from[i], out[i]) + d(from[j], out[j]) - 1e-9) { const t = out[i]; out[i] = out[j]; out[j] = t; }
      }
      return out;
    }
    const SHAPES = ["grid", "circle", "heart", "text"];
    function simDrones(p) {
      const n = Math.round(p.n), T = 6.5, RATE = 60, ev = [], frames = [];
      const sched = [1, 2, 3].map((k) => 0.3 + (k - 1) * (p.tt + p.stg + 0.4));
      let pos = formation("grid", n), keys = [pos.map((q) => q.slice())];
      for (let k = 1; k < 4; k++) keys.push(assign(keys[k - 1], formation(SHAPES[k], n), p.assign));
      const at = (i, t) => {
        let cur = keys[0][i];
        for (let k = 1; k < 4; k++) { const s = sched[k - 1] + p.stg * i / Math.max(1, n - 1), u = Math.min(1, Math.max(0, (t - s) / p.tt));
          if (t < s) break; const a = keys[k - 1][i], b = keys[k][i], e = u * u * (3 - 2 * u); cur = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e + Math.sin(Math.PI * e) * 0.0]; if (u < 1) break; }
        return cur;
      };
      const stats = [1, 2, 3].map(() => ({ dmin: 1e9, pair: null, t: 0, close: new Set(), vmax: 0 }));
      let prev = null;
      for (let i = 0; i <= T * RATE; i++) {
        const t = i / RATE, P2 = Array.from({ length: n }, (_, q) => at(q, t));
        const k = sched.findIndex((s, kk) => t >= s && t <= s + p.tt + p.stg && kk >= 0);
        if (k >= 0) { const S = stats[k];
          for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) { const d = Math.hypot(P2[a][0] - P2[b][0], P2[a][1] - P2[b][1]);
            if (d < S.dmin) { S.dmin = d; S.pair = [a, b]; S.t = t; } if (d < 0.3) S.close.add(a + "-" + b); }
          if (prev) for (let a = 0; a < n; a++) S.vmax = Math.max(S.vmax, Math.hypot(P2[a][0] - prev[a][0], P2[a][1] - prev[a][1]) * RATE); }
        frames.push({ pts: P2, t, next: k >= 0 ? k + 1 : sched.findIndex((s) => t < s) + 1 }); prev = P2;
      }
      [1, 2, 3].forEach((k) => { const S = stats[k - 1], name = SHAPES[k] === "text" ? "“P2V”" : SHAPES[k], bad = S.close.size;
        ev.push({ t: sched[k - 1], kind: "ok", text: `<b>→ ${name}</b> · ${p.assign === "index" ? "fixed order" : "assigned by the compiler"} · peak ${f1(S.vmax)} m/s` });
        ev.push({ t: S.t, kind: bad ? "hit" : "ok", text: bad ? `<b>${bad} near-collision${bad > 1 ? "s" : ""}</b> (&lt; 0.3 m) · closest ${f2(S.dmin)} m, drones ${S.pair[0] + 1} &amp; ${S.pair[1] + 1}` : `<b>clear</b> · closest approach ${f2(S.dmin)} m` });
        ev.push({ t: sched[k - 1] + p.tt + p.stg, kind: "ok", text: `<b>${name}</b> formed at ${f2(sched[k - 1] + p.tt + p.stg)} s` });
      });
      return { frames, events: ev.sort((a, b) => a.t - b.t), rate: RATE, keys, info: stats.map((S) => [S.close.size, +S.dmin.toFixed(2)]) };
    }
    const DXs = 46, dxPx = (x, y) => [W / 2 + x * DXs, 660 - y * DXs * 0.86];
    function drawDrones(fr, k) {
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      const [, gy] = dxPx(0, 0); g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, gy); g.lineTo(W, gy); g.stroke();
      g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 1;
      for (let x = -14; x <= 14; x += 2) { const [px] = dxPx(x, 0); g.beginPath(); g.moveTo(px, 0); g.lineTo(px, gy); g.stroke(); }
      const n = fr.pts.length;
      // the compiled next formation, as faint targets
      if (fr.next > 0 && fr.next < 4) for (const q of sim.keys[fr.next]) { const [x, y] = dxPx(...q); g.strokeStyle = "rgba(255,255,255,.16)"; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.stroke(); }
      for (let i = 0; i < n; i++) {
        const c = `hsl(${Math.round(360 * i / n)}, 85%, 62%)`;
        g.strokeStyle = c; g.globalAlpha = 0.45; g.lineWidth = 2; g.beginPath();
        for (let q = Math.max(0, k - 10); q <= k; q++) { const [x, y] = dxPx(...sim.frames[q].pts[i]); q === Math.max(0, k - 10) ? g.moveTo(x, y) : g.lineTo(x, y); } g.stroke();
        g.globalAlpha = 1; const [x, y] = dxPx(...fr.pts[i]);
        g.shadowColor = c; g.shadowBlur = 12; g.fillStyle = c; g.beginPath(); g.arc(x, y, 5.5, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
      }
      g.font = "500 13px JetBrains Mono, monospace"; g.fillStyle = "#7b7b86"; g.textAlign = "left"; g.fillText(`${n} drones · color = identity`, 16, H - 20);
    }

    // ---------------------------------------------------------------- domino amplification (contact, energy transfer, failure, follow camera)
    function domGeom(p) {
      const n = Math.round(p.n), D = []; let x = 0;
      for (let i = 0; i < n; i++) { const h = p.h0 * Math.pow(p.grow, i), t = 0.18 * h; D.push({ i, h, t, xb: x, xf: x + t, m: h * h * h, present: i + 1 !== Math.round(p.gapAt) }); x += t + p.sp * h; }
      return D;
    }
    const rotCW = (x, y, th) => [x * Math.cos(th) + y * Math.sin(th), -x * Math.sin(th) + y * Math.cos(th)];
    function simDomino(p) {
      const T = 7, dt = 1 / 960, G = 9.81, ETA = 0.6, KAPPA = 0.7, D = domGeom(p), ev = [], frames = [];
      for (const d of D) { d.th = 0; d.w = 0; d.hit = false; d.down = false; d.peak = 0; d.lean = 0; }
      const nextOf = (i) => { for (let j = i + 1; j < D.length; j++) if (D[j].present) return D[j]; return null; };
      const first = D.find((d) => d.present); first.w = p.push; ev.push({ t: 0, kind: "ok", text: `<b>push</b> domino 1 · ${f2(p.push)} rad/s` });
      const I = (d) => d.m * (d.h * d.h + d.t * d.t) / 3;
      const pen = (a, b) => { // signed penetration of a's top-front corner into b's back face (>0 = overlap)
        const [cx, cy] = rotCW(0, a.h, a.th), C = [a.xf + cx, cy];
        const [b0x, b0y] = rotCW(-b.t, 0, b.th), [b1x, b1y] = rotCW(-b.t, b.h, b.th), B0 = [b.xf + b0x, b0y], B1 = [b.xf + b1x, b1y];
        const ux = B1[0] - B0[0], uy = B1[1] - B0[1], L = Math.hypot(ux, uy), s = ((C[0] - B0[0]) * ux + (C[1] - B0[1]) * uy) / L;
        const nx = uy / L, ny = -ux / L; // normal pointing forward (into b)
        return { d: (C[0] - B0[0]) * nx + (C[1] - B0[1]) * ny, along: s / L };
      };
      let camX = (first.xb + first.xf) / 2, camS = 0.55 * H / first.h, stopped = null, lastT = 0, front = 0;
      const step = 4;
      for (let it = 0; it <= T * 960; it++) {
        const t = it * dt;
        for (const d of D) {
          if (!d.present || d.down) continue;
          let a = 3 * G / (d.h * d.h + d.t * d.t) * (d.h / 2 * Math.sin(d.th) - d.t / 2 * Math.cos(d.th));
          if (d.lean) a += d.lean / I(d); // a leaning predecessor keeps pushing with its weight
          d.lean = 0;
          const prevTh = d.th; d.w += a * dt; d.th += d.w * dt;
          if (d.th <= 0 && d.w < 0) { d.th = 0; d.w = 0; }
          if (d.th >= Math.PI / 2) { d.th = Math.PI / 2; d.w = 0; d.down = true; }
          d.peak = Math.max(d.peak, d.th);
          const nb = nextOf(d.i);
          if (nb && d.th > 0) {
            const q = pen(d, nb);
            if (q.d > 0 && q.along > -0.02 && q.along < 1.02) {
              if (!d.hit) { // first contact: impulse
                d.hit = true; const ke = 0.5 * I(d) * d.w * d.w;
                if (!nb.hit && nb.th === 0) nb.w += Math.sqrt(2 * ETA * ke / I(nb));
                d.w *= Math.sqrt(1 - ETA); front = nb.i; lastT = t;
                const k = d.i + 1;
                if (k <= 2 || k % 4 === 0) ev.push({ t, kind: "ok", text: `<b>domino ${k}</b> hits ${nb.i + 1} at ${f2(t)} s` });
              }
              // lean: back off until touching
              let lo = prevTh, hi = d.th; for (let r = 0; r < 18; r++) { d.th = (lo + hi) / 2; if (pen(d, nb).d > 0) hi = d.th; else lo = d.th; } d.th = lo; d.w = Math.min(d.w, Math.max(0, nb.w));
              nb.lean = (nb.lean || 0) + KAPPA * d.m * G * d.h / 2 * Math.sin(d.th) * (nb.h / d.h) * Math.cos(d.th);
            }
          }
        }
        if (it % (960 / 240 * step) === 0) {
          const f = D[Math.min(D.length - 1, front)];
          const tx = f.xb + f.h * 0.6, ts = Math.min(0.5 * H / f.h, W / (f.h * 3.4 + (p.sp * f.h) * 2.2));
          const k = 1 - Math.exp(-2.4 * step / 240); camX += (tx - camX) * k; camS = Math.exp(Math.log(camS) + (Math.log(ts) - Math.log(camS)) * k);
          frames.push({ th: D.map((d) => d.th), camX, camS, t });
        }
      }
      const P = D.filter((d) => d.present), last = P[P.length - 1], toppled = (d) => d.hit || d.th > 1.0, fell = P.filter(toppled);
      if (fell.length === P.length) {
        ev.push({ t: lastT + 0.2, kind: "ok", text: `<b>last domino falls</b> · ${f1(last.h / first.h)}× taller, ${Math.round(last.m / first.m).toLocaleString()}× heavier than the first` });
        ev.push({ t: lastT + 0.25, kind: "ok", text: `<b>chain</b> ${P.length} dominoes in ${f2(lastT)} s · front speed ${f2((last.xb - first.xb) / Math.max(0.01, lastT))} m/s` });
      } else {
        const s = P.find((d) => !toppled(d)), prev = P[P.indexOf(s) - 1];
        if (s.th > 0.03 || (prev && prev.th > 0.03 && !prev.hit && prev.th < 1.5)) { ev.push({ t: T - 0.3, kind: "ok", text: `<b>still toppling</b> at domino ${s.i + 1} when the clip ends` }); return { frames, events: ev.sort((x, y) => x.t - y.t), rate: 240 / step, D }; }
        const why = !prev ? "the push is too weak to tip it" : s.xb - prev.xf >= prev.h ? `the gap (${f2(s.xb - prev.xf)} m) is wider than domino ${prev.i + 1} is tall` : !prev.hit ? `domino ${prev.i + 1} never reaches it` : "the impulse is too weak to tip it; it rocks back";
        ev.push({ t: lastT + 0.4, kind: "hit", text: `<b>chain stops</b> at domino ${s.i + 1} · ${why}` });
      }
      return { frames, events: ev.sort((a, b) => a.t - b.t), rate: 240 / step, D };
    }
    function drawDomino(fr) {
      const S = fr.camS, gy = H - 110, X = (x) => W / 2 + (x - fr.camX) * S, Y = (y) => gy - y * S;
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      // metric ruler that rescales with the zoom
      const unit = Math.pow(10, Math.floor(Math.log10(W / S / 6))), step = unit * (W / S / unit > 30 ? 5 : W / S / unit > 12 ? 2 : 1);
      g.lineWidth = 1; g.font = "500 13px JetBrains Mono, monospace"; g.textAlign = "center";
      const x0 = Math.floor((fr.camX - W / 2 / S) / step) * step;
      for (let x = x0; x < fr.camX + W / 2 / S; x += step) { g.strokeStyle = "rgba(255,255,255,.07)"; g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), gy); g.stroke(); g.fillStyle = "#7b7b86"; g.fillText(`${+x.toFixed(3)} m`, X(x), gy + 22); }
      g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, gy); g.lineTo(W, gy); g.stroke();
      const D = sim.D, n = D.length;
      D.forEach((d, i) => {
        if (!d.present) { g.setLineDash([4, 6]); g.strokeStyle = "rgba(255,255,255,.3)"; g.strokeRect(X(d.xb), Y(d.h), d.t * S, d.h * S); g.setLineDash([]); return; }
        const th = fr.th[i], c = `hsl(${Math.round(220 + 140 * i / Math.max(1, n - 1)) % 360}, 80%, 62%)`;
        g.save(); g.translate(X(d.xf), Y(0)); g.rotate(th);
        g.fillStyle = c.replace("62%)", "62%, .35)").replace("hsl", "hsla"); g.fillRect(-d.t * S, -d.h * S, d.t * S, d.h * S);
        g.strokeStyle = c; g.lineWidth = Math.max(1.5, Math.min(3, d.t * S / 3)); g.strokeRect(-d.t * S, -d.h * S, d.t * S, d.h * S);
        if (d.t * S > 6) { g.fillStyle = "#fff"; const r = Math.max(1.5, d.t * S * 0.12); for (const yy of [0.25, 0.75]) { g.beginPath(); g.arc(-d.t * S / 2, -d.h * S * yy, r, 0, Math.PI * 2); g.fill(); } }
        g.restore();
        if (d.h * S > 40 && (i === n - 1 || i === 0)) { const [cx, cy] = rotCW(-d.t / 2, d.h, th); g.font = "600 14px JetBrains Mono, monospace"; g.fillStyle = c; g.textAlign = "center"; g.fillText(`#${i + 1} · ${d.h < 1 ? f1(d.h * 100) + " cm" : f2(d.h) + " m"}`, X(d.xf + cx), Y(cy) - 14); }
      });
      g.font = "500 13px JetBrains Mono, monospace"; g.fillStyle = "#b9b9c2"; g.textAlign = "left"; g.fillText(`camera follows the chain front · zoom ${f1(S / (0.5 * H / D[0].h) * 100)}%`, 16, H - 20);
    }

    // ---------------------------------------------------------------- pendulum wave (lengths solved from intent; time warp spends video time on patterns)
    function pwLengths(p) { const N = Math.round(p.N); return Array.from({ length: N }, (_, k) => { const n = p.K + k, w = 2 * Math.PI * n / p.cyc; return { n, w, L: 9.81 / (w * w) }; }); }
    function pwPlan(p) { // video segments: [video start, video end, world start, world end, label]
      const G = p.cyc, moments = [[G / 4, "four groups"], [G / 3, "three groups"], [G / 2, "two groups"], [G, "realigned"]];
      if (p.play === "real") return { segs: [[0, 8, 0, 8, "real time"]], moments };
      const segs = [[0, 1.1, 0, 1.1, "start"]]; let v = 1.1, w = 1.1;
      for (const [m, lab] of moments) { const a = m - 0.65; segs.push([v, v + 0.5, w, a, "fast-forward"]); v += 0.5; segs.push([v, v + 1.15, a, a + 1.15, lab]); v += 1.15; w = a + 1.15; }
      return { segs, moments };
    }
    function pwTau(plan, t) { for (const [v0, v1, w0, w1] of plan.segs) if (t <= v1) { const u = (t - v0) / (v1 - v0); return w0 + (w1 - w0) * Math.max(0, Math.min(1, u)); } const s = plan.segs[plan.segs.length - 1]; return s[3]; }
    function simPendula(p) {
      const T = 8, RATE = 60, Ls = pwLengths(p), plan = pwPlan(p), ev = [], frames = [];
      ev.push({ t: 0, kind: "ok", text: `<b>solved</b> ${Ls.length} lengths for one ${f1(p.cyc)} s cycle: ${f2(Ls[Ls.length - 1].L)}–${f2(Ls[0].L)} m (L = g·(Γ / 2πn)²)` });
      if (p.play !== "real") for (const s of plan.segs) {
        if (s[4] === "fast-forward") ev.push({ t: s[0], kind: "ok", text: `<b>time warp</b> fast-forward ×${f1((s[3] - s[2]) / (s[1] - s[0]))} to world ${f1(s[3] + 0.65)} s` });
        else if (s[4] !== "start") ev.push({ t: s[0] + 0.65, kind: "hit", text: `<b>${s[4]}</b> at world τ = ${f2(s[2] + 0.65)} s${s[4] === "realigned" ? " · every pendulum back in phase" : ""}` });
      } else ev.push({ t: 0.05, kind: "ok", text: `<b>real time</b> · first pattern (four groups) only at ${f1(p.cyc / 4)} s` });
      for (let i = 0; i <= T * RATE; i++) { const t = i / RATE, tau = pwTau(plan, t); frames.push({ t, tau, th: Ls.map((q) => rad(p.amp) * Math.cos(q.w * tau)) }); }
      return { frames, events: ev.sort((a, b) => a.t - b.t), rate: RATE, Ls, plan };
    }
    function drawPendula(fr) {
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      const Ls = sim.Ls, N = Ls.length, dz = 0.09, zc = (N - 1) * dz / 2, top = 1.25;
      const cam = { C: [1.95, 1.75, -1.25 + zc * 0.2], T: [0, 0.62, zc] };
      const f = nrm(sub(cam.T, cam.C)), r = nrm(cross(f, [0, 1, 0])), up = cross(r, f), F = (H / 2) / Math.tan(rad(40) / 2);
      const pj = (q) => { const v = sub(q, cam.C), z = dot(v, f); return [W / 2 + F * dot(v, r) / z, H / 2 - F * dot(v, up) / z + 30, z]; };
      // floor grid + frame
      g.lineWidth = 1; g.strokeStyle = "rgba(255,255,255,.07)";
      for (let x = -1; x <= 1.001; x += 0.25) { const a = pj([x, 0, -0.3]), b = pj([x, 0, 2 * zc + 0.3]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
      for (let z = -0.3; z <= 2 * zc + 0.31; z += 0.2) { const a = pj([-1, 0, z]), b = pj([1, 0, z]); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
      g.strokeStyle = "#b9b9c2"; g.lineWidth = 4;
      const bar = [pj([0, top, -0.1]), pj([0, top, 2 * zc + 0.1])]; g.beginPath(); g.moveTo(bar[0][0], bar[0][1]); g.lineTo(bar[1][0], bar[1][1]); g.stroke();
      for (const z of [-0.1, 2 * zc + 0.1]) { const a = pj([0, top, z]), b = pj([0, 0, z]); g.lineWidth = 3; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
      const bobs = Ls.map((q, k) => { const z = k * dz, th = fr.th[k], piv = [0, top, z], b = [q.L * Math.sin(th), top - q.L * Math.cos(th), z]; return { k, piv: pj(piv), b: pj(b) }; }).sort((a, b) => b.b[2] - a.b[2]);
      for (const o of bobs) {
        const c = `hsl(${Math.round(360 * o.k / N)}, 85%, 62%)`, R = Math.max(4, 0.035 * F / o.b[2]);
        g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(o.piv[0], o.piv[1]); g.lineTo(o.b[0], o.b[1]); g.stroke();
        const grad = g.createRadialGradient(o.b[0] - R * 0.35, o.b[1] - R * 0.35, R * 0.1, o.b[0], o.b[1], R);
        grad.addColorStop(0, "#fff"); grad.addColorStop(0.35, c); grad.addColorStop(1, "rgba(0,0,0,.8)");
        g.fillStyle = grad; g.beginPath(); g.arc(o.b[0], o.b[1], R, 0, Math.PI * 2); g.fill();
      }
      // top view inset: swing vs index (the wave)
      const ix = W - 300, iy = 56, iw = 270, ih = 150;
      g.fillStyle = "rgba(0,0,0,.92)"; g.fillRect(ix, iy, iw, ih); g.strokeStyle = "rgba(255,255,255,.18)"; g.strokeRect(ix, iy, iw, ih);
      g.strokeStyle = "rgba(255,255,255,.25)"; g.beginPath(); g.moveTo(ix + iw / 2, iy + 8); g.lineTo(ix + iw / 2, iy + ih - 8); g.stroke();
      g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1.5; g.beginPath();
      Ls.forEach((q, k) => { const x = ix + iw / 2 + Math.sin(fr.th[k]) / Math.sin(rad(P.amp)) * (iw / 2 - 16), y = iy + 12 + k / Math.max(1, N - 1) * (ih - 24); k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
      Ls.forEach((q, k) => { const x = ix + iw / 2 + Math.sin(fr.th[k]) / Math.sin(rad(P.amp)) * (iw / 2 - 16), y = iy + 12 + k / Math.max(1, N - 1) * (ih - 24); g.fillStyle = `hsl(${Math.round(360 * k / N)}, 85%, 62%)`; g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fill(); });
      g.font = "500 12px JetBrains Mono, monospace"; g.fillStyle = "#b9b9c2"; g.textAlign = "left"; g.fillText("top view · swing per pendulum", ix + 8, iy + ih + 16);
      // world-time ruler with the compiled moments
      const rx = 30, ry = H - 46, rw = W - 60;
      g.strokeStyle = "rgba(255,255,255,.2)"; g.lineWidth = 2; g.beginPath(); g.moveTo(rx, ry); g.lineTo(rx + rw, ry); g.stroke();
      for (const [m, lab] of sim.plan.moments) { const x = rx + m / P.cyc * rw; g.fillStyle = "#e6c200"; g.beginPath(); g.arc(x, ry, 4, 0, Math.PI * 2); g.fill(); g.font = "500 12px JetBrains Mono, monospace"; g.fillStyle = "#b9b9c2"; g.textAlign = "center"; g.fillText(lab, x, ry - 10); }
      const cx = rx + Math.min(1, fr.tau / P.cyc) * rw; g.fillStyle = "#fff"; g.beginPath(); g.arc(cx, ry, 6, 0, Math.PI * 2); g.fill();
      g.textAlign = "left"; g.fillStyle = "#7b7b86"; g.fillText(`world τ = ${f2(fr.tau)} s of ${f1(P.cyc)} s`, rx, ry + 22);
    }

    // ---------------------------------------------------------------- gravity assist (n-body flyby, event-triggered burn)
    const STARS = (() => { const r = rng(5); return Array.from({ length: 220 }, () => [r() * W, r() * H, r() * 1.4 + 0.3, r()]); })();
    function simOrbit(p) {
      const T = 7, dt = 1 / 960, R = 34, GM = p.gm * 1e6, ev = [], frames = [];
      const pl = { x: -380, y: 40, vx: p.u, vy: 0 };
      const s = { x: -560, y: -300, vx: p.v * Math.cos(rad(p.a)), vy: p.v * Math.sin(rad(p.a)) }, v0 = Math.hypot(s.vx, s.vy);
      let state = "fly", rPrev = 1e9, dPrev = 0, peri = null, burnT = -1, minR = 1e9, minT = 0;
      ev.push({ t: 0, kind: "ok", text: `<b>launch</b> ${f1(v0 / 10)} km/s at ${f1(p.a)}° · planet moving ${f1(p.u / 10)} km/s` });
      for (let i = 0; i <= T * 960; i++) {
        const t = i * dt;
        pl.x += pl.vx * dt;
        if (state === "fly" || state === "orbit") {
          const dx = pl.x - s.x, dy = pl.y - s.y, r = Math.hypot(dx, dy), acc = GM / (r * r);
          s.vx += acc * dx / r * dt; s.vy += acc * dy / r * dt; s.x += s.vx * dt; s.y += s.vy * dt;
          if (r < minR) { minR = r; minT = t; }
          const dr = r - rPrev;
          if (!peri && dPrev < 0 && dr >= 0 && r < 12 * R) { // closest approach: the program's rule fires here
            peri = { t, r, vrel: Math.hypot(s.vx - pl.vx, s.vy - pl.vy) };
            ev.push({ t, kind: "ok", text: `<b>closest approach</b> ${f1(r / R)} radii at ${f2(t)} s · ${f1(peri.vrel / 10)} km/s relative` });
            if (p.burn > 0) { const rvx = s.vx - pl.vx, rvy = s.vy - pl.vy, vr = Math.hypot(rvx, rvy), dv = Math.min(p.burn, vr);
              s.vx -= rvx / vr * dv; s.vy -= rvy / vr * dv; burnT = t;
              const nvx = s.vx - pl.vx, nvy = s.vy - pl.vy, E = (nvx * nvx + nvy * nvy) / 2 - GM / r;
              ev.push({ t, kind: "hit", text: `<b>rule fires: retro burn</b> −${f1(dv / 10)} km/s` });
              if (E < 0) { const a = -GM / (2 * E), h = r * Math.hypot(nvx, nvy) /* at periapsis v ⟂ r */, e = Math.sqrt(Math.max(0, 1 + 2 * E * h * h / (GM * GM))), Pd = 2 * Math.PI * Math.sqrt(a * a * a / GM);
                state = "orbit"; ev.push({ t: t + 0.02, kind: "ok", text: `<b>captured</b> · orbit e = ${f2(e)}, period ${f2(Pd)} s, ${f1(a * (1 - e) / R)}–${f1(a * (1 + e) / R)} radii` }); }
              else ev.push({ t: t + 0.02, kind: "hit", text: `<b>not enough</b> · still ${f1(Math.sqrt(2 * E) / 10)} km/s over escape` });
            }
          }
          dPrev = dr; rPrev = r;
          if (r < R) { state = "crash"; ev.push({ t, kind: "hit", text: `<b>impact</b> on the planet at ${f2(t)} s · ${f1(Math.hypot(s.vx - pl.vx, s.vy - pl.vy) / 10)} km/s` }); }
        }
        if (i % 16 === 0) frames.push({ s: { ...s }, pl: { ...pl }, t, burn: burnT >= 0 && t - burnT < 0.35, crash: state === "crash" });
      }
      if (state === "fly") { const v1 = Math.hypot(s.vx, s.vy), turn = Math.round(Math.abs(((Math.atan2(s.vy, s.vx) - rad(p.a)) * 180 / Math.PI + 540) % 360 - 180));
        ev.push({ t: Math.min(T - 0.3, minT + 0.9), kind: v1 > v0 ? "ok" : "hit", text: `<b>${v1 > v0 ? "slingshot" : "braked"}</b> · speed ${f1(v0 / 10)} → ${f1(v1 / 10)} km/s (${v1 > v0 ? "+" : "−"}${f1(Math.abs(v1 - v0) / 10)}) · turned ${turn}°` }); }
      return { frames, events: ev.sort((a, b) => a.t - b.t), rate: 60, R };
    }
    function drawOrbit(fr, k) {
      const X = (x) => W / 2 + x, Y = (y) => H / 2 - y, R = sim.R;
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      for (const [x, y, r, b] of STARS) { g.fillStyle = `rgba(255,255,255,${0.25 + 0.5 * b})`; g.fillRect(x, y, r, r); }
      const pl = fr.pl, px = X(pl.x), py = Y(pl.y);
      // gravity well
      g.setLineDash([3, 7]); for (const m of [2, 4, 8]) { g.strokeStyle = `rgba(143,139,255,${0.32 / m * 2})`; g.lineWidth = 1; g.beginPath(); g.arc(px, py, R * m, 0, Math.PI * 2); g.stroke(); } g.setLineDash([]);
      // planet track
      g.strokeStyle = "rgba(143,139,255,.25)"; g.lineWidth = 2; g.beginPath(); g.moveTo(X(sim.frames[0].pl.x), py); g.lineTo(X(sim.frames[sim.frames.length - 1].pl.x), py); g.stroke();
      const atm = g.createRadialGradient(px, py, R * 0.9, px, py, R * 1.9); atm.addColorStop(0, "rgba(54,182,236,.35)"); atm.addColorStop(1, "rgba(54,182,236,0)");
      g.fillStyle = atm; g.beginPath(); g.arc(px, py, R * 1.9, 0, Math.PI * 2); g.fill();
      const body = g.createRadialGradient(px - R * 0.4, py - R * 0.4, R * 0.1, px, py, R); body.addColorStop(0, "#9fd8ff"); body.addColorStop(0.5, "#4b9cf5"); body.addColorStop(1, "#14244a");
      g.fillStyle = body; g.beginPath(); g.arc(px, py, R, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "rgba(230,194,0,.6)"; g.lineWidth = 2; g.beginPath(); g.ellipse(px, py, R * 1.7, R * 0.42, -0.35, 0, Math.PI * 2); g.stroke();
      g.font = "600 14px JetBrains Mono, monospace"; g.fillStyle = "#4b9cf5"; g.textAlign = "center"; g.fillText("planet", px, py - R * 2 - 8);
      // compiled path (dotted) and flown path (glowing)
      const pts = sim.frames.map((f) => [X(f.s.x), Y(f.s.y)]);
      g.setLineDash([2, 8]); g.strokeStyle = "rgba(242,148,35,.45)"; g.lineWidth = 2; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.setLineDash([]);
      g.shadowColor = "#f29423"; g.shadowBlur = 10; g.strokeStyle = "#f29423"; g.lineWidth = 2.5; g.beginPath(); pts.slice(0, k + 1).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.shadowBlur = 0;
      if (!fr.crash) {
        const s = fr.s, sx = X(s.x), sy = Y(s.y), a = Math.atan2(-s.vy, s.vx);
        g.save(); g.translate(sx, sy); g.rotate(a);
        if (fr.burn) { g.fillStyle = "#f75c46"; g.beginPath(); g.moveTo(12, 0); g.lineTo(34 + 10 * Math.random(), -5); g.lineTo(34 + 10 * Math.random(), 5); g.closePath(); g.fill(); }
        g.fillStyle = "#fff"; g.beginPath(); g.moveTo(12, 0); g.lineTo(-9, -7); g.lineTo(-5, 0); g.lineTo(-9, 7); g.closePath(); g.fill(); g.restore();
        g.font = "600 13px JetBrains Mono, monospace"; g.fillStyle = "#f29423"; g.textAlign = "center"; g.fillText(`probe · ${f1(Math.hypot(s.vx, s.vy) / 10)} km/s`, sx, sy - 16);
      }
      for (const e of sim.events) if (/closest|impact|burn/.test(e.text) && fr.t >= e.t && fr.t < e.t + 0.4) { const f0 = sim.frames[Math.min(sim.frames.length - 1, Math.round(e.t * 60))]; burst(X(f0.s.x), Y(f0.s.y), (fr.t - e.t) / 0.4); }
    }

    // ---------------------------------------------------------------- Rube Goldberg machine (staged mechanisms, each triggered by a compiler-detected event)
    function rubeGeom(p) {
      const n = 5, h = 0.3, t = 0.055, D = [];
      for (let i = 0; i < n; i++) { const xb = 1.75 + i * (t + p.sp); D.push({ i, h, t, xb, xf: xb + t, m: 0.1 }); }
      const xL = D[n - 1].xf, rB = 0.07, xe = xL + 0.22;
      return { D, rA: 0.075, rB, xe, shelfY: 1.9, R0: [0.25, 1.9 + p.H], R1: [1.25, 1.9], C0: [2.35, 1.55], C1: [4.3, 0.55], bucketW: 0.26, rimY: 1.0, pul: [4.85, 3.12], hp: [5.85, 3.0], hl: 0.6, hit: 0.35, bell: [5.85 + 0.6 * Math.sin(0.35) + 0.13, 3.0 - 0.6 * Math.cos(0.35)], latchY: 2.75 };
    }
    function simRube(p) {
      const T = 5.5, dt = 1 / 960, G = 9.81, Q = rubeGeom(p), D = Q.D, ev = [], frames = [];
      for (const d of D) { d.th = 0; d.w = 0; d.hit = false; d.lean = 0; }
      const I = (d) => d.m * (d.h * d.h + d.t * d.t) / 3;
      const dirR = nrm([Q.R1[0] - Q.R0[0], Q.R1[1] - Q.R0[1], 0]), Lr = Math.hypot(Q.R1[0] - Q.R0[0], Q.R1[1] - Q.R0[1]), sinA = (Q.R0[1] - Q.R1[1]) / Lr;
      const dirC = nrm([Q.C1[0] - Q.C0[0], Q.C1[1] - Q.C0[1], 0]), sinC = (Q.C0[1] - Q.C1[1]) / Math.hypot(Q.C1[0] - Q.C0[0], Q.C1[1] - Q.C0[1]);
      const A = { mode: "ramp", s: 0, v: 0, x: 0, y: 0, rot: 0 }, B = { mode: "rest", x: Q.xe - 0.1, y: Q.shelfY + Q.rB, vx: 0, vy: 0, rot: 0 };
      const bk = { dy: 0, v: 0 }, hm = { phi: -Math.PI / 2, w: 0, free: false }; let bell = -1, lamp = -1, broke = null, caughtT = -1, pinT = -1, missX = null;
      const brk = (t, text) => { if (!broke) { broke = { t, text }; ev.push({ t, kind: "hit", text: `<b>chain breaks</b> · ${text}` }); } };
      ev.push({ t: 0, kind: "ok", text: `<b>ball A</b> released from ${f2(p.H)} m` });
      const cRamp = (y, x) => Q.C0[1] + (x - Q.C0[0]) * (Q.C1[1] - Q.C0[1]) / (Q.C1[0] - Q.C0[0]);
      for (let it = 0; it <= T * 960; it++) {
        const t = it * dt;
        // --- ball A: ramp, then shelf
        if (A.mode === "ramp") { A.v += 5 / 7 * G * sinA * dt; A.s += A.v * dt; A.rot += A.v / Q.rA * dt;
          if (A.s >= Lr) { A.mode = "shelf"; A.vx = A.v * 0.96; A.x = Q.R1[0]; ev.push({ t, kind: "ok", text: `<b>ball A</b> leaves the ramp at ${f2(A.vx)} m/s` }); }
          else { A.x = Q.R0[0] + dirR[0] * A.s - sinA * Q.rA * 0; A.y = Q.R0[1] + dirR[1] * A.s + Q.rA; } }
        if (A.mode === "shelf") { A.vx = Math.max(0, A.vx - 0.06 * G * dt); A.x += A.vx * dt; A.y = Q.shelfY + Q.rA; A.rot += A.vx / Q.rA * dt;
          if (A.x + Q.rA >= D[0].xb && D[0].th < 0.05) { const w = 0.2 * A.vx * Q.rA / I(D[0]); D[0].w += w; ev.push({ t, kind: "ok", text: `<b>ball A</b> hits domino 1 · ${f2(A.vx)} m/s` }); A.vx *= 0.25; A.x = D[0].xb - Q.rA; A.mode = "slow"; }
          else if (A.vx === 0) { A.mode = "stop"; brk(t, `ball A stops ${f2(D[0].xb - A.x - Q.rA)} m short of the dominoes`); } }
        if (A.mode === "slow") { A.vx = Math.max(0, A.vx - 0.06 * G * dt); A.x = Math.min(A.x + A.vx * dt, D[0].xb - Q.rA + Math.sin(D[0].th) * 0.05); }
        // --- dominoes (pivot on front-bottom edge, impulse + leaning push)
        for (let i = 0; i < D.length; i++) {
          const d = D[i]; let a = 3 * G / (d.h * d.h + d.t * d.t) * (d.h / 2 * Math.sin(d.th) - d.t / 2 * Math.cos(d.th)) + d.lean / I(d); d.lean = 0;
          const prev = d.th; d.w += a * dt; d.th += d.w * dt; if (d.th <= 0 && d.w < 0) { d.th = 0; d.w = 0; }
          const lim = i === D.length - 1 ? 1.25 : Math.PI / 2; if (d.th > lim) { d.th = lim; d.w = 0; }
          if (d.th >= Math.PI / 2 - 1e-3 && !d.hit && D[i + 1]) brk(t, `domino ${i + 1} lands flat without reaching domino ${i + 2}: gap ${f1((D[i + 1].xb - d.xf) * 100)} cm > height ${f1(d.h * 100)} cm`);
          const nb = D[i + 1];
          if (nb) { const topX = d.xf + d.h * Math.sin(d.th), nbBack = nb.xb + nb.h * Math.sin(nb.th) * (d.h * Math.cos(d.th) / nb.h);
            if (topX > nbBack && d.th > 0) {
              if (!d.hit) { d.hit = true; nb.w += Math.sqrt(2 * 0.6 * 0.5 * I(d) * d.w * d.w / I(nb)); d.w *= 0.6; if (i === 0) ev.push({ t, kind: "ok", text: `<b>dominoes</b> start toppling` }); }
              d.th = Math.max(prev, Math.asin(Math.min(1, (nbBack - d.xf) / d.h))); d.w = Math.min(d.w, nb.w); nb.lean += 0.7 * d.m * G * d.h / 2 * Math.sin(d.th);
            } }
        }
        const last = D[D.length - 1];
        // --- ball B: knocked by the last domino, rolls off the shelf, chute, kicker, flight
        if (B.mode === "rest" && last.xf + last.h * Math.sin(last.th) >= B.x - Q.rB && last.h * Math.cos(last.th) > Q.rB) {
          B.vx = 0.85 * last.w * last.h; B.mode = "shelf"; ev.push({ t, kind: "ok", text: `<b>last domino</b> knocks ball B · ${f2(B.vx)} m/s` }); }
        if (B.mode === "shelf") { B.vx = Math.max(0, B.vx - 0.04 * G * dt); B.x += B.vx * dt; B.rot += B.vx / Q.rB * dt;
          if (B.x > Q.xe) { B.mode = "fall"; B.vy = 0; } else if (B.vx === 0) { B.mode = "stuck"; brk(t, "ball B stops on the shelf"); } }
        if (B.mode === "fall") { B.vy -= G * dt; B.x += B.vx * dt; B.y += B.vy * dt;
          if (B.y - Q.rB <= cRamp(0, B.x) && B.x > Q.C0[0]) { const vt = (B.vx * dirC[0] + B.vy * dirC[1]) * 0.85; B.mode = "chute"; B.v = Math.max(0.05, vt); B.s = (B.x - Q.C0[0]) / dirC[0]; ev.push({ t, kind: "ok", text: `<b>ball B</b> drops onto the chute` }); } }
        if (B.mode === "chute") { B.v += 5 / 7 * G * sinC * dt - 0.03 * G * dt; B.s += B.v * dt; B.rot += B.v / Q.rB * dt;
          B.x = Q.C0[0] + dirC[0] * B.s; B.y = Q.C0[1] + dirC[1] * B.s + Q.rB;
          if (B.x >= Q.C1[0]) { const v = B.v * 0.92; B.vx = v * Math.cos(rad(p.kick)); B.vy = v * Math.sin(rad(p.kick)); B.mode = "fly"; B.flyT = t; B.apex = B.y; ev.push({ t, kind: "ok", text: `<b>kicker</b> launches ball B · ${f2(v)} m/s at ${f1(p.kick)}°` }); } }
        if (B.mode === "fly" || B.mode === "miss") {
          const py = B.y; B.vy -= G * dt; B.x += B.vx * dt; B.y += B.vy * dt; B.rot += 4 * dt; B.apex = Math.max(B.apex || 0, B.y);
          const rim = Q.rimY - bk.dy, xl = p.xc - Q.bucketW / 2, xr = p.xc + Q.bucketW / 2;
          if (B.mode === "fly" && py >= rim && B.y < rim && B.vy < 0) {
            if (B.x > xl + Q.rB * 0.6 && B.x < xr - Q.rB * 0.6) { B.mode = "bucket"; caughtT = t; ev.push({ t, kind: "ok", text: `<b>caught</b> in the bucket · ${f2(Math.hypot(B.vx, B.vy))} m/s`, at: [B.x, rim] }); }
            else if (Math.abs(B.x - xl) < Q.rB * 1.3 || Math.abs(B.x - xr) < Q.rB * 1.3) { B.vx *= -0.45; B.vy *= -0.4; B.mode = "miss"; missX = B.x - p.xc; brk(t, `ball B hits the rim (${missX > 0 ? "+" : ""}${f2(missX)} m from centre)`); }
            else { missX = B.x - p.xc; B.mode = "miss"; brk(t, `ball B misses the bucket by ${f2(Math.abs(missX) - Q.bucketW / 2)} m (${missX > 0 ? "long" : "short"})`); }
          }
          if (B.y < Q.rB) { B.y = Q.rB; B.vy = -B.vy * 0.4; B.vx *= 0.7; if (B.mode === "fly") { B.mode = "miss"; brk(t, B.apex < Q.rimY ? `ball B never rises above the bucket rim (apex ${f2(B.apex)} m, rim ${f2(Q.rimY)} m)` : "ball B falls short of the bucket"); } }
        }
        // --- bucket + counterweight (Atwood machine); counterweight pulls the pin
        if (B.mode === "bucket") {
          const mb = 0.4 + 0.3, a = G * (mb - p.cw) / (mb + p.cw);
          if (a <= 0 && !broke) brk(t, `counterweight (${f2(p.cw)} kg) outweighs bucket + ball (${f2(mb)} kg): no drop`);
          if (a > 0 && bk.dy < 0.62) { bk.v += a * dt; bk.dy = Math.min(0.62, bk.dy + bk.v * dt); if (bk.dy >= 0.62) bk.v = 0; }
          B.x = p.xc; B.y = Q.rimY - bk.dy - 0.1;
          if (pinT < 0 && 2.05 + bk.dy + 0.2 >= Q.latchY) { pinT = t; hm.free = true; ev.push({ t, kind: "ok", text: `<b>latch lifted</b> by the rising counterweight · hammer released` }); }
        }
        // --- hammer pendulum → bell → lamp
        if (hm.free) {
          hm.w += -(3 * G / (2 * Q.hl)) * Math.sin(hm.phi) * dt; hm.phi += hm.w * dt;
          const hitPhi = Q.hit;
          if (hm.phi >= hitPhi && hm.w > 0) { hm.phi = hitPhi; if (bell < 0) { bell = t; ev.push({ t, kind: "ok", text: `<b>hammer strikes the bell</b> at ${f2(t)} s`, at: [Q.hp[0] + Q.hl * Math.sin(hitPhi), Q.hp[1] - Q.hl * Math.cos(hitPhi)] }); } hm.w = -hm.w * 0.35; }
        }
        if (bell >= 0 && lamp < 0 && t - bell > 0.15) { lamp = t; ev.push({ t, kind: "ok", text: `<b>lamp on</b> · the machine completes in ${f2(t)} s` }); }
        if (it % 16 === 0) frames.push({ t, A: { ...A }, B: { ...B }, th: D.map((d) => d.th), dy: bk.dy, phi: hm.phi, bell, lamp });
      }
      if (!broke && lamp < 0) {
        const last = D[D.length - 1];
        if (B.mode === "rest") { const k = D.findIndex((d) => d.th < 0.3); brk(T - 0.3, k <= 0 ? "domino 1 does not tip over" : `domino ${k + 1} is never tipped (gap too wide)`); }
        else brk(T - 0.3, "the machine is still running when the clip ends");
      }
      return { frames, events: ev.sort((a, b) => a.t - b.t), rate: 60, Q };
    }
    function drawRube(fr, k, tw) {
      const Q = sim.Q, S = 200, X = (x) => x * S, Y = (y) => H - 20 - y * S;
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 1;
      for (let x = 0; x <= 6.4; x += 0.5) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), Y(0)); g.stroke(); }
      for (let y = 0; y <= 3.5; y += 0.5) { g.beginPath(); g.moveTo(0, Y(y)); g.lineTo(W, Y(y)); g.stroke(); }
      const line = (a, b, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(b[0]), Y(b[1])); g.stroke(); };
      line([0, 0], [6.4, 0], "rgba(255,255,255,.5)", 1.5);
      // structures
      line(Q.R0, Q.R1, "#b9b9c2", 4); line(Q.R1, [Q.xe, Q.shelfY], "#b9b9c2", 4); line([Q.xe, Q.shelfY], [Q.xe, Q.shelfY - 0.12], "#b9b9c2", 3);
      line([Q.R0[0], Q.R0[1]], [Q.R0[0], 0], "rgba(185,185,194,.25)", 3); line([1.0, Q.shelfY], [1.0, 0], "rgba(185,185,194,.25)", 3);
      line([4.5, 3.4], [6.3, 3.4], "#b9b9c2", 4); line([Q.pul[0], 3.4], [Q.pul[0], Q.pul[1]], "#b9b9c2", 2); line([Q.hp[0], 3.4], Q.hp, "#b9b9c2", 2);
      line(Q.C0, Q.C1, "#b9b9c2", 4);
      const kx = Q.C1[0] + 0.12 * Math.cos(rad(P.kick)), ky = Q.C1[1] + 0.12 * Math.sin(rad(P.kick)); line(Q.C1, [kx, ky], "#36b6ec", 5);
      g.font = "500 12px JetBrains Mono, monospace"; g.fillStyle = "#36b6ec"; g.textAlign = "left"; g.fillText(`kicker ${f1(P.kick)}°`, X(Q.C1[0]) - 10, Y(Q.C1[1]) + 22);
      // dominoes
      Q.D.forEach((d, i) => { const th = fr.th[i], c = `hsl(${200 + i * 28}, 80%, 62%)`;
        g.save(); g.translate(X(d.xf), Y(Q.shelfY)); g.rotate(th); g.fillStyle = c.replace("hsl", "hsla").replace("62%)", "62%, .35)"); g.fillRect(-d.t * S, -d.h * S, d.t * S, d.h * S);
        g.strokeStyle = c; g.lineWidth = 2.5; g.strokeRect(-d.t * S, -d.h * S, d.t * S, d.h * S); g.restore(); });
      // pulley, ropes, bucket, counterweight, pin
      const [px, py] = Q.pul, rw = 0.16, dy = fr.dy, rim = Q.rimY - dy, cwY = 2.05 + dy;
      g.strokeStyle = "#b9b9c2"; g.lineWidth = 2; g.beginPath(); g.arc(X(px), Y(py), rw * S, 0, Math.PI * 2); g.stroke();
      line([px - rw, py], [P.xc, rim + 0.06], "rgba(255,255,255,.6)", 1.5); line([px + rw, py], [px + rw, cwY + 0.2], "rgba(255,255,255,.6)", 1.5);
      const bw = Q.bucketW / 2; g.strokeStyle = "#36b6ec"; g.fillStyle = "rgba(54,182,236,.18)"; g.lineWidth = 3; g.beginPath();
      g.moveTo(X(P.xc - bw), Y(rim)); g.lineTo(X(P.xc - bw * 0.8), Y(rim - 0.24)); g.lineTo(X(P.xc + bw * 0.8), Y(rim - 0.24)); g.lineTo(X(P.xc + bw), Y(rim)); g.fill(); g.stroke();
      g.fillStyle = "#36b6ec"; g.textAlign = "center"; g.fillText("bucket", X(P.xc), Y(rim - 0.24) + 16);
      g.fillStyle = "rgba(182,128,240,.35)"; g.strokeStyle = "#b680f0"; g.lineWidth = 3; g.fillRect(X(px + rw - 0.1), Y(cwY + 0.2), 0.2 * S, 0.2 * S); g.strokeRect(X(px + rw - 0.1), Y(cwY + 0.2), 0.2 * S, 0.2 * S);
      g.fillStyle = "#b680f0"; g.fillText(`${f2(P.cw)} kg`, X(px + rw), Y(cwY) + 16);
      const head = [Q.hp[0] + Q.hl * Math.sin(fr.phi), Q.hp[1] - Q.hl * Math.cos(fr.phi)];
      { const free = fr.phi > -1.5, lx0 = Q.hp[0] - Q.hl; // latch post under the hammer head
        const armL = (lx0 + 0.09 - (Q.pul[0] + 0.16)) * S, post = (3.0 - 0.06 - Q.latchY) * S;
        g.save(); g.translate(X(lx0 + 0.09), Y(Q.latchY)); g.rotate(free ? 0.55 : 0); g.strokeStyle = "#e6c200"; g.lineWidth = 4; g.beginPath(); g.moveTo(-armL, 0); g.lineTo(0, 0); g.lineTo(0, -post); g.stroke();
        g.fillStyle = "#e6c200"; g.beginPath(); g.arc(0, 0, 4, 0, Math.PI * 2); g.fill(); g.restore();
        g.font = "500 12px JetBrains Mono, monospace"; g.fillStyle = "#e6c200"; g.textAlign = "left"; g.fillText(free ? "latch lifted" : "latch", X(lx0 + 0.16), Y(Q.latchY) + 4); }
      // hammer, bell, lamp, sign
      line(Q.hp, head, "#f29423", 5); g.fillStyle = "#f29423"; g.fillRect(X(head[0]) - 12, Y(head[1]) - 12, 24, 24);
      g.fillStyle = "#b9b9c2"; g.beginPath(); g.arc(X(Q.hp[0]), Y(Q.hp[1]), 5, 0, Math.PI * 2); g.fill();
      const [bx, by] = Q.bell, ring = fr.bell >= 0 ? fr.t - fr.bell : -1;
      g.save(); g.translate(X(bx), Y(by)); if (ring >= 0 && ring < 1.5) g.rotate(Math.sin(ring * 30) * 0.18 * Math.exp(-ring * 2));
      g.fillStyle = "rgba(230,194,0,.3)"; g.strokeStyle = "#e6c200"; g.lineWidth = 3; g.beginPath(); g.moveTo(-18, 22); g.quadraticCurveTo(-18, -20, 0, -22); g.quadraticCurveTo(18, -20, 18, 22); g.closePath(); g.fill(); g.stroke(); g.restore();
      if (ring >= 0 && ring < 1.2) for (let q = 1; q <= 3; q++) { const R = (ring * 90 + q * 18) % 110; g.strokeStyle = `rgba(230,194,0,${Math.max(0, 0.7 - R / 120)})`; g.lineWidth = 2; g.beginPath(); g.arc(X(bx), Y(by), R, -0.9, 0.9); g.stroke(); g.beginPath(); g.arc(X(bx), Y(by), R, Math.PI - 0.9, Math.PI + 0.9); g.stroke(); }
      const lx = 1.9, ly = 3.3, on = fr.lamp >= 0;
      g.fillStyle = on ? "#e6c200" : "#555"; g.beginPath(); g.arc(X(lx), Y(ly), 10, 0, Math.PI * 2); g.fill();
      if (on) { const k2 = Math.min(1, (fr.t - fr.lamp) / 0.4), gr = g.createLinearGradient(0, Y(ly), 0, Y(2.6)); gr.addColorStop(0, `rgba(230,194,0,${0.45 * k2})`); gr.addColorStop(1, "rgba(230,194,0,0)");
        g.fillStyle = gr; g.beginPath(); g.moveTo(X(lx) - 8, Y(ly)); g.lineTo(X(lx) + 8, Y(ly)); g.lineTo(X(lx + 0.45), Y(2.6)); g.lineTo(X(lx - 0.45), Y(2.6)); g.closePath(); g.fill(); }
      g.font = "800 44px Inter, sans-serif"; g.textAlign = "center"; g.fillStyle = on ? "#e6c200" : "rgba(255,255,255,.12)"; if (on) { g.shadowColor = "#e6c200"; g.shadowBlur = 22; } g.fillText("P2V", X(lx), Y(2.62)); g.shadowBlur = 0;
      // compiled paths and balls
      for (const key of ["A", "B"]) {
        const pts = sim.frames.map((f) => [X(f[key].x), Y(f[key].y)]).filter((q, i) => sim.frames[i][key].mode !== "rest" || key === "A");
        const c = key === "A" ? COL.red : COL.blue;
        g.setLineDash([3, 8]); g.strokeStyle = c + "60"; g.lineWidth = 2; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.setLineDash([]);
        const b = fr[key]; ball({ id: key === "A" ? "ball A" : "ball B", c, x: b.x, y: b.y, r: key === "A" ? Q.rA : Q.rB, rot: b.rot }, (x, y) => [X(x), Y(y)], S);
      }
      for (const e of sim.events) if (e.at && tw >= e.t && tw < e.t + 0.35) burst(X(e.at[0]), Y(e.at[1]), (tw - e.t) / 0.35);
    }

    // ---------------------------------------------------------------- time warp (glass vase)
    function simGlass() {
      const T = 5, dt = 1 / HZ, frames = [], ev = [];
      const b = { id: "vase", c: COL.green, x: 0, y: 1.6, vx: 0, vy: 0, r: 0.2, rot: 0, alive: true };
      const frags = [];
      for (let i = 0; i <= T * HZ; i++) {
        if (b.alive) { b.vy -= 9.81 * dt; b.y += b.vy * dt;
          if (b.y - b.r < 0) { b.alive = false; ev.push({ t: i * dt, kind: "hit", text: `<b>vase shatters</b> at ${f2(i * dt)} s · 10 fragments` });
            for (let q = 0; q < 10; q++) { const a = Math.PI * (0.1 + 0.8 * q / 9), s = 0.6 + 0.9 * ((q * 37) % 10) / 10;
              frags.push({ c: b.c, x: 0, y: 0.08, vx: Math.cos(a) * s * (q % 2 ? 1 : -1) * 1.2, vy: Math.sin(a) * s * 1.6, r: 0.05 + 0.03 * ((q * 13) % 3), rot: q, frag: true }); } } }
        for (const f of frags) { f.vy -= 9.81 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.rot += 6 * dt * Math.sign(f.vx); if (f.y < f.r) { f.y = f.r; f.vy = -f.vy * 0.25; f.vx *= 0.7; if (Math.abs(f.vy) < 0.3) f.vy = 0; } }
        if (i % STEP === 0) frames.push([...(b.alive ? [{ ...b }] : []), ...frags.map((f) => ({ ...f }))]);
      }
      return { frames, events: ev, rate: HZ / STEP };
    }
    const gPx = (x, y) => [W / 2 + x * 180, H - 120 - y * 180];
    function drawTime(fr, k, tw, tv) {
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      const hz = H - 120; g.lineWidth = 1;
      g.strokeStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.moveTo(0, hz); g.lineTo(W, hz); g.stroke();
      for (let q = -14; q <= 14; q++) { g.strokeStyle = "rgba(255,255,255,.08)"; g.beginPath(); g.moveTo(W / 2 + q * 40, hz); g.lineTo(W / 2 + q * 150, H); g.stroke(); }
      for (const b of fr) {
        const [x, y] = gPx(b.x, b.y), r = b.r * 180;
        g.save(); g.translate(x, y);
        if (b.frag) { g.rotate(b.rot); g.beginPath(); g.moveTo(-r, r * .6); g.lineTo(r, r * .8); g.lineTo(0, -r); g.closePath(); g.fillStyle = b.c + "66"; g.fill(); g.lineWidth = 2; g.strokeStyle = b.c; g.stroke(); }
        else { g.fillStyle = b.c + "55"; g.fillRect(-r * .7, -r * 1.3, r * 1.4, r * 2.6); g.lineWidth = 3; g.strokeStyle = b.c; g.strokeRect(-r * .7, -r * 1.3, r * 1.4, r * 2.6); }
        g.restore();
      }
      for (const e of sim.events) if (tw >= e.t && tw < e.t + 0.35) { const [x, y] = gPx(0, 0.05); burst(x, y, (tw - e.t) / 0.35); }
      // world time vs video time
      const x0 = W - 300, y0 = 70, w = 250, h = 130, T = 5;
      g.fillStyle = "rgba(0,0,0,.6)"; g.strokeStyle = "rgba(255,255,255,.15)"; g.fillRect(x0 - 14, y0 - 30, w + 28, h + 52); g.strokeRect(x0 - 14, y0 - 30, w + 28, h + 52);
      g.font = "500 13px JetBrains Mono, monospace"; g.fillStyle = "#b9b9c2"; g.textAlign = "left"; g.fillText("world time  vs  video time", x0, y0 - 10);
      g.strokeStyle = "rgba(255,255,255,.25)"; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0, y0 + h); g.lineTo(x0 + w, y0 + h); g.stroke();
      g.strokeStyle = COL.blue; g.lineWidth = 3; g.beginPath();
      for (let q = 0; q <= 100; q++) { const tt = q / 100 * T, px = x0 + tt / T * w, py = y0 + h - warp(tt) / T * h; q ? g.lineTo(px, py) : g.moveTo(px, py); }
      g.stroke();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(x0 + tv / T * w, y0 + h - warp(tv) / T * h, 5, 0, Math.PI * 2); g.fill();
    }

    // ---------------------------------------------------------------- shared drawing
    function ball(b, toPx, scale) {
      const [x, y] = toPx(b.x, b.y), r = Math.max(5, b.r * scale);
      g.save(); g.translate(x, y); g.rotate(-b.rot);
      const grad = g.createLinearGradient(-r, 0, r, 0); grad.addColorStop(0, b.c + "55"); grad.addColorStop(1, b.c + "cc");
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fillStyle = grad; g.fill(); g.lineWidth = 2.5; g.strokeStyle = b.c; g.stroke();
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r); g.lineWidth = 2.5; g.strokeStyle = b.id === "white" ? "#111" : "#fff"; g.stroke();
      g.restore();
      g.font = "600 14px JetBrains Mono, monospace"; g.fillStyle = b.c; g.textAlign = "center"; g.fillText(b.id, x, y - r - 9);
    }
    function tracks(frames, upto, toPx) {
      const ids = {};
      frames.forEach((fr, k) => fr.forEach((b) => { (ids[b.id] = ids[b.id] || { c: b.c, pts: [] }).pts.push([k, ...toPx(b.x, b.y)]); }));
      for (const id in ids) {
        const { c, pts } = ids[id];
        g.setLineDash([3, 9]); g.lineWidth = 2; g.strokeStyle = c + "70";
        g.beginPath(); pts.forEach(([, x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.setLineDash([]);
        g.lineWidth = 2.5; g.strokeStyle = c + "d0"; g.beginPath(); let first = true;
        for (const [k, x, y] of pts) { if (k > upto) break; first ? g.moveTo(x, y) : g.lineTo(x, y); first = false; } g.stroke();
      }
    }
    function burst(x, y, k) {
      g.save(); g.translate(x, y); g.strokeStyle = `rgba(230,194,0,${1 - k})`; g.lineWidth = 3;
      for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; g.beginPath(); g.moveTo(Math.cos(a) * 16 * (1 + k), Math.sin(a) * 16 * (1 + k)); g.lineTo(Math.cos(a) * 30 * (1 + k), Math.sin(a) * 30 * (1 + k)); g.stroke(); }
      g.restore();
    }

    // ---------------------------------------------------------------- loop + UI
    function frame(now) {
      if (!sim) return;
      const T = PRESETS[preset].T, t = ((now - t0) / 1000) % (T + 0.6), tv = Math.min(t, T), tw = warp(tv);
      const k = Math.min(sim.frames.length - 1, Math.max(0, Math.round(tw * sim.rate))), fr = sim.frames[k];
      if (preset === "pool") drawPool(fr, k, tw); else if (preset === "dive") drawDive(fr, k); else if (preset === "hoop") drawHoop(fr, k, tw); else if (preset === "fire") drawFire(fr, k, tw); else if (preset === "bullet") drawBullet(fr); else if (preset === "drones") drawDrones(fr, k); else if (preset === "domino") drawDomino(fr); else if (preset === "pendula") drawPendula(fr); else if (preset === "orbit") drawOrbit(fr, k); else if (preset === "rube") drawRube(fr, k, tw); else drawTime(fr, k, tw, tv);
      $("#labClock").textContent = tv.toFixed(2) + " s";
      $("#labWorld").innerHTML = preset === "time" ? `world <b>${tw.toFixed(2)} s</b>` : fr.cam ? `world <b>${fr.cam.tau.toFixed(2)} s</b>` : fr.tau !== undefined ? `world <b>${fr.tau.toFixed(2)} s</b>` : "";
      $("#labBar").style.width = (tv / T * 100) + "%";
      const rep = $("#labReport"), shown = sim.events.filter((e) => e.t <= tw + 1e-3);
      if (rep.dataset.n !== String(shown.length)) { rep.dataset.n = shown.length; rep.innerHTML = shown.map((e) => `<div class="${e.kind}"><i>${f2(e.t)}</i>${e.text}</div>`).join("") || `<div class="wait">waiting for events…</div>`;  const box = rep.parentElement; box.scrollTop = box.scrollHeight; }
    }
    let raf = 0, visible = false;
    const loop = (now) => { frame(now); if (visible) raf = requestAnimationFrame(loop); };
    new IntersectionObserver((es) => es.forEach((e) => { visible = e.isIntersecting; if (visible) { cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); } }), { threshold: 0.1 }).observe(cv);

    function setPreset(p) {
      preset = p; const D = PRESETS[p];
      $$("#labTabs button").forEach((b) => b.classList.toggle("on", b.dataset.preset === p));
      P = { ...Object.fromEntries(D.params.map((q) => [q.k, q.value])), ...(D.extra || {}) }; mode = "freeze";
      $("#labNote").textContent = D.note;
      const box = $("#labParams"); box.innerHTML = "";
      for (const q of D.params) {
        const row = el("div", "lab-param", `<label><span>${q.label}</span><b data-v="${q.k}"></b></label><input type="range" min="${q.min}" max="${q.max}" step="${q.step}" value="${q.value}">`);
        $("input", row).addEventListener("input", (e) => { P[q.k] = parseFloat(e.target.value); recompile(q.k); });
        box.appendChild(row);
      }
      const qb = $("#labQuick"); qb.innerHTML = "";
      for (const [label, vals] of D.quick) {
        const b = el("button", "", label);
        b.onclick = () => { if (vals.mode) mode = vals.mode; Object.assign(P, Object.fromEntries(Object.entries(vals).filter(([k]) => k !== "mode")));
          D.params.forEach((q, i) => ($$("#labParams input")[i].value = P[q.k])); recompile(); };
        b.dataset.vals = JSON.stringify(vals); qb.appendChild(b);
      }
      recompile();
    }
    function recompile(changed) {
      const D = PRESETS[preset];
      D.params.forEach((q) => { $(`#labParams b[data-v="${q.k}"]`).textContent = q.fmt(P[q.k]); });
      $("#labCode").innerHTML = D.code(P);
      if (changed) $$(`#labCode .hot[data-k="${changed}"]`).forEach((n) => n.classList.add("flash"));
      $$("#labQuick button").forEach((b) => { const v = JSON.parse(b.dataset.vals); b.classList.toggle("on", Object.entries(v).every(([k, x]) => (k === "mode" ? mode === x : typeof x === "string" ? P[k] === x : Math.abs(P[k] - x) < 1e-6))); });
      sim = preset === "pool" ? simPool(P) : preset === "dive" ? simDive(P) : preset === "hoop" ? simHoop(P) : preset === "fire" ? simFire(P) : preset === "bullet" ? simBullet(P) : preset === "drones" ? simDrones(P) : preset === "domino" ? simDomino(P) : preset === "pendula" ? simPendula(P) : preset === "orbit" ? simOrbit(P) : preset === "rube" ? simRube(P) : simGlass();
      t0 = performance.now(); $("#labReport").dataset.n = "-1";
    }
    $$("#labTabs button").forEach((b) => (b.onclick = () => setPreset(b.dataset.preset)));
    window.__p2vLab = { drawAt: (t) => frame(t0 + t * 1000), setPreset: (p) => setPreset(p), simPool, simDive, simHoop, simFire, simBullet, simDrones, simDomino, simPendula, simOrbit, simRube };   // used by the page's tests; harmless
    return { init: () => setPreset("dive") };
  })();

  // ------------------------------------------------------------------------------------------------ program edits (diff)
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const LEVER = { camera: "--sp-cyan", position: "--sp-blue", "new entity": "--sp-celery", speed: "--sp-indigo", effect: "--sp-fuchsia",
                  time: "--sp-indigo", object: "--sp-orange", "depth order": "--sp-magenta", "object count": "--sp-yellow" };
  function renderRows(rows, box) {
    for (const r of rows) {
      if (r.t === "fold") {
        const f = el("div", "fold", `⋯ ${r.n} unchanged lines`);
        const inner = el("div"); inner.hidden = true; renderRows(r.rows, inner);
        f.onclick = () => { inner.hidden = !inner.hidden; f.textContent = inner.hidden ? `⋯ ${r.n} unchanged lines` : "⌃ fold"; };
        box.append(f, inner); continue;
      }
      let cls = "", sg = " ", body = "";
      if (r.t === "same") body = esc(r.text);
      else if (r.t === "add") { cls = "add"; sg = "+"; body = esc(r.text); }
      else if (r.t === "del") { cls = "del"; sg = "−"; body = esc(r.text); }
      else if (r.t === "mod") { cls = "add"; sg = "~"; body = r.segs.map(([op, s]) => op === "=" ? esc(s) : op === "+" ? `<ins>${esc(s)}</ins>` : `<del>${esc(s)}</del>`).join(""); }
      const note = r.note ? ` <span class="note">// ${esc(r.note)}</span>` : "";
      box.appendChild(el("div", "ln " + cls, `<span class="no">${r.r || r.l || ""}</span><span class="sg">${sg}</span><span>${body}${note}</span>`));
    }
  }
  function programEdits() {
    const P = D.progedits, tabs = $("#peTabs");
    const set = (m, id) => { const v = $("#" + id); const had = !!v.src; v.dataset.poster = m.p; v.dataset.src = m.v; if (had) { v.poster = m.p; v.src = m.v; } v.controls = true; v.disablePictureInPicture = true; vids.add(v); };
    set(P.base.video, "peBase"); set(P.base.control, "peBaseCtl");
    sync($("#peBase"), $("#peBaseCtl")); sync($("#peBase"), $("#peEdit")); sync($("#peEdit"), $("#peEditCtl"));
    const show = (v, btn) => {
      $$(".pe-tab", tabs).forEach((b) => b.classList.toggle("on", b === btn));
      const box = $("#peDiff"); box.innerHTML = ""; renderRows(v.rows, box);
      set(v.video, "peEdit"); set(v.control, "peEditCtl"); $("#peTitle").textContent = "Edited";
      const ul = $("#peEdits"); ul.innerHTML = "";
      v.edits.forEach((e, i) => { const li = el("li", "", `<b style="background:var(${LEVER[e.lever] || "--sp-indigo"})">${e.lever}</b><span>${esc(e.text)}</span>`); li.style.animationDelay = i * 90 + "ms"; ul.appendChild(li); });
      for (const id of ["peBase", "peBaseCtl", "peEdit", "peEditCtl"]) { const x = $("#" + id); x.currentTime = 0; }
      if (inView($("#program-edits"))) for (const id of ["peBase", "peBaseCtl", "peEdit", "peEditCtl"]) play($("#" + id));
    };
    // the diff panel matches the height of the video column; the button expands it to the full diff
    const code = $("#peCode"), more = $("#peMore"), right = code.nextElementSibling, diff = $("#peDiff");
    const fit = () => {
      if (!code.classList.contains("open")) code.style.height = right.offsetHeight + "px";
      more.style.display = code.classList.contains("open") || diff.scrollHeight > diff.clientHeight + 4 ? "" : "none";
    };
    more.onclick = () => { const o = code.classList.toggle("open"); code.style.height = o ? "auto" : right.offsetHeight + "px"; more.textContent = o ? "Collapse" : "Show full diff"; fit(); };
    new ResizeObserver(fit).observe(right);
    P.variants.forEach((v, i) => {
      const b = el("button", "pe-tab", `${v.title}<small>${v.edits.map((e) => e.lever).join(" · ")}</small>`);
      b.onclick = () => { show(v, b); requestAnimationFrame(fit); }; tabs.appendChild(b); if (!i) show(v, b);
    });
  }
  const inView = (n) => { const r = n.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; };

  // ------------------------------------------------------------------------------------------------ studio: recording + playground
  function studio() {
    const v = $("#recVideo"), rec = D.studio;
    v.dataset.hold = 1;   // never autoplays: the recording starts only from its play button
    v.defaultPlaybackRate = 4; v.playbackRate = 4;
    v.addEventListener("loadedmetadata", () => { v.playbackRate = 4; });
    const setRec = (k) => { v.pause(); v.dataset.poster = rec[k].p; v.dataset.src = rec[k].v;
      if (v.src) { v.poster = rec[k].p; v.preload = "none"; v.src = rec[k].v; v.defaultPlaybackRate = 4; v.playbackRate = 4; } };
    $$("#recTabs button").forEach((b) => (b.onclick = () => { $$("#recTabs button").forEach((x) => x.classList.toggle("on", x === b)); setRec(b.dataset.rec); }));
    vids.add(v); setRec("a");
    const big = $("#recPlay");   // large play button over the recording; hidden while it plays
    const showBig = () => big.classList.toggle("hide", !v.paused);
    big.onclick = () => play(v);
    ["play", "pause", "ended", "emptied"].forEach((e) => v.addEventListener(e, showBig)); showBig();
    playground();
  }

  function playground() {
    const cv = $("#pgCanvas"), g = cv.getContext("2d"), W = 1280, H = 720, T = 5, FPS = 16;
    const base = () => ({
      order: ["title", "car", "runner"], // back to front
      ents: {
        runner: { label: "runner", c: "#f75c46", keys: [[0, 220, 470, 90, 210], [2.5, 640, 450, 90, 210], [5, 1060, 470, 90, 210]] },
        car: { label: "car", c: "#4b9cf5", keys: [[0, 1100, 520, 300, 130], [5, 180, 520, 300, 130]] },
        title: { label: "title", c: "#e6c200", text: "RUN", keys: [[0, 640, 160, 420, 120], [5, 640, 140, 460, 130]] },
      },
    });
    let S = base(), t = 0, playing = true, last = performance.now(), drag = null, prevJson = "";
    const ease = (x) => x * x * (3 - 2 * x);
    function at(e, tt) {
      const k = e.keys; if (tt <= k[0][0]) return k[0].slice(1); if (tt >= k[k.length - 1][0]) return k[k.length - 1].slice(1);
      for (let i = 0; i < k.length - 1; i++) if (tt <= k[i + 1][0]) { const a = k[i], b = k[i + 1], u = ease((tt - a[0]) / (b[0] - a[0])); return a.slice(1).map((v, j) => v + (b[j + 1] - v) * u); }
    }
    function draw() {
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      const hz = 330; g.strokeStyle = "rgba(255,255,255,.5)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, hz); g.lineTo(W, hz); g.stroke();
      for (let k = -12; k <= 12; k++) { g.strokeStyle = "rgba(255,255,255,.07)"; g.lineWidth = 1; g.beginPath(); g.moveTo(W / 2 + k * 50, hz); g.lineTo(W / 2 + k * 260, H); g.stroke(); }
      for (let k = 1; k < 7; k++) { const y = hz + Math.pow(k / 7, 1.7) * (H - hz); g.strokeStyle = "rgba(255,255,255,.06)"; g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
      for (const id of S.order) { // paths
        const e = S.ents[id]; g.setLineDash([3, 8]); g.strokeStyle = e.c + "88"; g.lineWidth = 2; g.beginPath();
        for (let s = 0; s <= 50; s++) { const [x, y] = at(e, s / 50 * T); s ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.setLineDash([]);
        for (const k of e.keys) { g.fillStyle = e.c; g.save(); g.translate(k[1], k[2]); g.rotate(Math.PI / 4); g.fillRect(-5, -5, 10, 10); g.restore(); }
      }
      for (const id of S.order) { // back to front
        const e = S.ents[id], [x, y, w, h] = at(e, t);
        if (e.text) {
          g.font = `900 ${Math.round(h * 0.9)}px Inter, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
          g.fillStyle = e.c + "cc"; g.fillText(e.text, x, y); g.strokeStyle = e.c; g.lineWidth = 2; g.strokeRect(x - w / 2, y - h / 2, w, h);
        } else {
          const grad = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); grad.addColorStop(0, e.c + "26"); grad.addColorStop(1, e.c + "80");
          g.fillStyle = grad; g.fillRect(x - w / 2, y - h / 2, w, h);
          g.lineWidth = 3; g.strokeStyle = e.c; g.strokeRect(x - w / 2, y - h / 2, w, h);
          g.strokeStyle = "#fff"; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h / 2); g.stroke();
        }
        g.font = "600 15px JetBrains Mono, monospace"; g.fillStyle = e.c; g.textAlign = "left"; g.textBaseline = "alphabetic";
        g.fillText(`${e.label}  z${S.order.length - S.order.indexOf(id)}`, x - w / 2, y - h / 2 - 10);
        if (drag && drag.id === id) { g.strokeStyle = "#fff"; g.setLineDash([6, 6]); g.lineWidth = 1.5; g.strokeRect(x - w / 2 - 6, y - h / 2 - 6, w + 12, h + 12); g.setLineDash([]); }
      }
    }
    function json() {
      const r2 = (v) => Math.round(v);
      const ents = S.order.slice().reverse().map((id) => {
        const e = S.ents[id];
        return `    { <k>"entity"</k>: <s>"${id}"</s>,${e.text ? ` <k>"text"</k>: <s>"${e.text}"</s>,` : ""} <k>"z"</k>: <n>${S.order.length - S.order.indexOf(id)}</n>,\n      <k>"keys"</k>: [\n` +
          e.keys.map((k) => `        [<n>${k[0].toFixed(2)}</n>, <n>${r2(k[1])}</n>, <n>${r2(k[2])}</n>, <n>${r2(k[3])}</n>, <n>${r2(k[4])}</n>]`).join(",\n") + "\n      ] }";
      }).join(",\n");
      const src = `{ <k>"canvas"</k>: [<n>1280</n>, <n>720</n>], <k>"duration"</k>: <n>5</n>,\n  <k>"entities"</k>: [\n${ents}\n  ] }`;
      const lines = src.split("\n"), old = prevJson.split("\n");
      const html = lines.map((l, i) => { const h = l.replace(/<k>/g, '<span class="k">').replace(/<s>/g, '<span class="s">').replace(/<n>/g, '<span class="n">').replace(/<\/[ksn]>/g, "</span>"); return prevJson && old[i] !== l ? `<span class="chg">${h}</span>` : h; }).join("\n");
      prevJson = src; $("#pgJson").innerHTML = html;
      const keys = $("#pgKeys"); keys.innerHTML = "";
      for (const id of S.order) for (const k of S.ents[id].keys) { const i = el("i"); i.style.left = (k[0] / T * 100) + "%"; i.style.top = "50%"; i.style.background = S.ents[id].c; keys.appendChild(i); }
    }
    function pick(px, py) {
      for (const id of S.order.slice().reverse()) { const [x, y, w, h] = at(S.ents[id], t); if (Math.abs(px - x) < w / 2 && Math.abs(py - y) < h / 2) return id; }
      return null;
    }
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
    cv.addEventListener("pointerdown", (e) => {
      const [x, y] = pos(e), id = pick(x, y); if (!id) return;
      const [ex, ey] = at(S.ents[id], t); drag = { id, dx: x - ex, dy: y - ey }; setPlaying(false); cv.classList.add("drag"); cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener("pointermove", (e) => {
      if (!drag) { const [x, y] = pos(e); cv.style.cursor = pick(x, y) ? "grab" : "default"; return; }
      const [x, y] = pos(e), en = S.ents[drag.id], tq = Math.round(t * FPS) / FPS, cur = at(en, tq);
      let k = en.keys.find((q) => Math.abs(q[0] - tq) < 1e-6);
      if (!k) { k = [tq, ...cur]; en.keys.push(k); en.keys.sort((a, b) => a[0] - b[0]); }
      k[1] = Math.max(0, Math.min(W, x - drag.dx)); k[2] = Math.max(0, Math.min(H, y - drag.dy));
      draw(); json();
    });
    cv.addEventListener("pointerup", () => { drag = null; cv.classList.remove("drag"); draw(); });
    const scrub = $("#pgScrub");
    scrub.addEventListener("input", () => { t = parseFloat(scrub.value); setPlaying(false); draw(); tc(); });
    const tc = () => { $("#pgTc").textContent = t.toFixed(2) + " s"; scrub.value = t; };
    function setPlaying(p) { playing = p; $("#pgPlayIcon").setAttribute("d", p ? "M4 2h3v12H4zM9 2h3v12H9z" : "M4 2l10 6-10 6z"); last = performance.now(); }
    $("#pgPlay").onclick = () => setPlaying(!playing);
    $$("#pgTools button").forEach((b) => (b.onclick = () => {
      const a = b.dataset.act;
      if (a === "reset") S = base();
      if (a === "swap") { const i = S.order.indexOf("car"), j = S.order.indexOf("runner"); [S.order[i], S.order[j]] = [S.order[j], S.order[i]]; }
      if (a === "reverse") { const k = S.ents.car.keys; const ts = k.map((q) => q[0]); S.ents.car.keys = k.map((q, i) => [ts[i], ...k[k.length - 1 - i].slice(1)]); }
      if (a === "late") { S.ents.runner.keys = S.ents.runner.keys.map((q) => [Math.min(T, q[0] + 1), ...q.slice(1)]); const k0 = S.ents.runner.keys[0]; if (k0[0] > 0) S.ents.runner.keys.unshift([0, ...k0.slice(1)]); }
      draw(); json(); setPlaying(true);
    }));
    let vis = false;
    new IntersectionObserver((es) => es.forEach((e) => { vis = e.isIntersecting; if (vis) { last = performance.now(); requestAnimationFrame(loop); } })).observe(cv);
    function loop(now) {
      if (playing) { t = (t + (now - last) / 1000) % T; tc(); } last = now; draw();
      if (vis) requestAnimationFrame(loop);
    }
    json(); draw();
  }


  // ------------------------------------------------------------------------------------------------ controlled generation: control | generated
  function pairCard(title, cat, desc, left, right, lt, rt) {
    const card = el("article", "pair");
    if (title) card.append(el("h4", "", (cat ? `<span class="cat" style="color:var(${CAT[cat] || "--ink-3"})">${cat}</span>` : "") + title));
    const vs = el("div", "vids");
    const [a, av] = cell(left, lt, "ctl"), [b, bv] = cell(right, rt, "gen");
    vs.append(a, b); sync(bv, av);
    card.append(vs);
    if (desc) card.append(el("p", "", desc));
    return card;
  }
  function generation() {
    const grid = $("#genGrid");
    D.controls.forEach((c) => { const card = pairCard(c.title, null, c.desc, c.ctl, c.gen, "control", "generated"); card.dataset.cat = c.cat; grid.appendChild(card); });
    tabs($("#genFilters"), [...new Set(D.controls.map((c) => c.cat))],
         (n) => $$(".pair", grid).forEach((x) => x.classList.toggle("hide", x.dataset.cat !== n)));
  }

  // ------------------------------------------------------------------------------------------------ tab bar: one group visible at a time
  function tabs(bar, names, onPick) {
    const btns = names.map((n) => { const b = el("button", "", n); b.onclick = () => pick(n); bar.append(b); return b; });
    function pick(n) { btns.forEach((b) => b.classList.toggle("on", b.textContent === n)); onPick(n); }
    pick(names[0]);
  }

  // ------------------------------------------------------------------------------------------------ counterfactuals: columns = variants, rows = control / generated
  function counterfactuals() {
    const root = $("#cfRows");
    for (const r of D.counterfactuals) {
      const row = el("div", "cf"); row.dataset.tab = r.tab; row.append(el("h4", "", r.title), el("p", "", r.sub));
      if (r.variants.length > 2) row.classList.add("full");   // pairs sit two to a row
      const t = el("div", "vtable"); t.style.setProperty("--n", r.variants.length);
      t.append(el("div"));
      r.variants.forEach((v) => t.append(el("div", "colh", v.label)));
      t.append(el("div", "rowh", "Control"));
      const ctl = r.variants.map((v) => { const [d, x] = cell(v.ctl); t.append(d); return x; });
      t.append(el("div", "rowh", "Generated"));
      const gen = r.variants.map((v) => { const [d, x] = cell(v.gen); t.append(d); return x; });
      gen.forEach((g, i) => { sync(g, ctl[i]); if (i) sync(gen[0], g); });
      const sc = el("div", "xscroll"); sc.append(t); row.append(sc); root.appendChild(row);
    }
    tabs($("#cfTabs"), [...new Set(D.counterfactuals.map((r) => r.tab))],
         (n) => $$(".cf", root).forEach((r) => r.classList.toggle("hide", r.dataset.tab !== n)));
  }

  // ------------------------------------------------------------------------------------------------ real-video edits: source | edited control | edited video
  function editRow(e) {
    const r = el("div", "single");
    r.append(el("p", "", e.instruction));
    const t = el("div", "vtable");
    const [a, av] = cell(e.src, "source", "src"), [b, bv] = cell(e.ctl, "edited control", "ctl"), [c, cv] = cell(e.out, "edited", "gen");
    t.append(a, b, c); sync(av, bv); sync(av, cv);
    r.append(t); return r;
  }
  function realEdits() {
    const root = $("#editGroups");
    for (const gr of D.edit_groups) {
      const g = el("div", "eg"); g.append(el("h4", "", `${gr.title} <span style="color:var(--ink-3);font-weight:400">· ${gr.sub}</span>`));
      const t = el("div", "vtable"); t.style.setProperty("--n", gr.edits.length);
      t.append(el("div", "colh srch", "Source video"), el("div"));
      gr.edits.forEach((e) => t.append(el("div", "colh", e.instruction)));
      const [sd, sv] = cell(gr.source, "source", "src"); sd.classList.add("srccell"); t.append(sd);
      t.append(el("div", "rowh", "Edited control"));
      const outs = [], ctls = [];
      gr.edits.forEach((e) => { const [d, v] = cell(e.ctl, "control", "ctl"); t.append(d); ctls.push(v); });
      t.append(el("div", "rowh", "Edited video"));
      gr.edits.forEach((e) => { const [d, v] = cell(e.out, "edited", "gen"); t.append(d); outs.push(v); });
      outs.forEach((o, i) => { sync(sv, o); sync(o, ctls[i]); });
      const sc = el("div", "xscroll"); sc.append(t); g.append(sc); root.appendChild(g);
    }
    const list = $("#editSingles");
    for (const tb of D.edit_tabs) tb.edits.forEach((e) => { const r = editRow(e); r.dataset.tab = tb.tab; list.append(r); });
    tabs($("#editTabs"), D.edit_tabs.map((t) => `${t.tab}`),
         (n) => $$(".single", list).forEach((r) => r.classList.toggle("hide", r.dataset.tab !== n)));
    const k = editRow(D.keaton); k.classList.add("feature"); $("#keatonBox").append(k);
  }

  // ------------------------------------------------------------------------------------------------ animated method figures
  // Both figures are driven by the generated video's currentTime; every drawn quantity comes from the program or the compiler.
  function bindVideo(v, m) { v.dataset.poster = m.p; v.dataset.src = m.v; v.preload = "none"; v.controls = true; v.disablePictureInPicture = true; vids.add(v); }
  function hidpi(cv) {
    const r = devicePixelRatio || 1, w = cv.width, h = cv.height;
    if (!cv.dataset.w) { cv.dataset.w = w; cv.dataset.h = h; cv.width = w * r; cv.height = h * r; }
    const g = cv.getContext("2d"); g.setTransform(r, 0, 0, r, 0, 0); return [g, +cv.dataset.w, +cv.dataset.h];
  }
  function onFrames(root, fn) {
    let vis = false;
    const loop = () => { if (!vis) return; fn(); requestAnimationFrame(loop); };
    new IntersectionObserver((es) => es.forEach((e) => { vis = e.isIntersecting; if (vis) requestAnimationFrame(loop); }), { threshold: 0.05 }).observe(root);
  }
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  function pipelineAnim() {
    const M = D.method, gen = $("#paGen"), ctl = $("#paCtl");
    bindVideo(gen, M.vase.gen); bindVideo(ctl, M.vase.ctl); sync(gen, ctl);
    const trC = $("#paTrCtl"), trR = $("#paTrRen");
    bindVideo(trR, M.train.render); bindVideo(trC, M.train.control); sync(trR, trC);
    const CAM = css("--sp-cyan"), TIME = css("--sp-indigo"), PHYS = css("--sp-celery"), INK3 = css("--ink-3");
    // program lines: [html, kind, active intervals in video seconds]
    const k = (s) => `<span class="k">"${s}"</span>`, x = (s) => `<span class="s">"${s}"</span>`, n = (s) => `<span class="n">${s}</span>`;
    const c = (s) => `<span class="c"># ${s}</span>`;
    const L = [
      [`{${k("camera")}: {${k("moves")}: [{${k("type")}: ${x("orbit")},`, "cam", [[1.2, 2.6]]],
      [`    ${k("t")}: [${n(1.2)}, ${n(2.6)}], ${k("degrees")}: ${n(70)}}]},`, "cam", [[1.2, 2.6]]],
      [` ${k("time")}: {${k("keys")}: [[${n(0)}, ${n(0)}], [${n(1.2)}, ${n(1.2)}],`, "time", [[0, 1.2]]],
      [`           [${n(2.6)}, ${n(1.2)}], [${n(5)}, ${n(0)}]]},`, "time", [[1.2, 5]]],
      [` ${k("entities")}: [`, "", []],
      [`  {${k("entity")}: ${x("e1")},  ${c("vase")}`, "", []],
      [`   ${k("space")}: ${x("world")},`, "", []],
      [`   ${k("segments")}: [{${k("t")}: [${n(0.4)}, ${n(5)}],`, "phys", [[0.4, 1.2], [2.6, 4.2]]],
      [`     ${k("physics")}: {${k("velocity")}: [${n(0.6)}, ${n(0)}, ${n(-0.2)}],`, "phys", [[0.4, 0.9], [3.25, 4.2]]],
      [`                 ${k("material")}: ${x("ceramic")}}}]},`, "phys", [[0.85, 1.2], [2.6, 3.3]]],
      [`  {${k("entity")}: ${x("e2")},  ${c("pedestal")}`, "", []],
      [`   ${k("space")}: ${x("world")}, …}]}`, "", []],
    ];
    const code = $("#paCode");
    const lines = L.map(([h, kind]) => { const d = el("div", "ln " + kind, h); code.append(d); return d; });
    // compiled events (video time); the impact time is read from the compiled control
    const EV = [[0.4, "phys", "vase pushed off the pedestal"], [0.88, "phys", "impact: ceramic shatters into shards"],
                [1.2, "time", "world clock holds at 1.2 s; camera orbits 70°"], [2.6, "time", "world clock runs backward at ½×"],
                [4.2, "phys", "shards reassemble; vase back on the pedestal"]];
    const rep = $("#paReport");
    const evs = EV.map(([t, kind, s]) => { const d = el("div", "ev " + kind, `<b>${t.toFixed(2)} s</b>${s}`); rep.append(d); return d; });
    const wt = (t) => t < 1.2 ? t : t < 2.6 ? 1.2 : 1.2 - (t - 2.6) / 2;
    const az = (t) => t < 1.2 ? 0 : t < 2.6 ? 70 * (1 - Math.cos(Math.PI * (t - 1.2) / 1.4)) / 2 : 70;
    const cv = $("#paClock");
    function draw() {
      const t = vtime(gen);
      lines.forEach((d, i) => d.classList.toggle("on", L[i][2].some(([a, b]) => t >= a && t < b)));
      evs.forEach((d, i) => { d.classList.toggle("on", t >= EV[i][0] && (i + 1 >= EV.length || t < EV[i + 1][0] + 0.6)); d.classList.toggle("past", t >= EV[i][0]); });
      const [g, W, H] = hidpi(cv);
      g.clearRect(0, 0, W, H);
      const x0 = 74, x1 = W - 14, X = (v) => x0 + (x1 - x0) * v / 5;
      const ya0 = 14, ya1 = 136, Y = (w) => ya1 - (ya1 - ya0) * w / 1.4;           // world-time lane
      const yb0 = 160, yb1 = 206, YB = (a) => yb1 - (yb1 - yb0) * a / 70;            // camera lane
      g.font = "500 11px Inter, sans-serif"; g.textBaseline = "middle";
      g.fillStyle = "rgba(255,255,255,.035)"; g.fillRect(x0, ya0, x1 - x0, ya1 - ya0); g.fillRect(x0, yb0, x1 - x0, yb1 - yb0);
      g.fillStyle = CAM + "22"; g.fillRect(X(1.2), ya0, X(2.6) - X(1.2), yb1 - ya0);
      g.fillStyle = INK3; g.textAlign = "right";
      g.fillText("world time", x0 - 8, (ya0 + ya1) / 2 - 7); g.fillText("(s)", x0 - 8, (ya0 + ya1) / 2 + 8);
      g.fillText("camera", x0 - 8, (yb0 + yb1) / 2 - 7); g.fillText("azimuth", x0 - 8, (yb0 + yb1) / 2 + 8);
      g.textAlign = "center";
      for (let s = 0; s <= 5; s++) g.fillText(`${s} s`, X(s), H - 10);
      g.textAlign = "right"; g.fillText("video time", x0 - 22, H - 10); g.textAlign = "center";
      g.strokeStyle = "rgba(255,255,255,.18)"; g.setLineDash([3, 4]); g.lineWidth = 1;   // real-time reference
      g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(1.4), Y(1.4)); g.stroke(); g.setLineDash([]);
      const curve = (f, Yf, col, upTo) => { g.strokeStyle = col; g.beginPath(); for (let v = 0; v <= upTo + 1e-6; v += 0.02) { const px = X(v), py = Yf(f(v)); v ? g.lineTo(px, py) : g.moveTo(px, py); } g.stroke(); };
      g.lineWidth = 1.5; g.globalAlpha = 0.28; curve(wt, Y, TIME, 5); curve(az, YB, CAM, 5); g.globalAlpha = 1;
      g.lineWidth = 2.6; curve(wt, Y, TIME, t); curve(az, YB, CAM, t);
      g.fillStyle = TIME; g.textAlign = "left";
      g.fillText("freeze", X(1.62), Y(1.2) - 10); g.fillText("rewind", X(3.55), Y(wt(3.55)) - 12);
      g.fillStyle = CAM; g.fillText("orbit 70°", X(1.55), yb0 + 4);
      for (const [te, kind] of EV) { g.fillStyle = kind === "phys" ? PHYS : TIME; g.beginPath(); g.arc(X(te), Y(wt(te)), t >= te ? 4 : 2.5, 0, 7); g.fill(); }
      g.strokeStyle = "#fff"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(X(t), ya0 - 4); g.lineTo(X(t), yb1 + 4); g.stroke();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(X(t), Y(wt(t)), 5, 0, 7); g.fill(); g.beginPath(); g.arc(X(t), YB(az(t)), 4, 0, 7); g.fill();
      g.textAlign = "right"; g.fillText(`world ${wt(t).toFixed(2)} s`, x1, ya0 + 8);
    }
    onFrames($("#pipeAnim"), draw);
  }

  function controlSpaceAnim() {
    const C = D.method.controlspace, gen = $("#csGen"), ctl = $("#csCtl");
    bindVideo(gen, C.gen); bindVideo(ctl, C.ctl); sync(gen, ctl);
    const CAM = css("--sp-cyan"), TIME = css("--sp-indigo"), DEP = css("--sp-orange"), FAC = css("--sp-fuchsia"), SK = css("--sp-red"), INK3 = css("--ink-3");
    const names = { depth: "depth order", facing: "facing", rotation: "rotation", spin: "spin", ground: "ground plane", focus: "focus",
                    opacity: "opacity", form: "shape", parts: "parts", ghost: "trail", text: "text", effect: "effect" };
    const voc = $("#csVocab");
    C.tiles.forEach((src) => { const nm = src.split("/").pop().replace(".png", ""); const f = el("figure", "", `<img src="${src}" alt="${names[nm]}" loading="lazy"><figcaption>${names[nm]}</figcaption>`); voc.append(f); });
    const N = C.frames, fr = () => Math.min(N - 1, Math.max(0, Math.round(vtime(gen) * C.fps)));
    const map = $("#csMap"), tr = $("#csTracks");
    function drawMap(f) {
      const [g, W, H] = hidpi(map);
      g.clearRect(0, 0, W, H);
      const s = W / 17, PX = (x) => W / 2 + (x - 0.4) * s, PZ = (z) => H / 2 + 14 + (7 - z) * s;   // x right, z (depth) up
      g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 1;
      for (let x = -8; x <= 9; x++) { g.beginPath(); g.moveTo(PX(x), 0); g.lineTo(PX(x), H); g.stroke(); }
      for (let z = -4; z <= 19; z++) { g.beginPath(); g.moveTo(0, PZ(z)); g.lineTo(W, PZ(z)); g.stroke(); }
      g.font = "600 14px Inter, sans-serif"; g.textBaseline = "middle"; g.textAlign = "center";
      g.fillStyle = INK3; g.fillText("wall (z = 24) ↑", W / 2, 14);
      const [tx, , tz] = C.target;
      g.strokeStyle = CAM + "66"; g.setLineDash([4, 5]); g.beginPath();
      g.arc(PX(tx), PZ(tz), 7 * s, Math.PI / 2, 3 * Math.PI / 2, true); g.stroke(); g.setLineDash([]);
      const b = C.static.e3, cn = C.static.e4;   // bench [x, y, z, w, h], can
      g.fillStyle = "rgba(143,139,255,.25)"; g.strokeStyle = "#8f8bff"; g.lineWidth = 1.5;
      g.fillRect(PX(b[0] - b[3] / 2), PZ(b[2] + 0.25), b[3] * s, 0.5 * s); g.strokeRect(PX(b[0] - b[3] / 2), PZ(b[2] + 0.25), b[3] * s, 0.5 * s);
      g.fillStyle = "#8f8bff"; g.fillText("bench", PX(b[0]), PZ(b[2] + 0.25) - 10);
      g.fillStyle = "#e6c200"; g.beginPath(); g.arc(PX(cn[0]), PZ(cn[2]), 6, 0, 7); g.fill(); g.fillText("can", PX(cn[0]), PZ(cn[2]) - 14);
      g.strokeStyle = SK + "55"; g.lineWidth = 2; g.beginPath();
      C.skater_path.forEach(([x, z], i) => i ? g.lineTo(PX(x), PZ(z)) : g.moveTo(PX(x), PZ(z))); g.stroke();
      const [sx, , sz] = C.skater[f];
      g.fillStyle = SK; g.beginPath(); g.arc(PX(sx), PZ(sz), 8, 0, 7); g.fill();
      g.fillStyle = SK; g.fillText(C.world_t[f] >= C.freeze - 1e-3 ? "skater (frozen)" : "skater", PX(sx), PZ(sz) + 22);
      const [cx, cz] = C.cam[f], ang = Math.atan2(tz - cz, tx - cx);
      g.fillStyle = CAM + "22"; g.beginPath(); g.moveTo(PX(cx), PZ(cz));
      for (const da of [-0.42, 0.42]) { const a = ang + da; g.lineTo(PX(cx + 9 * Math.cos(a)), PZ(cz + 9 * Math.sin(a))); }
      g.closePath(); g.fill();
      g.save(); g.translate(PX(cx), PZ(cz)); g.rotate(-ang); g.fillStyle = CAM; g.fillRect(-11, -8, 16, 16); g.beginPath(); g.moveTo(4, -5); g.lineTo(13, -9); g.lineTo(13, 9); g.lineTo(4, 5); g.fill(); g.restore();
      g.fillStyle = CAM; g.fillText(`camera · ${Math.round(C.azimuth[f])}°`, PX(cx), PZ(cz) + (cz > 7 ? -22 : 22));
    }
    function drawTracks(f) {
      const [g, W, H] = hidpi(tr);
      g.clearRect(0, 0, W, H);
      const x0 = 132, x1 = W - 16, X = (k) => x0 + (x1 - x0) * k / (N - 1);
      const lanes = [["world time", 18, 128], ["camera azimuth", 146, 214], ["depth order", 232, 270], ["facing", 288, 326]];
      g.font = "500 12px Inter, sans-serif"; g.textBaseline = "middle";
      for (const [nm, a, b] of lanes) { g.fillStyle = "rgba(255,255,255,.035)"; g.fillRect(x0, a, x1 - x0, b - a); g.fillStyle = INK3; g.textAlign = "right"; g.fillText(nm, x0 - 10, (a + b) / 2); }
      g.textAlign = "center"; g.fillStyle = INK3;
      for (let k = 0; k < N; k += 16) g.fillText(`${k / 16} s`, X(k), H - 14);
      g.fillText(`frame ${f} / ${N - 1}`, (x0 + x1) / 2, H - 14);
      // world time with the reference warps
      const [a0, a1] = [18, 128], YT = (w) => a1 - 6 - (a1 - a0 - 12) * w / 5;
      const line = (arr, col, w, dash, upTo = N - 1) => { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); for (let k = 0; k <= upTo; k++) k ? g.lineTo(X(k), YT(arr[k])) : g.moveTo(X(k), YT(arr[k])); g.stroke(); g.setLineDash([]); };
      line(C.refs.real, "rgba(255,255,255,.22)", 1, [3, 4]); line(C.refs.slow, "rgba(255,255,255,.22)", 1, [3, 4]); line(C.refs.rewind, "rgba(255,255,255,.22)", 1, [3, 4]);
      g.fillStyle = "rgba(255,255,255,.38)"; g.textAlign = "left"; g.font = "500 10.5px Inter, sans-serif";
      g.fillText("real time", X(62), YT(C.refs.real[62]) + 1 - 10); g.fillText("slow ½×", X(70), YT(C.refs.slow[70]) - 9); g.fillText("ping-pong", X(66), YT(C.refs.rewind[66]) + 10);
      line(C.world_t, TIME + "55", 2); line(C.world_t, TIME, 3, null, f);
      g.fillStyle = TIME; g.font = "600 11.5px Inter, sans-serif"; g.fillText(`freeze at ${C.freeze} s (world)`, X(32), YT(C.freeze) - 11);
      // azimuth
      const [b0, b1] = [146, 214], YA = (v) => b1 - 4 - (b1 - b0 - 8) * v / 180;
      g.strokeStyle = CAM + "55"; g.lineWidth = 2; g.beginPath(); C.azimuth.forEach((v, k) => k ? g.lineTo(X(k), YA(v)) : g.moveTo(X(k), YA(v))); g.stroke();
      g.strokeStyle = CAM; g.lineWidth = 3; g.beginPath(); for (let k = 0; k <= f; k++) k ? g.lineTo(X(k), YA(C.azimuth[k])) : g.moveTo(X(k), YA(C.azimuth[k])); g.stroke();
      g.fillStyle = CAM; g.fillText("orbit 180°", X(50), YA(120) - 6);
      // depth order and facing as labelled segments
      const segs = (arr, a, b, col, lab) => {
        let s0 = 0;
        for (let k = 1; k <= N; k++) if (k === N || arr[k] !== arr[s0]) {
          const on = f >= s0, cur = f >= s0 && f < k;
          g.fillStyle = col + (cur ? "cc" : on ? "66" : "2a"); g.fillRect(X(s0) + 1, a + 4, X(Math.min(k, N - 1)) - X(s0) - 2, b - a - 8);
          g.fillStyle = cur ? "#000" : "#fff"; g.globalAlpha = on ? 1 : 0.55; g.textAlign = "center"; g.font = "600 11px Inter, sans-serif";
          g.fillText(lab(arr[s0]), (X(s0) + X(Math.min(k, N - 1))) / 2, (a + b) / 2); g.globalAlpha = 1; s0 = k;
        }
      };
      segs(C.board_front, 232, 270, DEP, (v) => v ? "board in front of bench" : "board behind bench");
      segs(C.facing, 288, 326, FAC, (v) => ({ right: "profile, facing right", toward: "facing the camera", left: "profile, facing left", away: "facing away" })[v]);
      g.strokeStyle = "#fff"; g.lineWidth = 1.4; g.beginPath(); g.moveTo(X(f), 10); g.lineTo(X(f), 332); g.stroke();
    }
    onFrames($("#csAnim"), () => { const f = fr(); drawMap(f); drawTracks(f); });
  }

  // ------------------------------------------------------------------------------------------------ Physics-IQ & Verified: leaderboard bars + Wan 2.2 comparison + examples
  const PIQ_DATA = {
    verified: {
      title: "Physics-IQ Verified · image-to-video",
      cap: "Conditioning our open-source Wan 2.2 base model on compiled visual programs lifts its Physics-IQ Verified score from 32.2 to 44.2 ± 1.5 (+12.0 points over 4 seeds, winning 51 of 66 scenarios), even though our adapters are trained solely on motion graphics.",
      sub: "198 videos · mean of 4 seeds",
      max: 55,
      floor: null,
      baseCls: "b",
      catTitle: "By category · Verified",
      catLegend: '<i class="lg o"></i>ours <i class="lg b"></i>Wan 2.2',
      board: [
        ["FLUX 3 [large] · custom", 51.1, false, false, 0.4],
        ["Odyssey-3 Pro · custom", 50.0, false, false, 0.4],
        ["Cosmos 3 Super (Astra) · custom", 48.6, false, false, 0.5],
        ["Physis-Lang (Cosmos3 Super) · custom", 48.2, false, false, 1.4],
        ["Physis-Lang (Cosmos3 Nano) · custom", 43.3, false, false, 1.5],
        ["Cosmos3 Super", 42.7, false, false, 0.8],
        ["Seedance 2.5", 42.4, false, false, 0.8],
        ["Odyssey-3", 41.0, false, false, 0.8],
        ["MiniMax H3", 39.8, false, false, 0.3],
        ["Gemini Omni 1.1 Flash", 35.3, false, false, 0.4],
        ["HunyuanVideo 1.5", 33.4, false, false, 0.8],
        ["Wan 2.2 14B", 32.2, false, true, 0.6],
        ["CogVideoX-5B", 31.8, false, false, 1.5],
        ["Veo 3.1 Fast", 30.0, false, false, 0.5],
        ["Sora 2", 26.5, false, false, 0.8],
        ["Program2Video (ours) · program", 44.2, true, false, 1.5]
      ],
      cats: [["Solid mechanics", 114, 49.8, 34.3], ["Fluids", 45, 43.2, 35.2], ["Thermodynamics", 9, 41.8, 43.2],
             ["Optics", 24, 26.0, 22.6], ["Magnetism", 6, 22.5, 14.4]]
    },
    original: {
      title: "Physics-IQ Original · image-to-video",
      sub: "198 videos · single sample",
      cap: "On Physics-IQ Original, a single sample from Program2Video reaches 49.1 (+10.8 over base Wan 2.2 at 38.3), outperforming even best-of-N (WMReward) entries that generate multiple candidates and select the highest-scoring one.",
      max: 60,
      floor: null,
      baseCls: "f",
      catTitle: "By category · Original",
      catLegend: '<i class="lg o"></i>ours <i class="lg f"></i>frozen start frame',
      board: [
        ["Sora", 10.0], ["Stable Video Diffusion", 14.8], ["Lumiere", 19.0], ["Runway Gen 3", 22.8], ["Magi-1", 30.2],
        ["CogVideoX-5B", 32.3], ["Wan 2.2", 38.3, false, true], ["Cosmos3-Nano", 40.2], ["Sora 2", 42.3], ["Cosmos3-Super", 43.8],
        ["Wan 2.2 + WMReward · best of N", 44.4], ["Sora 2 + WMReward · best of N", 46.4],
        ["Cosmos3-Super + WMReward · best of N", 48.9], ["Program2Video (ours) · single sample", 49.1, true]
      ],
      cats: [["Solid mechanics", 114, 59.7, 27.4], ["Fluids", 45, 43.9, 18.4], ["Thermodynamics", 9, 38.4, 39.4],
             ["Optics", 24, 28.9, 3.3], ["Magnetism", 6, 26.1, 17.0]]
    }
  };
  const PIQ_SUBS = [["Spatial IoU", 57.7, 48.6], ["Spatiotemporal IoU", 48.0, 27.4], ["Weighted spatial IoU", 44.1, 28.5],
                    ["Inverse MSE", 27.1, 27.1]];
  function physiq() {
    const bars = $("#piqBars"), cats = $("#piqCats"), subs = $("#piqSubs");
    if (subs) PIQ_SUBS.forEach(([name, o, f]) => {
      const r = el("div", "piq-cat");
      r.append(el("span", "piq-name", name));
      const t = el("span", "piq-track two");
      const a = el("i", "o"); a.style.width = (100 * o / 70).toFixed(1) + "%";
      const b = el("i", "b"); b.style.width = (100 * f / 70).toFixed(1) + "%";
      t.append(a, b); r.append(t, el("span", "piq-val", `${o.toFixed(1)}<small>${f.toFixed(1)}</small>`));
      subs.append(r);
    });
    function drawBench(key) {
      const cfg = PIQ_DATA[key];
      $("#piqBoardTitle").textContent = cfg.title;
      $("#piqCap").textContent = cfg.cap;
      if ($("#piqBoardSub")) $("#piqBoardSub").textContent = cfg.sub;
      if ($("#piqCatTitle")) $("#piqCatTitle").textContent = cfg.catTitle;
      if ($("#piqCatLegend")) $("#piqCatLegend").innerHTML = cfg.catLegend;
      bars.innerHTML = ""; if (cats) cats.innerHTML = "";
      const board = el("div", "piq-rows");
      [...cfg.board].sort((a, b) => b[1] - a[1]).forEach(([name, v, ours, base, sd]) => {
        const r = el("div", "piq-row" + (ours ? " ours" : base ? " base" : ""));
        r.append(el("span", "piq-name", name));
        const track = el("span", "piq-track");
        const bar = el("i"); bar.style.width = (100 * v / cfg.max).toFixed(1) + "%"; track.append(bar);
        r.append(track, el("span", "piq-val", sd ? `${v.toFixed(1)}<small>±${sd.toFixed(1)}</small>` : v.toFixed(1)));
        board.append(r);
      });
      if (cfg.floor != null) {
        const floor = el("span", "piq-floor"); floor.style.setProperty("--x", (100 * cfg.floor / cfg.max).toFixed(1) + "%");
        floor.title = `Frozen start frame: ${cfg.floor}`; board.append(floor);
      }
      bars.append(board);
      if (cats) cfg.cats.forEach(([name, n, o, f]) => {
        const r = el("div", "piq-cat");
        r.append(el("span", "piq-name", `${name} <em>${n}</em>`));
        const t = el("span", "piq-track two");
        const a = el("i", "o"); a.style.width = (100 * o / 70).toFixed(1) + "%";
        const b = el("i", cfg.baseCls); b.style.width = (100 * f / 70).toFixed(1) + "%";
        t.append(a, b); r.append(t, el("span", "piq-val", `${o.toFixed(1)}<small>${f.toFixed(1)}</small>`));
        cats.append(r);
      });
    }
    $$("#piqSwitch button").forEach((b) => b.onclick = () => {
      $$("#piqSwitch button").forEach((x) => x.classList.toggle("on", x === b));
      drawBench(b.dataset.bench);
    });
    drawBench("verified");

    const CC = { "Solid mechanics": "Physics", Fluids: "Camera", Thermodynamics: "Light" };
    const abl = $("#piqAblation");
    if (abl && D.physiq_ablation) {
      D.physiq_ablation.forEach((e) => {
        const r = el("div", "single");
        r.append(el("p", "", `<span class="cat" style="color:var(${CAT[CC[e.cat]] || "--ink-3"});font:600 11px var(--mono);text-transform:uppercase;letter-spacing:.05em;margin-right:8px">${e.cat}</span><b style="color:var(--ink)">${e.title}</b> · ${e.desc}`));
        const t = el("div", "vtable");
        const [a, av] = cell(e.no, "Wan 2.2", "src"), [b, bv] = cell(e.ctl, "compiled control", "ctl"), [c, cv] = cell(e.ours, "ours", "gen");
        t.append(a, b, c); sync(cv, av); sync(cv, bv);
        r.append(t); abl.appendChild(r);
      });
    }

    const grid = $("#piqGrid"), bar = $("#piqFilters"), btn = $("#morePiq"), SHOW = 6;
    let cur = "All", expanded = false;
    D.physiq.forEach((c) => { const card = pairCard(c.title, null, c.desc, c.ctl, c.gen, "control", "ours"); card.dataset.cat = c.cat;
      card.querySelector("h4").insertAdjacentHTML("afterbegin", `<span class="cat" style="color:var(${CAT[CC[c.cat]] || "--ink-3"})">${c.cat}</span>`);
      grid.appendChild(card); });
    function apply() {
      let vis = 0;
      $$(".pair", grid).forEach((n) => {
        const match = cur === "All" || n.dataset.cat === cur;
        if (!match) { n.classList.add("hide"); return; }
        vis++;
        n.classList.toggle("hide", cur === "All" && !expanded && vis > SHOW);
      });
      if (btn) {
        btn.parentElement.style.display = cur === "All" && vis > SHOW ? "" : "none";
        btn.textContent = expanded ? "Show fewer" : `Show all ${vis} predictions`;
      }
    }
    if (btn) btn.onclick = () => { expanded = !expanded; apply(); };
    for (const c of ["All", ...new Set(D.physiq.map((x) => x.cat))]) {
      const b = el("button", c === "All" ? "on" : "", c);
      b.onclick = () => { cur = c; $$("button", bar).forEach((x) => x.classList.toggle("on", x === b)); apply(); };
      bar.appendChild(b);
    }
    apply();
  }

  function comparisons() {
    // columns = methods (ours on the right); top row: the control each method received, bottom row: its output
    const MG = (t) => `${t}<span class="trn mg">trained on motion graphics</span>`, RV = (t) => `${t}<span class="trn rv">trained on real videos</span>`;
    const renderSet = (root, items, lead, cols) => {
      if (!root || !items) return;
      items.forEach((it) => {
        const wrap = el("div", "comp-row");
        const hd = el("div", "comp-head"); hd.append(el("h4", "", it.title));
        wrap.append(hd, el("p", "", it.desc));
        const sc = el("div", "xscroll");
        const g = el("div", "comp-grid two-row"); g.style.setProperty("--cols", cols.length + (lead ? 1 : 0));
        const outs = [], ctls = [];
        const put = (n, c, r) => { n.style.gridColumn = c; n.style.gridRow = r; g.append(n); return n; };
        put(el("div", "rowh", "Control"), 1, 2); put(el("div", "rowh", "Output"), 1, 3);
        let col = 2;
        if (lead) { const [k, label] = lead; put(el("div", "colh", label), col, 1);
          const [d, v] = cell(it[k], label.toLowerCase(), "src"); put(d, col, 3); outs.push(v); col++; }
        cols.forEach(([k, label, ctlKey, note, isOurs]) => {
          put(el("div", "colh" + (isOurs ? " ours" : ""), label), col, 1);
          const m = ctlKey && it[ctlKey];
          if (m) { const [d, v] = cell(m, "control", "ctl"); put(d, col, 2); ctls.push(v); }
          else put(el("div", "media noctl", note || "no control video"), col, 2);
          const [d, v] = cell(it[k], isOurs ? "ours" : "", isOurs ? "gen" : ""); if (isOurs) d.classList.add("ours"); put(d, col, 3); outs.push(v);
          col++;
        });
        const base = outs[outs.length - 1];
        [...outs, ...ctls].forEach((v) => { if (v !== base) sync(base, v); });
        sc.append(g); wrap.append(sc); root.appendChild(wrap);
      });
    };
    renderSet($("#compT2V"), D.comp_t2v, null, [
      ["box", MG("Boxes"), "box_ctl"],
      ["vace_box", RV("VACE boxes"), "vace_box_ctl"],
      ["vace_flow", RV("VACE flow"), "vace_flow_ctl"],
      ["lcv", "LooseControlVideo", "lcv_ctl"],
      ["ours", "Program2Video (ours)", "ctl", "", true],
    ]);
    renderSet($("#compEdit"), D.comp_edit, ["src", "Source"], [
      ["vace", RV("VACE boxes"), "vace_ctl"],
      ["lcv", "LooseControlVideo", "lcv_ctl"],
      ["ours", "Program2Video (ours)", "ctl", "", true],
    ]);
    renderSet($("#compMG"), D.comp_mg, ["ref", "Reference"], [
      ["text", "Timed text", null, "text prompt with timestamps; no control video"],
      ["box", MG("Boxes"), "box_ctl"],
      ["ours", "Program2Video (ours)", "ctl", "", true],
    ]);
    $$("#compTabs button").forEach((b) => b.onclick = () => {
      $$("#compTabs button").forEach((x) => x.classList.toggle("on", x === b));
      $$("[data-cpane]").forEach((p) => p.classList.toggle("on", p.dataset.cpane === b.dataset.ctab));
      watch($("#comparisons"));
    });
  }

  function quantTabs() {
    $$("#quantTabs button").forEach((b) => b.onclick = () => {
      $$("#quantTabs button").forEach((x) => x.classList.toggle("on", x === b));
      $$("[data-qpane]").forEach((p) => p.classList.toggle("on", p.dataset.qpane === b.dataset.qtab));
    });
    const tbl = $("#piqVerTbl"), btn = $("#morePiqTbl");
    if (tbl && btn) {
      const total = $$("tbody tr", tbl).length;
      let open = false;
      const syncBtn = () => { tbl.classList.toggle("expanded", open); btn.textContent = open ? "Show fewer models" : `Show all ${total} models`; };
      btn.onclick = () => { open = !open; syncBtn(); };
      syncBtn();
    }
  }

  // ------------------------------------------------------------------------------------------------ training data: extracted control | template render
  function data() {
    const grid = $("#mgGrid");
    D.mg.forEach((t, i) => { const c = pairCard(null, null, null, t.control, t.render, "extracted control", "template render"); if (!i) c.classList.add("wide"); grid.appendChild(c); });
  }


  // ------------------------------------------------------------------------------------------------ video teaser
  function teaser() {
    const C = Object.fromEntries(D.controls.map((c) => [c.id, c]));
    const E = Object.fromEntries([...D.edit_tabs.flatMap((t) => t.edits), D.keaton, ...D.edit_groups.flatMap((g) => g.edits)].map((e) => [e.id, e]));
    const vase = C[D.teaser.vase], tp = $("#tzProgram");
    const [c1, cv1] = cell(vase.ctl, "control", "ctl"), [g1, gv1] = cell(vase.gen, "generated", "gen");
    tp.append(c1, g1); sync(gv1, cv1);
    for (const [id, label] of D.teaser.tiles) {
      const c = C[id];
      const t = el("div", "tz-tile"); t.append(el("div", "lbl", label));
      const [a, av] = cell(c.ctl), [b, bv] = cell(c.gen); t.append(a, b); sync(bv, av);
      $("#tzControls").appendChild(t);
    }
    for (const [id, label] of D.teaser.edits) {
      const e = E[id];
      const t = el("div", "tz-ed"); t.append(el("div", "lbl", label));
      const r = el("div", "row");
      const [a, av] = cell(e.src, "source", "src"), [b, bv] = cell(e.ctl, "control", "ctl"), [c, cv] = cell(e.out, "edited", "gen");
      r.append(a, b, c); sync(av, bv); sync(av, cv); t.append(r);
      $("#tzEdits").appendChild(t);
    }
  }


  // ------------------------------------------------------------------------------------------------ group fullscreen
  // Fullscreen shows a whole synced group (control + output, source + edit, ...) rather than a single video.
  function groupFullscreen() {
    const roots = new Set();
    for (const [a, b] of PAIRS) {
      let r = a.parentElement; while (r && !r.contains(b)) r = r.parentElement;
      if (!r || r === document.body || r.closest("#teaser")) continue;
      roots.add(r);
    }
    for (const r of roots) {
      if ([...roots].some((o) => o !== r && r.contains(o) && o.contains(r))) continue;
      r.classList.add("fs-root");
      const btn = el("button", "fs-btn", "⛶"); btn.type = "button"; btn.title = "Fullscreen: all videos of this example (each video's own button shows it alone)";
      btn.onclick = () => document.fullscreenElement === r ? document.exitFullscreen() : r.requestFullscreen().catch(() => {});
      r.append(btn);
    }
  }

  // ------------------------------------------------------------------------------------------------ mosaics
  // Each group of synced videos is one stitched video (build.py). Its cells are drawn onto canvases in place of the
  // individual <video> elements, so a group costs one request and one decoder and stays frame-locked. A group loads
  // only when one of its cells is near the viewport (hidden tabs and collapsed lists load nothing).
  const MZ = new Map();   // replaced <video> -> shared mosaic <video>
  const vtime = (v) => { const s = MZ.get(v) || v; return s.readyState > 0 ? s.currentTime : 0; };
  const fmt = (t) => `0:${String(Math.floor(t)).padStart(2, "0")}`;
  function mosaics() {
    if (!D.mosaics) return;
    const parent = new Map(), find = (x) => { while (parent.get(x) !== x) x = parent.get(x); return x; };
    for (const [a, b] of PAIRS) { for (const v of [a, b]) if (!parent.has(v)) parent.set(v, v); parent.set(find(a), find(b)); }
    const groups = new Map();
    for (const v of parent.keys()) { const r = find(v); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(v); }
    const all = D.mosaics.map((m) => ({ ...m, set: new Set(m.tiles) })), shared = new Map();
    for (const g of groups.values()) {
      const urls = g.map((v) => v.dataset.src);
      const fit = all.filter((m) => urls.every((u) => m.set.has(u)) && (!m.scope || g[0].closest(m.scope)))
        .sort((a, b) => (!!b.scope - !!a.scope) || a.tiles.length - b.tiles.length);
      if (!fit.length) continue;
      const m = fit[0];
      const player = m.scope ? (shared.get(m.id) || shared.set(m.id, makePlayer(m)).get(m.id)) : makePlayer(m);
      g.forEach((v) => player.adopt(v, m.scope));
    }
  }
  const mio = new IntersectionObserver((es) => es.forEach((e) => e.target._mz.seen(e.target, e.isIntersecting)), { rootMargin: "200px 0px" });
  function makePlayer(m) {
    const sv = document.createElement("video");
    sv.muted = true; sv.loop = true; sv.playsInline = true; sv.preload = "none";
    sv.setAttribute("muted", ""); sv.setAttribute("playsinline", "");
    const cells = [], near = new Set(); let poster = null, user = false;
    const P = {
      video: sv,
      adopt(v, bare) {
        const i = m.tiles.indexOf(v.dataset.src);
        const cv = document.createElement("canvas"); cv.width = m.tw; cv.height = m.th; cv.className = "mz";
        cv._mz = P;
        const c = { cv, g: cv.getContext("2d"), sx: (i % m.cols) * m.tw, sy: Math.floor(i / m.cols) * m.th };
        cells.push(c); MZ.set(v, sv);
        vio.unobserve(v); vids.delete(v); v.replaceWith(cv);
        if (!bare) controls(cv);
        mio.observe(cv);
      },
      seen(cv, on) {
        on ? near.add(cv) : near.delete(cv);
        if (near.size) {
          if (!poster) { poster = new Image(); poster.onload = () => { if (sv.readyState < 2) draw(poster); }; poster.src = m.p; }
          if (!sv.src) { sv.src = m.v; if (!sv.isConnected) { sv.className = "mz-src"; document.body.append(sv); } }
          if (!user) { const q = sv.play(); if (q) q.catch(() => {}); }
        } else if (!sv.paused) sv.pause();
      },
    };
    function draw(src) { for (const c of cells) c.g.drawImage(src, c.sx, c.sy, m.tw, m.th, 0, 0, m.tw, m.th); }
    const rvfc = "requestVideoFrameCallback" in HTMLVideoElement.prototype;
    let looping = false;
    const next = () => rvfc ? sv.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
    const tick = () => { if (sv.readyState >= 2) draw(sv); if (sv.paused) looping = false; else next(); };
    sv.addEventListener("play", () => { if (!looping) { looping = true; next(); } });
    sv.addEventListener("seeked", () => draw(sv));
    sv.addEventListener("loadeddata", () => draw(sv));
    // compact controls on every cell; any cell drives the whole group
    const bars = [];
    function controls(cv) {
      const box = cv.parentElement; box.classList.add("mz-cell");
      const bar = el("div", "mzc");
      const pp = el("button", "mzc-pp", "❚❚"), rg = el("input", "mzc-rg"), tm = el("span", "mzc-t", "0:00"), fs = el("button", "mzc-fs", "⛶");
      pp.type = fs.type = "button"; pp.title = "Play / pause"; fs.title = "Full screen (this video)";
      rg.type = "range"; rg.min = 0; rg.max = 1000; rg.value = 0; rg.setAttribute("aria-label", "Seek");
      pp.onclick = () => { if (sv.paused) { user = false; const q = sv.play(); if (q) q.catch(() => {}); } else { user = true; sv.pause(); } };
      rg.oninput = () => { if (sv.duration) sv.currentTime = rg.value / 1000 * sv.duration; };
      fs.onclick = () => document.fullscreenElement === box ? document.exitFullscreen() : box.requestFullscreen().catch(() => {});
      bar.append(pp, rg, tm, fs); box.append(bar); bars.push({ pp, rg, tm });
    }
    const sync = () => bars.forEach((b) => { b.pp.textContent = sv.paused ? "▶" : "❚❚"; if (sv.duration) { b.rg.value = Math.round(1000 * sv.currentTime / sv.duration); b.tm.textContent = fmt(sv.currentTime); } });
    ["play", "pause", "timeupdate", "seeked"].forEach((e) => sv.addEventListener(e, sync));
    return P;
  }

  // ------------------------------------------------------------------------------------------------ boot
  teaser(); $$("#teaser video").forEach((v) => { v.controls = false; });   // teaser loops play bare
  pipelineAnim(); controlSpaceAnim(); lab.init(); generation(); comparisons(); counterfactuals(); programEdits(); studio(); realEdits(); physiq(); quantTabs(); data(); groupFullscreen(); mosaics();
  watch();
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
})();
