import { defineConfig } from "vite";
export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          ui: ["react", "react-dom", "@mui/material"],
          validation: ["zod"],
        },
      },
      onwarn(w, warn) {
        if (
          w.code === "MODULE_LEVEL_DIRECTIVE" &&
          w.message.includes("use client")
        )
          return;
        warn(w);
      },
    },
  },
  server: { port: 5187, proxy: { "/api": "http://127.0.0.1:5186" } },
});
