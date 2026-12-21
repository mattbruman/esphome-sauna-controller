# esphome-sauna-controller

ESPHome firmware and Home Assistant dashboard for a shared infrared sauna controller
(D1 mini / ESP8266). The firmware drives the sauna heater's power and start buttons
through two relays, enforces a safe power/start sequence, remembers the sauna state
across power loss, and uses a Tasmota smart plug's power draw plus temperature trends
to verify that button presses took effect.

## Hardware

- D1 mini (ESP8266, 4 MB flash)
- Relay 1 on GPIO5 (D1): emulates the heater **power** button (momentary pulse)
- Relay 2 on GPIO4 (D2): emulates the heater **start** button (momentary pulse)
- DS18B20 temperature sensor on GPIO0 (D3, 1-wire bus)
- Tasmota smart plug: **read-only** power draw monitoring (the ESP is powered
  through the sauna, so the plug is never switched off)

Relays are assumed active HIGH. If your relay board is active LOW, set
`inverted: true` on the two GPIO switches in `esphome/sauna-controller.yaml`.

## Firmware setup

1. Copy `esphome/secrets.yaml.example` to `esphome/secrets.yaml` and fill in real
   values (WiFi, API encryption key, OTA password, web UI password, fallback AP
   password, MQTT username/password). `secrets.yaml` is gitignored — never commit it.
2. Set the plug and threshold values in the `substitutions` block near the top of
   `esphome/sauna-controller.yaml` (see below).
3. Build and flash:

   ```bash
   esphome compile esphome/sauna-controller.yaml
   esphome upload esphome/sauna-controller.yaml   # first flash via USB serial
   ```

   The config targets ESPHome 2026.12.1 (the temperature sensor uses the current
   `one_wire` + `dallas_temp` components; older ESPHome releases still use `dallas`).
4. Open the device web UI at `http://sauna-controller.local` (user `admin`,
   password from `secrets.yaml`). It provides the Heat Now, Power and Start
   buttons, Set Temp input, and live temperature/state readouts.

## Operation and interlocks

State machine:

| Current state | Action        | Next state |
|---------------|---------------|------------|
| OFF           | Power press   | POWERED    |
| POWERED       | Start press   | RUNNING    |
| POWERED       | Power press   | OFF        |
| RUNNING       | Power press   | OFF        |

Startup is therefore: one power press, then one start press. Shutdown is always a
single power press.

**Heat Now** (`button.heat_now`) performs startup in a single press: from OFF it
presses power, waits 1 s, then presses start; from POWERED it only presses start.
It is rejected while the sauna is already RUNNING or another sequence is active.

Interlocks:

- **Start is rejected when the sauna is OFF** (power must be pressed first) and
  **when it is already RUNNING**.
- A busy flag blocks any new command while a relay pulse, verification, reset or
  sanity sequence is in progress, so relay pulses can never overlap.
- Relay pulses are 500 ms; both relay GPIOs are `internal`, so only the intentional
  Power/Start buttons are exposed in the web UI and Home Assistant.

## Remembering state across power loss

- `esp8266.restore_from_flash: true` plus `storage: flash` on the `sauna_powered`
  and `sauna_running` globals persist the state to flash within 250 ms of any
  change and restore it on boot (the ESP8266 default is RTC memory, which is lost
  on power loss).
- The **Set Temp** number is also restored from flash.

Important: after a power loss the restored state is the **last known** state, not a
verified heater state. The post-press and sanity checks below help detect when
reality and the controller state diverge.

## Set Temp and Temp Reached

- **Set Temp** (`number.set_temp`, 104–212 °F, default 176 °F = 80 °C) is editable
  in the device web UI and in Home Assistant. On boot, a previously restored °C
  value (≤100) is converted to °F automatically.
- **Temp Reached** (`binary_sensor.temp_reached`) turns on when the sauna is
  RUNNING and the measured temperature (converted to °F) is greater than or equal
  to the set point. Use it for your Home Assistant automations.

