import { defineConfig } from "vite";

// The browser talks only to this server, which forwards /api to the RDT.
// So the dashboard works from any device and the RDT needs no CORS.
const RDT_URL = process.env.RDT_URL ?? "http://127.0.0.1:3000";
const proxy = { "/api": RDT_URL };

export default defineConfig({
  server: { port: 5173, host: true, proxy },
  preview: { port: 5173, host: true, proxy },
});
