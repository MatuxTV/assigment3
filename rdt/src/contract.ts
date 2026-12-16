// MQTT and HTTP contract, see doc/protocol.md.
// Keep the MQTT part in sync with rpt/include/Protocol.h.

export type Light = "on" | "off";
export type Door = "locked" | "unlocked";
export type Alarm = "off" | "armed" | "intrusion";

// ---------- MQTT (RPT <-> RDT) ----------
export const TOPIC = {
  state: "room/state",
  telemetry: "room/telemetry",
  cmd: "room/cmd",
  status: "room/status",
} as const;

export type Status = "online" | "offline"; // room/status, plain text

export interface StateMsg {
  light: Light;
  door: Door;
  occupied: boolean;
}

export interface TelemetryMsg {
  temperature: number; // Celsius
}

export interface CmdMsg {
  light?: Light;
  door?: Door;
}

// ---------- HTTP (RDT <-> RDB) ----------
/** GET /api/room and the SSE "room" event. null = not known yet. */
export interface Room {
  online: boolean;
  light: Light | null;
  door: Door | null;
  occupied: boolean | null;
  temperature: number | null;
  alarm: Alarm;
}

export interface TemperaturePoint {
  t: number; // Unix time, ms
  value: number; // Celsius
}

export interface TemperatureHistory {
  points: TemperaturePoint[];
}

export interface LightRequest { state: Light }
export interface DoorRequest { state: Door }
export interface AlarmRequest { state: "set" | "unset" }

export type ErrorCode = "BAD_REQUEST" | "ALARM_ACTIVE" | "ROOM_OFFLINE";
export interface ErrorResponse { error: ErrorCode; message: string }
