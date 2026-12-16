import { nextAlarm } from "./alarm.ts";
import type { CmdMsg, Door, ErrorCode, Light, Room, StateMsg } from "./contract.ts";

export class TwinError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

/**
 * The digital twin: mirrors what the room reports and adds the ALARM.
 * No I/O here, so it can be tested alone.
 */
export class Twin {
  #room: Room = {
    online: false,
    light: null,
    door: null,
    occupied: null,
    temperature: null,
    alarm: "off",
  };
  #sendCommand: (cmd: CmdMsg) => void;
  #listeners = new Set<(room: Room) => void>();

  constructor(sendCommand: (cmd: CmdMsg) => void) {
    this.#sendCommand = sendCommand;
  }

  get room(): Room {
    return { ...this.#room };
  }

  /** Calls `listener` on every change. Returns the unsubscribe function. */
  onChange(listener: (room: Room) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  // ---------- from the physical room ----------

  reportOnline(online: boolean): void {
    this.#update({ online });
  }

  reportTemperature(temperature: number): void {
    this.#update({ temperature });
  }

  reportState({ light, door, occupied }: StateMsg): void {
    let alarm = this.#room.alarm;
    if (occupied) alarm = nextAlarm(alarm, "presence");
    this.#update({ light, door, occupied, alarm });
    // The door must stay locked for as long as the ALARM is set.
    if (alarm !== "off" && door === "unlocked") this.#sendCommand({ door: "locked" });
  }

  // ---------- from the users ----------

  setLight(light: Light): void {
    this.#requireOnline();
    this.#sendCommand({ light });
  }

  setDoor(door: Door): void {
    if (door === "unlocked" && this.#room.alarm !== "off") {
      throw new TwinError("ALARM_ACTIVE", "The door cannot be unlocked while the ALARM is set");
    }
    this.#requireOnline();
    this.#sendCommand({ door });
  }

  setAlarm(): void {
    this.#requireOnline();
    let alarm = nextAlarm(this.#room.alarm, "set");
    if (this.#room.occupied) alarm = nextAlarm(alarm, "presence");
    this.#sendCommand({ door: "locked" });
    this.#update({ alarm });
  }

  unsetAlarm(): void {
    this.#update({ alarm: nextAlarm(this.#room.alarm, "unset") });
  }

  #requireOnline(): void {
    if (!this.#room.online) throw new TwinError("ROOM_OFFLINE", "The room is not connected");
  }

  #update(change: Partial<Room>): void {
    const before = JSON.stringify(this.#room);
    this.#room = { ...this.#room, ...change };
    if (JSON.stringify(this.#room) === before) return;
    for (const listener of this.#listeners) listener(this.room);
  }
}
