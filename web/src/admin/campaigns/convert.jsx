// Client-side conversions of campaign bodies between formats. Markdown to HTML runs on the
// server (POST /api/campaigns/:id/content), every other conversion runs here.

function trimLines(str, removeEmptyLines) {
  const out = str.split('\n');
  for (let i = 0; i < out.length; i += 1) {
    const line = out[i].trim();
    if (removeEmptyLines) out[i] = line;
    else if (line === '') out[i] = '';
  }
  return out.join('\n').replace(/\n\s*\n\s*\n/g, '\n\n');
}

const INLINE_TAGS = new Set(['a', 'span', 'b', 'strong', 'em', 'i', 'u', 'code', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
const RAW_TAGS = new Set(['script', 'style', 'pre', 'textarea']);

function findTagEnd(html, start) {
  let quote = null;
  for (let j = start + 1; j < html.length; j += 1) {
    const ch = html[j];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === '\'') {
      quote = ch;
    } else if (ch === '>') {
      return j + 1;
    }
  }
  return html.length;
}

function tokenize(html) {
  const tokens = [];
  const n = html.length;
  let i = 0;
  while (i < n) {
    if (html[i] !== '<') {
      const next = html.indexOf('<', i);
      const stop = next === -1 ? n : next;
      tokens.push({ type: 'text', raw: html.slice(i, stop) });
      i = stop;
    } else if (html.startsWith('<!--', i)) {
      const end = html.indexOf('-->', i + 4);
      const stop = end === -1 ? n : end + 3;
      tokens.push({ type: 'other', raw: html.slice(i, stop) });
      i = stop;
    } else if (html[i + 1] === '!' || html[i + 1] === '?') {
      const stop = findTagEnd(html, i);
      tokens.push({ type: 'other', raw: html.slice(i, stop) });
      i = stop;
    } else {
      const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)/.exec(html.slice(i));
      if (!m) {
        tokens.push({ type: 'text', raw: '<' });
        i += 1;
      } else {
        const stop = findTagEnd(html, i);
        const raw = html.slice(i, stop);
        const name = m[2].toLowerCase();
        const closing = m[1] === '/';
        const selfClose = /\/>\s*$/.test(raw) || VOID_TAGS.has(name);
        tokens.push({ type: 'tag', raw, name, closing, selfClose });
        i = stop;
        if (!closing && !selfClose && RAW_TAGS.has(name)) {
          const close = new RegExp(`</${name}\\s*>`, 'i').exec(html.slice(i));
          const contentEnd = close ? i + close.index : n;
          if (contentEnd > i) tokens.push({ type: 'raw', raw: html.slice(i, contentEnd) });
          i = contentEnd;
        }
      }
    }
  }
  return tokens;
}

// Pretty-prints HTML with two-space indentation.
export function beautifyHTML(html) {
  const lines = [];
  let depth = 0;
  let buf = '';
  const pad = () => '  '.repeat(Math.max(0, depth));
  const flush = () => {
    const t = buf.replace(/\s+/g, ' ').trim();
    if (t) lines.push(pad() + t);
    buf = '';
  };
  tokenize(html || '').forEach((tk) => {
    if (tk.type === 'text') {
      buf += tk.raw;
    } else if (tk.type === 'raw') {
      flush();
      lines.push(tk.raw.replace(/^\n+|\s+$/g, ''));
    } else if (tk.type === 'other') {
      flush();
      lines.push(pad() + tk.raw.trim());
    } else if (INLINE_TAGS.has(tk.name)) {
      buf += tk.raw;
    } else if (tk.closing) {
      flush();
      depth -= 1;
      lines.push(pad() + tk.raw.trim());
    } else if (tk.selfClose) {
      flush();
      lines.push(pad() + tk.raw.trim());
    } else {
      flush();
      lines.push(pad() + tk.raw.trim());
      depth += 1;
    }
  });
  flush();
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const BLOCK_TAGS = new Set(['div', 'section', 'article', 'main', 'header', 'footer', 'aside', 'figure', 'fieldset',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'ul', 'ol', 'li', 'p', 'blockquote', 'pre',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

function isBlock(n) {
  return BLOCK_TAGS.has(n.tagName.toLowerCase()) || [...n.children].some((c) => BLOCK_TAGS.has(c.tagName.toLowerCase()));
}

function mdInline(node) {
  let out = '';
  node.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) {
      out += n.textContent.replace(/\s+/g, ' ');
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    const t = n.tagName.toLowerCase();
    if (t === 'strong' || t === 'b') out += `**${mdInline(n).trim()}**`;
    else if (t === 'em' || t === 'i') out += `*${mdInline(n).trim()}*`;
    else if (t === 'code') out += `\`${n.textContent}\``;
    else if (t === 'br') out += '  \n';
    else if (t === 'a') out += `[${mdInline(n).trim()}](${n.getAttribute('href') || ''})`;
    else if (t === 'img') out += `![${n.getAttribute('alt') || ''}](${n.getAttribute('src') || ''})`;
    else out += mdInline(n);
  });
  return out;
}

function mdBlock(node) {
  let out = '';
  node.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) {
      out += n.textContent.replace(/\s+/g, ' ').replace(/^\s+$/, '');
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    const t = n.tagName.toLowerCase();
    if (/^h[1-6]$/.test(t)) out += `\n${'#'.repeat(Number(t[1]))} ${mdInline(n).trim()}\n\n`;
    else if (t === 'p') out += `${mdInline(n).trim()}\n\n`;
    else if (t === 'hr') out += '\n---\n\n';
    else if (t === 'blockquote') out += `${mdBlock(n).trim().split('\n').map((l) => `> ${l}`).join('\n')}\n\n`;
    else if (t === 'pre') out += `\`\`\`\n${n.textContent.trim()}\n\`\`\`\n\n`;
    else if (t === 'ul' || t === 'ol') {
      [...n.children].forEach((li, i) => {
        out += `${t === 'ol' ? `${i + 1}.` : '-'} ${mdInline(li).trim()}\n`;
      });
      out += '\n';
    } else if (t === 'br') out += '\n\n';
    else if (t === 'img') out += `![${n.getAttribute('alt') || ''}](${n.getAttribute('src') || ''})\n\n`;
    else if (t === 'style' || t === 'script' || t === 'title' || t === 'head') out += '';
    else if (isBlock(n)) out += `${mdBlock(n).trim()}\n\n`;
    else out += mdInline(n);
  });
  return out;
}

