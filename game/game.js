"use strict";
/*
 * AETHER DRIFT — Survey of the Veyra Reach
 * An original space exploration game in vanilla JS + Canvas 2D.
 * No dependencies, no network, no external assets. All art is drawn
 * with canvas primitives; all names, lore and sounds are original.
 *
 * Fly the survey ship Kestrel across the Veyra Reach, chart all seven
 * planets before your hull or fuel gives out, and bring the data home.
 *
 * This file is environment-agnostic: in a browser it boots itself;
 * under Node it exports createGame() so tools can drive and render it.
 */

// ------------------------------------------------------------------ RNG

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ data

const VIEW_W = 1280;
const VIEW_H = 720;
const WORLD_W = 2600;
const WORLD_H = 1800;
const STAR = { x: 1300, y: 900, r: 64, name: "Veyra Prime" };

// name, type, colour pair, orbit radius, size, data value, discovery lore
const PLANET_DEFS = [
  { name: "Cindral", type: "Ember world", c1: "#ffb347", c2: "#c1440e", orbit: 260, r: 30, data: 40,
    lore: "Glass dunes fused by an ancient flare. The sand sings at dusk." },
  { name: "Thessa", type: "Ocean world", c1: "#7fd4ff", c2: "#14549e", orbit: 400, r: 38, data: 55,
    lore: "One endless sea. Something enormous moved beneath the surveyor drone." },
  { name: "Veyra Minor", type: "Garden world", c1: "#9fe870", c2: "#1e7a3c", orbit: 540, r: 34, data: 60,
    lore: "Ruined orchard-cities, still irrigated by machines that outlived their makers." },
  { name: "Koll's Anvil", type: "Forge world", c1: "#d9d9e3", c2: "#5a5a72", orbit: 690, r: 28, data: 45,
    lore: "A metal-rich giant scarred by strip mines older than any living nation." },
  { name: "Sister Lume", type: "Crystal world", c1: "#f2c6ff", c2: "#7a3ea8", orbit: 830, r: 32, data: 70,
    lore: "Crystal spires ring in harmony with the star. The crew hums along now." },
  { name: "Daggerfall", type: "Shard world", c1: "#ffd97a", c2: "#8a6d1f", orbit: 980, r: 26, data: 50,
    lore: "A planet that broke and never finished falling apart. Rings of its own crust." },
  { name: "The Quiet", type: "Silent world", c1: "#bfe8e0", c2: "#2c6e63", orbit: 1130, r: 36, data: 90,
    lore: "No wind, no waves, no signals. The loudest silence in the Reach. Worth the most." },
];

const STATION = { name: "Veyra Relay", type: "Derelict station", data: 65,
  lore: "The old relay still broadcasts one word on loop: 'welcome'. Power cells recovered." };

// ------------------------------------------------------------------ game

