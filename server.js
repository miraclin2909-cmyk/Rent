const fs = require("node:fs");
const path = require("node:path");

const rootDir = __dirname;
const standaloneDir = path.join(rootDir, ".next", "standalone");
const standaloneServer = path.join(standaloneDir, "server.js");

if (!fs.existsSync(standaloneServer)) {
  console.error(
    "Missing .next/standalone/server.js. Run `npm run build` before `npm start`."
  );
  process.exit(1);
}

// Ensure static and public assets exist inside .next/standalone for standalone serving.
const staticSrc = path.join(rootDir, ".next", "static");
const staticDest = path.join(standaloneDir, ".next", "static");
if (fs.existsSync(staticSrc) && !fs.existsSync(staticDest)) {
  fs.mkdirSync(path.dirname(staticDest), { recursive: true });
  fs.cpSync(staticSrc, staticDest, { recursive: true });
}

const publicSrc = path.join(rootDir, "public");
const publicDest = path.join(standaloneDir, "public");
if (fs.existsSync(publicSrc) && !fs.existsSync(publicDest)) {
  fs.cpSync(publicSrc, publicDest, { recursive: true });
}

process.env.NODE_ENV = process.env.NODE_ENV || "production";
process.env.PORT = String(parseInt(process.env.PORT || "3000", 10) || 3000);
process.env.HOSTNAME = process.env.HOSTNAME || "0.0.0.0";

require(standaloneServer);
