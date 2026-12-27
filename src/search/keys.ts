export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

/**
 * Whether the key goes to an input method. Safari ends the composition before
 * the keydown that ended it, which then only has the keyCode to tell.
 */
export const isForInputMethod = (event: KeyboardEvent) => event.isComposing || event.keyCode === 229;

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.matches("input, textarea, select"))
  );
}

/** An open menu or modal dialog keeps the focus, so the shortcut can't have it. */
export const isFocusHeld = () =>
  document.querySelector('[role="menu"][data-state="open"], [aria-modal="true"][data-state="open"]') !== null;

/**
 * "/" outside a text field, or Ctrl+K, which is ⌘K on a Mac: there, Ctrl+K
 * deletes to the end of the line.
 */
export function isSearchShortcut(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || isForInputMethod(event) || event.altKey) return false;
  if (event.ctrlKey || event.metaKey) {
    const [modifier, other] = isMac() ? [event.metaKey, event.ctrlKey] : [event.ctrlKey, event.metaKey];
    return modifier && !other && !event.shiftKey && event.key.toLowerCase() === "k";
  }
  // Shift is allowed: some keyboard layouts need it to type "/".
  return event.key === "/" && !isTyping(event.target);
}
