"use client";

import { useState } from "react";
import { Printer } from "lucide-react";

export function PrintButton({ label = "Print / Save as PDF" }: { label?: string }) {
  const [showTip, setShowTip] = useState(false);

  function handlePrint() {
    setShowTip(true);
    try {
      window.print();
    } catch {
      // Sandboxed previews may block window.print(); inline tip guides user.
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-1 print:hidden">
      <button
        type="button"
        onClick={handlePrint}
        className="btn-secondary !py-2 !px-4 !text-[13px]"
      >
        <Printer className="w-4 h-4" />
        {label}
      </button>
      {showTip && (
        <span className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1 max-w-[290px] text-left">
          If no print dialog opened in this preview pane, press <strong>Ctrl+P</strong> (Windows) or{" "}
          <strong>Cmd+P</strong> (Mac) and select <strong>Save as PDF</strong>.
        </span>
      )}
    </span>
  );
}
