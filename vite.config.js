import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// すべてのファイルを一番上の階層に置く構成用（GitHub のブラウザ アップロードでも崩れない）
export default defineConfig({
  plugins: [react()],
  publicDir: false,
});
