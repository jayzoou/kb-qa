import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { toString } from 'mdast-util-to-string';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { extractText, getDocumentProxy } from 'unpdf';

const parser = unified().use(remarkParse).use(remarkGfm);

function containsProtected(node) {
  return node.type === 'table' || node.type === 'code' ||
    Boolean(node.children?.some(containsProtected));
}

export function markdownSections(text) {
  const sections = [];
  let headingStack = [];
  let blocks = [];
  const flush = () => {
    if (blocks.length) sections.push({
      text, blocks, headingPath: headingStack.map(heading => heading.title), page: null,
    });
    blocks = [];
  };

  for (const node of parser.parse(text).children) {
    if (node.type === 'heading') {
      flush();
      headingStack = headingStack.filter(heading => heading.depth < node.depth);
      headingStack.push({ depth: node.depth, title: toString(node).trim() });
      continue;
    }
    const { start, end } = node.position;
    blocks.push({ start: start.offset, end: end.offset, protected: containsProtected(node) });
  }
  flush();
  return sections;
}

async function pdfSections(path) {
  const document = await getDocumentProxy(new Uint8Array(await readFile(path)));
  try {
    const { text: pages } = await extractText(document, { mergePages: false });
    const skippedPages = [];
    const sections = pages.flatMap((text, index) => {
      const page = index + 1;
      if (!text.trim()) {
        skippedPages.push(page);
        return [];
      }
      return [{ text, page, headingPath: [], blocks: [{ start: 0, end: text.length, protected: false }] }];
    });
    if (!sections.length) {
      throw new Error('PDF_NO_TEXT：抽取不到文本。请检查是否为扫描件或空白页，必要时先 OCR。');
    }
    return { sections, skippedPages };
  } finally {
    await document.loadingTask.destroy();
  }
}

export async function readDocument(path) {
  const ext = extname(path).toLowerCase();
  if (ext === '.pdf') return pdfSections(path);
  if (ext === '.md' || ext === '.markdown') {
    return { sections: markdownSections(await readFile(path, 'utf8')), skippedPages: [] };
  }
  throw new Error('支持 .pdf、.md 和 .markdown。');
}