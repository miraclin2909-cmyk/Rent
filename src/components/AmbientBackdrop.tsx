"use client";

import { usePathname } from "next/navigation";

export function AmbientBackdrop() {
  const pathname = usePathname();
  const isAdmin = pathname?.startsWith("/admin") ?? false;

  if (isAdmin) {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none print:hidden"
        style={{
          background:
            "linear-gradient(155deg, #faf6ee 0%, #f3ecdf 50%, #ece3d1 100%)",
        }}
      >
        {/* Fine midnight-navy architectural grid fading toward edges */}
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(11, 25, 44, 0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(11, 25, 44, 0.05) 1px, transparent 1px)",
            backgroundSize: "64px 64px",
            maskImage:
              "radial-gradient(ellipse 85% 75% at 50% 45%, #000 35%, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 85% 75% at 50% 45%, #000 35%, transparent 100%)",
          }}
        />
        {/* Soft drifting navy & champagne-sand ambient orbs */}
        <div
          className="absolute -top-40 -left-32 w-[620px] h-[620px] rounded-full blur-[120px] opacity-40 animate-aurora-a"
          style={{
            background:
              "radial-gradient(circle, rgba(22, 48, 82, 0.28) 0%, rgba(22, 48, 82, 0) 70%)",
          }}
        />
        <div
          className="absolute top-[20%] -right-40 w-[560px] h-[560px] rounded-full blur-[120px] opacity-55 animate-aurora-b"
          style={{
            background:
              "radial-gradient(circle, rgba(212, 175, 108, 0.34) 0%, rgba(212, 175, 108, 0) 70%)",
          }}
        />
        <div
          className="absolute -bottom-48 left-[30%] w-[640px] h-[640px] rounded-full blur-[130px] opacity-35 animate-aurora-c"
          style={{
            background:
              "radial-gradient(circle, rgba(11, 25, 44, 0.2) 0%, rgba(11, 25, 44, 0) 70%)",
          }}
        />
        <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#c69c53]/55 to-transparent" />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none print:hidden"
    >
      {/* Subtle architectural engineering hairline grid (fades softly toward edges, zero dots) */}
      <div className="absolute inset-0 ipixel-arch-grid" />

      {/* Slowly drifting luminous emerald, jade, and logo-lime aurora orbs */}
      <div
        className="absolute -top-40 -left-32 w-[620px] h-[620px] rounded-full blur-[110px] opacity-40 animate-aurora-a"
        style={{
          background:
            "radial-gradient(circle, rgba(16, 185, 129, 0.36) 0%, rgba(16, 185, 129, 0) 70%)",
        }}
      />
      <div
        className="absolute top-[18%] -right-40 w-[560px] h-[560px] rounded-full blur-[120px] opacity-40 animate-aurora-b"
        style={{
          background:
            "radial-gradient(circle, rgba(160, 203, 58, 0.34) 0%, rgba(160, 203, 58, 0) 70%)",
        }}
      />
      <div
        className="absolute -bottom-48 left-[28%] w-[680px] h-[680px] rounded-full blur-[130px] opacity-35 animate-aurora-c"
        style={{
          background:
            "radial-gradient(circle, rgba(14, 122, 77, 0.32) 0%, rgba(14, 122, 77, 0) 70%)",
        }}
      />

      {/* Crisp thin emerald-to-lime top ambient edge highlight */}
      <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#10b981]/50 to-transparent" />
    </div>
  );
}
