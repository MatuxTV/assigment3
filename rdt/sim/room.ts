// Simulated room: speaks MQTT like the ESP32, so the rest can be developed
// without hardware. The T1/T2 light automation is NOT simulated.
import { createInterface } from "node:readline";
import mqtt from "mqtt";
import { MQTT_URL } from "../src/config.ts";
import { TOPIC, type CmdMsg, type StateMsg } from "../src/contract.ts";

const state: StateMsg = { light: "off", door: "locked", occupied: false };
let temperature = 22;

const client = mqtt.connect(MQTT_URL, {
  will: { topic: TOPIC.status, payload: Buffer.from("offline"), retain: true, qos: 1 },
});

function publishState(): void {
  if (!client.connected) return;
  client.publish(TOPIC.state, JSON.stringify(state), { retain: true });
  console.log("state:", JSON.stringify(state));
}

function publishTelemetry(): void {
  if (client.connected) client.publish(TOPIC.telemetry, JSON.stringify({ temperature }));
}

client.on("connect", () => {
  client.subscribe(TOPIC.cmd, { qos: 1 });
  client.publish(TOPIC.status, "online", { retain: true, qos: 1 });
  publishState();
  publishTelemetry();
});

client.on("message", (_topic, payload) => {
  let cmd: CmdMsg;
  try {
    cmd = JSON.parse(payload.toString());
  } catch {
    return;
  }
  if (cmd?.light === "on" || cmd?.light === "off") state.light = cmd.light;
  if (cmd?.door === "locked" || cmd?.door === "unlocked") state.door = cmd.door;
  publishState();
});

client.on("error", (e) => console.error("MQTT:", e.message || e));

setInterval(publishState, 10_000);
setInterval(() => {
  temperature = Math.round((temperature + (Math.random() - 0.5) * 0.4) * 10) / 10;
  publishTelemetry();
}, 5_000);

console.log(`Simulated room on ${MQTT_URL}. Type and press Enter:
  l       press the light switch
  p       someone enters / leaves
  d       lock / unlock the door by hand
  t 25.5  set the temperature
  q       quit (the room goes offline)`);

createInterface({ input: process.stdin }).on("line", (line) => {
  const [key, arg] = line.trim().split(/\s+/);
  switch (key) {
    case "l": state.light = state.light === "on" ? "off" : "on"; return publishState();
    case "p": state.occupied = !state.occupied; return publishState();
    case "d": state.door = state.door === "locked" ? "unlocked" : "locked"; return publishState();
    case "t": {
      const value = Number(arg);
      if (arg === undefined || !Number.isFinite(value)) return console.log("usage: t 25.5");
      temperature = value;
      return publishTelemetry();
    }
    case "q":
      // A clean disconnect does not trigger the Last Will, so say it ourselves.
      client.publish(TOPIC.status, "offline", { retain: true, qos: 1 }, () => process.exit(0));
      return;
  }
});
