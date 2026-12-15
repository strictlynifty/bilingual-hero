export type TextRun =
  | { type: "text"; text: string }
  | { type: "break" }
  | { type: "italic"; children: TextRun[] }
  | { type: "bold"; children: TextRun[] };

/** Turn allowlisted markup into runs. Any other tag, including <img>, is text. */
export function tokenizeSubtitle(input: string): TextRun[] {
  const text = input.replace(/<br\s*\/?>/gi, "\n");
  const root: TextRun[] = [];
  const stack: Array<{ type: "italic" | "bold"; children: TextRun[] }> = [];
  const current = () => (stack.length ? stack[stack.length - 1].children : root);
  let buffer = "";

  const flush = () => {
    if (!buffer) return;
    const parts = buffer.split("\n");
    parts.forEach((part, index) => {
      if (part) current().push({ type: "text", text: part });
      if (index < parts.length - 1) current().push({ type: "break" });
    });
    buffer = "";
  };

  for (let i = 0; i < text.length; i++) {
    if (text[i] === "<") {
      const match = text.slice(i).match(/^<\/?(i|b)\s*>/i);
      if (match) {
        flush();
        const type = match[1].toLowerCase() === "i" ? "italic" : "bold";
        if (!match[0].startsWith("</")) {
          const node: TextRun = type === "italic"
            ? { type: "italic", children: [] }
            : { type: "bold", children: [] };
          current().push(node);
          if (node.type === "italic" || node.type === "bold") stack.push(node);
        } else {
          const fromEnd = [...stack].reverse().findIndex((item) => item.type === type);
          if (fromEnd >= 0) stack.splice(stack.length - 1 - fromEnd);
          else buffer += match[0];
        }
        i += match[0].length - 1;
        continue;
      }
    }
    buffer += text[i];
  }
  flush();
  return root;
}

export function runsToPlain(runs: TextRun[]): string {
  return runs.map((run) => {
    if (run.type === "text") return run.text;
    if (run.type === "break") return "\n";
    return runsToPlain(run.children);
  }).join("");
}

export function runsContainTag(runs: TextRun[], tag: string): boolean {
  return runs.some((run) => {
    if (run.type === "text") return run.text.toLowerCase().includes(`<${tag}`);
    if (run.type === "break") return false;
    return runsContainTag(run.children, tag);
  });
}
