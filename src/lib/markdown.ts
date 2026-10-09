/**
 * Minimal, dependency-free Markdown renderer.
 * Everything is HTML-escaped *before* markup is applied, so untrusted
 * runbook content can never inject markup into the incident console.
 */

function escapeHtml(input: string) {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHref(href: string) {
  const trimmed = href.trim();
  if (/^(https?:\/\/|mailto:|\/|#)/i.test(trimmed)) return trimmed;
  return "#";
}

function inline(raw: string) {
  let text = escapeHtml(raw);
  // code spans first so their content is not further processed
  const codes: string[] = [];
  text = text.replace(/`([^`]+)`/g, (_m, code: string) => {
    codes.push(code);
    return `\u0000${codes.length - 1}\u0000`;
  });
  text = text.replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (_m, label: string, href: string) =>
      `<a href="${safeHref(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`,
  );
  text = text
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
    .replace(/~~([^~]+)~~/g, "<del>$1</del>");
  text = text.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => `<code>${codes[Number(i)]}</code>`);
  return text;
}

export function renderMarkdown(source: string): string {
  const lines = (source ?? "").replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let index = 0;

  const flushList = (ordered: boolean, items: string[]) => {
    const tag = ordered ? "ol" : "ul";
    out.push(`<${tag}>`);
    for (const item of items) out.push(`<li>${item}</li>`);
    out.push(`</${tag}>`);
  };

  while (index < lines.length) {
    const line = lines[index];

    if (/^\s*```/.test(line)) {
      const lang = line.trim().replace(/^```/, "").slice(0, 20) || "shell";
      const buffer: string[] = [];
      index += 1;
      while (index < lines.length && !/^\s*```/.test(lines[index])) {
        buffer.push(lines[index]);
        index += 1;
      }
      index += 1;
      out.push(
        `<div class="md-code"><span class="md-code-lang">${escapeHtml(lang)}</span><pre><code>${escapeHtml(
          buffer.join("\n"),
        )}</code></pre></div>`,
      );
      continue;
    }

    if (!line.trim()) {
      index += 1;
      continue;
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1].length + 1;
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      index += 1;
      continue;
    }

    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      out.push("<hr />");
      index += 1;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const buffer: string[] = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        buffer.push(lines[index].replace(/^\s*>\s?/, ""));
        index += 1;
      }
      out.push(`<blockquote>${inline(buffer.join(" "))}</blockquote>`);
      continue;
    }

    // table
    if (/^\s*\|.+\|\s*$/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[index + 1] ?? "")) {
      const cells = (row: string) =>
        row
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
      const head = cells(line);
      index += 2;
      const body: string[][] = [];
      while (index < lines.length && /^\s*\|.+\|\s*$/.test(lines[index])) {
        body.push(cells(lines[index]));
        index += 1;
      }
      out.push(
        `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body
          .map((row) => `<tr>${row.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table>`,
      );
      continue;
    }

    const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(line);
    const ordered = /^(\s*)\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || ordered) {
      const isOrdered = Boolean(ordered);
      const items: string[] = [];
      while (index < lines.length) {
        const current = lines[index];
        const m = isOrdered
          ? /^(\s*)\d+[.)]\s+(.*)$/.exec(current)
          : /^(\s*)[-*+]\s+(.*)$/.exec(current);
        if (!m) break;
        const task = /^\[( |x|X)\]\s+(.*)$/.exec(m[2]);
        if (task) {
          const done = task[1].toLowerCase() === "x";
          items.push(
            `<span class="md-task${done ? " is-done" : ""}"><span class="md-check" aria-hidden="true">${
              done ? "✓" : ""
            }</span>${inline(task[2])}</span>`,
          );
        } else {
          items.push(inline(m[2]));
        }
        index += 1;
      }
      flushList(isOrdered, items);
      continue;
    }

    // paragraph
    const paragraph: string[] = [];
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^\s*(```|#{1,4}\s|>|[-*+]\s|\d+[.)]\s|\|)/.test(lines[index])
    ) {
      paragraph.push(lines[index]);
      index += 1;
    }
    out.push(`<p>${inline(paragraph.join(" "))}</p>`);
  }

  return out.join("\n");
}

/** Extract `- [ ]` checklist items so a runbook can be executed as a live run. */
export function parseRunSteps(source: string) {
  const steps: { text: string; done: boolean; doneAt: string | null }[] = [];
  const lines = (source ?? "").replace(/\r\n/g, "\n").split("\n");
  let inFence = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = /^\s*[-*+]\s+\[( |x|X)\]\s+(.+)$/.exec(line);
    if (match) {
      steps.push({
        text: match[2].trim(),
        done: match[1].toLowerCase() === "x",
        doneAt: null,
      });
    }
  }
  return steps;
}

export function readingTime(source: string) {
  const words = (source ?? "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}
