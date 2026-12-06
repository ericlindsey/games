// The heads-up display, drawn on a 2D canvas over the 3D view: crosshair, the
// velocity marker (where you are actually going, which with little drag is
// often not where you point), lead marker, drone brackets and edge arrows,
// shields, speed and stats, the touch stick.
import * as THREE from 'three';
import { forwardOf } from './flight.js';

const GATE_SHUT = 'rgba(190,200,212,0.5)';   // the gate before the sector is clear
const YELLOW = '#ffd760', BLUE = '#8fc8ff', GREEN = '#7dffb0', CYAN = '#8ff5d8', DIM = 'rgba(143,245,216,0.55)', RED = '#ff7a52', AMBER = '#ffcf6b', WHITE = '#eaf7ff';

export class Hud {
  constructor(canvas, camera) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.camera = camera;
    this.w = 1; this.h = 1; this.dpr = 1;
    this._p = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._f = new THREE.Vector3();
  }

  resize(w, h, dpr) {
    this.w = w; this.h = h; this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
  }

  /** Screen position of a world point: { x, y, front } (front false if behind the camera). */
  project(v, out = {}) {
    const p = this._p.copy(v).applyMatrix4(this.camera.matrixWorldInverse);
    out.front = p.z < -0.1;
    out.cz = p.z; out.cx = p.x; out.cy = p.y;
    p.applyMatrix4(this.camera.projectionMatrix);
    out.x = (p.x * 0.5 + 0.5) * this.w;
    out.y = (-p.y * 0.5 + 0.5) * this.h;
    return out;
  }

  /** Arrow at the screen's edge pointing toward an off-screen projected point. */
  /**
   * An arrow at the screen edge pointing toward something off screen.
   * `icon` adds a small symbol just inside the arrow, so different kinds read
   * apart at a glance: 'velocity' (no filled arrow: the ⊕ prograde symbol and an
   * open chevron), 'ring' (a +), 'gate' (a circle).
   */
  edgeArrow(scr, color, size = 1, icon = null) {
    const { g, w, h } = this;
    let ax = scr.cx, ay = -scr.cy;
    if (Math.hypot(ax, ay) < 1e-3) ay = 1;
    const l = Math.hypot(ax, ay);
    ax /= l; ay /= l;
    // keep below the readouts along the top (taller on a narrow screen, where they stack)
    const top = (this.safeTop || 0) + (w < 500 ? 112 : 72);
    const rx = w / 2 - 28, ry = ay < 0 ? h / 2 - top : h / 2 - 28;
    const t = 1 / Math.sqrt((ax * ax) / (rx * rx) + (ay * ay) / (ry * ry));
    g.save();
    g.translate(w / 2 + ax * t, h / 2 + ay * t);
    g.rotate(Math.atan2(ay, ax));
    g.scale(size, size);
    g.fillStyle = g.strokeStyle = color;
    g.lineWidth = 1.8 / size;
    if (icon === 'velocity') {
      // open chevron, then the prograde symbol (kept upright) inside it
      g.beginPath();
      g.moveTo(2, -9); g.lineTo(12, 0); g.lineTo(2, 9);
      g.stroke();
      g.translate(-10, 0);
      g.rotate(-Math.atan2(ay, ax));
      g.beginPath();
      g.arc(0, 0, 6, 0, Math.PI * 2);
      g.moveTo(-6, 0); g.lineTo(-11, 0);
      g.moveTo(6, 0); g.lineTo(11, 0);
      g.moveTo(0, -6); g.lineTo(0, -10);
      g.stroke();
      g.restore();
      return;
    }
    g.beginPath();
    g.moveTo(12, 0); g.lineTo(-6, -8); g.lineTo(-2, 0); g.lineTo(-6, 8);
    g.closePath();
    g.fill();
    if (icon) {
      g.translate(-16, 0);
      g.rotate(-Math.atan2(ay, ax));
      g.beginPath();
      if (icon === 'ring') { g.moveTo(-5, 0); g.lineTo(5, 0); g.moveTo(0, -5); g.lineTo(0, 5); }
      else if (icon === 'gate') g.arc(0, 0, 5.5, 0, Math.PI * 2);
      g.stroke();
    }
    g.restore();
  }

  /**
   * How big to draw a marker for something `d` m away, so the nearest stands out:
   * 1 at 300 m, about 1.8 at 100 m, 0.5 at 900 m, 0.3 from 2 km.
   * Edge arrows use `arrow(d)`, which stops shrinking at 0.5 so far ones still read.
   */
  near(d) { return Math.max(0.3, Math.min(1.8, Math.pow(300 / Math.max(d, 1), 0.6))); }
  arrow(d) { return Math.max(0.5, this.near(d)); }

  /** Draw text centred on x, word-wrapped to the screen width, its last line at y (extra lines go upward). */
  wrapText(text, x, y, lineH) {
    const g = this.g, max = this.w - 32;
    const lines = [];
    let line = '';
    for (const word of text.split(' ')) {
      const t = line ? line + ' ' + word : word;
      if (line && g.measureText(t).width > max) { lines.push(line); line = word; } else line = t;
    }
    lines.push(line);
    lines.forEach((l, i) => g.fillText(l, x, y - (lines.length - 1 - i) * lineH));
  }

  onScreen(s, m = 0) { return s.front && s.x >= m && s.x <= this.w - m && s.y >= m && s.y <= this.h - m; }

  draw(game, input, info) {
    const { g, w, h } = this;
    this.safeTop = info.safeTop || 0;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const P = game.player;
    const cx = w / 2, cy = h / 2;
    const s = Math.min(w, h);
    const small = s < 500;
    g.lineCap = 'round';
    g.lineJoin = 'round';

    // damage vignette
    if (game.damageFlash > 0) {
      const grd = g.createRadialGradient(cx, cy, s * 0.3, cx, cy, Math.hypot(cx, cy));
      grd.addColorStop(0, 'rgba(255,40,20,0)');
      grd.addColorStop(1, `rgba(255,40,20,${0.45 * game.damageFlash})`);
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    }

    if (game.healFlash > 0) {
      const grd = g.createRadialGradient(cx, cy, s * 0.3, cx, cy, Math.hypot(cx, cy));
      grd.addColorStop(0, 'rgba(80,255,160,0)');
      grd.addColorStop(1, `rgba(80,255,160,${0.35 * game.healFlash})`);
      g.fillStyle = grd;
      g.fillRect(0, 0, w, h);
    }
    if (game.jumpFlash > 0) {
      g.fillStyle = `rgba(230,250,255,${game.jumpFlash * game.jumpFlash})`;
      g.fillRect(0, 0, w, h);
    }

    if (P.alive) {
      this.drawStructures(game, small);
      this.drawDrones(game, small);
      this.drawVelocity(game);
      this.drawCrosshair(game, cx, cy);
    }
    this.drawReadouts(game, info, small);
    this.drawSticks(input, cx, cy, s);

    // message
    if (game.messageT > 0) {
      g.globalAlpha = Math.min(1, game.messageT * 2);
      const fs = small ? 26 : 34;
      g.font = `600 ${fs}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.fillStyle = P.alive ? WHITE : RED;
      // a long message ("Sector clear: fly back…") wraps, upward, so it stays off the crosshair
      this.wrapText(game.message, cx, cy - s * 0.18, fs * 1.15);
      g.globalAlpha = 1;
    }
  }

  drawCrosshair(game, cx, cy) {
    const g = this.g;
    const col = game.locked ? AMBER : CYAN;
    g.strokeStyle = col;
    g.lineWidth = 1.6;
    g.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      g.moveTo(cx + dx * 7, cy + dy * 7);
      g.lineTo(cx + dx * 16, cy + dy * 16);
    }
    g.stroke();
    g.fillStyle = col;
    g.fillRect(cx - 1, cy - 1, 2, 2);
    if (game.hitMarker > 0) {
      g.strokeStyle = `rgba(255,255,255,${game.hitMarker})`;
      g.lineWidth = 2;
      g.beginPath();
      for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        g.moveTo(cx + dx * 10, cy + dy * 10);
        g.lineTo(cx + dx * 18, cy + dy * 18);
      }
      g.stroke();
    }
  }

  drawVelocity(game) {
    const g = this.g, P = game.player;
    const sp = P.vel.length();
    if (sp < 0.5) return;
    const pro = this.project(this._v.copy(P.pos).addScaledVector(P.vel, 1000 / sp));
    g.lineWidth = 1.6;
    if (this.onScreen(pro, 10)) {
      // prograde: circle with three wings
      g.strokeStyle = '#b8ff7a';
      g.beginPath();
      g.arc(pro.x, pro.y, 8, 0, Math.PI * 2);
      g.moveTo(pro.x - 8, pro.y); g.lineTo(pro.x - 15, pro.y);
      g.moveTo(pro.x + 8, pro.y); g.lineTo(pro.x + 15, pro.y);
      g.moveTo(pro.x, pro.y - 8); g.lineTo(pro.x, pro.y - 14);
      g.stroke();
    }
    else if (sp > 3) this.edgeArrow(pro, 'rgba(184,255,122,0.9)', 1, 'velocity');
    const retro = this.project(this._v.copy(P.pos).addScaledVector(P.vel, -1000 / sp));
    if (this.onScreen(retro, 10)) {
      g.strokeStyle = '#b8ff7a';
      g.beginPath();
      g.arc(retro.x, retro.y, 8, 0, Math.PI * 2);
      g.moveTo(retro.x - 5, retro.y - 5); g.lineTo(retro.x + 5, retro.y + 5);
      g.moveTo(retro.x + 5, retro.y - 5); g.lineTo(retro.x - 5, retro.y + 5);
      g.stroke();
    }
  }

  /** Targets (blue brackets), healing rings (green), the gate. */
  drawStructures(game, small) {
    const L = game.level;
    if (!L) return;
    const g = this.g, P = game.player;
    const focal = this.camera.projectionMatrix.elements[5] * this.h / 2;
    const scr = {};
    g.font = `${small ? 11 : 12}px system-ui, sans-serif`;
    g.textAlign = 'center';
    for (const t of L.targets) {
      if (!t.alive) continue;
      const isT = t === game.target;
      this.project(t.pos, scr);
      const dist = t.pos.distanceTo(P.pos);
      if (this.onScreen(scr, 4)) {
        const r = Math.max(30 * this.near(dist), Math.min(150, (t.radius * focal) / Math.max(-scr.cz, 1)));
        const c = isT && game.inRange ? RED : isT ? BLUE : 'rgba(143,200,255,0.65)';
        g.strokeStyle = c;
        g.lineWidth = isT ? 2 : 1.3;
        g.beginPath();
        // diamond corners, to tell them from drones' square brackets
        const k = Math.min(r * 0.4, 14);
        for (const [sx, sy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
          const x = scr.x + sx * r, y = scr.y + sy * r;     // a chevron at each point of the diamond
          g.moveTo(x - sx * k - sy * k, y - sy * k + sx * k);
          g.lineTo(x, y);
          g.lineTo(x - sx * k + sy * k, y - sy * k - sx * k);
        }
        g.stroke();
        g.fillStyle = c;
        g.fillText(`${t.kind} ${Math.round(dist)} m`, scr.x, scr.y + r + 14);
        g.fillStyle = 'rgba(143,200,255,0.25)';
        g.fillRect(scr.x - 16, scr.y + r + 18, 32, 3);
        g.fillStyle = c;
        g.fillRect(scr.x - 16, scr.y + r + 18, (32 * t.hp) / t.maxHp, 3);
      } else {
        this.edgeArrow(scr, isT && game.inRange ? RED : isT ? BLUE : 'rgba(143,200,255,0.7)', 0.85 * this.arrow(dist));
      }
    }
    const low = P.shields < 60;
    for (const r of L.rings) {
      this.project(r.pos, scr);
      const dist = r.pos.distanceTo(P.pos);
      const ready = r.ready >= 1;
      if (this.onScreen(scr, 4)) {
        if (dist < 60) continue;
        g.strokeStyle = ready ? GREEN : 'rgba(125,255,176,0.25)';
        g.fillStyle = g.strokeStyle;
        g.lineWidth = 1.5;
        const rr = Math.max(16 * this.near(dist), Math.min(60, (14 * focal) / Math.max(-scr.cz, 1)));
        g.beginPath();
        if (rr < 30) g.arc(scr.x, scr.y, rr + 4, 0, Math.PI * 2);
        g.moveTo(scr.x - 4, scr.y); g.lineTo(scr.x + 4, scr.y);
        g.moveTo(scr.x, scr.y - 4); g.lineTo(scr.x, scr.y + 4);
        g.stroke();
        if (ready) g.fillText(`${Math.round(dist)} m`, scr.x, scr.y + rr + 18);
      } else {
        // always shown; brighter and bigger when you need one, faint while it recharges
        const col = !ready ? 'rgba(125,255,176,0.25)' : low ? 'rgba(125,255,176,0.95)' : 'rgba(125,255,176,0.55)';
        this.edgeArrow(scr, col, (low && ready ? 1 : 0.8) * this.arrow(dist), 'ring');
      }
    }
    // the gate
    const gt = L.gate;
    this.project(gt.pos, scr);
    const dist = gt.pos.distanceTo(P.pos);
    if (this.onScreen(scr, 4)) {
      if (dist > 120) {
        g.strokeStyle = g.fillStyle = gt.open ? GREEN : GATE_SHUT;
        g.lineWidth = gt.open ? 2 : 1.2;
        const rr = Math.max(26 * this.near(dist), Math.min(90, (40 * focal) / Math.max(-scr.cz, 1)));
        g.beginPath();
        g.arc(scr.x, scr.y, rr, 0, Math.PI * 2);
        g.stroke();
        g.fillText(`gate ${Math.round(dist)} m`, scr.x, scr.y + rr + 14);
      }
    } else {
      // grey until the sector is clear, then green
      this.edgeArrow(scr, gt.open ? GREEN : GATE_SHUT, (gt.open ? 1.2 : 0.8) * Math.max(0.7, this.near(dist)), 'gate');
    }
  }

  drawDrones(game, small) {
    const g = this.g, P = game.player;
    const { h } = this;
    const focal = this.camera.projectionMatrix.elements[5] * h / 2;   // px per unit at 1 m
    const scr = {};
    g.font = `${small ? 11 : 12}px system-ui, sans-serif`;
    g.textAlign = 'center';
    for (const d of game.drones) {
      const isT = d === game.target;
      this.project(d.pos, scr);
      const dist = d.pos.distanceTo(P.pos);
      if (this.onScreen(scr, 4)) {
        const r = Math.max(28 * this.near(dist), Math.min(80, (5 * focal) / Math.max(-scr.cz, 1)));
        // yellow; the current target red once it's within bolt range; sleeping guards faint
        const c = isT && game.inRange ? RED : d.active || isT ? YELLOW : 'rgba(255,215,96,0.45)';
        g.strokeStyle = c;
        g.lineWidth = isT ? 2 : 1.4;
        const k = r * 0.45;
        g.beginPath();
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          g.moveTo(scr.x + sx * r, scr.y + sy * (r - k));
          g.lineTo(scr.x + sx * r, scr.y + sy * r);
          g.lineTo(scr.x + sx * (r - k), scr.y + sy * r);
        }
        g.stroke();
        g.fillStyle = c;
        g.fillText(`${Math.round(dist)} m`, scr.x, scr.y + r + 14);
        if (isT) {
          for (let i = 0; i < 3; i++) {
            g.fillStyle = i < d.hp ? c : 'rgba(255,215,96,0.25)';
            g.fillRect(scr.x - 13 + i * 9, scr.y - r - 9, 7, 3);
          }
        }
      } else {
        // the way to turn; sleeping guards (the faint boxes) get a faint arrow
        this.edgeArrow(scr, isT ? (game.inRange ? RED : YELLOW) : d.active ? 'rgba(255,215,96,0.8)' : 'rgba(255,215,96,0.4)', this.arrow(dist));
      }
    }
    // lead marker
    if (game.leadValid) {
      this.project(game.lead, scr);
      if (this.onScreen(scr)) {
        g.strokeStyle = game.locked ? AMBER : 'rgba(255,207,107,0.8)';
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(scr.x, scr.y - 7); g.lineTo(scr.x + 7, scr.y); g.lineTo(scr.x, scr.y + 7); g.lineTo(scr.x - 7, scr.y);
        g.closePath();
        g.stroke();
      }
    }
  }

  drawReadouts(game, info, small) {
    const g = this.g, P = game.player, p = game.params;
    const { w } = this;
    const pad = 14 + (info.safeTop || 0);
    const left = 14 + (info.safeLeft || 0);
    const sp = P.vel.length();
    forwardOf(P, this._f);
    const slip = sp > 1 ? Math.acos(Math.max(-1, Math.min(1, P.vel.dot(this._f) / sp))) * 180 / Math.PI : 0;

    // speed, top left
    g.textAlign = 'left';
    g.fillStyle = CYAN;
    g.font = `600 ${small ? 24 : 30}px ui-monospace, Menlo, monospace`;
    g.fillText(`${Math.round(sp)}`, left, pad + (small ? 22 : 28));
    const numW = g.measureText(`${Math.round(sp)}`).width;
    g.font = `${small ? 12 : 13}px system-ui, sans-serif`;
    g.fillStyle = DIM;
    g.fillText('m/s', left + numW + 5, pad + (small ? 22 : 28));
    const lines = [
      `slip ${Math.round(slip)}°`,
      `thrust ${Math.round(P.thrustLevel * 100)}%`,
      info.flightLabel,
    ];
    lines.forEach((t, i) => g.fillText(t, left, pad + (small ? 40 : 48) + i * (small ? 15 : 17)));

    // shields, top centre
    const bw = Math.min(220, w * 0.34), bx = w / 2 - bw / 2, by = pad + 2;
    g.fillStyle = 'rgba(143,245,216,0.15)';
    g.fillRect(bx, by, bw, 6);
    g.fillStyle = P.shields > 30 ? CYAN : RED;
    g.fillRect(bx, by, (bw * P.shields) / 100, 6);
    if (P.invuln > 0) { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(bx, by, bw, 6); }
    g.textAlign = 'center';
    g.font = `${small ? 11 : 12}px system-ui, sans-serif`;
    g.fillStyle = DIM;
    const st = game.stats;
    const acc = st.shots ? Math.round((100 * st.hits) / st.shots) : 0;
    const mins = Math.floor(st.t / 60), secs = Math.floor(st.t % 60);
    const l1 = `sector ${game.sector} · ${game.score} pts`;
    const tl = game.level ? game.level.targetsLeft : 0;
    const obj = game.cleared ? 'clear: back out through the gate'
      : `${tl} target${tl === 1 ? '' : 's'} · ${game.drones.length} drone${game.drones.length === 1 ? '' : 's'} left`;
    const l2 = `${st.kills} kills · ${st.deaths} deaths · ${acc}% hits · ${mins}:${String(secs).padStart(2, '0')}`;
    if (w < 560) {
      // narrow: under the settings button, on the right
      g.textAlign = 'right';
      const x = w - 14 - (info.safeRight || 0);
      g.fillText(l1, x, pad + 62);
      g.fillStyle = game.cleared ? GREEN : DIM;
      g.fillText(obj, x, pad + 77);
      g.fillStyle = DIM;
      g.fillText(l2, x, pad + 92);
      g.textAlign = 'center';
    } else {
      g.fillText(l1 + ' · ', w / 2 - g.measureText(obj).width / 2, by + 20);
      g.fillStyle = game.cleared ? GREEN : DIM;
      g.fillText(obj, w / 2 + g.measureText(l1 + ' · ').width / 2, by + 20);
      g.fillStyle = DIM;
      g.fillText(l2, w / 2, by + 35);
    }
    if (!P.alive) {
      g.font = `${small ? 13 : 15}px system-ui, sans-serif`;
      g.fillStyle = WHITE;
      g.fillText(`back in ${Math.max(0, P.deadT).toFixed(1)} s`, w / 2, this.h / 2 + 10);
    }
  }

  drawSticks(input, cx, cy, s) {
    const g = this.g;
    if (input.joy) {
      const j = input.joy;
      g.strokeStyle = 'rgba(234,247,255,0.35)';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(j.x0, j.y0, 60, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = 'rgba(234,247,255,0.35)';
      g.beginPath();
      g.arc(j.x0 + input.stick.x * 60, j.y0 - input.stick.y * 60, 24, 0, Math.PI * 2);
      g.fill();
    }
    if (input.mouse.locked) {
      const R = s * 0.22;
      g.strokeStyle = 'rgba(234,247,255,0.12)';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.stroke();
      const mx = cx + input.mouse.x * R, my = cy - input.mouse.y * R;
      g.strokeStyle = 'rgba(234,247,255,0.6)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(mx, my, 5, 0, Math.PI * 2);
      g.stroke();
      if (Math.hypot(mx - cx, my - cy) > 20) {
        g.strokeStyle = 'rgba(234,247,255,0.2)';
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(mx, my); g.stroke();
      }
    }
  }
}
