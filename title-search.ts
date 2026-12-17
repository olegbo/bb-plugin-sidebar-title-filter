export function normalizeTitle(value: string): string {
  return value.normalize("NFC").toLocaleLowerCase();
}

export function createTitleMatcher(query: string): (title: string) => number {
  const needle = Array.from(query);
  const limit = needle.length >= 8 ? 2 : needle.length >= 4 ? 1 : 0;

  return (title) => {
    const normalized = normalizeTitle(title);
    if (normalized.includes(query)) return 0;
    if (limit === 0) return Infinity;

    const characters = Array.from(normalized);
    if (characters.length < needle.length - limit) return Infinity;

    let earlier = new Uint32Array(needle.length + 1);
    let previous = new Uint32Array(needle.length + 1);
    let current = new Uint32Array(needle.length + 1);
    for (let column = 1; column <= needle.length; column++) previous[column] = column;

    let best = limit + 1;
    for (let row = 0; row < characters.length; row++) {
      // A match can begin anywhere in the title.
      current[0] = 0;
      for (let column = 1; column <= needle.length; column++) {
        const substitution = characters[row] === needle[column - 1] ? 0 : 1;
        current[column] = Math.min(
          previous[column] + 1,
          current[column - 1] + 1,
          previous[column - 1] + substitution,
        );
        if (row > 0 && column > 1 &&
          characters[row] === needle[column - 2] &&
          characters[row - 1] === needle[column - 1]) {
          current[column] = Math.min(current[column], earlier[column - 2] + 1);
        }
      }
      best = Math.min(best, current[needle.length]);
      if (best === 1) return best;
      [earlier, previous, current] = [previous, current, earlier];
    }

    return best <= limit ? best : Infinity;
  };
}
