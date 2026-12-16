import type { ErrorResponse, Room, TemperatureHistory, TemperaturePoint } from "../../rdt/src/contract.ts";

const RETRY_MS = 3000;
// The RDT sends the room at least every 5 s. A longer silence means that the
// connection is dead, even if the browser or the proxy has not noticed.
const SILENCE_MS = 11_000;

/** Sends a command to the RDT. Throws an Error with a readable message. */
export async function post(action: "light" | "door" | "alarm", state: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`/api/${action}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state }),
    });
  } catch {
    throw new Error("The server cannot be reached.");
  }
  if (res.ok) return;
  const body = (await res.json().catch(() => null)) as ErrorResponse | null;
  throw new Error(body?.message ?? "The server cannot be reached.");
}

export async function getTemperature(from: number, to: number): Promise<TemperaturePoint[]> {
  const res = await fetch(`/api/temperature?from=${from}&to=${to}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return ((await res.json()) as TemperatureHistory).points;
}

/** Follows the room in real time, reconnecting forever. */
export function followRoom(onRoom: (room: Room) => void, onLost: () => void): void {
  let events: EventSource;
  let timer: number;

  function open(): void {
    events = new EventSource("/api/events");
    reopenAfter(SILENCE_MS);
    events.addEventListener("room", (e) => {
      reopenAfter(SILENCE_MS);
      onRoom(JSON.parse(e.data));
    });
    events.onerror = () => {
      onLost();
      reopenAfter(RETRY_MS);
    };
  }

  function reopenAfter(ms: number): void {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      events.close();
      onLost();
      open();
    }, ms);
  }

  open();
}
