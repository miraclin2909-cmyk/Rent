"use client";

import {
  CheckCircle2,
  Cpu,
  Gauge,
  Layers,
  ShieldCheck,
  Wrench,
  X,
} from "lucide-react";

export interface FeatureItem {
  id?: string;
  iconName?: string | null;
  title: string;
  description?: string | null;
}

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Cpu,
  ShieldCheck,
  Layers,
  Gauge,
  Wrench,
  CheckCircle2,
};

export function ProductFeaturesList({ features }: { features: FeatureItem[] }) {
  const list =
    features && features.length > 0
      ? features
      : [{ iconName: "CheckCircle2", title: "<FEATURES>", description: "<PRODUCT_DESCRIPTION>" }];

  return (
    <ul className="divide-y divide-black/[0.08]">
      {list.map((feat, idx) => {
        const Icon = (feat.iconName && ICON_MAP[feat.iconName]) || CheckCircle2;
        return (
          <li key={feat.id ?? idx} className="flex items-start gap-3.5 py-3.5">
            <span className="mt-0.5 inline-flex items-center justify-center w-8 h-8 rounded-md bg-[#5fd194]/20 text-[#0f4d32] shrink-0">
              <Icon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-medium text-[#0b2e22]">{feat.title}</p>
              {feat.description && (
                <p className="text-[13px] text-[#4c695b] mt-0.5">{feat.description}</p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

interface ProductFeaturesModalProps {
  open: boolean;
  productName: string;
  features: FeatureItem[];
  onClose: () => void;
}

export function ProductFeaturesModal({
  open,
  productName,
  features,
  onClose,
}: ProductFeaturesModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-features-modal-title"
    >
      <div className="corner-card w-full max-w-lg rounded-md overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-black/10 bg-[#f2f7f4]">
          <div>
            <p className="text-[11px] uppercase tracking-[0.12em] text-[#136c45] font-semibold">
              {productName}
            </p>
            <h3
              id="product-features-modal-title"
              className="text-[19px] font-semibold text-[#0b2e22]"
            >
              Product Features
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center border border-black/10 bg-white hover:border-black/30 cursor-pointer"
            aria-label="Close features dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-2 max-h-[60vh] overflow-y-auto">
          <ProductFeaturesList features={features} />
        </div>

        <div className="px-6 py-4 border-t border-black/10 bg-[#f2f7f4] flex justify-end">
          <button type="button" onClick={onClose} className="btn-primary !py-2 !px-6">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
