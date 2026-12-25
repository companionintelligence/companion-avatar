import { describe, expect, it } from 'vitest';

import { followVisibleArea } from './visibleArea.js';

/** A phone of 390 by 844, seen in full. */
const phone = () =>
  Object.assign(new EventTarget(), { offsetLeft: 0, offsetTop: 0, width: 390, height: 844 });

describe('followVisibleArea', () => {
  it('covers the whole page while all of it can be seen', () => {
    const layer = { style: {} };
    followVisibleArea(layer, phone());

    expect(layer.style).toEqual({ left: '0px', top: '0px', width: '390px', height: '844px' });
  });

  it('goes where the page can still be seen when a keyboard covers it, and back', () => {
    const layer = { style: {} };
    const viewport = phone();
    followVisibleArea(layer, viewport);

    Object.assign(viewport, { offsetTop: 332, height: 506 }).dispatchEvent(new Event('resize'));
    expect(layer.style).toMatchObject({ top: '332px', height: '506px' });

    // Zoomed in on the field, and moved to the side.
    Object.assign(viewport, { offsetLeft: 40, offsetTop: 338, width: 341, height: 443 }).dispatchEvent(new Event('scroll'));
    expect(layer.style).toEqual({ left: '40px', top: '338px', width: '341px', height: '443px' });

    Object.assign(viewport, { offsetLeft: 0, offsetTop: 0, width: 390, height: 844 }).dispatchEvent(new Event('resize'));
    expect(layer.style).toEqual({ left: '0px', top: '0px', width: '390px', height: '844px' });
  });

  it('leaves the layout alone in a browser that cannot tell', () => {
    const layer = { style: {} };
    followVisibleArea(layer, null);

    expect(layer.style).toEqual({});
  });
});
