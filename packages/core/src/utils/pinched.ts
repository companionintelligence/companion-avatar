/**
 * How many times larger somebody has pinched the page. 1 is not at all. `visualViewport.scale` does not tell: Safari
 * counts its own page zoom in that as well, which lays the whole page out anew.
 */
export const pinched = (view: VisualViewport): number => document.documentElement.clientWidth / view.width

/** What rounding makes of 1. */
export const isPinched = (view: VisualViewport): boolean => pinched(view) > 1.01
