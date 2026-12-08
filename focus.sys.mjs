const EVENTS = ["pointerdown", "pointerup", "keydown", "keyup"];

// Firefox only sends focus and blur to the selected tab. In the others it still moves activeElement, so send them
// from here, in time for the page to see a field's blur before the click that left it.
export class BrowseZenChild extends JSWindowActorChild {
  #focused = null;

  receiveMessage() {
    for (const type of EVENTS) {
      this.contentWindow.addEventListener(type, this, { capture: true });
    }
  }

  handleEvent() {
    let active = this.document.activeElement;
    while (active?.openOrClosedShadowRoot?.activeElement) {
      active = active.openOrClosedShadowRoot.activeElement;
    }
    if (active === this.document.body) {
      active = null;
    }
    const left = this.#focused;
    if (active === left) {
      return;
    }
    this.#focused = active;
    if (this.document.hasFocus()) {
      return;
    }
    this.#send(left, "blur", "focusout", active);
    this.#send(active, "focus", "focusin", left);
  }

  #send(target, type, bubblingType, relatedTarget) {
    if (!target?.isConnected) {
      return;
    }
    const { FocusEvent } = this.contentWindow;
    target.dispatchEvent(new FocusEvent(type, { relatedTarget, composed: true }));
    target.dispatchEvent(new FocusEvent(bubblingType, { relatedTarget, composed: true, bubbles: true }));
  }
}
