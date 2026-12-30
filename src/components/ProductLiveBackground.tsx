"use client";

import { useEffect, useRef } from "react";

/**
 * Live-animated canvas backdrop crafted specifically for the Product Catalogue
 * and Product Detail pages: flowing emerald-teal-lime silk energy waves +
 * rotating faint geometric precision hexagons (NO stray dots).
 */
export function ProductLiveBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let t = 0;

    interface HexShape {
      x: number;
      y: number;
      r: number;
      rot: number;
      rotSpeed: number;
      vx: number;
      vy: number;
      alpha: number;
      hue: "emerald" | "lime" | "forest";
    }

    const hexagons: HexShape[] = Array.from({ length: 10 }, (_, i) => ({
      x: (i * 0.13 + 0.08) % 1,
      y: (i * 0.27 + 0.14) % 1,
      r: 34 + (i % 4) * 26,
      rot: (i * Math.PI) / 5,
      rotSpeed: (i % 2 === 0 ? 1 : -1) * (0.0012 + (i % 3) * 0.0004),
      vx: (i % 2 === 0 ? 1 : -1) * 0.000045,
      vy: -0.000035 - (i % 3) * 0.000018,
      alpha: 0.08 + (i % 3) * 0.025,
      hue: i % 3 === 0 ? "lime" : i % 3 === 1 ? "emerald" : "forest",
    }));

    function resize() {
      if (!canvas || !ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawHex(x: number, y: number, r: number, rot: number, strokeStyle: string) {
      if (!ctx) return;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = rot + (i * Math.PI) / 3;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }

    function drawWave(
      baseYRatio: number,
      amp: number,
      freq: number,
      speed: number,
      phase: number,
      colorTop: string,
      colorBot: string
    ) {
      if (!ctx) return;
      const baseY = height * baseYRatio;
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width + 24; x += 24) {
        const y =
          baseY +
          Math.sin(x * freq + t * speed + phase) * amp +
          Math.cos(x * freq * 0.55 - t * speed * 0.7) * (amp * 0.45);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, height);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, baseY - amp, 0, height);
      grad.addColorStop(0, colorTop);
      grad.addColorStop(1, colorBot);
      ctx.fillStyle = grad;
      ctx.fill();
    }

    function drawWaveStroke(
      baseYRatio: number,
      amp: number,
      freq: number,
      speed: number,
      phase: number,
      strokeColor: string,
      lineWidth: number
    ) {
      if (!ctx) return;
      const baseY = height * baseYRatio;
      ctx.beginPath();
      for (let x = 0; x <= width + 18; x += 18) {
        const y =
          baseY +
          Math.sin(x * freq + t * speed + phase) * amp +
          Math.cos(x * freq * 0.55 - t * speed * 0.7) * (amp * 0.45);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }

    function render() {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      // Soft botanical canvas gradient
      const bg = ctx.createLinearGradient(0, 0, width, height);
      bg.addColorStop(0, "#f2faf5");
      bg.addColorStop(0.5, "#e7f4ec");
      bg.addColorStop(1, "#dff0e6");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      // Soft glowing corner washes (zero harsh dots)
      const g1 = ctx.createRadialGradient(
        width * (0.14 + Math.sin(t * 0.28) * 0.04),
        height * 0.16,
        20,
        width * 0.14,
        height * 0.16,
        Math.max(width, height) * 0.45
      );
      g1.addColorStop(0, "rgba(16, 185, 129, 0.18)");
      g1.addColorStop(1, "rgba(16, 185, 129, 0)");
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, width, height);

      const g2 = ctx.createRadialGradient(
        width * (0.86 + Math.cos(t * 0.24) * 0.04),
        height * 0.3,
        20,
        width * 0.86,
        height * 0.3,
        Math.max(width, height) * 0.42
      );
      g2.addColorStop(0, "rgba(160, 203, 58, 0.2)");
      g2.addColorStop(1, "rgba(160, 203, 58, 0)");
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, width, height);

      // Floating rotating precision engineering hexagons
      for (const h of hexagons) {
        if (!prefersReduced) {
          h.x += h.vx;
          h.y += h.vy;
          h.rot += h.rotSpeed;
          if (h.y < -0.15) h.y = 1.15;
          if (h.x < -0.12) h.x = 1.12;
          if (h.x > 1.12) h.x = -0.12;
        }
        const color =
          h.hue === "lime"
            ? `rgba(142, 184, 44, ${h.alpha + 0.04})`
            : h.hue === "emerald"
            ? `rgba(16, 185, 129, ${h.alpha + 0.03})`
            : `rgba(14, 122, 77, ${h.alpha})`;
        drawHex(h.x * width, h.y * height, h.r, h.rot, color);
        drawHex(h.x * width, h.y * height, h.r * 0.56, -h.rot * 0.8, color);
      }

      // Layered silky aurora waves flowing along lower viewport
      drawWave(
        0.56,
        34,
        0.0024,
        0.55,
        0,
        "rgba(16, 185, 129, 0.085)",
        "rgba(14, 122, 77, 0.04)"
      );
      drawWaveStroke(0.56, 34, 0.0024, 0.55, 0, "rgba(16, 185, 129, 0.22)", 1.5);

      drawWave(
        0.69,
        42,
        0.0019,
        -0.42,
        1.8,
        "rgba(160, 203, 58, 0.1)",
        "rgba(16, 185, 129, 0.04)"
      );
      drawWaveStroke(0.69, 42, 0.0019, -0.42, 1.8, "rgba(160, 203, 58, 0.28)", 1.4);

      drawWave(
        0.82,
        28,
        0.0031,
        0.68,
        3.2,
        "rgba(7, 41, 29, 0.065)",
        "rgba(7, 41, 29, 0.02)"
      );
      drawWaveStroke(0.82, 28, 0.0031, 0.68, 3.2, "rgba(14, 122, 77, 0.2)", 1.25);

      if (!prefersReduced) {
        t += 0.016;
        rafId = window.requestAnimationFrame(render);
      }
    }

    resize();
    render();
    window.addEventListener("resize", resize);

    return () => {
      window.removeEventListener("resize", resize);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-[5] overflow-hidden pointer-events-none select-none print:hidden"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
      {/* Ultra-fine fading architectural engineering grid overlay */}
      <div className="absolute inset-0 ipixel-arch-grid opacity-80" />
    </div>
  );
}
