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
  // Only pictures stored here: one from elsewhere would tell its owner who reads the page and when.
  // The size after the "#" keeps the place free, so the text does not jump when the picture arrives.
  text = text.replace(
    /!\[([^\]]*)\]\((\/api\/files\/[0-9a-f-]{36})(?:#([1-9]\d{0,4})x([1-9]\d{0,4}))?\)/g,
    (_m, alt: string, src: string, width?: string, height?: string) =>
      `<a class="md-image" href="${src}" target="_blank" rel="noopener noreferrer"${width ? ` style="--w:${width};--h:${height}"` : ""}><img src="${src}" alt="${alt}" loading="lazy" decoding="async" /></a>`,
  );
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

/** One step of a run: it stands inside a button, so links are reduced to their text. */
export function stepHtml(text: string): string {
  return inline(text.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1"));
}

/** The first words of a note stand in for the title nobody typed. */
export function noteTitle(body: string): string {
  const line = body.split("\n").find((candidate) => !/^\s*```/.test(candidate) && candidate.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/[#>*`\-[\]\s]/g, "") !== "") ?? "";
  const text = line
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:#{1,4}|>|[-*+]|\d+[.)])\s+/, "")
    .replace(/^\[[ xX]\]\s+/, "")
    .replace(/[*`~]/g, "")
    .trim();
  return text.length > 80 ? `${text.slice(0, 80).replace(/\s+\S*$/, "")}…` : text;
}

/** The text under a title: a first line that became the title would stand there twice. */
export function noteBody(title: string, body: string): string {
  const first = /^\s*(\S.*)\n?/.exec(body);
  // A shortened title, a list, a table, code or a picture still says something the title does not.
  if (!first || title.endsWith("…") || title !== noteTitle(first[1]!) || /^(?:```|\||>|[-*+]\s|\d+[.)]\s)|\]\(/.test(first[1]!)) return body;
  return body.slice(first[0].length);
}

/** Ticks or unticks the n-th `- [ ]` item, counted the way `renderMarkdown` numbers them. */
export function toggleTask(source: string, index: number): string {
  let at = -1;
  let fenced = false;
  return source
    .split("\n")
    .map((line) => {
      if (/^\s*```/.test(line)) fenced = !fenced;
      const item = fenced ? null : /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\]\s+.*)$/.exec(line);
      if (!item) return line;
      at += 1;
      return at === index ? `${item[1]}${item[2] === " " ? "x" : " "}${item[3]}` : line;
    })
    .join("\n");
}

const anchorOf = (count: number) => `part-${count}`;

/** The headings of a text, for a table of contents next to it. */
export function outline(source: string): { id: string; level: number; text: string }[] {
  let count = 0;
  let fenced = false;
  return source.replace(/\r\n/g, "\n").split("\n").flatMap((line) => {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const heading = fenced ? null : /^(#{1,4})\s+(.*)$/.exec(line);
    if (!heading) return [];
    count += 1;
    return [{ id: anchorOf(count), level: heading[1]!.length, text: heading[2]!.replace(/[*`~]/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") }];
  });
}

const CALLOUTS = ["note", "tip", "important", "warning", "caution"] as const;
export type CalloutLabels = Record<(typeof CALLOUTS)[number], string>;

export function calloutLabels(t: (key: string) => string): CalloutLabels {
  return { note: t("rb.callout.note"), tip: t("rb.callout.tip"), important: t("rb.callout.important"), warning: t("rb.callout.warning"), caution: t("rb.callout.caution") };
}

/** `labels` name the callouts ("> [!WARNING]") in the reader's language. */
export function renderMarkdown(source: string, labels?: CalloutLabels, options: { anchors?: boolean } = {}): string {
  const lines = (source ?? "").replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let index = 0;
  let headings = 0;

  const flushList = (ordered: boolean, items: string[], start: number, depth: number) => {
    const tag = ordered ? "ol" : "ul";
    out.push(`<${tag}${ordered && start !== 1 ? ` start="${start}"` : ""}${depth ? ` style="margin-left:${depth * 1.35}rem"` : ""}>`);
    for (const item of items) out.push(`<li>${item}</li>`);
    out.push(`</${tag}>`);
  };

  while (index < lines.length) {
    const line = lines[index];

    if (/^\s*```/.test(line)) {
      const indent = new RegExp(`^\\s{0,${/^\s*/.exec(line)![0].length}}`);
      const lang = line.trim().replace(/^```/, "").slice(0, 20) || "shell";
      const buffer: string[] = [];
      index += 1;
      while (index < lines.length && !/^\s*```/.test(lines[index])) {
        buffer.push(lines[index].replace(indent, ""));
        index += 1;
      }
      index += 1;
      out.push(
        `<div class="md-code"><span class="md-code-lang">${escapeHtml(lang)}</span><pre tabindex="0"><code>${escapeHtml(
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
      headings += 1;
      out.push(`<h${level}${options.anchors ? ` id="${anchorOf(headings)}"` : ""}>${inline(heading[2])}</h${level}>`);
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
      const kind = /^\[!(\w+)\]\s*/.exec(buffer[0]!);
      const callout = CALLOUTS.find((name) => name === kind?.[1]!.toLowerCase());
      if (callout) {
        buffer[0] = buffer[0]!.slice(kind![0].length);
        out.push(`<blockquote class="md-${callout}" role="note"><strong>${escapeHtml(labels?.[callout] ?? callout)}</strong><br />${inline(buffer.join(" ").trim())}</blockquote>`);
      } else out.push(`<blockquote>${inline(buffer.join(" "))}</blockquote>`);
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
        `<div class="md-table"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body
          .map((row) => `<tr>${row.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`)
          .join("")}</tbody></table></div>`,
      );
      continue;
    }

    const bullet = /^(\s*)[-*+]\s+(.*)$/.exec(line);
    const ordered = /^(\s*)\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || ordered) {
      const isOrdered = Boolean(ordered);
      // Every level is a list of its own, so a numbered one goes on where it was interrupted.
      const depthOf = (space: string) => Math.min(Math.round(space.replace(/\t/g, "   ").length / 3), 4);
      const depth = depthOf((bullet ?? ordered)![1]);
      const items: string[] = [];
      while (index < lines.length) {
        const current = lines[index];
        const m = isOrdered
          ? /^(\s*)\d+[.)]\s+(.*)$/.exec(current)
          : /^(\s*)[-*+]\s+(.*)$/.exec(current);
        if (!m || depthOf(m[1]) !== depth) break;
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
      flushList(isOrdered, items, Number.parseInt(line.trim(), 10), depth);
      continue;
    }

    // paragraph
    // Always takes the current line: a stray "|" or an indented "#" matches no
    // rule above, and skipping it here would never advance.
    const paragraph: string[] = [line];
    index += 1;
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
    const match = /^\s*(?:[-*+]|\d+[.)])\s+\[( |x|X)\]\s+(.+)$/.exec(line);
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
