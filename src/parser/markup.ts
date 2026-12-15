/** Turn a cue's markup into a small allowlist: i, b, and newlines. */
export function normalizeMarkup(input: string): string {
  let text = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  text = text.replace(/\{\\an\d+\}/gi, "");
  text = text.replace(/<\/?(font|u|s|ruby|rt)[^>]*>/gi, "");
  text = text.replace(/<(?!\/?(?:i|b|br)\b)[^>]+>/gi, "");
  text = text.replace(/<br\s*\/?>/gi, "\n");
  text = text.replace(/<\/i>\s*<i>/gi, "");
  text = text.replace(/<\/b>\s*<b>/gi, "");
  return decodeBasicEntities(text).replace(/\n{3,}/g, "\n\n").trim();
}

export function decodeBasicEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

/** ASS override codes to the same allowlist. */
export function assTextToMarkup(input: string, italicStyle: boolean): string {
  let italic = italicStyle;
  let bold = false;
  let out = "";
  const open = () => {
    if (bold) out += "<b>";
    if (italic) out += "<i>";
  };
  const close = () => {
    if (italic) out += "</i>";
    if (bold) out += "</b>";
  };
  open();
  for (let i = 0; i < input.length; i++) {
    if (input[i] === "{" && input.indexOf("}", i + 1) > i) {
      const end = input.indexOf("}", i);
      const block = input.slice(i + 1, end);
      close();
      for (const part of block.split("\\").slice(1)) {
        if (/^i1/.test(part)) italic = true;
        else if (/^i0/.test(part)) italic = false;
        else if (/^b1/.test(part)) bold = true;
        else if (/^b0/.test(part)) bold = false;
      }
      open();
      i = end;
      continue;
    }
    if (input[i] === "\\" && (input[i + 1] === "N" || input[i + 1] === "n")) {
      out += "\n";
      i++;
      continue;
    }
    if (input[i] === "\\" && input[i + 1] === "h") {
      out += " ";
      i++;
      continue;
    }
    out += input[i];
  }
  close();
  return normalizeMarkup(out);
}