## Tasmota plug monitoring (read-only)

The Tasmota smart plug is **read-only**: the ESP is powered through the sauna, so
the firmware never sends plug power commands and never power cycles the plug. It
only reads power draw (watts) to verify that button presses took effect.

- **Two read paths, failover:** watts come from Tasmota `Status 8` over MQTT
  (active query every 15 s, replies on `.../STATUS`, plus passive `ENERGY`
  reports) and from HTTP (`http://<plug-ip>/cm?cmnd=Status%208` every 15 s).
  HTTP is primary; MQTT is the failover source.
- **Thresholds (substitutions):** only **0 W** counts as OFF; >0 and <20 W =
  POWERED; ≥200 W = HEATING; 20–200 W = indeterminate.

### Post-press verification and reset

After each button press the controller waits `verify_delay`, re-reads the plug,
and checks the result:

- Power OFF → expect **0 W**; a **falling** draw counts as shutdown in progress.
- Power ON → expect **>0 W and <200 W** (heating is also accepted).
- Start or Heat Now → expect **≥200 W**, or a **rising** draw during warm-up.

If the reading does not match, an **action-aware correction** runs. The plug is
never touched; only the Sauna Power relay is pulsed, and the controller state is
set to the requested end state (a power-OFF is never toggled back on):

- **Power OFF** → expect **0 W**. If draw is still above 0, cycle the power relay
  once, keep the controller **OFF**, and re-check (a falling draw is accepted as
  shutdown in progress).
- **Power ON** → expect 1–<200 W. If still off, cycle the power relay and set
  **POWERED**; if heating is detected, mark **RUNNING**.
- **Start / Heat Now** → expect ≥200 W. If not heating, do a power cycle plus
  heat trigger again and re-check ≥200 W.

### 5-minute temperature-trend sanity check

Every `sanity_interval` (default 5 min) the controller compares the current sauna
temperature with the previous check:

- While **RUNNING** the temperature should be **rising**. If it is **falling**,
  the controller cycles the power relay and triggers the heating cycle again.
- While **OFF/POWERED** the temperature should be **falling**. If it is
  **rising**, the controller cycles the Sauna Power relay.

A small margin (`sanity_temp_margin`, default 0.2 °C) ignores sensor noise. The
first check only establishes a baseline.

### Configuration

All plug/threshold values live in the `substitutions` block near the top of
`esphome/sauna-controller.yaml`:

- `plug_http_ip` — Tasmota plug IP address
- `plug_mqtt_energy_topic` — full MQTT stat topic for energy reports, e.g.
  `tasmota/sauna_plug/ENERGY`
- `plug_mqtt_status_topic` — full MQTT stat topic for Status 8 replies, e.g.
  `tasmota/sauna_plug/STATUS`
- `plug_mqtt_status_command_topic` — full MQTT command topic for Status 8
  queries, e.g. `cmnd/sauna_plug/Status`
- `mqtt_broker` — MQTT broker address
- `plug_off_max_watts`, `plug_powered_max_watts`, `plug_heating_min_watts` — power
  thresholds (defaults 1 / 20 / 200 W)
- `verify_delay` — wait after a button press before verifying (default 15 s)
- `sanity_interval` — temperature-trend sanity check interval (default 5 min)
- `sanity_temp_margin` — temperature trend noise margin (default 0.2 °C)

Add `mqtt_username` and `mqtt_password` to `secrets.yaml`.

## Home Assistant entities

| Entity | Purpose |
|--------|---------|
| `button.heat_now` | One-click heat: power on + start |
| `button.sauna_power` | Press to toggle power (on/off) |
| `button.sauna_start` | Press to start (interlocked) |
| `number.set_temp` | Set point for Temp Reached (°F) |
| `sensor.sauna_temp` | Sauna temperature |
| `binary_sensor.sauna_powered` | Power state |
| `binary_sensor.sauna_running` | Running state |
| `binary_sensor.temp_reached` | Set point reached |
| `text_sensor.sauna_state` | OFF / POWERED / RUNNING |
| `text_sensor.plug_state` | 0 W = OFF, >0–<20 W = POWERED, ≥200 W = HEATING, otherwise UNKNOWN |
| `binary_sensor.plug_in_sync` | Plug draw matches controller expectation |

