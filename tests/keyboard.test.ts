import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A just-enough fake DOM: primeKeyboard only needs matchMedia, createElement, body and activeElement. */
function fakeDom(touch: boolean) {
  const made: {
    focus: ReturnType<typeof vi.fn>;
    blur: ReturnType<typeof vi.fn>;
    style: { cssText: string };
  }[] = [];
  const doc = {
    activeElement: null as unknown,
    body: { append: vi.fn() },
    createElement: vi.fn(() => {
      const el = {
        style: { cssText: '' },
        setAttribute: vi.fn(),
        focus: vi.fn(() => (doc.activeElement = el)),
        blur: vi.fn(() => (doc.activeElement = null)),
      } as unknown as (typeof made)[number] & Record<string, unknown>;
      made.push(el);
      return el;
    }),
  };
  vi.stubGlobal('window', { matchMedia: () => ({ matches: touch }) });
  vi.stubGlobal('document', doc);
  return { doc, made };
}

describe('primeKeyboard', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('does nothing without a touch screen, so desktop focus is never disturbed', async () => {
    const { doc } = fakeDom(false);
    const { primeKeyboard } = await import('../src/ui/keyboard');
    primeKeyboard();
    expect(doc.createElement).not.toHaveBeenCalled();
  });

  it('focuses one hidden 16 px input synchronously, and reuses it', async () => {
    const { doc, made } = fakeDom(true);
    const { primeKeyboard } = await import('../src/ui/keyboard');
    primeKeyboard();
    expect(made).toHaveLength(1);
    expect(made[0]!.focus).toHaveBeenCalledTimes(1); // inside the call, i.e. inside the tap
    expect(made[0]!.style.cssText).toContain('font-size:16px'); // Safari zooms the page below 16 px
    expect(doc.body.append).toHaveBeenCalledTimes(1);
    primeKeyboard();
    expect(made).toHaveLength(1);
    expect(made[0]!.focus).toHaveBeenCalledTimes(2);
  });

  it('lets go of the keyboard if nothing took over focus', async () => {
    const { made } = fakeDom(true);
    const { primeKeyboard } = await import('../src/ui/keyboard');
    primeKeyboard();
    vi.advanceTimersByTime(1600);
    expect(made[0]!.blur).toHaveBeenCalled();
  });

  it('leaves focus alone when a real field has taken over', async () => {
    const { doc, made } = fakeDom(true);
    const { primeKeyboard } = await import('../src/ui/keyboard');
    primeKeyboard();
    doc.activeElement = { real: 'editor' }; // the editor or title field now has focus
    vi.advanceTimersByTime(1600);
    expect(made[0]!.blur).not.toHaveBeenCalled();
  });
});
