import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { ErrorCode, ErrorResponse } from "./contract.ts";
import type { History } from "./history.ts";
import { type Twin, TwinError } from "./twin.ts";

const HTTP_STATUS: Record<ErrorCode, number> = { BAD_REQUEST: 400, ALARM_ACTIVE: 409, ROOM_OFFLINE: 503 };
const MAX_BODY = 1024;
const HEARTBEAT_MS = 5000;

export function createApi(twin: Twin, history: History): Server {
  return createServer((req, res) => {
    route(req, res, twin, history).catch((e: unknown) => {
      if (e instanceof TwinError) {
        const body: ErrorResponse = { error: e.code, message: e.message };
        return send(res, HTTP_STATUS[e.code], body);
      }
      console.error(e);
      if (!res.headersSent) send(res, 500, { message: "Internal error" });
    });
  });
}

async function route(req: IncomingMessage, res: ServerResponse, twin: Twin, history: History): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");

  switch (`${req.method} ${url.pathname}`) {
    case "GET /api/room":
      return send(res, 200, twin.room);

    case "GET /api/temperature": {
      const from = readTime(url, "from");
      const to = readTime(url, "to", Date.now());
      if (from > to) throw new TwinError("BAD_REQUEST", "from must not be after to");
      return send(res, 200, { points: history.range(from, to) });
    }

    case "GET /api/events":
      return streamEvents(res, twin);

    case "POST /api/light":
      twin.setLight(await readState(req, ["on", "off"]));
      return send(res, 202);

    case "POST /api/door":
      twin.setDoor(await readState(req, ["locked", "unlocked"]));
      return send(res, 202);

    case "POST /api/alarm":
      if ((await readState(req, ["set", "unset"])) === "set") twin.setAlarm();
      else twin.unsetAlarm();
      return send(res, 200, twin.room);

    default:
      return send(res, 404, { message: "Not found" });
  }
}

/** Server-Sent Events: the whole room now, on every change and as a heartbeat. */
function streamEvents(res: ServerResponse, twin: Twin): void {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
  const push = (room: unknown) => res.write(`event: room\ndata: ${JSON.stringify(room)}\n\n`);
  push(twin.room);
  const unsubscribe = twin.onChange(push);
  const heartbeat = setInterval(() => push(twin.room), HEARTBEAT_MS);
  res.on("close", () => {
    unsubscribe();
    clearInterval(heartbeat);
  });
}

/** Reads a `{"state": ...}` body and checks it against the allowed values. */
async function readState<T extends string>(req: IncomingMessage, allowed: readonly T[]): Promise<T> {
  // Requiring JSON also stops other websites from posting here without CORS permission.
  if (!req.headers["content-type"]?.startsWith("application/json")) {
    throw new TwinError("BAD_REQUEST", "Content-Type must be application/json");
  }
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > MAX_BODY) throw new TwinError("BAD_REQUEST", "Body too large");
  }
  let state: unknown;
  try {
    state = JSON.parse(text)?.state;
  } catch {
    throw new TwinError("BAD_REQUEST", "Body is not valid JSON");
  }
  const found = allowed.find((a) => a === state);
  if (found === undefined) throw new TwinError("BAD_REQUEST", `state must be one of: ${allowed.join(", ")}`);
  return found;
}

function readTime(url: URL, name: string, fallback?: number): number {
  const text = url.searchParams.get(name);
  if (text === null && fallback !== undefined) return fallback;
  if (text === null || !/^\d{1,15}$/.test(text)) {
    throw new TwinError("BAD_REQUEST", `${name} must be a Unix time in ms`);
  }
  return Number(text);
}

function send(res: ServerResponse, status: number, body?: unknown): void {
  if (body === undefined) {
    res.writeHead(status).end();
    return;
  }
  res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
}
