# Communication contract

RPT (ESP32) <-- MQTT --> RDT (back-end) <-- HTTP --> RDB (dashboard)

Default ports: MQTT broker 1883, RDT 3000, RDB 5173.

## MQTT: RPT <-> RDT

| Topic | Direction | Retained | When | Payload |
|---|---|---|---|---|
| `room/state` | RPT -> RDT | yes | on change, and every 10 s | `{"light":"on","door":"locked","occupied":true}` |
| `room/telemetry` | RPT -> RDT | no | every 5 s | `{"temperature":22.4}` |
| `room/cmd` | RDT -> RPT | no | on demand | `{"light":"off"}` and/or `{"door":"locked"}` |
| `room/status` | RPT -> RDT | yes | on connect / Last Will | `online` or `offline` (plain text) |

- `light`: `on`, `off`. `door`: `locked`, `unlocked`. `occupied`: boolean. `temperature`: Celsius.
- Commands name the wanted state, never "toggle", so receiving one twice is harmless.
- The RPT answers a command by publishing `room/state`. The twin changes only then, never when the command is sent.
- Invalid payloads are ignored.
- The RPT knows nothing about the ALARM: it only receives a `door` command.

## HTTP: RDT <-> RDB

| Request | Body | Success |
|---|---|---|
| `GET /api/room` | - | 200, room (below) |
| `GET /api/temperature?from=<ms>&to=<ms>` | - | 200, `{"points":[{"t":1796860800000,"value":22.4}]}` |
| `POST /api/light` | `{"state":"on"}` / `"off"` | 202 |
| `POST /api/door` | `{"state":"locked"}` / `"unlocked"` | 202 |
| `POST /api/alarm` | `{"state":"set"}` / `"unset"` | 200, room |
| `GET /api/events` | - | SSE stream |

Room:

```json
{
  "online": true,
  "light": "on",
  "door": "locked",
  "occupied": false,
  "temperature": 22.4,
  "alarm": "off"
}
```

- `alarm`: `off`, `armed`, `intrusion`. Fields coming from the room are `null` until first received.
- `from` and `to` are Unix times in ms. `to` is optional (default: now). Points are sorted by time. Long intervals are averaged down to about 500 points.
- A POST must have `Content-Type: application/json`.
- 202 means the command was sent; the outcome arrives as an event.
- `/api/events` sends an event named `room`, with the whole room as data, on connection, on every change and every 5 s. A client that hears nothing for longer should reconnect.

Errors have the body `{"error":"CODE","message":"..."}`:

| Status | Code | When |
|---|---|---|
| 400 | `BAD_REQUEST` | invalid body or parameters |
| 409 | `ALARM_ACTIVE` | unlocking the door while the ALARM is set |
| 503 | `ROOM_OFFLINE` | light/door command or setting the ALARM while the RPT is offline |

## ALARM rules

- Setting it locks the door: `off -> armed`.
- Someone inside (even if already there): `armed -> intrusion`. It stays there until the ALARM is unset.
- If the room reports an unlocked door while the ALARM is set, the RDT sends the lock command again.
- Unsetting it (always possible): `-> off`. The door stays locked.
