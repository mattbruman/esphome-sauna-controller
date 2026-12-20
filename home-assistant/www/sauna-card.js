const SAUNA_DEFAULTS = {
  image: '/local/sauna.png',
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
};

class SaunaCard extends HTMLElement {
  constructor() {
    super();
    this._config = { ...SAUNA_DEFAULTS };
    this._lastTemp = null;
    this._trend = 'stable';
    this._aspect = 1391 / 800;
    this._signature = '';
    this._onClick = this._onClick.bind(this);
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
    img.src = this._config.image;
  }

  _state(entity) {
    const state = this._hass && this._hass.states[entity];
    return state ? state.state : 'unknown';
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
    const runningState = this._state(c.running_entity);
    const poweredState = this._state(c.powered_entity);
    const running = runningState === 'on';
    const plug = this._state(c.plug_state_entity);
    const heating = plug === 'HEATING' || (running && this._trend !== 'falling');
    const cooling = !heating && (this._trend === 'falling' || plug === 'OFF' || plug === 'POWERED');
    const glow = heating ? 'heating' : cooling ? 'cooling' : '';

    const tempC = parseFloat(this._state(c.temp_entity));
    const tempText = Number.isNaN(tempC) ? '--' : (tempC * 9 / 5 + 32).toFixed(1) + '°F';
    const setpoint = parseFloat(this._state(c.setpoint_entity));
    const setText = Number.isNaN(setpoint) ? '--' : setpoint.toFixed(0) + '°F';

    const W = 1000;
    const ratio = c.aspect_ratio || 1 / this._aspect;
    const H = Math.round(W / ratio);
    const signature = [runningState, poweredState, plug, this._trend, tempText, setText, glow, W, H, c.height, c.debug].join('|');
    if (signature === this._signature) return;
    this._signature = signature;

    const button = (action, label, x, enabled) => `
      <g data-action="${action}" class="sauna-btn${enabled ? '' : ' disabled'}">
        <rect x="${x}" y="${H * 0.86}" width="280" height="90" rx="18"></rect>
        <text x="${x + 140}" y="${H * 0.86 + 57}" text-anchor="middle">${label}</text>
      </g>`;

    const svgStyle = c.height ? `style="height:${c.height};width:100%"` : '';
    const svg = `
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" class="sauna-svg ${glow}" ${svgStyle}>
        <image href="${c.image}" x="0" y="0" width="${W}" height="${H}"></image>
        <ellipse class="glow" cx="${W / 2}" cy="${H * 0.42}" rx="${W * 0.38}" ry="${H * 0.25}"></ellipse>
        <text class="temp-label" x="${W / 2}" y="${H * 0.36}" text-anchor="middle">Now</text>
        <text class="temp-value" x="${W / 2}" y="${H * 0.44}" text-anchor="middle">${tempText}</text>
        <text class="temp-label" x="${W / 2}" y="${H * 0.50}" text-anchor="middle">Set</text>
        <text class="temp-value small" x="${W / 2}" y="${H * 0.56}" text-anchor="middle">${setText}</text>
        ${button('heat', 'Heat Now', 50, !running)}
        ${button('power', 'Power', 360, true)}
        ${button('start', 'Start', 670, runningState !== 'on' && poweredState !== 'off')}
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
      <div class="sauna-card">
        <style>
          .sauna-card { border-radius: 12px; overflow: hidden; }
          .sauna-svg { display: block; width: 100%; height: auto; }
          .sauna-svg .glow { opacity: 0; transition: opacity 0.6s; }
          .sauna-svg.heating .glow { fill: #ff2a2a; animation: saunaPulse 2s infinite; }
          .sauna-svg.cooling .glow { fill: #2a6cff; opacity: 0.35; }
          @keyframes saunaPulse { 0%, 100% { opacity: 0.25; } 50% { opacity: 0.55; } }
          .sauna-svg text { font-family: sans-serif; fill: #fff; paint-order: stroke; stroke: rgba(0,0,0,0.65); stroke-width: 6px; }
          .sauna-svg .temp-label { font-size: 34px; }
          .sauna-svg .temp-value { font-size: 84px; font-weight: 700; stroke-width: 8px; }
          .sauna-svg .temp-value.small { font-size: 54px; }
          .sauna-svg .sauna-btn rect { fill: rgba(0,0,0,0.55); stroke: #fff; stroke-width: 3px; }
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

if (!customElements.get('sauna-card')) {
  customElements.define('sauna-card', SaunaCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: 'sauna-card',
    name: 'Sauna Image Card',
    description: 'Sauna image with live temperatures, on-image controls and heating/cooling glow',
  });
}
