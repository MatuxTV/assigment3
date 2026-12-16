import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import type { CmdMsg } from "../src/contract.ts";
import { History } from "../src/history.ts";
import { createApi } from "../src/http.ts";
import { parseState, parseTelemetry } from "../src/mqtt.ts";
import { Twin } from "../src/twin.ts";

function setup({ online = true, occupied = false } = {}) {
  const sent: CmdMsg[] = [];
  const twin = new Twin((cmd) => sent.push(cmd));
  twin.reportOnline(online);
  twin.reportState({ light: "off", door: "unlocked", occupied });
  return { twin, sent };
}

test("a command does not change the twin until the room reports it", () => {
  const { twin, sent } = setup();
  twin.setLight("on");
  assert.deepEqual(sent, [{ light: "on" }]);
  assert.equal(twin.room.light, "off");
  twin.reportState({ light: "on", door: "unlocked", occupied: false });
  assert.equal(twin.room.light, "on");
});

test("alarm: locks the door, then latches an intrusion until unset", () => {
  const { twin, sent } = setup();
  twin.setAlarm();
  assert.deepEqual(sent, [{ door: "locked" }]);
  assert.equal(twin.room.alarm, "armed");
  twin.reportState({ light: "off", door: "locked", occupied: true });
  twin.reportState({ light: "off", door: "locked", occupied: false });
  assert.equal(twin.room.alarm, "intrusion");
  twin.unsetAlarm();
  assert.equal(twin.room.alarm, "off");
  assert.equal(sent.length, 1, "unsetting must not unlock the door");
});

test("alarm: someone already inside is an intrusion", () => {
  const { twin } = setup({ occupied: true });
  twin.setAlarm();
  assert.equal(twin.room.alarm, "intrusion");
});

test("alarm: the door cannot be unlocked and is locked again if it happens", () => {
  const { twin, sent } = setup();
  twin.setAlarm();
  assert.throws(() => twin.setDoor("unlocked"), { code: "ALARM_ACTIVE" });
  sent.length = 0;
  twin.reportState({ light: "off", door: "unlocked", occupied: false });
  assert.deepEqual(sent, [{ door: "locked" }]);
});

test("offline: commands are refused, unsetting the alarm is not", () => {
  const { twin, sent } = setup({ online: false });
  assert.throws(() => twin.setLight("on"), { code: "ROOM_OFFLINE" });
  assert.throws(() => twin.setDoor("locked"), { code: "ROOM_OFFLINE" });
  assert.throws(() => twin.setAlarm(), { code: "ROOM_OFFLINE" });
  twin.unsetAlarm();
  assert.equal(sent.length, 0);
});

test("listeners hear only real changes", () => {
  const { twin } = setup();
  let calls = 0;
  const stop = twin.onChange(() => calls++);
  twin.reportTemperature(20);
  twin.reportTemperature(20);
  stop();
  twin.reportTemperature(21);
  assert.equal(calls, 1);
});

test("invalid MQTT messages are rejected", () => {
  assert.ok(parseState('{"light":"on","door":"locked","occupied":true}'));
  for (const bad of ["", "null", "x", "{}", '{"light":"ON","door":"locked","occupied":true}']) {
    assert.equal(parseState(bad), null, bad);
  }
  assert.equal(parseTelemetry('{"temperature":"20"}'), null);
});

test("history: interval and averaging", () => {
  const h = new History(":memory:");
  for (let i = 0; i < 5000; i++) h.add(i * 1000, 20);
  assert.equal(h.range(1000, 3000).length, 3);
  const all = h.range(0, 5_000_000);
  assert.ok(all.length > 400 && all.length <= 501, String(all.length));
  assert.ok(all.every((p, i) => p.value === 20 && (i === 0 || p.t > all[i - 1]!.t)));
  h.close();
});

test("HTTP API", async (t) => {
  const { twin } = setup();
  const history = new History(":memory:");
  history.add(1000, 21.5);
  const server = createApi(twin, history).listen(0);
  t.after(() => { server.closeAllConnections(); server.close(); history.close(); });
  const base = `http://localhost:${(server.address() as AddressInfo).port}/api`;
  const post = async (path: string, body: string, type = "application/json") =>
    (await fetch(base + path, { method: "POST", body, headers: { "Content-Type": type } })).status;

  assert.deepEqual(await (await fetch(`${base}/room`)).json(), twin.room);
  assert.deepEqual(await (await fetch(`${base}/temperature?from=0&to=2000`)).json(), { points: [{ t: 1000, value: 21.5 }] });
  assert.equal((await fetch(`${base}/temperature`)).status, 400);
  assert.equal((await fetch(`${base}/nope`)).status, 404);

  assert.equal(await post("/light", '{"state":"on"}'), 202);
  assert.equal(await post("/light", '{"state":"maybe"}'), 400);
  assert.equal(await post("/light", "null"), 400);
  assert.equal(await post("/light", "{"), 400);
  assert.equal(await post("/light", '{"state":"on"}', "text/plain"), 400);
  assert.equal(await post("/alarm", '{"state":"set"}'), 200);
  assert.equal(await post("/door", '{"state":"unlocked"}'), 409);
  twin.reportOnline(false);
  assert.equal(await post("/light", '{"state":"on"}'), 503);
});

test("SSE sends the room at once and on changes", async (t) => {
  const { twin } = setup();
  const history = new History(":memory:");
  const server = createApi(twin, history).listen(0);
  t.after(() => { server.closeAllConnections(); server.close(); history.close(); });
  const res = await fetch(`http://localhost:${(server.address() as AddressInfo).port}/api/events`);
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  assert.match((await reader.read()).value!, /^event: room\ndata: .*"temperature":null/);
  twin.reportTemperature(23);
  assert.match((await reader.read()).value!, /"temperature":23/);
  await reader.cancel();
});
