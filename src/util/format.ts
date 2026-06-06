/* ====================================================================== *
 * Number + time formatting.
 * ====================================================================== */

// Compact large-number formatting: 1.2K, 3.4M, 5.6B, then aa, ab, ...
export function fmt(n: number): string {
  if (n === Infinity) return '∞';
  if (n < 0) return '-' + fmt(-n);
  if (n < 1000) {
    if (n < 10 && Math.floor(n) !== n) return n.toFixed(1);
    return Math.floor(n).toString();
  }
  const units = ['', 'K', 'M', 'B', 'T', 'aa', 'ab', 'ac', 'ad', 'ae', 'af', 'ag', 'ah', 'ai', 'aj', 'ak', 'al', 'am', 'an', 'ao'];
  let u = 0;
  while (n >= 1000 && u < units.length - 1) { n /= 1000; u++; }
  const d = n < 10 ? 2 : n < 100 ? 1 : 0;
  return n.toFixed(d) + units[u];
}

export function fmtTime(s: number): string {
  s = Math.floor(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (h > 0) return h + 'h ' + m + 'm';
  if (m > 0) return m + 'm ' + sec + 's';
  return sec + 's';
}
