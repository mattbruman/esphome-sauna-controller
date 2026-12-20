# esphome-sauna-controller

ESPHome firmware and Home Assistant dashboard for a shared infrared sauna controller
(ESP8266 / ESP-01). The firmware drives the sauna heater's power and start buttons
through two relays, enforces a safe power/start sequence, remembers the sauna state
across power loss, and exposes a web UI plus Home Assistant entities.

## Hardware

- ESP-01 (ESP8266, 1 MB flash)
- Relay 1 on GPIO5: emulates the heater **power** button (momentary pulse)
- Relay 2 on GPIO4: emulates the heater **start** button (momentary pulse)
- DS18B20 temperature sensor on GPIO0 (1-wire bus)

Relays are assumed active HIGH, as in the original configuration. If your relay
board is active LOW, set `inverted: true` on the two GPIO switches in
`esphome/sauna-controller.yaml`.

## Firmware setup

1. Copy `esphome/secrets.yaml.example` to `esphome/secrets.yaml` and fill in real
   values (WiFi, API encryption key, OTA password, web UI password, fallback AP
   password). `secrets.yaml` is gitignored — never commit it.
2. Build and flash:

   ```bash
   esphome compile esphome/sauna-controller.yaml
   ```

   The config targets ESPHome 2026.12.1 (the temperature sensor uses the current
   `one_wire` + `dallas_temp` components; older ESPHome releases still use `dallas`).
3. Open the device web UI at `http://sauna-controller.local` (user `admin`,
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
- A busy flag blocks any new command while a relay pulse sequence is in progress,
  so power/start pulses can never overlap.
- Relay pulses are 500 ms; both relay GPIOs are `internal`, so only the intentional
  Power/Start buttons are exposed in the web UI and Home Assistant.

## Remembering state across power loss

- `esp8266.restore_from_flash: true` plus `storage: flash` on the `sauna_powered`
  and `sauna_running` globals persist the state to flash within 250 ms of any
  change and restore it on boot (the ESP8266 default is RTC memory, which is lost
  on power loss).
- The **Set Temp** number is also restored from flash.

Important: after a power loss the restored state is the **last known** state, not a
verified heater state. If the heater itself lost power, press **Power** once to
return the controller to OFF, then restart the sauna normally.

## Set Temp and Temp Reached

- **Set Temp** (`number.set_temp`, 40–100 °C, default 80) is editable in the device
  web UI and in Home Assistant. It is only a threshold value.
- **Temp Reached** (`binary_sensor.temp_reached`) turns on when the sauna is
  RUNNING and the measured temperature is greater than or equal to the set point.
  Use it for your Home Assistant automations (notifications, heater control, ...).

## Tasmota plug verification and resync

The controller can verify the sauna's power state against a Tasmota smart plug
that switches mains power to the heater, and resync automatically on mismatch.

- **Two paths, failover:** state is read over MQTT (active `POWER` query every
  15 s, reply on `<prefix>/<topic>/POWER`) and HTTP
  (`http://<plug-ip>/cm?cmnd=Power` every 15 s). Plug commands are sent
  over **both** paths (`cmnd/<topic>/POWER` via MQTT and
  `/cm?cmnd=Power ON|OFF` via HTTP), so either path acts as failover.
- **Confirmed state only:** a plug state is trusted when it is fresh (< 2 min)
  from at least one source. If MQTT and HTTP disagree, or neither is reachable,
  the state is UNKNOWN and **no action is taken**.
- **Mismatch handling:** when the confirmed plug state differs from the
  controller state for 3 consecutive checks (~30 s), the controller:
  1. cycles the Sauna Power relay once and aligns its state with the plug,
  2. re-checks after 5 s,
  3. if still mismatched, power cycles the Tasmota plug, ending in the
     controller's state (ON if it believes the sauna should be powered, OFF
     otherwise),
  4. re-checks and logs the result.
- **Safety guards:** only one resync runs at a time; user buttons are blocked
  during a sequence; a 10 min cooldown follows each attempt; resync aborts if
  the plug state becomes unknown. As requested, a confirmed mismatch **can cut
  mains power to the plug even while the sauna is RUNNING**.
- **Configuration:** set `plug_http_ip`, `plug_mqtt_state_topic`,
  `plug_mqtt_command_topic` and `mqtt_broker` in the `substitutions` block near
  the top of `esphome/sauna-controller.yaml`. The MQTT values are the **full**
  topics: for a plug with topic `sauna_plug` and the default Tasmota prefix,
  use `tasmota/sauna_plug/POWER` for state and `cmnd/sauna_plug/POWER` for
  commands. Add `mqtt_username` and `mqtt_password` to `secrets.yaml`.

## Home Assistant entities

| Entity | Purpose |
|--------|---------|
| `button.heat_now` | One-click heat: power on + start |
| `button.sauna_power` | Press to toggle power (on/off) |
| `button.sauna_start` | Press to start (interlocked) |
| `number.set_temp` | Set point for Temp Reached |
| `sensor.sauna_temp` | Sauna temperature |
| `binary_sensor.sauna_powered` | Power state |
| `binary_sensor.sauna_running` | Running state |
| `binary_sensor.temp_reached` | Set point reached |
| `text_sensor.sauna_state` | OFF / POWERED / RUNNING |
| `text_sensor.plug_state` | Confirmed Tasmota plug state (ON / OFF / UNKNOWN) |
| `binary_sensor.plug_in_sync` | Confirmed plug state matches controller state |

Entity IDs assume the names above; if your Home Assistant prefixes them with the
device name, adjust the IDs in the dashboard file.

## Graphical dashboard

`home-assistant/sauna-dashboard.yaml` is a Lovelace view with:

- a graphical sauna card (state badge, temperature, animated heating, progress
  toward the set point, power/heat indicators) — requires **HACS -> button-card**;
- an entities card with the Power/Start buttons, Set Temp and Temp Reached, which
  works without any custom card.

Add the view through Home Assistant's raw configuration editor.

## Verification

- `esphome config esphome/sauna-controller.yaml` — valid.
- `esphome compile esphome/sauna-controller.yaml` — successful with ESPHome
  2026.12.1 (RAM 43.3%, Flash 61.9%).
