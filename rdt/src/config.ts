import { join } from "node:path";

export const HTTP_PORT = Number(process.env.HTTP_PORT ?? 3000);
export const MQTT_URL = process.env.MQTT_URL ?? "mqtt://127.0.0.1:1883";
export const DB_FILE = process.env.DB_FILE ?? join(import.meta.dirname, "..", "room.db");
