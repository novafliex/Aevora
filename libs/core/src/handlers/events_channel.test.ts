import assert from "node:assert/strict";
import test from "node:test";
import { getEventsChannel } from "./events_channel.ts";

test("denied websocket subscriptions reject and clean up while public events still work", { timeout: 5000 }, async (t) => {
  class MockSocket {
    static OPEN = 1;
    static instances: MockSocket[] = [];
    readyState = 0;
    closed = false;
    onopen: (() => void) | null = null;
    onmessage: ((ev: { data: string }) => void) | null = null;
    onclose: (() => void) | null = null;
    sent: Array<{ type: string; event: string }> = [];
    constructor(public readonly url: string) {
      MockSocket.instances.push(this);
      queueMicrotask(() => {
        this.readyState = MockSocket.OPEN;
        this.onopen?.();
      });
    }
    close(): void {
      this.closed = true;
      this.readyState = 3;
      this.onclose?.();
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
  let credentialCalls = 0;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { __TAURI_INTERNALS__: { invoke: () => Promise.resolve({ token: `mock-${++credentialCalls}`, endpoint: "ws://127.0.0.1:1/events" }) } },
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
  const countRequests = (event: string): number => MockSocket.instances.flatMap((s) => s.sent).filter((m) => m.event === event).length;
  const deniedSocket = MockSocket.instances[0]!;
  assert.equal(countRequests("private"), 1);
  assert.equal(deniedSocket.closed, true);
  deniedSocket.receive({ type: "event", event: "private", payload: "never received" });
  assert.equal(privateCalls, 0);
  await assert.rejects(channel.subscribe("private", () => privateCalls++), /subscription denied/);
  assert.equal(countRequests("private"), 2);

  const payloads: unknown[] = [];
  const unsubscribe = await channel.subscribe("public", (event) => payloads.push(event.payload));
  const socket = MockSocket.instances.at(-1)!;
  socket.receive({ type: "event", event: "public", payload: 42 });
  assert.deepEqual(payloads, [42]);
  unsubscribe();
  assert.deepEqual(socket.sent.at(-1), { type: "unsubscribe", event: "public" });
  assert.equal(socket.closed, true);
  socket.receive({ type: "event", event: "public", payload: 43 });
  assert.deepEqual(payloads, [42]);

  // A dropped connection with active listeners must refresh credentials and
  // reconnect, while dropping the last listener cancels a pending reconnect.
  const stop = await channel.subscribe("public", () => {});
  const dropped = MockSocket.instances.at(-1)!;
  dropped.close();
  const beforeReconnect = credentialCalls;
  await new Promise<void>((r) => setTimeout(r, 350));
  assert.equal(credentialCalls, beforeReconnect + 1);
  const reconnected = MockSocket.instances.at(-1)!;
  assert.notEqual(reconnected.url, dropped.url);
  reconnected.close();
  stop();
  const beforeIdle = MockSocket.instances.length;
  await new Promise<void>((r) => setTimeout(r, 350));
  assert.equal(MockSocket.instances.length, beforeIdle);
});
