// The heads-up display, drawn on a 2D canvas over the 3D view: crosshair, the
// velocity marker (where you are actually going, which with little drag is
// often not where you point), lead marker, drone brackets and edge arrows,
// shields, speed and stats, the touch stick.
import * as THREE from 'three';
import { forwardOf } from './flight.js';

const CYAN = '#8ff5d8', DIM = 'rgba(143,245,216,0.55)', RED = '#ff7a52', AMBER = '#ffcf6b', WHITE = '#eaf7ff';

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
  edgeArrow(scr, color, size = 1) {
    const { g, w, h } = this;
    let ax = scr.cx, ay = -scr.cy;
    if (Math.hypot(ax, ay) < 1e-3) ay = 1;
    const l = Math.hypot(ax, ay);
    ax /= l; ay /= l;
    const rx = w / 2 - 28, ry = h / 2 - 28;
    const t = 1 / Math.sqrt((ax * ax) / (rx * rx) + (ay * ay) / (ry * ry));
    g.save();
    g.translate(w / 2 + ax * t, h / 2 + ay * t);
    g.rotate(Math.atan2(ay, ax));
    g.scale(size, size);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(12, 0); g.lineTo(-6, -8); g.lineTo(-2, 0); g.lineTo(-6, 8);
    g.closePath();
    g.fill();
    g.restore();
  }

  onScreen(s, m = 0) { return s.front && s.x >= m && s.x <= this.w - m && s.y >= m && s.y <= this.h - m; }

  draw(game, input, info) {
    const { g, w, h } = this;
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

    if (P.alive) {
      this.drawDrones(game, small);
      this.drawVelocity(game);
      this.drawCrosshair(game, cx, cy);
    }
    this.drawReadouts(game, info, small);
    this.drawSticks(input, cx, cy, s);

    // message
    if (game.messageT > 0) {
      g.globalAlpha = Math.min(1, game.messageT * 2);
      g.font = `600 ${small ? 26 : 34}px system-ui, sans-serif`;
      g.textAlign = 'center';
      g.fillStyle = P.alive ? WHITE : RED;
      g.fillText(game.message, cx, cy - s * 0.18);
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
    else if (sp > 3) this.edgeArrow(pro, 'rgba(184,255,122,0.8)', 0.8);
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
        const r = Math.max(12, Math.min(80, (5 * focal) / Math.max(-scr.cz, 1)));
        const c = isT ? RED : 'rgba(255,122,82,0.7)';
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
            g.fillStyle = i < d.hp ? RED : 'rgba(255,122,82,0.25)';
            g.fillRect(scr.x - 13 + i * 9, scr.y - r - 9, 7, 3);
          }
        }
      } else {
        this.edgeArrow(scr, isT ? RED : 'rgba(255,122,82,0.75)');   // the way to turn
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
    const l1 = `wave ${game.wave} · ${game.score} pts`;
    const l2 = `${st.kills} kills · ${st.deaths} deaths · ${acc}% hits · ${mins}:${String(secs).padStart(2, '0')}`;
    if (w < 560) {
      // narrow: under the settings button, on the right
      g.textAlign = 'right';
      const x = w - 14 - (info.safeRight || 0);
      g.fillText(l1, x, pad + 62);
      g.fillText(l2, x, pad + 77);
      g.textAlign = 'center';
    } else {
      g.fillText(l1, w / 2, by + 20);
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
