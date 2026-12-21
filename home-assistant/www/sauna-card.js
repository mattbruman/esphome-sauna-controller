const SAUNA_DEFAULTS = {
  theme: 'default',
  image: null,
  temp_entity: 'sensor.sauna_temp',
  setpoint_entity: 'number.set_temp',
  running_entity: 'binary_sensor.sauna_running',
  powered_entity: 'binary_sensor.sauna_powered',
  plug_state_entity: 'text_sensor.plug_state',
  heat_button: 'button.heat_now',
  power_button: 'button.sauna_power',
  start_button: 'button.sauna_start',
  aspect_ratio: null,
  height: null,
  debug: false,
  show_glow: true,
  heating_color: null,
  cooling_color: null,
  glow_opacity: 0.45,
  temp_unit: 'auto',
  temp_decimals: 1,
  show_labels: true,
  heat_label: 'Heat Now',
  power_label: 'Power',
  start_label: 'Start',
  temp_y: 44,
  set_y: 56,
  buttons_y: 86,
};

const SAUNA_THEMES = {
  default: { label: 'Default', image: '/local/sauna.png', background: 'transparent', text: '#ffffff', button_fill: 'rgba(0,0,0,0.55)', button_stroke: '#ffffff', heating: '#ff2a2a', cooling: '#2a6cff', font: 'sans-serif' },
  cyberpunk: { label: 'Cyberpunk', image: '/local/themes/cyberpunk.png', background: 'linear-gradient(180deg,#12002b,#000000)', text: '#00f0ff', button_fill: 'rgba(18,0,43,0.8)', button_stroke: '#ff00e5', heating: '#ff00e5', cooling: '#00f0ff', font: 'monospace' },
  lcars: { label: 'LCARS (starship console)', image: '/local/themes/lcars.png', background: '#000000', text: '#ff9c00', button_fill: '#000000', button_stroke: '#ff9c00', heating: '#ff9c00', cooling: '#9999cc', font: 'sans-serif' },
  pipboy: { label: 'Pip-Boy (wasteland terminal)', image: '/local/themes/pipboy.png', background: '#0a1a0a', text: '#39ff14', button_fill: 'rgba(0,26,0,0.8)', button_stroke: '#39ff14', heating: '#39ff14', cooling: '#0aff9d', font: 'monospace' },
  pipboy_amber: { label: 'Pip-Boy Amber (wasteland terminal)', image: '/local/themes/pipboy_amber.png', background: '#1a0f00', text: '#ffb000', button_fill: 'rgba(26,15,0,0.8)', button_stroke: '#ffb000', heating: '#ffb000', cooling: '#ff7300', font: 'monospace' },
  matrix: { label: 'Matrix (digital rain)', image: '/local/themes/matrix.png', background: '#001100', text: '#00ff41', button_fill: 'rgba(0,17,0,0.8)', button_stroke: '#00ff41', heating: '#00ff41', cooling: '#00b3ff', font: 'monospace' },
  tron: { label: 'Tron (the grid)', image: '/local/themes/tron.png', background: '#001018', text: '#00e5ff', button_fill: 'rgba(0,16,24,0.8)', button_stroke: '#00e5ff', heating: '#00e5ff', cooling: '#ff6600', font: 'sans-serif' },
  nostromo: { label: 'Nostromo (MU/TH/UR terminal)', image: '/local/themes/nostromo.png', background: '#050505', text: '#9fff9f', button_fill: 'rgba(5,5,5,0.8)', button_stroke: '#9fff9f', heating: '#9fff9f', cooling: '#5f5f5f', font: 'monospace' },
  synthwave: { label: 'Synthwave (neon sunset)', image: '/local/themes/synthwave.png', background: 'linear-gradient(180deg,#2b1055,#ff2975)', text: '#ffffff', button_fill: 'rgba(43,16,85,0.8)', button_stroke: '#ff2975', heating: '#ff2975', cooling: '#00e5ff', font: 'sans-serif' },
  hal: { label: 'HAL 9000 (calm and red)', image: '/local/themes/hal.png', background: '#1a0000', text: '#ff4444', button_fill: 'rgba(26,0,0,0.8)', button_stroke: '#ff4444', heating: '#ff0000', cooling: '#660000', font: 'sans-serif' },
  bttf: { label: 'Back to the Future (flux capacitor)', image: '/local/themes/bttf.png', background: '#000000', text: '#ffff00', button_fill: 'rgba(0,0,0,0.8)', button_stroke: '#ffff00', heating: '#ff0000', cooling: '#0000ff', font: 'monospace' },
};

