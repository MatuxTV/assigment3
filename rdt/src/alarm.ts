import type { Alarm } from "./contract.ts";

export type AlarmEvent = "set" | "unset" | "presence";

/** ALARM state machine: off -set-> armed -presence-> intrusion; unset -> off. */
export function nextAlarm(state: Alarm, event: AlarmEvent): Alarm {
  if (event === "unset") return "off";
  if (event === "set") return state === "off" ? "armed" : state;
  return state === "armed" ? "intrusion" : state;
}
