import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

const port = Number(process.env.EVOSIM_DEV_PORT ?? 7331);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("EVOSIM_DEV_PORT 不合法");
const backend = `http://127.0.0.1:${port}`;

export default defineConfig({
  plugins: [tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: { proxy: {
    "^/project/(graph|search)$": backend,
    "^/db/session(?:/load)?$": backend,
    "^/evolution/(external|schedule|interfaces)$": backend,
  } },
});
