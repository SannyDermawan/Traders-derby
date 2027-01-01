// JSON with bigints, for requests between the page and the relayer.
export const encode = (x) => JSON.stringify(x, (_, v) => (typeof v === 'bigint' ? { $big: v.toString() } : v));
export const decode = (s) => JSON.parse(s, (_, v) => (v && typeof v === 'object' && typeof v.$big === 'string' && /^-?\d{1,80}$/.test(v.$big) ? BigInt(v.$big) : v));
