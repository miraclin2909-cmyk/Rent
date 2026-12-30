"use client";

import { Plus, Ruler, Trash2 } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import {
  computeDailyRentalRateForSize,
  type DimensionOption,
  type ProductDimensionConfig,
} from "@/lib/product-dimensions";

export function AdminDimensionsEditor({
  value,
  onChange,
}: {
  value: ProductDimensionConfig;
  onChange: (next: ProductDimensionConfig) => void;
}) {
  function handleAddOption() {
    const newId = `dim-${Date.now().toString(36)}-${value.options.length + 1}`;
    onChange({
      allowCustom: false,
      options: [
        ...value.options,
        { id: newId, width: 2, height: 3, unit: "ft" },
      ],
    });
  }

  function handleUpdateOption(index: number, patch: Partial<DimensionOption>) {
    const nextOptions = value.options.map((opt, idx) =>
      idx === index ? { ...opt, ...patch } : opt
    );
    onChange({ allowCustom: false, options: nextOptions });
  }

  function handleRemoveOption(index: number) {
    onChange({
      allowCustom: false,
      options: value.options.filter((_, idx) => idx !== index),
    });
  }

  return (
    <div className="corner-card rounded-md bg-white p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Ruler className="w-4 h-4 text-[#8a6526]" />
          <h2 className="text-[16px] font-semibold">Screen Dimensions</h2>
        </div>
        <button
          type="button"
          onClick={handleAddOption}
          className="btn-secondary !py-1.5 !px-3 !text-[12px] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Dimension
        </button>
      </div>

      {value.options.length === 0 ? (
        <p className="text-[13px] text-[#5b6878]">
          No standard dimensions configured yet. Click <strong>Add Dimension</strong> to set this product&rsquo;s dimension (e.g. 2 × 3 ft).
        </p>
      ) : (
        <div className="space-y-2.5">
          <div className="hidden sm:grid sm:grid-cols-12 gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#5b6878] px-1">
            <span className="col-span-3">Width</span>
            <span className="col-span-3">Height</span>
            <span className="col-span-2">Unit</span>
            <span className="col-span-3">Label (Optional)</span>
            <span className="col-span-1 text-right">Remove</span>
          </div>
          {value.options.map((opt, idx) => (
            <div
              key={opt.id || idx}
              className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-center rounded-md border border-black/10 bg-[#fafbfc] p-2.5 sm:p-2"
            >
              <div className="sm:col-span-3">
                <label className="block sm:hidden text-[10.5px] font-semibold text-[#5b6878] mb-0.5">
                  Width
                </label>
                <input
                  type="number"
                  required
                  min={opt.unit === "ft" ? 0.01 : 1}
                  step="any"
                  value={opt.width}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    handleUpdateOption(idx, { width: Number.isFinite(num) ? num : 0 });
                  }}
                  placeholder="Width"
                  className="input-field !py-1.5 !text-[13px] bg-white"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block sm:hidden text-[10.5px] font-semibold text-[#5b6878] mb-0.5">
                  Height
                </label>
                <input
                  type="number"
                  required
                  min={opt.unit === "ft" ? 0.01 : 1}
                  step="any"
                  value={opt.height}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    handleUpdateOption(idx, { height: Number.isFinite(num) ? num : 0 });
                  }}
                  placeholder="Height"
                  className="input-field !py-1.5 !text-[13px] bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block sm:hidden text-[10.5px] font-semibold text-[#5b6878] mb-0.5">
                  Unit
                </label>
                <select
                  value={opt.unit}
                  onChange={(e) =>
                    handleUpdateOption(idx, {
                      unit: e.target.value === "mm" ? "mm" : "ft",
                    })
                  }
                  className="input-field !py-1.5 !text-[13px] bg-white"
                >
                  <option value="ft">ft</option>
                  <option value="mm">mm</option>
                </select>
              </div>
              <div className="col-span-1 sm:col-span-3">
                <label className="block sm:hidden text-[10.5px] font-semibold text-[#5b6878] mb-0.5">
                  Label (optional)
                </label>
                <input
                  type="text"
                  value={opt.label || ""}
                  onChange={(e) => handleUpdateOption(idx, { label: e.target.value })}
                  placeholder={`${opt.width} × ${opt.height} ${opt.unit}`}
                  className="input-field !py-1.5 !text-[13px] bg-white"
                />
              </div>
              <div className="col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => handleRemoveOption(idx)}
                  aria-label="Remove dimension option"
                  className="p-2 rounded border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {opt.width > 0 && opt.height > 0 && (
                <div className="col-span-2 sm:col-span-12 px-1 pt-1 flex items-center justify-between text-[11.5px] text-[#335446] border-t border-black/[0.06]">
                  <span>
                    {opt.width} × {opt.height} {opt.unit}
                  </span>
                  <span className="font-semibold text-[#0e7a4d]">
                    Auto Rental Rate: {formatCurrency(computeDailyRentalRateForSize(opt))} / day
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
