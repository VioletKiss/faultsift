// CSS reserves space for the sticky notice during a replacement scan.
export function viewportTop() {
  return (
    Number.parseFloat(
      getComputedStyle(document.documentElement).scrollPaddingTop,
    ) || 0
  );
}

export function followVisibleOnResize(
  owner: HTMLElement,
  pane: HTMLElement,
  inView: () => boolean,
  reveal: () => void,
) {
  let width = window.innerWidth;
  let height = window.innerHeight;
  const focused = () => document.activeElement === owner;
  let visible = focused() && inView();
  const sameSize = () =>
    width === window.innerWidth && height === window.innerHeight;
  const remember = () => {
    // Reflow itself can cause scroll events before resize is delivered.
    // Only treat a scroll at the previous size as deliberate browsing.
    if (sameSize()) visible = focused() && inView();
  };
  const resize = () => {
    if (sameSize()) return;
    width = window.innerWidth;
    height = window.innerHeight;
    const wasVisible = visible;
    remember();
    if (
      wasVisible &&
      !visible &&
      focused() &&
      window.getSelection()?.isCollapsed !== false
    ) {
      reveal();
      remember();
    }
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