function saunaLighten(hex, amount) {
  if (!/^#([0-9a-f]{6})$/i.test(hex)) return '#ffffff';
  const num = parseInt(hex.slice(1), 16);
  const r = Math.round(((num >> 16) & 255) + (255 - ((num >> 16) & 255)) * amount);
  const g = Math.round(((num >> 8) & 255) + (255 - ((num >> 8) & 255)) * amount);
  const b = Math.round((num & 255) + (255 - (num & 255)) * amount);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

class SaunaCard extends HTMLElement {
  constructor() {
    super();
    this._config = { ...SAUNA_DEFAULTS };
    this._lastTemp = null;
    this._trend = 'stable';
    this._aspect = 1391 / 800;
    this._signature = '';
    this._uid = 'sauna' + Math.random().toString(36).slice(2, 8);
    this._onClick = this._onClick.bind(this);
  }

  static getConfigElement() {
    return document.createElement('sauna-card-editor');
  }

  setConfig(config) {
    if (!config) {
      throw new Error('Invalid sauna card configuration');
    }
    this._config = { ...SAUNA_DEFAULTS, ...config };
    this._signature = '';
    this._loadImage();
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._updateTrend();
    this._render();
  }

  connectedCallback() {
    this.addEventListener('click', this._onClick);
    this._loadImage();
    this._render();
  }

  disconnectedCallback() {
    this.removeEventListener('click', this._onClick);
  }

  getCardSize() {
    return 8;
  }

  _loadImage() {
    const img = new Image();
    img.onload = () => {
      this._aspect = img.naturalHeight / img.naturalWidth;
      this._signature = '';
      this._render();
    };
    img.src = this._config.image || this._theme().image;
  }

  _state(entity) {
    const state = this._hass && this._hass.states[entity];
    return state ? state.state : 'unknown';
  }

  _theme() {
    return SAUNA_THEMES[this._config.theme] || SAUNA_THEMES.default;
  }

  _updateTrend() {
    if (!this._hass) return;
    const c = parseFloat(this._state(this._config.temp_entity));
    if (Number.isNaN(c)) return;
    if (this._lastTemp === null) {
      this._lastTemp = c;
    } else if (c !== this._lastTemp) {
      this._trend = c > this._lastTemp ? 'rising' : 'falling';
      this._lastTemp = c;
    }
  }

  _tempF() {
    const c = this._config;
    const obj = this._hass && this._hass.states[c.temp_entity];
    if (!obj) return null;
    const raw = parseFloat(obj.state);
    if (Number.isNaN(raw)) return null;
    const unit = obj.attributes && obj.attributes.unit_of_measurement;
    if (unit === '°F' || unit === 'F') return raw;
    if (unit === '°C' || unit === 'C') return raw * 9 / 5 + 32;
    if (c.temp_unit === 'F') return raw;
    return raw * 9 / 5 + 32;
  }

  _onClick(ev) {
    const el = ev.target.closest('[data-action]');
    if (!el || !this._hass) return;
    const entity = this._config[el.getAttribute('data-action') + '_button'];
    if (!entity) return;
    console.log('sauna-card: press', entity);
    if (!this._hass.states[entity]) {
      console.warn('sauna-card: entity not found in Home Assistant:', entity);
    }
    Promise.resolve(this._hass.callService('button', 'press', { entity_id: entity })).catch((err) => {
      console.error('sauna-card: button.press failed for', entity, err);
    });
  }

  _render() {
    const c = this._config;
    const theme = this._theme();
    const heatingColor = c.heating_color || theme.heating;
    const coolingColor = c.cooling_color || theme.cooling;
    const runningState = this._state(c.running_entity);
    const poweredState = this._state(c.powered_entity);
    const running = runningState === 'on';
    const plug = this._state(c.plug_state_entity);
    const tempF = this._tempF();
    const actuallyHeating = plug === 'HEATING' || (running && this._trend === 'rising');
    const actuallyCooling = !actuallyHeating && this._trend === 'falling';
    const glow = c.show_glow && tempF !== null && tempF >= 80
      ? (tempF > 100 || actuallyHeating ? 'heating' : actuallyCooling ? 'cooling' : '')
      : '';
    const tempText = tempF === null ? '--' : tempF.toFixed(c.temp_decimals) + '°F';
    const setpoint = parseFloat(this._state(c.setpoint_entity));
    const setText = Number.isNaN(setpoint) ? '--' : setpoint.toFixed(0) + '°F';
    const nowText = c.show_labels ? `Now ${tempText}` : tempText;
    const setTextCombined = c.show_labels ? `Set ${setText}` : setText;

    const W = 1000;
    const ratio = c.aspect_ratio || 1 / this._aspect;
    const H = Math.round(W / ratio);
    const tempY = H * c.temp_y / 100;
    const setY = H * c.set_y / 100;
    const buttonsY = H * c.buttons_y / 100;
    const signature = [runningState, poweredState, plug, this._trend, tempText, setText, glow, W, H,
      c.height, c.debug, c.temp_y, c.set_y, c.buttons_y, c.show_labels,
      c.heat_label, c.power_label, c.start_label, heatingColor, coolingColor,
      c.glow_opacity, c.temp_decimals, c.temp_unit, c.theme].join('|');
    if (signature === this._signature) return;
    this._signature = signature;

    const heatId = this._uid + 'Heat';
    const coolId = this._uid + 'Cool';
    const blurId = this._uid + 'Blur';
    const button = (action, label, x, enabled) => `
      <g data-action="${action}" class="sauna-btn${enabled ? '' : ' disabled'}">
        <rect x="${x}" y="${buttonsY}" width="280" height="90" rx="18"></rect>
        <text x="${x + 140}" y="${buttonsY + 57}" text-anchor="middle">${label}</text>
      </g>`;

    const svgStyle = `style="color:${theme.text}${c.height ? `;height:${c.height};width:100%` : ''}"`;
    const svg = `
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" class="sauna-svg ${glow}" ${svgStyle}>
        <defs>
          <radialGradient id="${heatId}" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="${saunaLighten(heatingColor, 0.65)}" stop-opacity="0.95"/>
            <stop offset="45%" stop-color="${heatingColor}" stop-opacity="0.55"/>
            <stop offset="100%" stop-color="${heatingColor}" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="${coolId}" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="${saunaLighten(coolingColor, 0.65)}" stop-opacity="0.9"/>
            <stop offset="45%" stop-color="${coolingColor}" stop-opacity="0.5"/>
            <stop offset="100%" stop-color="${coolingColor}" stop-opacity="0"/>
          </radialGradient>
          <filter id="${blurId}" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="18"/>
          </filter>
        </defs>
        <image href="${c.image || theme.image}" x="0" y="0" width="${W}" height="${H}"></image>
        <g class="glow-group glow-heat">
          <ellipse cx="${W / 2}" cy="${H / 2}" rx="${W * 0.42}" ry="${H * 0.48}" fill="url(#${heatId})" filter="url(#${blurId})"/>
          <ellipse cx="${W / 2}" cy="${H / 2}" rx="${W * 0.30}" ry="${H * 0.38}" fill="url(#${heatId})"/>
        </g>
        <g class="glow-group glow-cool">
          <ellipse cx="${W / 2}" cy="${H / 2}" rx="${W * 0.42}" ry="${H * 0.48}" fill="url(#${coolId})" filter="url(#${blurId})"/>
          <ellipse cx="${W / 2}" cy="${H / 2}" rx="${W * 0.30}" ry="${H * 0.38}" fill="url(#${coolId})"/>
        </g>
        <text class="temp-value" x="${W / 2}" y="${tempY}" text-anchor="middle">${nowText}</text>
        <text class="temp-value small" x="${W / 2}" y="${setY}" text-anchor="middle">${setTextCombined}</text>
        ${button('heat', c.heat_label, 50, !running)}
        ${button('power', c.power_label, 360, true)}
        ${button('start', c.start_label, 670, runningState !== 'on' && poweredState !== 'off')}
      </svg>`;

    let debugHtml = '';
    if (c.debug) {
      const entities = [
        c.temp_entity, c.setpoint_entity, c.running_entity, c.powered_entity,
        c.plug_state_entity, c.heat_button, c.power_button, c.start_button,
      ];
      const rows = entities.map((entity) => {
        const state = this._hass && this._hass.states[entity];
        if (!state) {
          console.warn('sauna-card: entity not found:', entity);
        }
        return `<div class="dbg-row"><code>${entity}</code><span>${state ? state.state : 'NOT FOUND'}</span></div>`;
      }).join('');
      debugHtml = `<div class="sauna-debug"><strong>Entity check</strong>${rows}</div>`;
    }

    this.innerHTML = `
      <div class="sauna-card" style="background:${theme.background};font-family:${theme.font}">
        <style>
          .sauna-card { border-radius: 12px; overflow: hidden; }
          .sauna-svg { display: block; width: 100%; height: auto; }
          .glow-group { opacity: 0; transition: opacity 0.8s; pointer-events: none; }
          .sauna-svg.heating .glow-heat { opacity: 1; animation: saunaHeat 2.5s ease-in-out infinite; }
          .sauna-svg.cooling .glow-cool { opacity: 1; animation: saunaCool 4s ease-in-out infinite; }
          @keyframes saunaHeat { 0%, 100% { opacity: 0.65; } 50% { opacity: 1; } }
          @keyframes saunaCool { 0%, 100% { opacity: 0.35; } 50% { opacity: 0.65; } }
          .sauna-svg text { fill: currentColor; paint-order: stroke; stroke: rgba(0,0,0,0.65); stroke-width: 6px; }
          .sauna-svg .temp-value { font-size: 72px; font-weight: 700; stroke-width: 8px; }
          .sauna-svg .temp-value.small { font-size: 48px; }
          .sauna-svg .sauna-btn rect { fill: ${theme.button_fill}; stroke: ${theme.button_stroke}; stroke-width: 3px; }
          .sauna-svg .sauna-btn text { font-size: 36px; stroke-width: 4px; }
          .sauna-svg .sauna-btn { cursor: pointer; }
          .sauna-svg .sauna-btn.disabled { opacity: 0.35; pointer-events: none; }
          .sauna-debug { padding: 8px 12px; font-size: 12px; }
          .sauna-debug .dbg-row { display: flex; justify-content: space-between; gap: 8px; }
        </style>
        ${svg}
        ${debugHtml}
      </div>`;
  }
}

class SaunaCardEditor extends HTMLElement {
  constructor() {
    super();
    this._config = {};
    this._onChange = this._onChange.bind(this);
  }

  setConfig(config) {
    this._config = config || {};
    this._rendered = false;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  connectedCallback() {
    this.addEventListener('change', this._onChange);
    this.addEventListener('input', this._onChange);
    this._render();
  }

  disconnectedCallback() {
    this.removeEventListener('change', this._onChange);
    this.removeEventListener('input', this._onChange);
  }

  _entitySelect(key, domain, current) {
    const entities = Object.keys(this._hass.states).filter((e) => e.startsWith(domain + '.'));
    if (current && !entities.includes(current)) entities.unshift(current);
    const options = entities.map((e) => `<option value="${e}"${e === current ? ' selected' : ''}>${e}</option>`).join('');
    return `<label>${key}<select data-key="${key}">${options}</select></label>`;
  }

  _render() {
    if (!this._hass || !this._config || this._rendered) return;
    this._rendered = true;
    const c = { ...SAUNA_DEFAULTS, ...this._config };
    const text = (key) => `<label>${key}<input data-key="${key}" type="text" value="${c[key] ?? ''}"></label>`;
    const num = (key, min, max, step) => `<label>${key}<input data-key="${key}" type="number" min="${min}" max="${max}" step="${step}" value="${c[key] ?? ''}"></label>`;
    const range = (key, min, max, step) => `<label>${key}<input data-key="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${c[key]}"></label>`;
    const check = (key) => `<label><input data-key="${key}" type="checkbox"${c[key] ? ' checked' : ''}> ${key}</label>`;
    const select = (key, options) => `<label>${key}<select data-key="${key}">${options.map((o) => `<option value="${o}"${o === c[key] ? ' selected' : ''}>${o}</option>`).join('')}</select></label>`;
    this.innerHTML = `
      <style>
        label { display: block; margin: 8px 0; }
        input, select { width: 100%; box-sizing: border-box; }
      </style>
      ${select('theme', Object.keys(SAUNA_THEMES))}
      ${text('image')}
      ${this._entitySelect('temp_entity', 'sensor', c.temp_entity)}
      ${this._entitySelect('setpoint_entity', 'number', c.setpoint_entity)}
      ${this._entitySelect('running_entity', 'binary_sensor', c.running_entity)}
      ${this._entitySelect('powered_entity', 'binary_sensor', c.powered_entity)}
      ${this._entitySelect('plug_state_entity', 'text_sensor', c.plug_state_entity)}
      ${this._entitySelect('heat_button', 'button', c.heat_button)}
      ${this._entitySelect('power_button', 'button', c.power_button)}
      ${this._entitySelect('start_button', 'button', c.start_button)}
      ${num('aspect_ratio', 0.1, 10, 0.1)}
      ${text('height')}
      ${select('temp_unit', ['auto', 'C', 'F'])}
      ${num('temp_decimals', 0, 2, 1)}
      ${check('show_labels')}
      ${range('temp_y', 0, 100, 1)}
      ${range('set_y', 0, 100, 1)}
      ${range('buttons_y', 0, 100, 1)}
      ${check('show_glow')}
      ${text('heating_color')}
      ${text('cooling_color')}
      ${range('glow_opacity', 0, 1, 0.05)}
      ${text('heat_label')}
      ${text('power_label')}
      ${text('start_label')}
      ${check('debug')}`;
  }

  _onChange(ev) {
    const key = ev.target.dataset.key;
    if (!key) return;
    let value;
    if (ev.target.type === 'checkbox') {
      value = ev.target.checked;
    } else if (ev.target.type === 'number' || ev.target.type === 'range') {
      value = ev.target.value === '' ? null : parseFloat(ev.target.value);
    } else {
      value = ev.target.value;
    }
    this._config = { ...this._config, [key]: value };
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: this._config },
      bubbles: true,
      composed: true,
    }));
  }
}

if (!customElements.get('sauna-card')) {
  customElements.define('sauna-card', SaunaCard);
  customElements.define('sauna-card-editor', SaunaCardEditor);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: 'sauna-card',
    name: 'Sauna Image Card',
    description: 'Sauna image with live temperatures, on-image controls and heating/cooling glow',
  });
}
