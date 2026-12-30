import assert from "node:assert/strict";
import test from "node:test";
import { Widget_4 } from "./4_visibility.ts";

class HiddenWidget extends Widget_4 {
  static withoutNativeWindow(): HiddenWidget {
    const widget = Object.create(HiddenWidget.prototype) as HiddenWidget;
    widget._destroyOnHide = true;
    widget._closeOnHideDelayMs = 30_000;
    widget._visible = false;
    return widget;
  }
  arm(): void { this.scheduleCloseIfHidden(); }
  setTestVisible(value: boolean): void { this._visible = value; }
  setTestDestroy(value: boolean): void { this._destroyOnHide = value; }
}

test("initially hidden lazy windows get an idle close timer, while visible and persistent windows do not", () => {
  const originalWindow = globalThis.window;
  const timers: number[] = [];
  Object.assign(globalThis, { window: { setTimeout: (_callback: () => void, delay: number) => { timers.push(delay); return 1; }, clearTimeout: () => {} } });
  try {
    const widget = HiddenWidget.withoutNativeWindow();
    widget.arm();
    assert.deepEqual(timers, [30_000]);
    widget.setTestVisible(true);
    widget.arm();
    widget.setTestVisible(false);
    widget.setTestDestroy(false);
    widget.arm();
    assert.deepEqual(timers, [30_000]);
  } finally {
    Object.assign(globalThis, { window: originalWindow });
  }
});
