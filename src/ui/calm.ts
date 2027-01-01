/** Whether the person has asked their device for things not to move by themselves. */
export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches
