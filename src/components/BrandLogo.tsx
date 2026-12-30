import React from "react";

interface BrandLogoProps {
  inverted?: boolean;
  variant?: "default" | "sand";
  subtitle?: string;
  size?: "sm" | "md" | "lg";
}

export function BrandLogo({
  inverted = false,
  variant = "default",
  subtitle,
  size = "md",
}: BrandLogoProps) {
  const sizeClass =
    size === "lg"
      ? "text-[34px] sm:text-[42px]"
      : size === "sm"
      ? "text-[22px] sm:text-[24px]"
      : "text-[26px] sm:text-[28px]";
  const textColor =
    variant === "sand"
      ? "#dfc18b"
      : inverted
      ? "#ffffff"
      : "#07291d";
  const subColor =
    variant === "sand"
      ? "rgba(223,193,139,0.88)"
      : inverted
      ? "rgba(195,232,208,0.85)"
      : "rgba(14,122,77,0.85)";

  return (
    <span className="inline-flex flex-col items-start leading-none select-none">
      <span
        className={`${sizeClass} font-extrabold tracking-tight leading-none`}
        style={{ color: textColor }}
      >
        Rent
      </span>
      {subtitle && (
        <span
          className="text-[9px] font-semibold uppercase tracking-[0.18em] mt-1 pl-0.5"
          style={{ color: subColor }}
        >
          {subtitle}
        </span>
      )}
    </span>
  );
}
