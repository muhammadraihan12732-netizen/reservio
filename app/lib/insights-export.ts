/**
 * Pembentuk berkas ekspor insights (JSON/CSV) — modul murni yang dipakai
 * server (API) dan fallback demo di browser. Aman dari formula injection.
 */

export type ExportFormat = "json" | "csv";
export type ExportScope = "all" | "bookings" | "services" | "customers" | "reviews" | "media";

export type ExportColumn = { key: string; label: string };

export type ExportDataset = {
  scope: ExportScope;
  range: { from: string | null; to: string | null };
  columns: ExportColumn[];
  rows: Array<Record<string, string | number | null>>;
  generatedAt: string;
  mode: "live" | "demo";
};

export type ExportFile = {
  filename: string;
  contentType: string;
  body: string;
  byteLength: number;
};

export const EXPORT_SCOPE_LABELS: Record<ExportScope, string> = {
  all: "Semua data",
  bookings: "Booking",
  services: "Layanan",
  customers: "Pelanggan",
  reviews: "Ulasan",
  media: "Media",
};

const ITEM_COLUMNS: ExportColumn[] = [
  { key: "type", label: "Tipe" },
  { key: "title", label: "Judul" },
  { key: "subtitle", label: "Subjudul" },
  { key: "status", label: "Status" },
  { key: "amount", label: "Nominal" },
  { key: "date", label: "Tanggal" },
  { key: "description", label: "Deskripsi" },
];

const MEDIA_COLUMNS: ExportColumn[] = [
  { key: "name", label: "Nama Berkas" },
  { key: "kind", label: "Jenis" },
  { key: "mime", label: "MIME" },
  { key: "sizeBytes", label: "Ukuran (byte)" },
  { key: "createdAt", label: "Tanggal" },
  { key: "source", label: "Sumber" },
  { key: "description", label: "Deskripsi" },
  { key: "url", label: "URL" },
];

/** Netralkan formula injection pada sel CSV (sama seperti prinsip ekspor laporan lama). */
export function safeCsvCell(value: string | number | null | undefined): string | number {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? value : "";
  const s = String(value);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

function escapeCsv(value: string | number): string {
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV dengan BOM UTF-8 (Excel Indonesia) dan CRLF. */
export function toSafeCsv(columns: ExportColumn[], rows: Array<Record<string, string | number | null>>): string {
  const header = columns.map((c) => escapeCsv(c.label)).join(",");
  const lines = [header];
  for (const row of rows) {
    lines.push(columns.map((c) => escapeCsv(safeCsvCell(row[c.key] ?? null))).join(","));
  }
  return "\uFEFF" + lines.join("\r\n");
}

export function buildExportFilename(scope: ExportScope, format: ExportFormat, generatedAt: string): string {
  const d = new Date(generatedAt);
  const ymd = Number.isNaN(d.getTime())
    ? "export"
    : `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
  return `reservio-insights-${scope}-${ymd}.${format}`;
}

export function buildExportFile(dataset: ExportDataset, format: ExportFormat): ExportFile {
  const filename = buildExportFilename(dataset.scope, format, dataset.generatedAt);
  if (format === "csv") {
    const body = toSafeCsv(dataset.columns, dataset.rows) + "\r\n";
    return {
      filename,
      contentType: "text/csv; charset=utf-8",
      body,
      byteLength: new TextEncoder().encode(body).byteLength,
    };
  }
  const payload = {
    app: "Reservio Insights v5",
    generatedAt: dataset.generatedAt,
    mode: dataset.mode,
    scope: dataset.scope,
    scopeLabel: EXPORT_SCOPE_LABELS[dataset.scope],
    range: dataset.range,
    count: dataset.rows.length,
    columns: dataset.columns,
    rows: dataset.rows,
  };
  const body = JSON.stringify(payload, null, 2);
  return {
    filename,
    contentType: "application/json; charset=utf-8",
    body,
    byteLength: new TextEncoder().encode(body).byteLength,
  };
}

export function columnsForScope(scope: ExportScope): ExportColumn[] {
  return scope === "media" ? MEDIA_COLUMNS : ITEM_COLUMNS;
}

/** Membentuk dataset ekspor dari item insights generik (dipakai mode demo & server). */
export function datasetFromItems(
  items: Array<{
    type: string;
    title: string;
    subtitle: string;
    description: string;
    status: string;
    amount: number | null;
    date: string;
  }>,
  scope: ExportScope,
  generatedAt: string,
  range: { from: string | null; to: string | null },
  mode: "live" | "demo",
): ExportDataset {
  const filtered = scope === "all" || scope === "media" ? items : items.filter((i) => i.type === scope);
  return {
    scope,
    range,
    columns: ITEM_COLUMNS,
    rows: filtered.map((i) => ({
      type: i.type,
      title: i.title,
      subtitle: i.subtitle,
      status: i.status,
      amount: i.amount,
      date: i.date,
      description: i.description,
    })),
    generatedAt,
    mode,
  };
}

export function datasetFromMedia(
  media: Array<{
    name: string;
    kind: string;
    mime: string;
    sizeBytes: number | null;
    createdAt: string;
    source: string;
    description?: string;
    url?: string | null;
  }>,
  generatedAt: string,
  range: { from: string | null; to: string | null },
  mode: "live" | "demo",
): ExportDataset {
  return {
    scope: "media",
    range,
    columns: MEDIA_COLUMNS,
    rows: media.map((m) => ({
      name: m.name,
      kind: m.kind,
      mime: m.mime,
      sizeBytes: m.sizeBytes,
      createdAt: m.createdAt,
      source: m.source,
      description: m.description ?? "",
      url: m.url ?? "",
    })),
    generatedAt,
    mode,
  };
}
