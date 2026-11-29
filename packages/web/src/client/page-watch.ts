// A client that holds a durable store lets it go when the page is hidden or left, and starts again when the page is restored
// from the back-forward cache (ADR-009 2.2), so the next page does not find the store held.
export class PageWatch {
  private listeners: Array<[string, (e: Event) => void]> = [];

  /** Listen for the page leaving (`onHide`) and being restored (`onRestore`). */
  watch(onHide: () => void, onRestore: () => void): void {
    const target = globalThis as { addEventListener?: (t: string, l: (e: Event) => void) => void };
    if (!target.addEventListener) return;
    const hide = (): void => onHide();
    const show = (e: Event): void => {
      if ((e as PageTransitionEvent).persisted) onRestore();
    };
    this.listeners = [["pagehide", hide], ["pageshow", show]];
    for (const [type, listener] of this.listeners) target.addEventListener(type, listener);
  }

  unwatch(): void {
    const target = globalThis as { removeEventListener?: (t: string, l: (e: Event) => void) => void };
    for (const [type, listener] of this.listeners) target.removeEventListener?.(type, listener);
    this.listeners = [];
  }
}
