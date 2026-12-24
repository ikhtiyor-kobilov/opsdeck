/** A search term as an ILIKE pattern, with the wildcards a person typed taken literally. */
export const like = (value: string) => `%${value.trim().replace(/[\\%_]/g, "\\$&")}%`;

/** A value from the address bar, or undefined when it is not one of the known ones. */
export const oneOf = <T extends string>(value: string | undefined, allowed: readonly T[]): T | undefined => allowed.find((candidate) => candidate === value);