function createGame(seed) {
  const rng = mulberry32(seed === undefined ? 20261204 : seed);

  const planets = PLANET_DEFS.map(function (d, i) {
    const ang = rng() * Math.PI * 2;
    return {
      def: d, name: d.name, x: STAR.x + Math.cos(ang) * d.orbit,
      y: STAR.y + Math.sin(ang) * d.orbit * 0.82, r: d.r,
      orbit: d.orbit, ang: ang, speed: 0.00016 * (7 - i) + 0.00005,
      surveyed: false, channel: 0,
    };
  });

  const asteroids = [];
  for (let i = 0; i < 80; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 600 + rng() * 90;
    asteroids.push({
      x: STAR.x + Math.cos(ang) * rad, y: STAR.y + Math.sin(ang) * rad * 0.82,
      r: 6 + rng() * 12, vx: (rng() - 0.5) * 0.12, vy: (rng() - 0.5) * 0.12,
      rot: rng() * Math.PI * 2, vr: (rng() - 0.5) * 0.01, seed: rng() * 1000,
    });
  }

  const pods = [];
  for (let i = 0; i < 3; i++) {
    pods.push({ x: 300 + rng() * 2000, y: 250 + rng() * 1300, taken: false, bob: rng() * 6 });
  }

  const station = { x: STAR.x - 470, y: STAR.y - 430, r: 22, surveyed: false, channel: 0 };

  const game = {
    state: "title", // title | play | won | lost
    time: 0,
    ship: { x: STAR.x, y: STAR.y + 170, vx: 0, vy: 0, ang: -Math.PI / 2, thrusting: false },
    fuel: 100, hull: 100, data: 0,
    cam: { x: 0, y: 0 },
    target: null, // planet | station | {x,y} waypoint
    log: [],
    surveyedCount: 0,
    invuln: 0, stranded: 0, shake: 0,
    surveyTarget: null, surveyProgress: 0,
    message: "", messageT: 0,
    stars: [],
    seed: seed === undefined ? 20261204 : seed,
    onEvent: null, // optional callback(name) for sound hooks in the browser
  };

  for (let i = 0; i < 340; i++) {
    game.stars.push({ x: rng() * WORLD_W, y: rng() * WORLD_H, r: rng() * 1.7 + 0.3, tw: rng() * 6.28 });
  }

  function emit(name) { if (game.onEvent) game.onEvent(name); }

  function logLine(text) {
    game.log.unshift({ t: game.time, text: text });
    if (game.log.length > 9) game.log.pop();
  }

  function say(text) { game.message = text; game.messageT = 300; }

  logLine("Kestrel away. Chart all 7 planets of the Reach.");

  game.start = function () {
    if (game.state === "title") { game.state = "play"; say("Survey run started. WASD / arrows to fly, E to survey."); }
  };

  function dist(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }

  function nearestSurveyable() {
    const s = game.ship;
    let best = null, bd = 1e9;
    for (const p of planets) {
      if (p.surveyed) continue;
      const d = dist(s.x, s.y, p.x, p.y) - p.r;
      if (d < bd) { bd = d; best = { kind: "planet", body: p, gap: d }; }
    }
    if (!station.surveyed) {
      const d = dist(s.x, s.y, station.x, station.y) - station.r;
      if (d < bd) { bd = d; best = { kind: "station", body: station, gap: d }; }
    }
    return best;
  }

  function completeSurvey(found) {
    const b = found.body;
    b.surveyed = true;
    if (found.kind === "planet") {
      game.surveyedCount += 1;
      game.data += b.def.data;
      logLine("  " + b.def.lore);
      logLine("SURVEYED " + b.name + " (" + b.def.type + ") +" + b.def.data + " data");
      say(b.name + " charted. +" + b.def.data + " data.");
    } else {
      game.data += STATION.data;
      game.fuel = Math.min(100, game.fuel + 30);
      logLine("  " + STATION.lore);
      logLine("SALVAGED Veyra Relay +" + STATION.data + " data, +30 fuel");
      say("Relay salvaged. +30 fuel.");
    }
    emit("survey");
    if (game.surveyedCount >= planets.length) {
      game.state = "won";
      emit("win");
    }
  }

  // input: {thrust,left,right,brake,survey} booleans; dt in 60fps frames
  game.update = function (input, dt) {
    if (game.state !== "play") return;
    game.time += dt;
    const s = game.ship;
    const turn = 0.052 * dt, accel = 0.085 * dt;

    if (input.left) s.ang -= turn;
    if (input.right) s.ang += turn;
    s.thrusting = !!input.thrust && game.fuel > 0;
    if (s.thrusting) {
      s.vx += Math.cos(s.ang) * accel;
      s.vy += Math.sin(s.ang) * accel;
      game.fuel = Math.max(0, game.fuel - 0.055 * dt);
    }
    if (input.brake) { s.vx *= Math.pow(0.92, dt); s.vy *= Math.pow(0.92, dt); }
    const spd = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
    const MAXV = 4.6;
    if (spd > MAXV) { s.vx = s.vx / spd * MAXV; s.vy = s.vy / spd * MAXV; }
    s.x += s.vx * dt; s.y += s.vy * dt;
    s.x = Math.max(24, Math.min(WORLD_W - 24, s.x));
    s.y = Math.max(24, Math.min(WORLD_H - 24, s.y));

    // planets drift slowly along their orbits
    for (const p of planets) {
      p.ang += p.speed * dt;
      p.x = STAR.x + Math.cos(p.ang) * p.orbit;
      p.y = STAR.y + Math.sin(p.ang) * p.orbit * 0.82;
    }
    for (const a of asteroids) {
      a.x += a.vx * dt; a.y += a.vy * dt; a.rot += a.vr * dt;
    }

    if (game.invuln > 0) game.invuln -= dt;

    // star gravity well: brushing the corona burns
    if (dist(s.x, s.y, STAR.x, STAR.y) < STAR.r + 26 && game.invuln <= 0) {
      game.hull -= 12; game.invuln = 50; game.shake = 10;
      logLine("CORONA BURN. Hull -12. Keep off the star!");
      emit("hit");
    }
    // planet collision: bounce, scrape hull
    for (const p of planets) {
      const d = dist(s.x, s.y, p.x, p.y);
      if (d < p.r + 12) {
        const nx = (s.x - p.x) / (d || 1), ny = (s.y - p.y) / (d || 1);
        s.x = p.x + nx * (p.r + 13); s.y = p.y + ny * (p.r + 13);
        const vn = s.vx * nx + s.vy * ny;
        if (vn < 0) { s.vx -= 1.6 * vn * nx; s.vy -= 1.6 * vn * ny; }
        if (game.invuln <= 0 && spd > 1.1) {
          game.hull -= 8; game.invuln = 50; game.shake = 8;
          logLine("Hull scrape on " + p.name + ". -8 hull.");
          emit("hit");
        }
      }
    }
    // asteroid collision
    for (const a of asteroids) {
      if (dist(s.x, s.y, a.x, a.y) < a.r + 10 && game.invuln <= 0) {
        game.hull -= 6; game.invuln = 55; game.shake = 7;
        s.vx = -s.vx * 0.5; s.vy = -s.vy * 0.5;
        logLine("Asteroid strike. -6 hull.");
        emit("hit");
        break;
      }
    }
    // fuel pods
    for (const pod of pods) {
      if (!pod.taken && dist(s.x, s.y, pod.x, pod.y) < 26) {
        pod.taken = true;
        game.fuel = Math.min(100, game.fuel + 25);
        logLine("Fuel cell recovered. +25 fuel.");
        say("Fuel cell +25.");
        emit("pickup");
      }
    }

    // surveying
    const speed = Math.sqrt(s.vx * s.vx + s.vy * s.vy);
    const near = nearestSurveyable();
    game.surveyTarget = (near && near.gap < 78) ? near : null;
    if (input.survey && game.surveyTarget && speed < 1.35) {
      game.surveyProgress += dt / 110;
      if (game.surveyProgress >= 1) {
        completeSurvey(game.surveyTarget);
        game.surveyProgress = 0;
      }
    } else {
      game.surveyProgress = Math.max(0, game.surveyProgress - dt / 40);
    }

    // stranded check
    if (game.fuel <= 0 && speed < 0.08) {
      game.stranded += dt;
      if (game.stranded > 240) { game.state = "lost"; game.lostWhy = "Out of fuel, drifting in the dark."; emit("lose"); }
    } else game.stranded = 0;

    if (game.hull <= 0) { game.state = "lost"; game.lostWhy = "The Kestrel broke apart."; emit("lose"); }
    if (game.messageT > 0) game.messageT -= dt;
    if (game.shake > 0) game.shake -= dt;

    // camera follows ship, clamped to the world
    game.cam.x = Math.max(0, Math.min(WORLD_W - VIEW_W, s.x - VIEW_W / 2));
    game.cam.y = Math.max(0, Math.min(WORLD_H - VIEW_H, s.y - VIEW_H / 2));
  };

  game.score = function () {
    return game.data + Math.round(game.hull) + Math.round(game.fuel);
  };

  // -------------------------------------------------------------- drawing

  function circle(ctx, x, y, r, fill) {
    ctx.fillStyle = fill;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }

  function drawShip(ctx, s, t) {
    const c = Math.cos(s.ang), sn = Math.sin(s.ang);
    function pt(lx, ly) { return [s.x + lx * c - ly * sn, s.y + lx * sn + ly * c]; }
    if (s.thrusting) {
      const f = 16 + Math.sin(t * 0.6) * 5;
      const a = pt(-12, 0), b = pt(-7, -4.5), d = pt(-7, 4.5);
      ctx.fillStyle = "#ffb347";
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(d[0], d[1]); ctx.closePath(); ctx.fill();
      const a2 = pt(-12 - f * 0.5, 0), b2 = pt(-12, -2.4), d2 = pt(-12, 2.4);
      ctx.fillStyle = "#ffe9a8";
      ctx.beginPath(); ctx.moveTo(a2[0], a2[1]); ctx.lineTo(b2[0], b2[1]); ctx.lineTo(d2[0], d2[1]); ctx.closePath(); ctx.fill();
    }
    const nose = pt(16, 0), l = pt(-10, -8), r = pt(-10, 8), tail = pt(-6, 0);
    ctx.fillStyle = "#e8f2ff";
    ctx.beginPath(); ctx.moveTo(nose[0], nose[1]); ctx.lineTo(l[0], l[1]); ctx.lineTo(tail[0], tail[1]); ctx.lineTo(r[0], r[1]); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#3f8cff";
    const w1 = pt(2, -5.5), w2 = pt(-6, -12), w3 = pt(-9, -5);
    ctx.beginPath(); ctx.moveTo(w1[0], w1[1]); ctx.lineTo(w2[0], w2[1]); ctx.lineTo(w3[0], w3[1]); ctx.closePath(); ctx.fill();
    const w4 = pt(2, 5.5), w5 = pt(-6, 12), w6 = pt(-9, 5);
    ctx.beginPath(); ctx.moveTo(w4[0], w4[1]); ctx.lineTo(w5[0], w5[1]); ctx.lineTo(w6[0], w6[1]); ctx.closePath(); ctx.fill();
    const ck = pt(5, 0);
    circle(ctx, ck[0], ck[1], 3.4, "#bfe3ff");
  }

  function drawPlanet(ctx, p, t) {
    const g = ctx.createRadialGradient(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.15, p.x, p.y, p.r);
    g.addColorStop(0, p.def.c1); g.addColorStop(1, p.def.c2);
    circle(ctx, p.x, p.y, p.r, g);
    ctx.globalAlpha = 0.16; ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.72, Math.PI * 1.05, Math.PI * 1.5); ctx.lineWidth = p.r * 0.16; ctx.strokeStyle = "#ffffff"; ctx.stroke();
    ctx.globalAlpha = 1;
    if (p.name === "Daggerfall") {
      ctx.strokeStyle = "rgba(255,217,122,0.55)"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 10, 0.3, Math.PI * 1.7); ctx.stroke();
    }
    // label
    ctx.font = "600 13px 'Segoe UI', sans-serif"; ctx.textAlign = "center";
    ctx.fillStyle = p.surveyed ? "#8dffb0" : "#dfeaff";
    ctx.fillText(p.surveyed ? p.name + " ✓" : p.name, p.x, p.y + p.r + 20);
    ctx.font = "11px 'Segoe UI', sans-serif"; ctx.fillStyle = "rgba(200,215,255,0.75)";
    ctx.fillText(p.def.type, p.x, p.y + p.r + 35);
    if (!p.surveyed) {
      ctx.strokeStyle = "rgba(140,190,255,0.5)"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 7 + Math.sin(t * 0.05 + p.orbit) * 2, 0, Math.PI * 2); ctx.stroke();
    }
  }

  function bar(ctx, x, y, w, frac, colour, label, value) {
    ctx.fillStyle = "rgba(10,18,38,0.82)"; ctx.fillRect(x, y, w, 16);
    ctx.fillStyle = colour; ctx.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * Math.max(0, Math.min(1, frac))), 14);
    ctx.font = "700 11px 'Segoe UI', sans-serif"; ctx.textAlign = "left"; ctx.fillStyle = "#eaf2ff";
    ctx.fillText(label + " " + value, x + 6, y + 12.5);
  }

  game.draw = function (ctx) {
    const t = game.time;
    // space backdrop
    const bg = ctx.createRadialGradient(STAR.x - game.cam.x, STAR.y - game.cam.y, 80, STAR.x - game.cam.x, STAR.y - game.cam.y, 1150);
    bg.addColorStop(0, "#16264d"); bg.addColorStop(0.45, "#0a1226"); bg.addColorStop(1, "#04070f");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.save();
    let shx = 0, shy = 0;
    if (game.shake > 0) { shx = Math.sin(t * 2.1) * game.shake * 0.5; shy = Math.cos(t * 1.7) * game.shake * 0.5; }
    ctx.translate(-game.cam.x + shx, -game.cam.y + shy);

    // starfield
    for (const st of game.stars) {
      ctx.globalAlpha = 0.45 + 0.4 * Math.abs(Math.sin(t * 0.02 + st.tw));
      circle(ctx, st.x, st.y, st.r, "#cfe2ff");
    }
    ctx.globalAlpha = 1;

    // orbit guides
    ctx.strokeStyle = "rgba(120,160,255,0.13)"; ctx.lineWidth = 1;
    for (const p of planets) {
      ctx.beginPath();
      // ellipse approximated by scaled arc path via many small segments
      for (let a = 0; a <= 64; a++) {
        const th = (a / 64) * Math.PI * 2;
        const px = STAR.x + Math.cos(th) * p.orbit, py = STAR.y + Math.sin(th) * p.orbit * 0.82;
        if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // the star
    const sg = ctx.createRadialGradient(STAR.x, STAR.y, 8, STAR.x, STAR.y, STAR.r * 2.1);
    sg.addColorStop(0, "rgba(255,244,200,0.95)"); sg.addColorStop(0.35, "rgba(255,196,86,0.55)"); sg.addColorStop(1, "rgba(255,150,40,0)");
    circle(ctx, STAR.x, STAR.y, STAR.r * 2.1, sg);
    circle(ctx, STAR.x, STAR.y, STAR.r, "#ffd76a");
    circle(ctx, STAR.x, STAR.y, STAR.r * 0.82, "#ffeeb0");
    ctx.font = "600 13px 'Segoe UI', sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#ffe9a8";
    ctx.fillText(STAR.name, STAR.x, STAR.y + STAR.r + 22);

    // fuel pods
    for (const pod of pods) {
      if (pod.taken) continue;
      const bobY = Math.sin(t * 0.05 + pod.bob) * 4;
      ctx.fillStyle = "#57e6a9"; ctx.fillRect(pod.x - 7, pod.y - 10 + bobY, 14, 20);
      ctx.fillStyle = "#0d3a28"; ctx.fillRect(pod.x - 7, pod.y - 3 + bobY, 14, 3);
      ctx.font = "700 10px 'Segoe UI', sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#baffdd";
      ctx.fillText("FUEL", pod.x, pod.y + 24 + bobY);
    }

    // station
    ctx.save(); ctx.translate(station.x, station.y);
    ctx.strokeStyle = station.surveyed ? "#8dffb0" : "#ffd97a"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, station.r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#cfd8ec"; ctx.fillRect(-26, -4, 52, 8);
    ctx.fillStyle = "#7fa8ff"; ctx.fillRect(-26, -4, 16, 8); ctx.fillRect(10, -4, 16, 8);
    circle(ctx, 0, 0, 5, "#ffd97a");
    ctx.restore();
    ctx.font = "600 13px 'Segoe UI', sans-serif"; ctx.textAlign = "center";
    ctx.fillStyle = station.surveyed ? "#8dffb0" : "#ffe9a8";
    ctx.fillText(station.surveyed ? "Veyra Relay ✓" : "Veyra Relay", station.x, station.y + 42);

    // asteroids
    for (const a of asteroids) {
      ctx.fillStyle = "#8d8578";
      ctx.beginPath();
      for (let k = 0; k < 7; k++) {
        const th = a.rot + (k / 7) * Math.PI * 2;
        const rr = a.r * (0.78 + 0.3 * Math.abs(Math.sin(a.seed + k * 2.3)));
        const px = a.x + Math.cos(th) * rr, py = a.y + Math.sin(th) * rr;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.18)";
      ctx.beginPath(); ctx.arc(a.x + a.r * 0.25, a.y + a.r * 0.2, a.r * 0.4, 0, Math.PI * 2); ctx.fill();
    }

    // planets + ship
    for (const p of planets) drawPlanet(ctx, p, t);
    if (game.state !== "title") drawShip(ctx, game.ship, t);

    // nav target marker
    if (game.target && game.state === "play") {
      const tp = game.target;
      ctx.strokeStyle = "#ffd76a"; ctx.lineWidth = 2;
      const pulse = 4 + Math.sin(t * 0.12) * 2;
      ctx.beginPath(); ctx.arc(tp.x, tp.y, (tp.r || 18) + 14 + pulse, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();

    drawHud(ctx);
    if (game.state === "title") drawTitle(ctx);
    if (game.state === "won") drawEnd(ctx, true);
    if (game.state === "lost") drawEnd(ctx, false);
  };

  function drawHud(ctx) {
    if (game.state === "title") return;
    bar(ctx, 18, 16, 210, game.fuel / 100, game.fuel < 25 ? "#ff6a5e" : "#57e6a9", "FUEL", Math.ceil(game.fuel));
    bar(ctx, 18, 40, 210, game.hull / 100, game.hull < 30 ? "#ff6a5e" : "#5eb2ff", "HULL", Math.ceil(game.hull));
    ctx.fillStyle = "rgba(10,18,38,0.82)"; ctx.fillRect(18, 64, 210, 16);
    ctx.font = "700 11px 'Segoe UI', sans-serif"; ctx.textAlign = "left"; ctx.fillStyle = "#ffd76a";
    ctx.fillText("DATA ◈ " + game.data + "   CHARTED " + game.surveyedCount + "/7", 24, 76);

    // survey prompt / progress
    if (game.state === "play") {
      const near = game.surveyTarget;
      if (near) {
        const nm = near.kind === "planet" ? near.body.name : "Veyra Relay";
        ctx.textAlign = "center";
        if (game.surveyProgress > 0) {
          ctx.font = "700 17px 'Segoe UI', sans-serif"; ctx.fillStyle = "#8dffb0";
          ctx.fillText("SURVEYING " + nm.toUpperCase() + "… " + Math.floor(game.surveyProgress * 100) + "%", VIEW_W / 2, VIEW_H - 64);
          ctx.fillStyle = "rgba(10,18,38,0.8)"; ctx.fillRect(VIEW_W / 2 - 130, VIEW_H - 54, 260, 10);
          ctx.fillStyle = "#8dffb0"; ctx.fillRect(VIEW_W / 2 - 129, VIEW_H - 53, 258 * game.surveyProgress, 8);
        } else {
          ctx.font = "700 16px 'Segoe UI', sans-serif"; ctx.fillStyle = "#eaf2ff";
          ctx.fillText("Hold E to survey " + nm + "  (slow down first)", VIEW_W / 2, VIEW_H - 64);
        }
      }
      if (game.target) {
        const d = Math.round(dist(game.ship.x, game.ship.y, game.target.x, game.target.y));
        ctx.font = "600 13px 'Segoe UI', sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#ffd76a";
        ctx.fillText("NAV ▸ " + (game.target.name || "Waypoint") + " — " + d + " km", VIEW_W / 2, 30);
      }
      if (game.messageT > 0 && game.message) {
        ctx.font = "600 15px 'Segoe UI', sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#baffdd";
        ctx.fillText(game.message, VIEW_W / 2, VIEW_H - 92);
      }
    }

    // expedition log panel
    const lx = VIEW_W - 316, ly = 16, lw = 298, lh = 196;
    ctx.fillStyle = "rgba(6,12,26,0.78)"; ctx.fillRect(lx, ly, lw, lh);
    ctx.strokeStyle = "rgba(120,170,255,0.35)"; ctx.lineWidth = 1; ctx.strokeRect(lx, ly, lw, lh);
    ctx.font = "700 12px 'Segoe UI', sans-serif"; ctx.textAlign = "left"; ctx.fillStyle = "#9fc4ff";
    ctx.fillText("EXPEDITION LOG", lx + 12, ly + 20);
    ctx.font = "12px 'Segoe UI', sans-serif";
    let yy = ly + 42;
    for (const entry of game.log) {
      ctx.fillStyle = entry.text.indexOf("SURVEYED") === 0 || entry.text.indexOf("SALVAGED") === 0 ? "#8dffb0" : "#d7e4ff";
      const linesUsed = wrapText(ctx, entry.text, lx + 12, yy, lw - 24, 15);
      yy += linesUsed * 15 + 5;
      if (yy > ly + lh - 12) break;
    }

    // minimap
    const mw = 188, mh = 130, mx = 18, my = VIEW_H - mh - 16;
    ctx.fillStyle = "rgba(6,12,26,0.78)"; ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = "rgba(120,170,255,0.35)"; ctx.strokeRect(mx, my, mw, mh);
    const sx = mw / WORLD_W, sy = mh / WORLD_H;
    circle(ctx, mx + STAR.x * sx, my + STAR.y * sy, 4, "#ffd76a");
    for (const p of planets) circle(ctx, mx + p.x * sx, my + p.y * sy, 3, p.surveyed ? "#8dffb0" : "#7fd4ff");
    for (const a of asteroids) circle(ctx, mx + a.x * sx, my + a.y * sy, 1, "rgba(200,190,170,0.5)");
    circle(ctx, mx + station.x * sx, my + station.y * sy, 3, "#ffd97a");
    circle(ctx, mx + game.ship.x * sx, my + game.ship.y * sy, 3, "#ffffff");
    ctx.font = "700 10px 'Segoe UI', sans-serif"; ctx.fillStyle = "#9fc4ff";
    ctx.fillText("VEYRA REACH", mx + 8, my + 14);
  }

  function wrapText(ctx, text, x, y, maxW, lineH) {
    const words = text.split(" ");
    let line = "", yy = y, lines = 0;
    for (const w of words) {
      const test = line ? line + " " + w : w;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, yy); line = w; yy += lineH; lines += 1;
      } else line = test;
    }
    if (line) { ctx.fillText(line, x, yy); lines += 1; }
    return lines;
  }

  function drawTitle(ctx) {
    ctx.fillStyle = "rgba(3,6,14,0.55)"; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = "center";
    ctx.font = "700 64px 'Segoe UI', sans-serif"; ctx.fillStyle = "#eaf4ff";
    ctx.fillText("AETHER DRIFT", VIEW_W / 2, 218);
    ctx.font = "600 21px 'Segoe UI', sans-serif"; ctx.fillStyle = "#ffd76a";
    ctx.fillText("S U R V E Y   O F   T H E   V E Y R A   R E A C H", VIEW_W / 2, 256);
    ctx.font = "16px 'Segoe UI', sans-serif"; ctx.fillStyle = "#cfe0ff";
    ctx.fillText("Chart all seven planets. Mind the asteroid belt, the corona, and your fuel.", VIEW_W / 2, 316);
    ctx.fillText("Every world you survey pays out in data — bring back the richest chart you can.", VIEW_W / 2, 342);
    ctx.font = "600 15px 'Segoe UI', sans-serif"; ctx.fillStyle = "#eaf2ff";
    ctx.fillText("FLY  W A S D / arrow keys        SURVEY  hold E near a world", VIEW_W / 2, 402);
    ctx.fillText("BRAKE  S / ↓        NAV TARGET  click a planet        PAUSE  P", VIEW_W / 2, 428);
    ctx.font = "700 19px 'Segoe UI', sans-serif"; ctx.fillStyle = "#8dffb0";
    ctx.fillText("Press ENTER to launch the Kestrel", VIEW_W / 2, 492);
  }

  function drawEnd(ctx, wonGame) {
    ctx.fillStyle = "rgba(3,6,14,0.66)"; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = "center";
    ctx.font = "700 46px 'Segoe UI', sans-serif";
    ctx.fillStyle = wonGame ? "#8dffb0" : "#ff8a7a";
    ctx.fillText(wonGame ? "THE REACH IS CHARTED" : "EXPEDITION LOST", VIEW_W / 2, 250);
    ctx.font = "17px 'Segoe UI', sans-serif"; ctx.fillStyle = "#e6efff";
    if (wonGame) {
      ctx.fillText("All seven planets surveyed. The Veyra Reach belongs on every star chart now.", VIEW_W / 2, 300);
    } else {
      ctx.fillText(game.lostWhy || "The Kestrel did not come home.", VIEW_W / 2, 300);
    }
    ctx.font = "700 22px 'Segoe UI', sans-serif"; ctx.fillStyle = "#ffd76a";
    ctx.fillText("SCORE  " + game.score() + "   —   data ◈ " + game.data + "  +  hull " + Math.max(0, Math.round(game.hull)) + "  +  fuel " + Math.round(game.fuel), VIEW_W / 2, 352);
    ctx.font = "600 16px 'Segoe UI', sans-serif"; ctx.fillStyle = "#cfe0ff";
    ctx.fillText("Press R to fly a new expedition", VIEW_W / 2, 404);
  }

  game.planets = planets;
  game.station = station;
  game.pods = pods;
  game.asteroids = asteroids;
  return game;
}

// ------------------------------------------------------------------ boot

if (typeof module !== "undefined" && module.exports) {
  module.exports = { createGame: createGame, VIEW_W: VIEW_W, VIEW_H: VIEW_H, WORLD_W: WORLD_W, WORLD_H: WORLD_H };
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  window.addEventListener("DOMContentLoaded", function () {
    const canvas = document.getElementById("game");
    const ctx = canvas.getContext("2d");
    let game = createGame((Math.random() * 1e9) | 0);

    // tiny original WebAudio bleeps — no audio files
    let actx = null;
    function beep(freq, dur, type) {
      try {
        if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = type || "sine"; o.frequency.value = freq;
        g.gain.setValueAtTime(0.06, actx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + dur);
        o.connect(g); g.connect(actx.destination);
        o.start(); o.stop(actx.currentTime + dur);
      } catch (e) { /* audio is a bonus, never a blocker */ }
    }
    function wireSound(g) {
      g.onEvent = function (name) {
        if (name === "survey") { beep(880, 0.18, "triangle"); setTimeout(function () { beep(1320, 0.22, "triangle"); }, 110); }
        if (name === "pickup") beep(660, 0.12, "square");
        if (name === "hit") beep(140, 0.2, "sawtooth");
        if (name === "win") { beep(784, 0.2, "triangle"); setTimeout(function () { beep(1046, 0.3, "triangle"); }, 150); }
        if (name === "lose") beep(196, 0.5, "sawtooth");
      };
    }
    wireSound(game);

    const keys = {};
    let paused = false;
    window.addEventListener("keydown", function (e) {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].indexOf(e.code) >= 0) e.preventDefault();
      keys[e.code] = true;
      if (e.code === "Enter" && game.state === "title") game.start();
      if (e.code === "KeyP" && game.state === "play") paused = !paused;
      if (e.code === "KeyR" && (game.state === "won" || game.state === "lost")) {
        game = createGame((Math.random() * 1e9) | 0);
        wireSound(game); game.start();
      }
    });
    window.addEventListener("keyup", function (e) { keys[e.code] = false; });

    canvas.addEventListener("click", function (e) {
      const rect = canvas.getBoundingClientRect();
      const wx = game.cam.x + (e.clientX - rect.left) * (canvas.width / rect.width);
      const wy = game.cam.y + (e.clientY - rect.top) * (canvas.height / rect.height);
      let best = null, bd = 90;
      for (const p of game.planets) {
        const d = Math.hypot(wx - p.x, wy - p.y);
        if (d < bd) { bd = d; best = p; }
      }
      const ds = Math.hypot(wx - game.station.x, wy - game.station.y);
      if (ds < bd) best = game.station;
      game.target = best || { x: wx, y: wy, name: "Waypoint" };
    });

    let last = performance.now(), acc = 0;
    function frame(now) {
      acc += Math.min(100, now - last); last = now;
      const step = 1000 / 60;
      while (acc >= step) {
        acc -= step;
        if (!paused) {
          game.update({
            thrust: !!(keys.KeyW || keys.ArrowUp),
            left: !!(keys.KeyA || keys.ArrowLeft),
            right: !!(keys.KeyD || keys.ArrowRight),
            brake: !!(keys.KeyS || keys.ArrowDown),
            survey: !!keys.KeyE,
          }, 1);
        }
      }
      game.draw(ctx);
      if (paused && game.state === "play") {
        ctx.fillStyle = "rgba(3,6,14,0.5)"; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        ctx.font = "700 34px 'Segoe UI', sans-serif"; ctx.textAlign = "center"; ctx.fillStyle = "#eaf2ff";
        ctx.fillText("PAUSED", VIEW_W / 2, VIEW_H / 2);
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}
