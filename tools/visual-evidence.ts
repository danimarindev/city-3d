import { readFileSync } from "node:fs";

// GitHub inserts either Markdown images or HTML when screenshots are pasted.
function screenshot(cell: string) {
  return cell.match(/!\[[^\]]*\]\((https:\/\/[^\s)]+)/i)?.[1]
    ?? cell.match(/<img\b[^>]*\bsrc=["'](https:\/\/[^"']+)/i)?.[1];
}

export function hasVisualEvidence(body: string) {
  const lines = body.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/);
  if (lines.some((line) => /^(?:No visual change|Sin cambios visuales)\b[ .:–—-]+\p{L}/iu.test(line.trim()))) return true;
  return lines.some((line) => {
    const cells = line.trim().split("|");
    if (cells.length !== 5) return false;
    const before = screenshot(cells[2]), after = screenshot(cells[3]);
    return !!before && !!after && before !== after;
  });
}

if (import.meta.main) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH!, "utf8"));
  if (!hasVisualEvidence(event.pull_request.body ?? "")) {
    console.error("Add distinct Before and After images to the same row of the PR template or explain why with ‘No visual change — …’.");
    process.exitCode = 1;
  }
}
