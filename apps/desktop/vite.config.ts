import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Ustawienia zalecane przez Tauri: stały port i brak czyszczenia konsoli.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: { target: "safari15", outDir: "dist" },
});
