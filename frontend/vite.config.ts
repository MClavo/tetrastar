import { resolve } from "node:path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const envDir = resolve(import.meta.dirname, "..");
  const { PORT = "3000", FRONTEND_PORT = "5173" } = loadEnv(mode, envDir, [
    "PORT",
    "FRONTEND_PORT",
  ]);
  return {
    envDir,
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": resolve(import.meta.dirname, "src") } },
    server: {
      host: "127.0.0.1",
      port: Number(FRONTEND_PORT),
      strictPort: true,
      proxy: {
        "/api": { target: "http://127.0.0.1:" + PORT, changeOrigin: false },
      },
    },
  };
});
