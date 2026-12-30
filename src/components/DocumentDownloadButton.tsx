"use client";

import { useState } from "react";
import { Download, Loader2 } from "lucide-react";

export function DocumentDownloadButton({
  pdfUrl,
  fallbackHref,
  filename,
  label = "Download PDF",
  className = "btn-primary !py-2 !px-4 !text-[13px] no-underline",
  iconSize = "w-4 h-4",
  showStatusHint = false,
}: {
  pdfUrl: string;
  fallbackHref: string;
  filename: string;
  label?: string;
  className?: string;
  iconSize?: string;
  showStatusHint?: boolean;
}) {
  const [downloading, setDownloading] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  async function handleDownload(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    setDownloading(true);
    setStatusNote(null);
    try {
      const res = await fetch(pdfUrl, { credentials: "include" });
      if (!res.ok) {
        const msg = await res
          .json()
          .then((d) => d.error)
          .catch(() => `HTTP ${res.status}`);
        setStatusNote(msg || "Unable to generate PDF.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      if (showStatusHint) {
        setStatusNote(
          "PDF generated! If your preview pane blocks automatic downloads, click 'Printable Sheet (A4)' and press Ctrl+P / Cmd+P → Save as PDF."
        );
      }
    } catch {
      setStatusNote(
        "Unable to trigger automatic download here. Use 'Printable Sheet (A4)' and press Ctrl+P / Cmd+P → Save as PDF."
      );
    } finally {
      setDownloading(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <a
        href={fallbackHref}
        onClick={handleDownload}
        aria-busy={downloading}
        className={className}
      >
        {downloading ? (
          <Loader2 className={`${iconSize} animate-spin shrink-0`} />
        ) : (
          <Download className={`${iconSize} shrink-0`} />
        )}
        <span>{downloading ? "Preparing..." : label}</span>
      </a>
      {statusNote && (
        <span className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 max-w-[300px] text-left print:hidden">
          {statusNote}
        </span>
      )}
    </span>
  );
}
