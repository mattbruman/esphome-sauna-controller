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
  show_glow: true,
  heating_color: '#ff2a2a',
  cooling_color: '#2a6cff',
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
    const glow = c.show_glow ? (heating ? 'heating' : cooling ? 'cooling' : '') : '';

    const rawTemp = parseFloat(this._state(c.temp_entity));
    let tempText = '--';
    if (!Number.isNaN(rawTemp)) {
      const f = c.temp_unit === 'F' ? rawTemp : rawTemp * 9 / 5 + 32;
      tempText = f.toFixed(c.temp_decimals) + '°F';
    }
    const setpoint = parseFloat(this._state(c.setpoint_entity));
    const setText = Number.isNaN(setpoint) ? '--' : setpoint.toFixed(0) + '°F';

    const W = 1000;
    const ratio = c.aspect_ratio || 1 / this._aspect;
    const H = Math.round(W / ratio);
    const tempY = H * c.temp_y / 100;
    const setY = H * c.set_y / 100;
    const buttonsY = H * c.buttons_y / 100;
    const signature = [runningState, poweredState, plug, this._trend, tempText, setText, glow, W, H,
      c.height, c.debug, c.temp_y, c.set_y, c.buttons_y, c.show_labels,
      c.heat_label, c.power_label, c.start_label, c.heating_color, c.cooling_color,
      c.glow_opacity, c.temp_decimals, c.temp_unit].join('|');
    if (signature === this._signature) return;
    this._signature = signature;

    const button = (action, label, x, enabled) => `
      <g data-action="${action}" class="sauna-btn${enabled ? '' : ' disabled'}">
        <rect x="${x}" y="${buttonsY}" width="280" height="90" rx="18"></rect>
        <text x="${x + 140}" y="${buttonsY + 57}" text-anchor="middle">${label}</text>
      </g>`;

    const labels = c.show_labels ? `
        <text class="temp-label" x="${W / 2}" y="${tempY - 80}" text-anchor="middle">Now</text>
        <text class="temp-label" x="${W / 2}" y="${setY - 80}" text-anchor="middle">Set</text>` : '';
    const svgStyle = c.height ? `style="height:${c.height};width:100%"` : '';
    const svg = `
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" class="sauna-svg ${glow}" ${svgStyle}>
        <image href="${c.image}" x="0" y="0" width="${W}" height="${H}"></image>
        <ellipse class="glow" cx="${W / 2}" cy="${tempY}" rx="${W * 0.38}" ry="${H * 0.25}"></ellipse>
        ${labels}
        <text class="temp-value" x="${W / 2}" y="${tempY}" text-anchor="middle">${tempText}</text>
        <text class="temp-value small" x="${W / 2}" y="${setY}" text-anchor="middle">${setText}</text>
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
      <div class="sauna-card">
        <style>
          .sauna-card { border-radius: 12px; overflow: hidden; }
          .sauna-svg { display: block; width: 100%; height: auto; }
          .sauna-svg .glow { opacity: 0; transition: opacity 0.6s; }
          .sauna-svg.heating .glow { fill: ${c.heating_color}; animation: saunaPulse 2s infinite; }
          .sauna-svg.cooling .glow { fill: ${c.cooling_color}; opacity: ${c.glow_opacity}; }
          @keyframes saunaPulse { 0%, 100% { opacity: ${c.glow_opacity * 0.5}; } 50% { opacity: ${c.glow_opacity}; } }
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

class SaunaCardEditor extends HTMLElement {
  constructor() {
    super();
    this._schema = [
      { name: 'image', selector: { text: {} } },
      { name: 'temp_entity', selector: { entity: { domain: 'sensor' } } },
      { name: 'setpoint_entity', selector: { entity: { domain: 'number' } } },
      { name: 'running_entity', selector: { entity: { domain: 'binary_sensor' } } },
      { name: 'powered_entity', selector: { entity: { domain: 'binary_sensor' } } },
      { name: 'plug_state_entity', selector: { entity: { domain: 'text_sensor' } } },
      { name: 'heat_button', selector: { entity: { domain: 'button' } } },
      { name: 'power_button', selector: { entity: { domain: 'button' } } },
      { name: 'start_button', selector: { entity: { domain: 'button' } } },
      { name: 'aspect_ratio', selector: { number: { min: 0.1, max: 10, step: 0.1, mode: 'box' } } },
      { name: 'height', selector: { text: {} } },
      { name: 'temp_unit', selector: { select: { options: ['auto', 'C', 'F'] } } },
      { name: 'temp_decimals', selector: { number: { min: 0, max: 2, step: 1, mode: 'box' } } },
      { name: 'show_labels', selector: { boolean: {} } },
      { name: 'temp_y', selector: { number: { min: 0, max: 100, step: 1, mode: 'slider' } } },
      { name: 'set_y', selector: { number: { min: 0, max: 100, step: 1, mode: 'slider' } } },
      { name: 'buttons_y', selector: { number: { min: 0, max: 100, step: 1, mode: 'slider' } } },
      { name: 'show_glow', selector: { boolean: {} } },
      { name: 'heating_color', selector: { text: {} } },
      { name: 'cooling_color', selector: { text: {} } },
      { name: 'glow_opacity', selector: { number: { min: 0, max: 1, step: 0.05, mode: 'slider' } } },
      { name: 'heat_label', selector: { text: {} } },
      { name: 'power_label', selector: { text: {} } },
      { name: 'start_label', selector: { text: {} } },
      { name: 'debug', selector: { boolean: {} } },
    ];
  }

  setConfig(config) {
    this._config = config || {};
    this._render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._render();
  }

  _render() {
    if (!this._hass || !this._config || this._rendered) return;
    this._rendered = true;
    this.innerHTML = `
      <ha-form
        .hass=${this._hass}
        .data=${this._config}
        .schema=${this._schema}
        @value-changed=${this._valueChanged}
      ></ha-form>`;
  }

  _valueChanged(ev) {
    ev.stopPropagation();
    const config = ev.detail.value;
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config },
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
