const sentenceSegmenter = new Intl.Segmenter('zh', { granularity: 'sentence' });

function trimRange(text, start, end) {
  const raw = text.slice(start, end);
  const left = raw.trimStart();
  const trimmed = left.trimEnd();
  if (!trimmed) return null;
  const from = start + raw.length - left.length;
  return { start: from, end: from + trimmed.length };
}

function paragraphRanges(text, { start, end }) {
  const raw = text.slice(start, end);
  const ranges = [];
  let from = 0;
  for (const match of raw.matchAll(/(?:\r?\n[ \t]*){2,}/g)) {
    ranges.push(trimRange(text, start + from, start + match.index));
    from = match.index + match[0].length;
  }
  ranges.push(trimRange(text, start + from, end));
  return ranges.filter(Boolean);
}

function sentenceRanges(text, { start, end }) {
  const local = text.slice(start, end);
  return Array.from(sentenceSegmenter.segment(local), ({ index, segment }) =>
    trimRange(text, start + index, start + index + segment.length)).filter(Boolean);
}

function splitPlain(text, range, count, maxTokens) {
  if (count(range.start, range.end) <= maxTokens) return [range];
  for (const split of [paragraphRanges, sentenceRanges]) {
    const pieces = split(text, range);
    if (pieces.length > 1) {
      return pieces.flatMap(piece => splitPlain(text, piece, count, maxTokens));
    }
  }

  const characters = Array.from(text.slice(range.start, range.end));
  if (characters.length < 2) throw new Error('Token 预算过小，无法切分单个字符。');
  const mid = range.start + characters.slice(0, Math.floor(characters.length / 2)).join('').length;
  return [trimRange(text, range.start, mid), trimRange(text, mid, range.end)]
    .filter(Boolean).flatMap(piece => splitPlain(text, piece, count, maxTokens));
}

export function chunkSection(section, countTokens, { maxTokens, overlap }) {
  const { text, blocks } = section;
  const count = (start, end) => countTokens(text.slice(start, end));
  const pieces = blocks.flatMap(block => {
    const range = trimRange(text, block.start, block.end);
    if (!range) return [];
    if (block.protected) return [{ ...range, protected: true }];
    return splitPlain(text, range, count, maxTokens);
  });

  const chunks = [];
  let queue = [];
  let overlapTokens = 0;
  const emit = () => {
    if (!queue.length) return;
    const { start } = queue[0];
    const { end } = queue.at(-1);
    const tokens = count(start, end);
    chunks.push({
      content: text.slice(start, end), start, end, tokens, overlapTokens,
      protected: queue.some(piece => piece.protected), oversized: tokens > maxTokens,
    });
  };

  for (const piece of pieces) {
    if (piece.protected && count(piece.start, piece.end) > maxTokens) {
      emit();
      queue = [piece];
      overlapTokens = 0;
      emit();
      queue = [];
      continue;
    }
    if (queue.length && count(queue[0].start, piece.end) > maxTokens) {
      emit();
      const previous = queue;
      queue = [];
      overlapTokens = 0;
      const previousEnd = previous.at(-1).end;
      for (let index = previous.length - 1; index >= 0; index -= 1) {
        const tail = previous[index];
        if (tail.protected) break;
        const candidateOverlap = count(tail.start, previousEnd);
        if (candidateOverlap > overlap || count(tail.start, piece.end) > maxTokens) break;
        queue.unshift(tail);
        overlapTokens = candidateOverlap;
      }
    }
    queue.push(piece);
  }
  emit();
  return chunks;
}