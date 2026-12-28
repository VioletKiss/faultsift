// CSS reserves space for the sticky notice during a replacement scan.
export function viewportTop() {
  return (
    Number.parseFloat(
      getComputedStyle(document.documentElement).scrollPaddingTop,
    ) || 0
  );
}

export function inViewport(element?: Element | null) {
  if (!element) return false;
  const box = element.getBoundingClientRect();
  if (box.top >= window.innerHeight || (box.top < 0 && box.bottom <= 0))
    return false;
  // Scroll padding reserves extra room for focus and cancellation errors.
  // Even a sliver below the actual banner still counts as visible.
  const banner = element
    .closest(".app")
    ?.querySelector(".replacement-progress");
  return !banner || box.bottom > banner.getBoundingClientRect().bottom;
}

export function rowInView(row: HTMLButtonElement) {
  const list = row.parentElement;
  if (!list) return false;
  const box = row.getBoundingClientRect();
  const pane = list.getBoundingClientRect();
  // The outline is inset. Allow for rounding at native scroll boundaries.
  return (
    box.height > 0 &&
    box.top >= Math.max(pane.top, viewportTop()) - 0.5 &&
    box.bottom <= Math.min(pane.bottom, window.innerHeight) + 0.5
  );
}

export function followVisibleOnResize(
  owner: HTMLElement,
  pane: HTMLElement,
  inView: () => boolean,
  reveal: () => void,
  detail?: { inView: () => boolean; reveal: () => void },
) {
  let width = window.innerWidth;
  let height = window.innerHeight;
  const focused = () => document.activeElement === owner;
  let visible = false;
  let together = false;
  const sameSize = () =>
    width === window.innerWidth && height === window.innerHeight;
  const remember = () => {
    // Reflow itself can cause scroll events before resize is delivered.
    // Only treat a scroll at the previous size as deliberate browsing.
    if (!sameSize()) return;
    visible = focused() && inView();
    together = visible && !!detail?.inView();
  };
  remember();
  const resize = () => {
    if (sameSize()) return;
    width = window.innerWidth;
    height = window.innerHeight;
    const wasVisible = visible;
    const wasTogether = together;
    remember();
    if (
      !wasVisible ||
      !focused() ||
      window.getSelection()?.isCollapsed === false
    )
      return;
    // Keep tracking the target even if the user scrolled its details away.
    if (!visible) reveal();
    else if (wasTogether && !together) detail?.reveal();
    else return;
    remember();
  };
  owner.addEventListener("focus", remember);
  pane.addEventListener("scroll", remember);
  window.addEventListener("scroll", remember);
  window.addEventListener("resize", resize);
  return () => {
    owner.removeEventListener("focus", remember);
    pane.removeEventListener("scroll", remember);
    window.removeEventListener("scroll", remember);
    window.removeEventListener("resize", resize);
  };
}
