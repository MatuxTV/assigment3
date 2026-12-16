import mqtt, { type MqttClient } from "mqtt";
import { TOPIC, type StateMsg, type TelemetryMsg } from "./contract.ts";

/** Parses room/state; null if invalid. */
export function parseState(text: string): StateMsg | null {
  const m = parseObject(text);
  if (!m) return null;
  const { light, door, occupied } = m;
  if (light !== "on" && light !== "off") return null;
  if (door !== "locked" && door !== "unlocked") return null;
  if (typeof occupied !== "boolean") return null;
  return { light, door, occupied };
}

/** Parses room/telemetry; null if invalid. */
export function parseTelemetry(text: string): TelemetryMsg | null {
  const m = parseObject(text);
  return typeof m?.temperature === "number" ? { temperature: m.temperature } : null;
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export interface RoomHandlers {
  online(online: boolean): void;
  state(msg: StateMsg): void;
  telemetry(msg: TelemetryMsg): void;
}

/** Connects to the broker (reconnecting forever) and dispatches the room's messages. */
export function connectRoom(url: string, handlers: RoomHandlers): MqttClient {
  const client = mqtt.connect(url);
  let lastError = "";

  client.on("connect", () => {
    lastError = "";
    console.log(`MQTT: connected to ${url}`);
    client.subscribe([TOPIC.state, TOPIC.telemetry, TOPIC.status], { qos: 1 });
  });
  // Without the broker we cannot know whether the room is there.
  client.on("close", () => handlers.online(false));
  client.on("error", (e) => {
    const text = (e as NodeJS.ErrnoException).code ?? e.message;
    if (text !== lastError) console.error(`MQTT: ${text}, retrying`);
    lastError = text;
  });

  client.on("message", (topic, payload) => {
    const text = payload.toString();
    if (topic === TOPIC.status) {
      handlers.online(text === "online");
      return;
    }
    if (topic === TOPIC.state) {
      const msg = parseState(text);
      if (msg) return handlers.state(msg);
    } else {
      const msg = parseTelemetry(text);
      if (msg) return handlers.telemetry(msg);
    }
    console.warn(`MQTT: ignored invalid message on ${topic}: ${text}`);
  });
  return client;
}
