export function normalizeAnswer(value: string) {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase("en-US")
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function levenshtein(a: string, b: string) {
  const left = [...normalizeAnswer(a)];
  const right = [...normalizeAnswer(b)];
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const saved = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (left[i - 1] === right[j - 1] ? 0 : 1));
      previous = saved;
    }
  }
  return row[right.length];
}

export function similarity(a: string, b: string) {
  const left = normalizeAnswer(a);
  const right = normalizeAnswer(b);
  const length = Math.max([...left].length, [...right].length);
  return length === 0 ? 1 : Math.max(0, 1 - levenshtein(left, right) / length);
}

export function spellingScore(answer: string, target: string) {
  if (normalizeAnswer(answer) === normalizeAnswer(target)) return 100;
  return Math.min(99, Math.round(similarity(answer, target) * 100));
}

export function beijingDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

export function answerDiff(answer: string, target: string) {
  const actual = [...normalizeAnswer(answer)];
  const expected = [...normalizeAnswer(target)];
  return expected.map((letter, index) => ({ letter, correct: actual[index] === letter }));
}
