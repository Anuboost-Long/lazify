let current = 0;

export const nextVersion = () => ++current;

export const isCurrent = (version: number) => version === current;
