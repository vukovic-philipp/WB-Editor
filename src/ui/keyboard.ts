let proxy: HTMLInputElement | null = null;

const isTouchDevice = (): boolean => window.matchMedia?.('(pointer: coarse)').matches ?? false;

/**
 * iPad Safari only raises the on-screen keyboard when something is focused *inside* the tap
 * handler itself. Our editors appear a moment later (after React has rendered), and focusing them
 * then is ignored, so the keyboard stays down.
 *
 * The workaround: call this synchronously in the tap handler. It focuses a hidden input, which
 * raises the keyboard right away; when the real editor or title field takes focus a moment later
 * the keyboard simply stays up. Harmless (does nothing) without a touch screen.
 */
export function primeKeyboard(): void {
  if (!isTouchDevice()) return;
  if (!proxy) {
    proxy = document.createElement('input');
    proxy.setAttribute('aria-hidden', 'true');
    proxy.tabIndex = -1;
    proxy.autocomplete = 'off';
    proxy.spellcheck = false;
    // 16 px so Safari does not zoom the page on focus. Invisible, and never in the way of touches.
    proxy.style.cssText =
      'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;border:0;padding:0;font-size:16px;pointer-events:none;';
    document.body.append(proxy);
  }
  proxy.focus({ preventScroll: true });
  // If nothing took over (editing was cancelled), do not leave the keyboard up for nothing.
  setTimeout(() => {
    if (document.activeElement === proxy) proxy?.blur();
  }, 1500);
}
