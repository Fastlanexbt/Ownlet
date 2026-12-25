// Copies the public contract IDs from ../deployments into the app (works on Vercel too).
import fs from "node:fs";
const src = new URL("../../deployments/testnet.json", import.meta.url);
const dst = new URL("../lib/deployment.json", import.meta.url);
if (fs.existsSync(src)) fs.copyFileSync(src, dst);
