// The settings panel, built from PARAMS, with the flight presets and the
// numbers each flight model implies.
import { PARAMS, PRESETS, BY_KEY, format, matchingPreset } from './params.js';
import { topSpeed, coastHalfTime, timeTo90 } from './flight.js';

function fmtTime(t) {
  if (!Number.isFinite(t)) return 'never';
  return t < 10 ? `${t.toFixed(1)} s` : `${Math.round(t)} s`;
}

export class Panel {
  constructor(root, params, onChange) {
    this.root = root;
    this.params = params;
    this.onChange = onChange;
    this.inputs = {};
    const body = root.querySelector('#panel-body');

    // presets
    const pre = document.createElement('section');
    pre.innerHTML = '<h3>Flight model presets</h3>';
    const row = document.createElement('div');
    row.className = 'presets';
    this.presetButtons = PRESETS.map((pr) => {
      const b = document.createElement('button');
      b.textContent = pr.name;
      b.title = pr.blurb;
      b.addEventListener('click', () => {
        for (const [k, v] of Object.entries(pr.set)) this.params[k] = v;
        this.refresh();
        this.onChange(Object.keys(pr.set));
      });
      row.appendChild(b);
      return b;
    });
    pre.appendChild(row);
    this.blurb = document.createElement('p');
    this.blurb.className = 'blurb';
    pre.appendChild(this.blurb);
    this.derived = document.createElement('div');
    this.derived.className = 'derived';
    pre.appendChild(this.derived);
    body.appendChild(pre);

    let section = null, group = null;
    for (const p of PARAMS) {
      if (p.group !== group) {
        group = p.group;
        section = document.createElement('section');
        section.innerHTML = `<h3>${group}</h3>`;
        body.appendChild(section);
      }
      const row = document.createElement('label');
      row.className = 'row' + (p.bool ? ' check' : '');
      let input;
      const val = document.createElement('span');
      val.className = 'val';
      if (p.bool) {
        input = document.createElement('input');
        input.type = 'checkbox';
        input.addEventListener('change', () => this.set(p.key, input.checked));
        row.append(input, document.createTextNode(' ' + p.label));
      } else if (p.options) {
        input = document.createElement('select');
        const opts = p.key === 'quality' ? ['auto', ...p.options] : p.options;
        for (const o of opts) { const op = document.createElement('option'); op.value = o; op.textContent = o; input.appendChild(op); }
        input.addEventListener('change', () => this.set(p.key, input.value));
        const name = document.createElement('span'); name.className = 'name'; name.textContent = p.label;
        row.append(name, input);
      } else {
        input = document.createElement('input');
        input.type = 'range';
        input.min = p.min; input.max = p.max; input.step = p.step;
        input.addEventListener('input', () => this.set(p.key, Number(input.value)));
        const name = document.createElement('span'); name.className = 'name'; name.textContent = p.label;
        const top = document.createElement('span'); top.className = 'top';
        top.append(name, val);
        row.append(top, input);
      }
      if (p.help) row.title = p.help;
      section.appendChild(row);
      if (p.help) { const h = document.createElement('small'); h.textContent = p.help; section.appendChild(h); }
      this.inputs[p.key] = { input, val, p };
    }
    this.refresh();
  }

  set(key, v) {
    this.params[key] = v;
    this.refreshValues();
    this.onChange([key]);
  }

  refresh() {
    for (const { input, p } of Object.values(this.inputs)) {
      const v = this.params[p.key];
      if (p.bool) input.checked = !!v;
      else input.value = v;
    }
    this.refreshValues();
  }

  refreshValues() {
    for (const { val, p } of Object.values(this.inputs)) {
      if (!p.bool && !p.options) val.textContent = format(p, this.params[p.key]);
    }
    const m = matchingPreset(this.params);
    this.presetButtons.forEach((b, i) => b.classList.toggle('on', PRESETS[i] === m));
    this.blurb.textContent = m ? m.blurb : 'Custom flight model.';
    const p = this.params;
    const vt = topSpeed(p);
    this.derived.innerHTML = [
      `Top speed at full thrust: <b>${Number.isFinite(vt) ? Math.round(vt) + ' m/s' : 'none'}</b>`,
      `From rest to 90% of it: <b>${fmtTime(timeTo90(p))}</b>`,
      `Coasting, speed halves every: <b>${fmtTime(coastHalfTime(p, Number.isFinite(vt) ? vt : 100))}</b>`,
      p.sideDrag > 0 ? `Sideways drift halves every: <b>${fmtTime(p.dragModel === 'quadratic' ? coastHalfTime({ ...p, drag: p.sideDrag }, 100) : Math.LN2 / p.sideDrag)}</b>` : 'Sideways drift: <b>never dies</b>',
    ].map((s) => `<div>${s}</div>`).join('');
  }
}

export { BY_KEY };