export function htmlToMarkdown(html) {
  const div = document.createElement('div');
  div.innerHTML = html || '';
  return mdBlock(div).replace(/[^\S\n]+\n\n/g, '\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

function textWalk(node) {
  let out = '';
  node.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) {
      out += n.textContent.replace(/\s+/g, ' ');
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    const t = n.tagName.toLowerCase();
    if (t === 'style' || t === 'script' || t === 'title') return;
    if (t === 'br') out += '\n';
    else if (t === 'a') {
      const text = textWalk(n).trim();
      const href = n.getAttribute('href') || '';
      out += href && href !== text ? `${text} (${href})` : text;
    } else if (t === 'li') out += `- ${textWalk(n).trim()}\n`;
    else if (/^h[1-6]$/.test(t) || ['p', 'div', 'ul', 'ol', 'blockquote', 'tr', 'table'].includes(t)) out += `${textWalk(n).trim()}\n\n`;
    else out += textWalk(n);
  });
  return out;
}

// Converts HTML to plain text with links as "text (url)".
export function htmlToText(html) {
  const div = document.createElement('div');
  div.innerHTML = html || '';
  return trimLines(textWalk(div), true).trim();
}

// Converts Markdown to an email-builder document.
function markdownToVisual(markdown) {
  const lines = markdown.split('\n');
  const blocks = [];
  const idBase = Date.now();
  let textBuf = [];
  const createBlock = (type, props) => ({
    id: `block-${idBase + blocks.length}`,
    type,
    data: { props, style: { padding: { top: 16, bottom: 16, right: 24, left: 24 } } },
  });
  const flushText = () => {
    if (textBuf.length > 0) {
      blocks.push(createBlock('Text', { markdown: true, text: textBuf.join('\n') }));
      textBuf = [];
    }
  };
  lines.forEach((line) => {
    const heading = line.match(/^(#+)\s+(.*)/);
    if (heading) {
      flushText();
      blocks.push(createBlock('Heading', { text: heading[2], level: `h${Math.min(heading[1].length, 6)}` }));
      return;
    }
    const trimmed = line.trim();
    if (/^(=+|-+)$/.test(trimmed) && textBuf.length > 0) {
      const lastLine = textBuf.pop();
      if (lastLine.trim()) {
        flushText();
        blocks.push(createBlock('Heading', { text: lastLine, level: trimmed[0] === '=' ? 'h1' : 'h2' }));
        return;
      }
      textBuf.push(lastLine, line);
    } else {
      textBuf.push(line);
    }
  });
  flushText();
  return {
    root: { type: 'EmailLayout', data: { childrenIds: blocks.map((b) => b.id) } },
    ...Object.fromEntries(blocks.map((b) => [b.id, { type: b.type, data: b.data }])),
  };
}

const HTML_TYPES = ['richtext', 'html', 'visual'];

// Converts a body between content types. Returns {body, bodySource}. bodySource is set only for
// the visual type; its HTML body has to be rendered from it by the caller.
export function convertContent(body, from, to) {
  let out = body ?? '';
  let bodySource = null;
  if (HTML_TYPES.includes(from)) {
    const d = document.createElement('div');
    d.innerHTML = out;
    out = d.innerHTML.trim();
    if (to === 'plain') {
      out = htmlToText(out);
    } else if (to === 'markdown') {
      out = htmlToMarkdown(out);
    } else if (to === 'visual') {
      bodySource = JSON.stringify(markdownToVisual(htmlToMarkdown(out)));
    } else {
      out = beautifyHTML(out);
    }
  } else if (from === 'plain' && (to === 'richtext' || to === 'html')) {
    const esc = out.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    out = esc.replace(/\n/g, '<br>\n');
  } else if (to === 'visual') {
    bodySource = JSON.stringify(markdownToVisual(out));
  }
  return { body: out, bodySource };
}
