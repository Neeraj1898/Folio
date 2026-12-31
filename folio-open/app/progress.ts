// A completed interval is [start, end). Read legacy lesson IDs directly so
// existing learners don't lose credit when the course is regrouped.
type Range = [number, number];

function merge(input: Range[]): Range[] {
  const result: Range[] = [];
  for (const [start, end] of input.sort((a, b) => a[0] - b[0])) {
    const last = result.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else result.push([start, end]);
  }
  return result;
}
export function completion(done: string[], prefix: string) {
  const other: string[] = [],
    ranges: Range[] = [];
  for (const id of done) {
    const m =
      id.startsWith(prefix) && /^(\d+)-(\d+)$/.exec(id.slice(prefix.length));
    if (m && Number(m[1]) < Number(m[2]))
      ranges.push([Number(m[1]), Number(m[2])]);
    else other.push(id);
  }
  const covered = merge(ranges);
  const seconds = (start: number, end: number) =>
    covered.reduce(
      (sum, [a, b]) => sum + Math.max(0, Math.min(end, b) - Math.max(start, a)),
      0,
    );
  function toggle(start: number, end: number) {
    const next: Range[] = [];
    if (seconds(start, end) < end - start) next.push(...covered, [start, end]);
    else
      for (const [a, b] of covered) {
        if (a < start) next.push([a, Math.min(b, start)]);
        if (b > end) next.push([Math.max(end, a), b]);
      }
    return other.concat(merge(next).map(([a, b]) => prefix + a + "-" + b));
  }
  return { seconds, toggle };
}