Entity IDs assume the names above; if your Home Assistant prefixes them with the
device name, adjust the IDs in the dashboard file.

## Graphical dashboard

`home-assistant/sauna-dashboard.yaml` is a Lovelace view with:

- a graphical sauna card (state badge, temperature, animated heating, progress
  toward the set point, power/heat indicators) — requires **HACS -> button-card**;
- an entities card with the Heat Now/Power/Start buttons, Set Temp, Temp Reached
  and plug status, which works without any custom card.

Add the view through Home Assistant's raw configuration editor.

## Graphical sauna image card

`home-assistant/www/` contains a background-removed sauna image (`sauna.png`) and a
responsive custom card (`sauna-card.js`):

- The card renders the sauna image as an SVG that scales to any card width.
- Current temperature and Set Temp are overlaid inside the sauna as single SVG
  text elements, so both scale with the card at any size. The current temperature
  is converted using the entity's own `unit_of_measurement` (already-°F values are
  never converted twice); `temp_unit` is only a fallback when the entity has no unit.
- Heat Now / Power / Start buttons are drawn on the image and press the matching
  ESPHome buttons.
- The sauna interior glows only at 80°F or above: red when above 100°F or the
  temperature is rising, and blue only while actually cooling. It uses a soft
  radial gradient (bright core fading to transparent), a Gaussian blur halo, and a
  gentle flicker (heat) or slow pulse (cool) animation.

Install:

1. Copy `home-assistant/www/sauna.png`, `home-assistant/www/sauna-card.js`, and the
   `home-assistant/www/themes/` folder into your Home Assistant `www/` directory
   (create it if needed).
2. In Home Assistant, add `/local/sauna-card.js` as a **JavaScript Module** resource
   (Settings → Dashboards → your dashboard → Resources).
3. Add a card with `type: custom:sauna-card` (see `sauna-card-example.yaml`).

### Themes

Pick a theme in the visual editor or set `theme:` in YAML. Available themes:
`default`, `cyberpunk`, `lcars`, `pipboy`, `pipboy_amber`, `matrix`, `tron`,
`nostromo`, `synthwave`, `hal`, `bttf` (Back to the Future). Each theme uses a
matching recolored sauna image from `home-assistant/www/themes/` plus matching
card background, text, button colors, glow colors, and font.

Card options (all editable in the visual editor via the card's gear icon):

- **Entities:** entity pickers for temperature, set point, running/powered binary
  sensors, plug state, and the Heat Now / Power / Start buttons.
- **Resize:** `aspect_ratio` (width/height, e.g. `1.5` for landscape) overrides the
  image aspect, or `height` (e.g. `400px`) sets a fixed CSS height with letterboxing.
- **Display:** `temp_unit` (`auto` detects the unit from the entity and only
  converts when needed; `C` forces °C→°F conversion, `F` means the sensor is
  already °F), `temp_decimals`, `show_labels` (renders `Now …` / `Set …` as one
  scalable SVG text element each), overlay positions `temp_y` / `set_y` /
  `buttons_y` (% of image height), and button labels.
- **Glow:** `show_glow`, `heating_color`, `cooling_color`, `glow_opacity`.
- **Check entities:** `debug: true` lists every configured entity and its state below
  the card; missing entities show `NOT FOUND`. Button clicks and `button.press`
  errors are also logged to the browser console.

## Verification

- `esphome config esphome/sauna-controller.yaml` — valid.
- `esphome compile esphome/sauna-controller.yaml` — successful with ESPHome
  2026.12.1 (RAM 43.7%, Flash 51.2%).
