import type { ChaseRole } from '@wts/sim';

/** What one may ask to be in the hunt of the humans. If several ask for the same, lots are drawn among them. */
export const PARTS: readonly { id: 'any' | ChaseRole; name: string }[] = [
  { id: 'any', name: 'Sorteo' },
  { id: 'heli', name: 'Helicóptero' },
  { id: 'jeep', name: 'Todoterreno' },
  { id: 'ground', name: 'A pie' },
];
