# Assignment #03 – Room Digital Twin

Embedded Systems and IoT – ISI LT – a.y. 2025/2026

**Author:** _name, student ID – to be added_

**Demo video:** _link to be added_

## 1. Overview

The system keeps a digital twin of a room: a service that mirrors the state of the room in real time and lets users act on it.

```mermaid
flowchart LR
  RPT["<b>RPT</b><br>ESP32, FreeRTOS<br>sensors and actuators"]
  B(["MQTT broker<br>Mosquitto"])
  RDT["<b>RDT</b><br>Node.js, TypeScript<br>digital twin + ALARM"]
  RDB["<b>RDB</b><br>web dashboard"]
  RPT <-->|MQTT| B
  B <-->|MQTT| RDT
  RDT <-->|HTTP| RDB
```

| Subsystem | Folder | Responsibility |
|---|---|---|
| Room Physical Twin Controller | `rpt` | reads the sensors, drives light and door, automates the light |
| Room Digital Twin Service | `rdt` | holds the twin, the ALARM and the temperature history; exposes the HTTP API |
| Room Digital Twin Dashboard | `rdb` | shows the room and sends the user's commands |

The physical twin is simulated with [Wokwi](https://wokwi.com); the circuit is in `rpt/diagram.json`.

## 2. Main design choices

- **The twin shows only what the room reported.** A command is sent to the room, but the twin changes only when the room confirms it, so the dashboard never shows a light as on before it really is.
- **Commands carry the wanted state** ("light on"), never "toggle": receiving one twice is harmless.
- **The light automation runs on the ESP32**, so it keeps working without network. **The ALARM belongs to the twin**: it augments the room, which only receives a normal "lock" command.
- **Lost connections are visible.** MQTT's Last Will tells the RDT that the room is gone; a heartbeat tells the dashboard that the RDT is gone. Both reconnect by themselves.

Where the assignment leaves freedom, we decided that:

- while the ALARM is set, the door cannot be unlocked; if it is found unlocked, it is locked again;
- an intrusion stays signalled until the ALARM is unset, even if the person leaves;
- unsetting the ALARM leaves the door locked;
- if a user turns the light off while someone is inside, the automation does not turn it on again until the room has been empty for T1.

## 3. RPT – Room Physical Twin Controller

### 3.1 Tasks

The control logic is split into four FreeRTOS tasks. They share no variables: they communicate only through queues, so no locks are needed.

```mermaid
flowchart LR
  I["<b>InputTask</b><br>20 ms<br>button, PIR"]
  E["<b>EnvTask</b><br>1 s<br>temperature, light"]
  C["<b>ControlTask</b><br>on events, at least every 100 ms<br>LightFsm, LED, servo"]
  M["<b>CommTask</b><br>20 ms<br>WiFi, MQTT"]
  I -->|events| C
  E -->|events| C
  M -->|"events (commands)"| C
  C -->|state mailbox| M
  E -->|temperature mailbox| M
```

| Task | Priority | Role |
|---|---|---|
| `ControlTask` | 3 | the only one that decides and drives the actuators |
| `InputTask` | 2 | debounces the light switch, watches the PIR |
| `EnvTask` | 1 | samples temperature and light intensity |
| `CommTask` | 1 | the only one that uses the MQTT client; connecting may block it, but not the room |

`events` is a FIFO queue. The two mailboxes are queues of length 1 that keep only the newest value.

### 3.2 Light FSM

T1 = 10 s, T2 = 2 s (`Config.h`).

```mermaid
stateDiagram-v2
  [*] --> OFF
  OFF --> OFF_OCCUPIED: someone enters
  OFF_OCCUPIED --> OFF: room empty
  OFF_OCCUPIED --> ON: inside for T2 and dark
  ON --> ON_EMPTY: room empty
  ON_EMPTY --> ON: someone enters
  ON_EMPTY --> OFF: empty for T1
  ON --> OFF_MANUAL: user turns off
  OFF_OCCUPIED --> OFF_MANUAL: user turns off
  OFF_MANUAL --> OFF: empty for T1
  OFF_MANUAL --> ON: user turns on
```

The LED is on in `ON` and `ON_EMPTY`. A user command, from the switch or the dashboard, is accepted in every state: *on* leads to `ON` (`ON_EMPTY` if nobody is inside), *off* to `OFF_MANUAL` (`OFF` if nobody is inside). The less important of these transitions are left out of the diagram.

The light intensity matters only while the light is off: once on, the sensor also sees the light itself.

### 3.3 Door

```mermaid
stateDiagram-v2
  direction LR
  [*] --> LOCKED
  LOCKED --> UNLOCKED: unlock command
  UNLOCKED --> LOCKED: lock command
```

### 3.4 Light switch (debounce)

```mermaid
stateDiagram-v2
  direction LR
  [*] --> RELEASED
  RELEASED --> PRESSED: down for 40 ms / send event
  PRESSED --> RELEASED: up for 40 ms
```

### 3.5 Communication

```mermaid
stateDiagram-v2
  direction LR
  [*] --> WIFI_WAIT
  WIFI_WAIT --> MQTT_CONNECT: WiFi connected
  MQTT_CONNECT --> MQTT_CONNECT: failed, retry after 3 s
  MQTT_CONNECT --> ONLINE: connected / publish state and online
  ONLINE --> MQTT_CONNECT: broker lost
  ONLINE --> WIFI_WAIT: WiFi lost
  MQTT_CONNECT --> WIFI_WAIT: WiFi lost
```

## 4. RDT – Room Digital Twin Service

Node.js and TypeScript. The logic (`twin.ts`, `alarm.ts`) does no input/output, so it can be tested alone; `mqtt.ts`, `http.ts` and `history.ts` connect it to the room, the dashboard and the SQLite file with the temperatures.

### ALARM FSM

```mermaid
stateDiagram-v2
  direction LR
  [*] --> off
  off --> armed: set / lock the door
  armed --> intrusion: someone inside
  armed --> off: unset
  intrusion --> off: unset
```

In `armed` and `intrusion`, unlocking is refused, and a door reported as unlocked is locked again. If someone is already inside when the ALARM is set, the intrusion is immediate.

## 5. RDB – Room Digital Twin Dashboard

A web page in TypeScript. It shows temperature, presence, light, door and ALARM in real time, the temperature history over an interval from 5 minutes to 24 hours, and a red banner in case of intrusion.

Each light or door command follows this FSM:

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Idle
  Idle --> Sending: click / send command
  Sending --> Idle: the room confirms
  Sending --> Error: refused, or nothing for 5 s
  Error --> Sending: click / send command
```

The browser talks only to the dashboard's web server, which forwards `/api` to the RDT.

## 6. Communication

The complete contract is in `protocol.md`.

| MQTT topic | Direction | Example |
|---|---|---|
| `room/state` (retained) | RPT → RDT | `{"light":"on","door":"locked","occupied":true}` |
| `room/telemetry` | RPT → RDT | `{"temperature":22.4}` |
| `room/cmd` | RDT → RPT | `{"light":"off"}` |
| `room/status` (retained) | RPT → RDT | `online` / `offline` (Last Will) |

| HTTP request | Purpose |
|---|---|
| `GET /api/room` | state of the twin |
| `GET /api/temperature?from=&to=` | temperature history |
| `GET /api/events` | real-time updates (Server-Sent Events) |
| `POST /api/light`, `/api/door`, `/api/alarm` | actions |

## 7. Circuit

![Wiring of the room](wiring.svg)

| Component | Pin | Note |
|---|---|---|
| LED (room light) | GPIO 25 | 220 Ω series resistor |
| Push button (light switch) | GPIO 26 | internal pull-up |
| PIR | GPIO 27 | digital |
| Servo (door) | GPIO 13 | PWM |
| Temperature sensor | GPIO 34 | analog, ADC1 |
| Photoresistor | GPIO 35 | analog, ADC1 |

The analog sensors are on ADC1 because ADC2 cannot be used while WiFi is on. Wokwi has no LM35/TMP36, so the simulation uses an NTC thermistor; the sensor type is selected in `Config.h`, like pins, times and thresholds.

## 8. Testing

- **RPT logic:** the light and button FSMs do not touch the hardware and are tested on the PC (`rpt/test/test_fsm.cpp`).
- **RDT:** `npm test` covers the twin, the ALARM, message validation, the history and the HTTP API. `npm run sim` replaces the ESP32 with a simulated room.
- **RDB:** checked in a browser, against the RDT and the simulated room, including the ALARM with an intrusion and the loss of the RDT.
- **Integration:** with the ESP32 in Wokwi: light switch, presence detection, light on after T2 in the dark, light and door commands, ALARM locking the door and refusing to unlock it, light off after T1, loss and recovery of the MQTT connection.

## 9. Running the system

Requirements: Node.js 24 or newer, Mosquitto, PlatformIO, VS Code with the Wokwi extension.

```bash
cd rdt && npm install
npm run broker        # terminal 1: MQTT broker
npm start             # terminal 2: RDT

cd rdb && npm install
npm start             # terminal 3: dashboard on http://localhost:5173

cd rpt && pio run     # build the firmware
```

Then open the `rpt` folder in VS Code and run **Wokwi: Start Simulator**. Keep its window visible: the simulation pauses when it is hidden.

**Limits of the prototype:** the broker and the API have no authentication, so they are meant for a trusted network; restarting the RDT unsets the ALARM.
