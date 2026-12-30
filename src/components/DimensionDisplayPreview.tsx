"use client";

import { useEffect, useRef, useState } from "react";
import { Grid3X3, Pause, Play, Maximize2 } from "lucide-react";
import {
  BASE_HEIGHT_FT,
  BASE_WIDTH_FT,
  MM_PER_FOOT,
  round2,
  type MeasurementUnit,
} from "@/lib/measurements";

interface DimensionDisplayPreviewProps {
  width: number;
  height: number;
  unit: MeasurementUnit;
  quantity?: number;
  productName?: string;
}

function formatMeasure(value: number, unit: MeasurementUnit): string {
  if (!Number.isFinite(value) || value <= 0) return `0 ${unit}`;
  if (unit === "mm") return `${Math.round(value).toLocaleString("en-IN")} mm`;
  const rounded = round2(value);
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(2)} ${unit}`;
}

function formatArea(widthMm: number, heightMm: number, unit: MeasurementUnit): string {
  if (widthMm <= 0 || heightMm <= 0) return "—";
  if (unit === "mm") {
    const sqM = (widthMm * heightMm) / 1_000_000;
    return `${sqM >= 1 ? sqM.toFixed(2) : sqM.toFixed(3)} m²`;
  }
  const sqFt = (widthMm / MM_PER_FOOT) * (heightMm / MM_PER_FOOT);
  return `${sqFt >= 10 ? sqFt.toFixed(1) : sqFt.toFixed(2)} sq ft`;
}

export function DimensionDisplayPreview({
  width,
  height,
  unit,
  quantity = 1,
  productName,
}: DimensionDisplayPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [playing, setPlaying] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showScale, setShowScale] = useState(true);

  const validInput = width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height);
  const widthMm = validInput ? (unit === "ft" ? width * MM_PER_FOOT : width) : BASE_WIDTH_FT * MM_PER_FOOT;
  const heightMm = validInput ? (unit === "ft" ? height * MM_PER_FOOT : height) : BASE_HEIGHT_FT * MM_PER_FOOT;

  const widthFt = widthMm / MM_PER_FOOT;
  const heightFt = heightMm / MM_PER_FOOT;
  const cols = Math.max(1, Math.round(widthFt / BASE_WIDTH_FT));
  const rows = Math.max(1, Math.round(heightFt / BASE_HEIGHT_FT));
  const aspectRatio = widthMm / Math.max(1, heightMm);

  const liveRef = useRef({
    targetW: widthMm,
    targetH: heightMm,
    curW: widthMm,
    curH: heightMm,
    unit,
    rawW: width,
    rawH: height,
    valid: validInput,
    quantity,
    playing,
    showGrid,
    showScale,
    cols,
    rows,
  });

  liveRef.current.targetW = widthMm;
  liveRef.current.targetH = heightMm;
  liveRef.current.unit = unit;
  liveRef.current.rawW = width;
  liveRef.current.rawH = height;
  liveRef.current.valid = validInput;
  liveRef.current.quantity = Math.max(1, quantity);
  liveRef.current.playing = playing;
  liveRef.current.showGrid = showGrid;
  liveRef.current.showScale = showScale;
  liveRef.current.cols = cols;
  liveRef.current.rows = rows;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let time = 0;
    let lastTs = performance.now();
    let cssW = 560;
    let cssH = 350;

    function resize() {
      if (!canvas || !container) return;
      const rect = container.getBoundingClientRect();
      cssW = Math.max(260, Math.floor(rect.width));
      cssH = Math.max(180, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    // Pre-seeded floating bokeh/light particles for the animated display video
    const particles = Array.from({ length: 28 }, (_, i) => ({
      x: ((i * 73) % 100) / 100,
      y: ((i * 41) % 100) / 100,
      r: 1.5 + (i % 4) * 1.15,
      speed: 0.04 + (i % 5) * 0.015,
      phase: i * 1.37,
      hue: i % 3 === 0 ? "#a0cb3a" : i % 3 === 1 ? "#34d399" : "#38bdf8",
    }));

    function drawRoundedRect(x: number, y: number, w: number, h: number, r: number) {
      const rr = Math.min(r, w / 2, h / 2);
      ctx!.beginPath();
      ctx!.moveTo(x + rr, y);
      ctx!.arcTo(x + w, y, x + w, y + h, rr);
      ctx!.arcTo(x + w, y + h, x, y + h, rr);
      ctx!.arcTo(x, y + h, x, y, rr);
      ctx!.arcTo(x, y, x + w, y, rr);
      ctx!.closePath();
    }

    function drawPill(cx: number, cy: number, text: string, accent = "#a0cb3a", fontSize = 11.5) {
      ctx!.save();
      ctx!.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const padX = 9;
      const metrics = ctx!.measureText(text);
      const pw = metrics.width + padX * 2;
      const ph = fontSize + 10;
      const px = cx - pw / 2;
      const py = cy - ph / 2;

      drawRoundedRect(px, py, pw, ph, ph / 2);
      ctx!.fillStyle = "rgba(4, 21, 15, 0.92)";
      ctx!.fill();
      ctx!.strokeStyle = accent;
      ctx!.lineWidth = 1.25;
      ctx!.stroke();

      ctx!.fillStyle = "#f4fbf7";
      ctx!.textAlign = "center";
      ctx!.textBaseline = "middle";
      ctx!.fillText(text, cx, cy + 0.5);
      ctx!.restore();
    }

    function drawHumanSilhouette(footX: number, floorY: number, pxHeight: number) {
      const h = Math.max(26, Math.min(130, pxHeight));
      const headR = h * 0.088;
      const torsoW = h * 0.19;

      ctx!.save();
      ctx!.fillStyle = "rgba(182, 232, 205, 0.42)";
      ctx!.strokeStyle = "rgba(160, 203, 58, 0.65)";
      ctx!.lineWidth = 1;

      // Head
      ctx!.beginPath();
      ctx!.arc(footX, floorY - h + headR, headR, 0, Math.PI * 2);
      ctx!.fill();
      ctx!.stroke();

      // Torso + legs silhouette
      const neckY = floorY - h + headR * 2.25;
      const hipY = floorY - h * 0.46;
      drawRoundedRect(footX - torsoW / 2, neckY, torsoW, hipY - neckY + 4, torsoW * 0.35);
      ctx!.fill();
      ctx!.stroke();

      const legW = torsoW * 0.36;
      drawRoundedRect(footX - torsoW * 0.44, hipY, legW, floorY - hipY, legW * 0.4);
      ctx!.fill();
      drawRoundedRect(footX + torsoW * 0.08, hipY, legW, floorY - hipY, legW * 0.4);
      ctx!.fill();

      // Small scale label
      ctx!.font = "600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx!.fillStyle = "rgba(182, 232, 205, 0.72)";
      ctx!.textAlign = "center";
      ctx!.fillText("5.8 ft", footX, floorY + 11);
      ctx!.restore();
    }

    function render(now: number) {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const s = liveRef.current;

      if (s.playing) {
        time += dt;
      }

      // Smoothly morph screen dimensions toward target input
      const lerp = 1 - Math.exp(-8 * dt);
      s.curW += (s.targetW - s.curW) * lerp;
      s.curH += (s.targetH - s.curH) * lerp;

      // 1. Dark Emerald Studio Stage Background
      const bg = ctx!.createRadialGradient(
        cssW * 0.46,
        cssH * 0.42,
        12,
        cssW * 0.5,
        cssH * 0.5,
        Math.max(cssW, cssH) * 0.78
      );
      bg.addColorStop(0, "#0d3a2a");
      bg.addColorStop(0.45, "#071f17");
      bg.addColorStop(1, "#030e0a");
      ctx!.fillStyle = bg;
      ctx!.fillRect(0, 0, cssW, cssH);

      // Animated subtle studio ambient spotlight beam
      const beamX = cssW * (0.35 + 0.3 * Math.sin(time * 0.38));
      const beam = ctx!.createRadialGradient(beamX, 0, 8, beamX, cssH * 0.45, cssW * 0.55);
      beam.addColorStop(0, "rgba(160, 203, 58, 0.14)");
      beam.addColorStop(0.5, "rgba(16, 185, 129, 0.05)");
      beam.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx!.fillStyle = beam;
      ctx!.fillRect(0, 0, cssW, cssH);

      // Perspective Studio Floor
      const floorY = cssH * 0.78;
      const floorGrad = ctx!.createLinearGradient(0, floorY - 12, 0, cssH);
      floorGrad.addColorStop(0, "rgba(8, 38, 28, 0)");
      floorGrad.addColorStop(0.3, "rgba(7, 32, 23, 0.8)");
      floorGrad.addColorStop(1, "rgba(3, 12, 9, 0.96)");
      ctx!.fillStyle = floorGrad;
      ctx!.fillRect(0, floorY - 12, cssW, cssH - floorY + 12);

      // Subtle floor perspective grid lines
      ctx!.save();
      ctx!.strokeStyle = "rgba(104, 214, 152, 0.09)";
      ctx!.lineWidth = 1;
      for (let i = -6; i <= 6; i++) {
        const topX = cssW * 0.46 + i * 28;
        const botX = cssW * 0.46 + i * 86;
        ctx!.beginPath();
        ctx!.moveTo(topX, floorY);
        ctx!.lineTo(botX, cssH);
        ctx!.stroke();
      }
      for (let r = 0; r < 4; r++) {
        const ry = floorY + (r * r * 6) + r * 8;
        if (ry > cssH) break;
        ctx!.beginPath();
        ctx!.moveTo(0, ry);
        ctx!.lineTo(cssW, ry);
        ctx!.stroke();
      }
      ctx!.restore();

      // Compute scaled display rectangle with dedicated safe margins:
      // - Top toolbar (~42px) + top width dimension arrow (~30px)
      // - Right vertical height pill (~68px) + optional human scale figure (~52px)
      const safeW = Math.max(10, s.curW);
      const safeH = Math.max(10, s.curH);
      const curRatio = safeW / safeH;

      const curHeightFt = safeH / MM_PER_FOOT;
      const showHuman = s.showScale && s.valid && curHeightFt >= 1.5;

      const leftMargin = 28;
      const rightMargin = showHuman ? 118 : 72;
      const topSafe = 74; // safely below top control bar + width arrow pill
      const bottomSafe = floorY - 22;
      const availW = Math.max(120, cssW - leftMargin - rightMargin);
      const availH = Math.max(66, bottomSafe - topSafe);

      let screenW = availW;
      let screenH = screenW / curRatio;
      if (screenH > availH) {
        screenH = availH;
        screenW = screenH * curRatio;
      }

      // If human scale reference is shown, ensure the 5.8 ft figure fits cleanly inside the stage
      if (showHuman && curHeightFt < 5.8) {
        const maxHumanH = availH + 20;
        const maxScreenHForHuman = (maxHumanH * curHeightFt) / 5.8;
        if (screenH > maxScreenHForHuman) {
          screenH = Math.max(40, maxScreenHForHuman);
          screenW = Math.min(availW, screenH * curRatio);
        }
      }

      // Clamp extreme aspect ratios so tiny strips remain visually legible
      screenW = Math.max(68, screenW);
      screenH = Math.max(40, screenH);

      const centerX = leftMargin + availW / 2;
      const screenX = centerX - screenW / 2;
      // Ground larger displays slightly lower; keep smaller ones comfortably centered
      const screenY = Math.max(topSafe, Math.min(bottomSafe - screenH, topSafe + (availH - screenH) * 0.55));
      const screenBottom = screenY + screenH;
      const standBaseY = Math.max(floorY + 2, screenBottom + 14);

      // Realistic colored ambient glow behind the LED display
      const glow = ctx!.createRadialGradient(
        centerX,
        screenY + screenH / 2,
        Math.min(screenW, screenH) * 0.2,
        centerX,
        screenY + screenH / 2,
        Math.max(screenW, screenH) * 0.85
      );
      glow.addColorStop(0, "rgba(16, 185, 129, 0.36)");
      glow.addColorStop(0.5, "rgba(160, 203, 58, 0.14)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx!.fillStyle = glow;
      ctx!.fillRect(0, 0, cssW, cssH);

      // Floor reflection directly below display
      const refGrad = ctx!.createLinearGradient(0, screenBottom, 0, standBaseY + 34);
      refGrad.addColorStop(0, "rgba(56, 211, 153, 0.28)");
      refGrad.addColorStop(0.45, "rgba(160, 203, 58, 0.10)");
      refGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx!.fillStyle = refGrad;
      ctx!.beginPath();
      ctx!.moveTo(screenX + 6, standBaseY);
      ctx!.lineTo(screenX + screenW - 6, standBaseY);
      ctx!.lineTo(screenX + screenW + 18, standBaseY + 34);
      ctx!.lineTo(screenX - 18, standBaseY + 34);
      ctx!.closePath();
      ctx!.fill();

      // Subtle LED stand / truss legs for realistic AV display grounding
      ctx!.save();
      ctx!.strokeStyle = "rgba(130, 170, 152, 0.45)";
      ctx!.lineWidth = 2.5;
      const legOffset = Math.min(32, screenW * 0.22);
      ctx!.beginPath();
      ctx!.moveTo(screenX + legOffset, screenBottom);
      ctx!.lineTo(screenX + legOffset, standBaseY);
      ctx!.moveTo(screenX + screenW - legOffset, screenBottom);
      ctx!.lineTo(screenX + screenW - legOffset, standBaseY);
      ctx!.stroke();
      ctx!.fillStyle = "rgba(160, 203, 58, 0.35)";
      ctx!.fillRect(screenX + legOffset - 8, standBaseY - 1.5, 16, 3);
      ctx!.fillRect(screenX + screenW - legOffset - 8, standBaseY - 1.5, 16, 3);
      ctx!.restore();

      // Stacked depth effect when quantity > 1 (subtle ghosted frames behind)
      if (s.quantity > 1) {
        const layers = Math.min(2, s.quantity - 1);
        for (let l = layers; l >= 1; l--) {
          ctx!.save();
          drawRoundedRect(screenX - l * 6, screenY - l * 5, screenW, screenH, 5);
          ctx!.fillStyle = `rgba(11, 46, 34, ${0.42 - l * 0.12})`;
          ctx!.fill();
          ctx!.strokeStyle = `rgba(160, 203, 58, ${0.35 - l * 0.1})`;
          ctx!.lineWidth = 1;
          ctx!.stroke();
          ctx!.restore();
        }
      }

      // Display Outer Bezel Chassis
      ctx!.save();
      drawRoundedRect(screenX - 4, screenY - 4, screenW + 8, screenH + 8, 7);
      const bezelGrad = ctx!.createLinearGradient(screenX, screenY - 4, screenX + screenW, screenBottom + 4);
      bezelGrad.addColorStop(0, "#243b33");
      bezelGrad.addColorStop(0.5, "#0c1914");
      bezelGrad.addColorStop(1, "#1e3a30");
      ctx!.fillStyle = bezelGrad;
      ctx!.fill();
      ctx!.strokeStyle = "rgba(160, 203, 58, 0.65)";
      ctx!.lineWidth = 1.4;
      ctx!.stroke();
      ctx!.restore();

      // Clipped LIVE ANIMATED VIDEO CONTENT inside the screen
      ctx!.save();
      drawRoundedRect(screenX, screenY, screenW, screenH, 4);
      ctx!.clip();

      // Base vibrant dynamic gradient shifting smoothly like an LED showcase video
      const shift = Math.sin(time * 0.65);
      const videoBg = ctx!.createLinearGradient(
        screenX,
        screenY,
        screenX + screenW,
        screenBottom
      );
      videoBg.addColorStop(0, "#052e23");
      videoBg.addColorStop(0.32 + shift * 0.08, "#0e7a4d");
      videoBg.addColorStop(0.68 - shift * 0.08, "#0ea5a4");
      videoBg.addColorStop(1, "#1e1b4b");
      ctx!.fillStyle = videoBg;
      ctx!.fillRect(screenX, screenY, screenW, screenH);

      // Moving luminous video aurora ribbons (3 layered sine waves)
      const waveConfigs = [
        { color: "rgba(160, 203, 58, 0.42)", freq: 2.3, speed: 1.5, amp: 0.16, yBase: 0.56 },
        { color: "rgba(52, 211, 153, 0.36)", freq: 3.1, speed: -1.15, amp: 0.19, yBase: 0.48 },
        { color: "rgba(56, 189, 248, 0.34)", freq: 1.9, speed: 0.95, amp: 0.14, yBase: 0.62 },
      ];
      for (const wc of waveConfigs) {
        ctx!.beginPath();
        ctx!.moveTo(screenX, screenBottom);
        const steps = 40;
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const wx = screenX + u * screenW;
          const wy =
            screenY +
            screenH *
              (wc.yBase +
                Math.sin(u * Math.PI * wc.freq + time * wc.speed) * wc.amp +
                Math.cos(u * Math.PI * 1.3 - time * 0.7) * 0.05);
          ctx!.lineTo(wx, wy);
        }
        ctx!.lineTo(screenX + screenW, screenBottom);
        ctx!.closePath();
        ctx!.fillStyle = wc.color;
        ctx!.fill();
      }

      // Sweeping cinematic highlight / RGB flare orb across the LED display
      const orbX = screenX + screenW * (0.5 + 0.38 * Math.sin(time * 0.85));
      const orbY = screenY + screenH * (0.42 + 0.22 * Math.cos(time * 0.62));
      const orbR = Math.max(24, Math.min(screenW, screenH) * 0.46);
      const orb = ctx!.createRadialGradient(orbX, orbY, 2, orbX, orbY, orbR);
      orb.addColorStop(0, "rgba(255, 255, 255, 0.42)");
      orb.addColorStop(0.35, "rgba(160, 203, 58, 0.25)");
      orb.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx!.fillStyle = orb;
      ctx!.fillRect(screenX, screenY, screenW, screenH);

      // Subtle floating bokeh particles inside the video
      for (const p of particles) {
        const px = screenX + ((p.x + time * p.speed * 0.5) % 1) * screenW;
        const py =
          screenY +
          ((p.y + Math.sin(time * 0.8 + p.phase) * 0.06 + 1) % 1) * screenH;
        const alpha = 0.28 + 0.32 * (0.5 + 0.5 * Math.sin(time * 2.2 + p.phase));
        ctx!.save();
        ctx!.globalAlpha = alpha;
        ctx!.fillStyle = p.hue;
        ctx!.beginPath();
        ctx!.arc(px, py, p.r, 0, Math.PI * 2);
        ctx!.fill();
        ctx!.restore();
      }

      // Subtle animated glass light-sweep sheen traveling left -> right
      const sweepPos = ((time * 0.28) % 1.6) - 0.3;
      const sweepX = screenX + sweepPos * screenW;
      const sweepGrad = ctx!.createLinearGradient(sweepX - 36, screenY, sweepX + 36, screenBottom);
      sweepGrad.addColorStop(0, "rgba(255,255,255,0)");
      sweepGrad.addColorStop(0.5, "rgba(255,255,255,0.20)");
      sweepGrad.addColorStop(1, "rgba(255,255,255,0)");
      ctx!.fillStyle = sweepGrad;
      ctx!.fillRect(screenX, screenY, screenW, screenH);

      // Subtle LED Pixel-Matrix Texture (signature ipixel look!)
      ctx!.fillStyle = "rgba(0, 0, 0, 0.16)";
      const dotStep = Math.max(5, Math.min(8, Math.floor(Math.min(screenW, screenH) / 28)));
      for (let gx = screenX + 2; gx < screenX + screenW; gx += dotStep) {
        ctx!.fillRect(gx, screenY, 1, screenH);
      }
      for (let gy = screenY + 2; gy < screenY + screenH; gy += dotStep) {
        ctx!.fillRect(screenX, gy, screenW, 1);
      }

      // Modular LED Panel / Standard-Unit Tile Grid Overlay
      if (s.showGrid) {
        const drawCols = Math.min(16, s.cols);
        const drawRows = Math.min(12, s.rows);
        ctx!.strokeStyle = "rgba(255, 255, 255, 0.34)";
        ctx!.lineWidth = 1;
        for (let c = 1; c < drawCols; c++) {
          const lx = screenX + (c / drawCols) * screenW;
          ctx!.beginPath();
          ctx!.moveTo(lx, screenY);
          ctx!.lineTo(lx, screenBottom);
          ctx!.stroke();
        }
        for (let r = 1; r < drawRows; r++) {
          const ly = screenY + (r / drawRows) * screenH;
          ctx!.beginPath();
          ctx!.moveTo(screenX, ly);
          ctx!.lineTo(screenX + screenW, ly);
          ctx!.stroke();
        }
      }

      // Subtle pulsing RGB brand micro-dots + centered dimension readout inside screen
      if (s.valid) {
        const showInnerTitle = screenW >= 120 && screenH >= 64;
        const innerCX = screenX + screenW / 2;
        const innerCY = screenY + screenH / 2;

        // Soft dark vignette pill behind center text for crisp readability
        if (showInnerTitle) {
          const mainText = `${round2(s.rawW)} × ${round2(s.rawH)} ${s.unit}`;
          ctx!.font = "800 13.5px ui-sans-serif, system-ui, -apple-system, sans-serif";
          const tw = ctx!.measureText(mainText).width;
          const bw = Math.min(screenW - 14, Math.max(tw + 26, 124));
          const bh = screenH >= 102 ? 48 : 32;

          drawRoundedRect(innerCX - bw / 2, innerCY - bh / 2, bw, bh, 8);
          ctx!.fillStyle = "rgba(3, 18, 12, 0.58)";
          ctx!.fill();
          ctx!.strokeStyle = "rgba(255, 255, 255, 0.25)";
          ctx!.lineWidth = 1;
          ctx!.stroke();

          ctx!.textAlign = "center";
          ctx!.textBaseline = "middle";
          ctx!.fillStyle = "#ffffff";
          ctx!.fillText(mainText, innerCX, innerCY - (screenH >= 102 ? 7 : 0));

          if (screenH >= 102) {
            ctx!.font = "600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
            ctx!.fillStyle = "#c9f3a3";
            ctx!.fillText(
              `Rent LIVE · ${s.cols}×${s.rows} MODULE${s.cols * s.rows > 1 ? "S" : ""}`,
              innerCX,
              innerCY + 12
            );
          }
        }

        // Animated mini RGB status equalizer bars in bottom-left of screen
        if (screenW >= 95 && screenH >= 56) {
          const barColors = ["#ef4444", "#22c55e", "#3b82f6", "#a0cb3a"];
          for (let b = 0; b < 4; b++) {
            const bh = s.playing
              ? 4 + 9 * (0.5 + 0.5 * Math.sin(time * 5.2 + b * 1.4))
              : 5;
            ctx!.fillStyle = barColors[b];
            ctx!.fillRect(screenX + 9 + b * 5, screenBottom - 8 - bh, 3, bh);
          }
        }
      } else {
        ctx!.fillStyle = "rgba(255, 255, 255, 0.85)";
        ctx!.font = "600 12px ui-sans-serif, system-ui, sans-serif";
        ctx!.textAlign = "center";
        ctx!.textBaseline = "middle";
        ctx!.fillText("Enter valid dimensions", screenX + screenW / 2, screenY + screenH / 2);
      }

      ctx!.restore();

      // Animated corner targeting brackets around display bezel
      ctx!.save();
      ctx!.strokeStyle = "#a0cb3a";
      ctx!.lineWidth = 2;
      const bLen = Math.min(12, screenW * 0.14, screenH * 0.22);
      const pad = 8;
      // Top-left
      ctx!.beginPath();
      ctx!.moveTo(screenX - pad, screenY - pad + bLen);
      ctx!.lineTo(screenX - pad, screenY - pad);
      ctx!.lineTo(screenX - pad + bLen, screenY - pad);
      // Top-right
      ctx!.moveTo(screenX + screenW + pad - bLen, screenY - pad);
      ctx!.lineTo(screenX + screenW + pad, screenY - pad);
      ctx!.lineTo(screenX + screenW + pad, screenY - pad + bLen);
      // Bottom-left
      ctx!.moveTo(screenX - pad, screenBottom + pad - bLen);
      ctx!.lineTo(screenX - pad, screenBottom + pad);
      ctx!.lineTo(screenX - pad + bLen, screenBottom + pad);
      // Bottom-right
      ctx!.moveTo(screenX + screenW + pad - bLen, screenBottom + pad);
      ctx!.lineTo(screenX + screenW + pad, screenBottom + pad);
      ctx!.lineTo(screenX + screenW + pad, screenBottom + pad - bLen);
      ctx!.stroke();
      ctx!.restore();

      // TOP HORIZONTAL DIMENSION LINE (Width) — strictly below top toolbar
      const topLineY = Math.max(52, screenY - 21);
      ctx!.save();
      ctx!.strokeStyle = "#a0cb3a";
      ctx!.fillStyle = "#a0cb3a";
      ctx!.lineWidth = 1.4;
      // Extension ticks
      ctx!.beginPath();
      ctx!.moveTo(screenX, screenY - 10);
      ctx!.lineTo(screenX, topLineY - 5);
      ctx!.moveTo(screenX + screenW, screenY - 10);
      ctx!.lineTo(screenX + screenW, topLineY - 5);
      // Main line
      ctx!.moveTo(screenX + 2, topLineY);
      ctx!.lineTo(screenX + screenW - 2, topLineY);
      ctx!.stroke();
      // Arrowheads
      ctx!.beginPath();
      ctx!.moveTo(screenX, topLineY);
      ctx!.lineTo(screenX + 6, topLineY - 3.5);
      ctx!.lineTo(screenX + 6, topLineY + 3.5);
      ctx!.closePath();
      ctx!.fill();
      ctx!.beginPath();
      ctx!.moveTo(screenX + screenW, topLineY);
      ctx!.lineTo(screenX + screenW - 6, topLineY - 3.5);
      ctx!.lineTo(screenX + screenW - 6, topLineY + 3.5);
      ctx!.closePath();
      ctx!.fill();
      ctx!.restore();
      drawPill(centerX, topLineY, formatMeasure(s.rawW, s.unit), "#a0cb3a", 10.5);

      // RIGHT VERTICAL DIMENSION LINE (Height)
      const rightLineX = screenX + screenW + 24;
      ctx!.save();
      ctx!.strokeStyle = "#56d692";
      ctx!.fillStyle = "#56d692";
      ctx!.lineWidth = 1.4;
      // Extension ticks
      ctx!.beginPath();
      ctx!.moveTo(screenX + screenW + 10, screenY);
      ctx!.lineTo(rightLineX + 5, screenY);
      ctx!.moveTo(screenX + screenW + 10, screenBottom);
      ctx!.lineTo(rightLineX + 5, screenBottom);
      // Main line
      ctx!.moveTo(rightLineX, screenY + 2);
      ctx!.lineTo(rightLineX, screenBottom - 2);
      ctx!.stroke();
      // Arrowheads
      ctx!.beginPath();
      ctx!.moveTo(rightLineX, screenY);
      ctx!.lineTo(rightLineX - 3.5, screenY + 6);
      ctx!.lineTo(rightLineX + 3.5, screenY + 6);
      ctx!.closePath();
      ctx!.fill();
      ctx!.beginPath();
      ctx!.moveTo(rightLineX, screenBottom);
      ctx!.lineTo(rightLineX - 3.5, screenBottom - 6);
      ctx!.lineTo(rightLineX + 3.5, screenBottom - 6);
      ctx!.closePath();
      ctx!.fill();
      ctx!.restore();
      drawPill(
        Math.min(cssW - (showHuman ? 84 : 36), rightLineX + 4),
        screenY + screenH / 2,
        formatMeasure(s.rawH, s.unit),
        "#56d692",
        10.5
      );

      // 5.8 ft human silhouette for real-world scale reference when screen >= 1.5 ft tall
      if (showHuman) {
        const pxPerFt = screenH / Math.max(0.5, curHeightFt);
        const humanPxH = Math.min(standBaseY - 48, Math.max(28, 5.8 * pxPerFt));
        const humanX = Math.min(cssW - 26, rightLineX + 64);
        if (humanX > rightLineX + 34) {
          drawHumanSilhouette(humanX, standBaseY, humanPxH);
        }
      }

      rafId = requestAnimationFrame(render);
    }

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const aspectLabel =
    validInput && heightMm > 0
      ? Math.abs(aspectRatio - 16 / 9) < 0.08
        ? "16:9"
        : Math.abs(aspectRatio - 4 / 3) < 0.08
        ? "4:3"
        : Math.abs(aspectRatio - 1) < 0.06
        ? "1:1"
        : `${aspectRatio.toFixed(2)}:1`
      : "—";

  return (
    <div className="relative w-full aspect-[16/10] bg-[#030e0a] border-b border-black/10 overflow-hidden select-none">
      <div ref={containerRef} className="absolute inset-0">
        <canvas
          ref={canvasRef}
          aria-label={`Animated display preview showing ${productName || "screen"} sized ${formatMeasure(width, unit)} by ${formatMeasure(height, unit)}`}
          className="w-full h-full block"
        />
      </div>

      {/* Top-Left Live Display Badge */}
      <div className="absolute top-2.5 left-2.5 flex items-center gap-2 pointer-events-none">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#041811]/85 backdrop-blur-sm border border-[#56d692]/40 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.1em] text-[#e7f9ee]">
          <span
            className={`w-2 h-2 rounded-full ${
              playing ? "bg-[#a0cb3a] animate-pulse" : "bg-amber-400"
            }`}
          />
          {playing ? "Live Display" : "Paused"}
        </span>
        <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#041811]/80 backdrop-blur-sm border border-white/15 px-2.5 py-1 text-[10.5px] font-mono font-semibold text-[#c5ead5]">
          <Maximize2 className="w-3 h-3 text-[#a0cb3a]" />
          {aspectLabel}
        </span>
      </div>

      {/* Top-Right Studio Controls */}
      <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setShowGrid((v) => !v)}
          title={showGrid ? "Hide module grid" : "Show module grid"}
          aria-label={showGrid ? "Hide module grid" : "Show module grid"}
          className={`inline-flex items-center justify-center w-7 h-7 rounded-full border backdrop-blur-sm transition-colors cursor-pointer ${
            showGrid
              ? "bg-[#a0cb3a]/25 border-[#a0cb3a]/60 text-[#e8ffc7]"
              : "bg-[#041811]/80 border-white/15 text-[#9bc2ab] hover:text-white"
          }`}
        >
          <Grid3X3 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setShowScale((v) => !v)}
          title={showScale ? "Hide human scale reference" : "Show human scale reference"}
          aria-label={showScale ? "Hide human scale reference" : "Show human scale reference"}
          className={`hidden sm:inline-flex items-center justify-center px-2 h-7 rounded-full border text-[10px] font-bold uppercase tracking-wider backdrop-blur-sm transition-colors cursor-pointer ${
            showScale
              ? "bg-[#56d692]/20 border-[#56d692]/50 text-[#c9f7df]"
              : "bg-[#041811]/80 border-white/15 text-[#9bc2ab] hover:text-white"
          }`}
        >
          Scale
        </button>
        <button
          type="button"
          onClick={() => setPlaying((v) => !v)}
          title={playing ? "Pause animation" : "Play animation"}
          aria-label={playing ? "Pause animation" : "Play animation"}
          className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-[#041811]/85 hover:bg-[#0e7a4d] border border-[#a0cb3a]/50 text-[#e8ffc7] backdrop-blur-sm transition-colors cursor-pointer"
        >
          {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
        </button>
      </div>

      {/* Bottom Dimension Readout Strip */}
      <div className="absolute bottom-2 inset-x-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#041811]/82 backdrop-blur-md border border-white/12 px-3 py-1.5 text-[11px] text-[#e0f5ea] pointer-events-none">
        <span className="font-mono font-semibold">
          {validInput ? `${formatMeasure(width, unit)} × ${formatMeasure(height, unit)}` : "Invalid size"}
        </span>
        <span className="flex items-center gap-2 text-[#b6e4ca]">
          <span>{formatArea(widthMm, heightMm, unit)}</span>
          <span className="opacity-40">·</span>
          <span>
            {cols}×{rows} unit{cols * rows > 1 ? "s" : ""}
          </span>
          {quantity > 1 && (
            <>
              <span className="opacity-40">·</span>
              <span className="font-semibold text-[#a0cb3a]">Qty ×{quantity}</span>
            </>
          )}
        </span>
      </div>
    </div>
  );
}
