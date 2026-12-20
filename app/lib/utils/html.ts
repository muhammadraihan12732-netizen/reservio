const MAP: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(input: unknown): string {
  return String(input ?? "").replace(/[&<>"']/g, (c) => MAP[c]!);
}

/** Ganti {{variabel}} dengan nilai (opsional di-escape untuk HTML). */
export function interpolate(template: string, vars: Record<string, string | number>, escape = false): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const v = vars[key];
    if (v === undefined || v === null) return "";
    return escape ? escapeHtml(v) : String(v);
  });
}
