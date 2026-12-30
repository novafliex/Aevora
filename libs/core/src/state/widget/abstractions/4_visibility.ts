import { Widget_3 } from "./3_autosize.ts";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { closeHiddenWindowIfCurrent, LatestVisibilityQueue } from "../lazyClose.ts";

/** Max time given to widgets to play their hide animation before the window is really hidden */
const HIDE_ANIMATION_MAX_MS = 200;
/** Default delay before closing a hidden lazy widget (frequently hovered widgets reuse it) */
const DEFAULT_CLOSE_ON_HIDE_DELAY_MS = 30_000;

export class Widget_4 extends Widget_3 {
  protected _destroyOnHide = false;
  protected _closeOnHideDelayMs = DEFAULT_CLOSE_ON_HIDE_DELAY_MS;
  private _closeTimer: number | undefined;
  /**
   * Incremented on every show/hide call, so any in-flight call can detect it was superseded
   * by a newer one after each `await` and bail out.
   */
  private _visibilityToken = 0;
  private _nativeVisibility = new LatestVisibilityQueue();
  protected _visible = false;

  private cancelScheduledClose(): void {
    if (this._closeTimer !== undefined) {
      window.clearTimeout(this._closeTimer);
      this._closeTimer = undefined;
    }
  }

  private scheduleClose(): void {
    this.cancelScheduledClose();
    const delay = Math.max(0, this._closeOnHideDelayMs);
    const token = this._visibilityToken;
    this._closeTimer = window.setTimeout(() => {
      this._closeTimer = undefined;
      const nativeWindow = getCurrentWindow();
      void closeHiddenWindowIfCurrent(
        () => token === this._visibilityToken && !this._visible,
        () => nativeWindow.isVisible(),
        () => nativeWindow.close(),
      ).catch(console.error);
    }, delay);
  }

  /** Start the idle timer for a lazy window that was initialized hidden. */
  protected scheduleCloseIfHidden(): void {
    if (this._destroyOnHide && !this._visible) {
      this.scheduleClose();
    }
  }

  protected get visibilityToken(): number {
    return this._visibilityToken;
  }

  /**
   * Cached visibility, updated synchronously on `show()`/`hide()` calls (a hide in progress counts as hidden).
   * Windows shown/hidden directly via `window.show()`/`window.hide()` are not tracked.
   */
  public get visible(): boolean {
    return this._visible;
  }

  private _visibilitySubs = new Set<(visible: boolean) => void>();
  /**
   * Called synchronously when `show()`/`hide()` change the cached visibility, before the hide
   * animation plays (so the widget can follow it).
   */
  public onVisibilityChange(cb: (visible: boolean) => void): () => void {
    this._visibilitySubs.add(cb);
    return () => {
      this._visibilitySubs.delete(cb);
    };
  }

  private setVisible(visible: boolean): void {
    if (this._visible === visible) return;
    this._visible = visible;
    this._visibilitySubs.forEach((cb) => cb(visible));
  }

  public async show(): Promise<void> {
    const token = ++this._visibilityToken;
    this.setVisible(true);
    this.cancelScheduledClose();
    await this._nativeVisibility.run(() => token === this._visibilityToken, () => this.window.show());
    // a hide() was called while showing, it already owns the attribute.
    if (token === this._visibilityToken) {
      delete globalThis.document.documentElement.dataset.widgetHidden;
    }
  }

  public async hide(): Promise<void> {
    const token = ++this._visibilityToken;
    globalThis.document.documentElement.dataset.widgetHidden = "";
    this.setVisible(false);

    await this.waitHideAnimations();
    if (token !== this._visibilityToken) {
      return;
    }
    await this._nativeVisibility.run(() => token === this._visibilityToken, () => this.window.hide());
    // a show() may have been called while the window was hiding, don't schedule the close.
    if (this._destroyOnHide && token === this._visibilityToken) {
      this.scheduleClose();
    }
  }

  /**
   * Resolves once the finite animations/transitions triggered by the visibility change end.
   * Canceled animations (e.g. a transition reversed by a new show) also resolve it.
   */
  private async waitHideAnimations(): Promise<void> {
    // `getAnimations` forces a style recalc, so it already includes the ones just triggered
    const animations = globalThis.document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity);
    if (animations.length === 0) {
      return;
    }

    let timeout: ReturnType<typeof setTimeout>;
    await Promise.race([
      Promise.allSettled(animations.map((animation) => animation.finished)),
      new Promise((resolve) => (timeout = setTimeout(resolve, HIDE_ANIMATION_MAX_MS))),
    ]);
    clearTimeout(timeout!);
  }
}
