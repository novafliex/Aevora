import assert from "node:assert/strict";
import test from "node:test";
import { getEventsChannel } from "./events_channel.ts";

test("denied websocket subscriptions reject and clean up while public events still work", { timeout: 5000 }, async (t) => {
  class MockSocket {
    static OPEN = 1;
    static instances: MockSocket[] = [];
    readyState = 0;
    onopen: (() => void) | null = null;
    onmessage: ((ev: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    sent: Array<{ type: string; event: string }> = [];
    constructor() {
      MockSocket.instances.push(this);
      queueMicrotask(() => {
        this.readyState = MockSocket.OPEN;
        this.onopen?.();
      });
    }
    receive(message: object): void {
      this.onmessage?.({ data: JSON.stringify(message) });
    }
    send(data: string): void {
      const message = JSON.parse(data) as { type: string; event: string };
      this.sent.push(message);
      if (message.type === "subscribe") {
        queueMicrotask(() => this.receive({ type: message.event === "private" ? "denied" : "ack", event: message.event }));
      }
    }
  }
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const oldSocket = Object.getOwnPropertyDescriptor(globalThis, "WebSocket");
  const key = Symbol.for("@seelen-ui/lib/events-channel");
  const target = globalThis as unknown as Record<symbol, unknown>;
  const oldChannel = target[key];
  delete target[key];
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { __TAURI_INTERNALS__: { invoke: () => Promise.resolve({ token: "mock", endpoint: "ws://127.0.0.1:1/events" }) } },
  });
  Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: MockSocket });
  t.after(() => {
    if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (oldSocket) Object.defineProperty(globalThis, "WebSocket", oldSocket);
    else Reflect.deleteProperty(globalThis, "WebSocket");
    if (oldChannel !== undefined) target[key] = oldChannel;
    else delete target[key];
  });

  const channel = getEventsChannel();
  let privateCalls = 0;
  const denied = await Promise.allSettled([
    channel.subscribe("private", () => privateCalls++),
    channel.subscribe("private", () => privateCalls++),
  ]);
  assert.ok(denied.every((r) => r.status === "rejected" && /subscription denied/.test(String(r.reason))));
  const socket = MockSocket.instances[0]!;
  assert.equal(socket.sent.filter((m) => m.event === "private").length, 1);
  socket.receive({ type: "event", event: "private", payload: "never received" });
  assert.equal(privateCalls, 0);
  await assert.rejects(channel.subscribe("private", () => privateCalls++), /subscription denied/);
  assert.equal(socket.sent.filter((m) => m.event === "private").length, 2);

  const payloads: unknown[] = [];
  const unsubscribe = await channel.subscribe("public", (event) => payloads.push(event.payload));
  socket.receive({ type: "event", event: "public", payload: 42 });
  assert.deepEqual(payloads, [42]);
  unsubscribe();
  assert.deepEqual(socket.sent.at(-1), { type: "unsubscribe", event: "public" });
  socket.receive({ type: "event", event: "public", payload: 43 });
  assert.deepEqual(payloads, [42]);
});
