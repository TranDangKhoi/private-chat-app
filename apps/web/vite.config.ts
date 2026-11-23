import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const apiTarget = env.VITE_DEV_API_PROXY ?? "http://localhost:3000";

  return {
    plugins: [
      // Must come before the React plugin.
      tanstackRouter({ target: "react", autoCodeSplitting: true }),
      react(),
      babel({ presets: [reactCompilerPreset()] }),
      tailwindcss(),
    ],
    resolve: { tsconfigPaths: true },
    server: {
      port: 5173,
      // Same-origin in dev: no CORS, and the refresh cookie just works.
      proxy: {
        "/api": apiTarget,
        "/uploads": apiTarget,
        "/socket.io": { target: apiTarget, ws: true },
      },
    },
  };
});
