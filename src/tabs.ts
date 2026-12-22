import { Bookmark, Compass, Map as MapIcon, MessageSquare, Navigation } from 'lucide-react';
import type { AppTab } from './types';

/**
 * The bottom bar, in one place.
 *
 * Change this list and the bar changes: order, labels, icons, and which screen
 * each one opens. Nothing else in the app names a tab.
 */
export interface TabDefinition {
  id: AppTab;
  label: string;
  /** The longer name a screen reader hears. */
  spoken: string;
  Icon: typeof Navigation;
}

export const TABS: TabDefinition[] = [
  { id: 'navigate', label: 'Navigate', spoken: 'Navigate: the compass and the way to your place', Icon: Navigation },
  { id: 'explore', label: 'Explore', spoken: 'Explore: nearby pharmacy, transit, cafe and the rest', Icon: Compass },
  { id: 'places', label: 'Places', spoken: 'Your saved places, settings and app updates', Icon: Bookmark },
  { id: 'assist', label: 'Assist', spoken: 'Assist: where am I, spoken out loud', Icon: MessageSquare },
];

/** The fifth button on the bar: show the map full screen, then go back. */
export const MAP_BUTTON = { label: 'Map', spoken: 'Show the map', Icon: MapIcon };
