const HEX = /^#[0-9a-f]{6}$/i;

export const isHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v);

/** A valid lowercase `#rrggbb`, or null. Colours come from storage and backups, so always check. */
export const colorOf = (v: unknown): string | null => (isHex(v) ? v.toLowerCase() : null);
