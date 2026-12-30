import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const standaloneDir = path.join(rootDir, ".next", "standalone");

if (!fs.existsSync(standaloneDir)) {
  console.log("[prepare-standalone] No .next/standalone directory found; skipping.");
  process.exit(0);
}

const staticSrc = path.join(rootDir, ".next", "static");
const staticDest = path.join(standaloneDir, ".next", "static");
if (fs.existsSync(staticSrc)) {
  fs.rmSync(staticDest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(staticDest), { recursive: true });
  fs.cpSync(staticSrc, staticDest, { recursive: true });
}

const publicSrc = path.join(rootDir, "public");
const publicDest = path.join(standaloneDir, "public");
if (fs.existsSync(publicSrc)) {
  fs.rmSync(publicDest, { recursive: true, force: true });
  fs.cpSync(publicSrc, publicDest, { recursive: true });
}

// Never leave copied .env files inside the standalone build output.
for (const entry of fs.readdirSync(standaloneDir)) {
  if (entry === ".env" || entry.startsWith(".env.")) {
    fs.rmSync(path.join(standaloneDir, entry), { force: true });
  }
}

console.log("[prepare-standalone] Synced .next/static & public and stripped .env* from .next/standalone.");
