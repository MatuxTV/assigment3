import { DB_FILE, HTTP_PORT, MQTT_URL } from "./config.ts";
import { TOPIC } from "./contract.ts";
import { History } from "./history.ts";
import { createApi } from "./http.ts";
import { connectRoom } from "./mqtt.ts";
import { Twin } from "./twin.ts";

const history = new History(DB_FILE);

const twin = new Twin((cmd) => {
  console.log("command:", cmd);
  client.publish(TOPIC.cmd, JSON.stringify(cmd), { qos: 1 });
});

const client = connectRoom(MQTT_URL, {
  online: (online) => twin.reportOnline(online),
  state: (msg) => twin.reportState(msg),
  telemetry: ({ temperature }) => {
    twin.reportTemperature(temperature);
    history.add(Date.now(), temperature);
  },
});

let alarm = twin.room.alarm;
twin.onChange((room) => {
  if (room.alarm !== alarm) console.log(`alarm: ${alarm} -> ${room.alarm}`);
  alarm = room.alarm;
});

createApi(twin, history).listen(HTTP_PORT, () => console.log(`HTTP: http://localhost:${HTTP_PORT}/api/room`));
