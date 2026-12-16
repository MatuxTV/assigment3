import type { Room, TemperaturePoint } from "../../rdt/src/contract.ts";
import { followRoom, getTemperature, post } from "./api.ts";
import { clock, TemperatureChart } from "./chart.ts";

const COMMAND_TIMEOUT_MS = 5000;
const HISTORY_REFRESH_MS = 5000;
const MIN = 60_000;
const HOUR = 60 * MIN;
const RANGES = [
  { label: "5 min", ms: 5 * MIN, tickMs: MIN },
  { label: "30 min", ms: 30 * MIN, tickMs: 5 * MIN },
  { label: "1 hour", ms: HOUR, tickMs: 10 * MIN },
  { label: "6 hours", ms: 6 * HOUR, tickMs: HOUR },
  { label: "24 hours", ms: 24 * HOUR, tickMs: 3 * HOUR },
];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- room ----------

type Device = "light" | "door";

let room: Room | null = null;
let serverUp = false;
let message = "";
/** Commands sent and not yet confirmed by the room. */
const pending = new Map<Device, { target: string; timer: number }>();
let alarmBusy = false;

followRoom(
  (newRoom) => {
    room = newRoom;
    serverUp = true;
    for (const [device, { target }] of pending) if (newRoom[device] === target) settle(device);
    render();
  },
  () => {
    serverUp = false;
    render();
  },
);

function settle(device: Device): void {
  clearTimeout(pending.get(device)?.timer);
  pending.delete(device);
}

async function command(device: Device, target: string): Promise<void> {
  message = "";
  const fail = (text: string) => {
    settle(device);
    message = text;
    render();
  };
  const timer = window.setTimeout(fail, COMMAND_TIMEOUT_MS, "The room did not respond.");
  pending.set(device, { target, timer });
  render();
  try {
    await post(device, target);
  } catch (e) {
    fail((e as Error).message);
  }
}

$("light-button").onclick = () => command("light", room?.light === "on" ? "off" : "on");
$("door-button").onclick = () => command("door", room?.door === "locked" ? "unlocked" : "locked");
$("alarm-button").onclick = async () => {
  message = "";
  alarmBusy = true;
  render();
  try {
    await post("alarm", room?.alarm === "off" ? "set" : "unset");
  } catch (e) {
    message = (e as Error).message;
  }
  alarmBusy = false;
  render();
};

function render(): void {
  const online = serverUp && room?.online === true;
  const alarm = room?.alarm ?? "off";

  setText("connection", !serverUp ? "No connection to the server" : online ? "Connected" : "Room offline");
  $("connection").classList.toggle("ok", online);
  $("cards").classList.toggle("stale", !online);
  setText("message", message);
  setText("intrusion", alarm === "intrusion" ? "⚠ Intrusion: someone was detected in the room" : "");
  document.title = alarm === "intrusion" ? "⚠ INTRUSION - Room" : "Room";

  const temperature = room?.temperature ?? null;
  setText("temperature", temperature === null ? "–" : `${temperature.toFixed(1)} °C`);
  setText("occupied", show(room?.occupied, { true: "Occupied", false: "Empty" }));
  setText("light", show(room?.light, { on: "On", off: "Off" }));
  setText("door", show(room?.door, { locked: "Locked", unlocked: "Unlocked" }));
  setText("alarm", show(room?.alarm, { off: "Off", armed: "Armed", intrusion: "Intrusion" }));
  $("alarm").classList.toggle("alert", alarm === "intrusion");

  setButton("light-button", pending.has("light"), room?.light === "on" ? "Turn off" : "Turn on", online);
  const lockedByAlarm = alarm !== "off" && room?.door === "locked";
  setButton(
    "door-button",
    pending.has("door"),
    lockedByAlarm ? "Locked by alarm" : room?.door === "locked" ? "Unlock" : "Lock",
    online && !lockedByAlarm,
  );
  // The alarm can be unset even if the room is offline.
  setButton("alarm-button", alarmBusy, alarm === "off" ? "Set alarm" : "Unset alarm", alarm === "off" ? online : serverUp);
}

function show(value: string | boolean | null | undefined, labels: Record<string, string>): string {
  return labels[String(value)] ?? "–";
}

/** Leaves unchanged text alone, so that screen readers do not repeat it. */
function setText(id: string, text: string): void {
  if ($(id).textContent !== text) $(id).textContent = text;
}

function setButton(id: string, busy: boolean, label: string, enabled: boolean): void {
  setText(id, busy ? "Sending…" : label);
  $<HTMLButtonElement>(id).disabled = busy || !enabled;
}

// ---------- temperature history ----------

const chart = new TemperatureChart($("chart"));
const table = $<HTMLDetailsElement>("table");
let range = RANGES[0]!;
let points: TemperaturePoint[] = [];
let request = 0;

for (const r of RANGES) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = r.label;
  button.setAttribute("aria-pressed", String(r === range));
  button.onclick = () => {
    range = r;
    for (const b of $("ranges").children) b.setAttribute("aria-pressed", String(b === button));
    $("chart").classList.add("loading");
    void refreshHistory();
  };
  $("ranges").append(button);
}

async function refreshHistory(): Promise<void> {
  const mine = ++request;
  const { ms, tickMs } = range;
  const to = Date.now();
  const from = to - ms;
  try {
    const newPoints = await getTemperature(from, to);
    if (mine !== request) return; // a newer request has started meanwhile
    points = newPoints;
    // The RDT averages to about 500 points, so long intervals have wider steps.
    chart.show(points, { from, to, tickMs, maxGapMs: Math.max(30_000, (ms / 500) * 3) });
    renderTable();
  } catch {
    // Keep the old chart: the header already says that the server is missing.
  }
  if (mine === request) $("chart").classList.remove("loading");
}

function renderTable(): void {
  if (!table.open) return;
  const rows = points.toReversed().map((p) => {
    const row = document.createElement("tr");
    row.insertCell().textContent = clock(p.t, true);
    row.insertCell().textContent = `${p.value.toFixed(1)} °C`;
    return row;
  });
  table.querySelector("tbody")!.replaceChildren(...rows);
}

table.ontoggle = renderTable;
setInterval(() => document.hidden || void refreshHistory(), HISTORY_REFRESH_MS);
void refreshHistory();
render();
