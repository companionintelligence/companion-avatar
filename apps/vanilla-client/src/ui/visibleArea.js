/**
 * Lay an element over the part of the page that can be seen, and keep it there.
 *
 * An iPhone does not make the page smaller for the on-screen keyboard. It covers the lower part and moves the rest up,
 * and it zooms in on a field with small text, so whatever stands at the top of the page goes out of sight.
 */
export function followVisibleArea(element, viewport = window.visualViewport) {
  if (!viewport) return;
  const follow = () => {
    element.style.left = `${viewport.offsetLeft}px`;
    element.style.top = `${viewport.offsetTop}px`;
    element.style.width = `${viewport.width}px`;
    element.style.height = `${viewport.height}px`;
  };
  viewport.addEventListener('resize', follow);
  viewport.addEventListener('scroll', follow);
  follow();
}
