// Small rules of the interface, kept apart from the page so they can be tested.

import { isHKL } from './nexus.js';

/**
 * The Display popover's grid switch for these axes: on r.l.u. axes it is the
 * "HKL grid", otherwise the "Integer grid". Its lines are at integer values of
 * each slice's axes, which on a projected axis such as [H,H,0] are integer
 * values of that axis's coordinate. Returns the switch's label, its tooltip and
 * the name used in running text (the options button's tooltip).
 */
export function gridSwitch(dims) {
  const hkl = dims.length > 0 && dims.every(isHKL);
  return hkl
    ? { label: 'HKL grid', name: 'HKL grid', title: "Lines at integer values of each slice's axes, in r.l.u." }
    : { label: 'Integer grid', name: 'integer grid', title: "Lines at whole-number values of each slice's axes" };
}

/**
 * Whether a panel card folds to its header once processing asked for by a link
 * or the example has been applied: only when it was applied (`applied`) and its
 * status line (`statusClass`, the element's class) carries no warning or error.
 */
export const foldsWhenApplied = (applied, statusClass) => !!applied && statusClass.trim() === 'note';

/**
 * Whether the views of one row show their header details on a second line.
 * `needs` says, for each view of the row, whether its details do not fit beside
 * its title (measured with the widest position readout); `wrapped` whether the
 * row is on two lines now. One view that needs it wraps the whole row, so the
 * plots of a row keep the same height. A wrapped row stays wrapped until
 * `reset` (the row's width or what it shows changed), so it never flips back
 * and forth while slicing.
 */
export const rowWraps = (needs, wrapped, reset) => (!reset && wrapped) || needs.some(Boolean);
