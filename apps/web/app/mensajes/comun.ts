export const iniciales = (n: string) => n.split(/\s+/).filter((x) => /\p{L}/u.test(x)).slice(0, 2).map((x) => x[0]!.toUpperCase()).join("") || "#";
