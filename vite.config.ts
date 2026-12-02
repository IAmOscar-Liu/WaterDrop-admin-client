import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

const targets: Record<string, string> = {
  local: "http://localhost:4000",
  dev: "https://dev-api.waterdropping.com",
  stg: "https://stg-api.waterdropping.com",
};
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const environment = env.API_ENV || (mode in targets ? mode : "local");
  if (!(environment in targets))
    throw new Error("API_ENV must be local, dev, or stg");
  const target = env.API_PROXY_TARGET || targets[environment];
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
    },
    define: { __API_ENV__: JSON.stringify(environment) },
    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
      proxy: {
        "/api": { target, changeOrigin: true, cookieDomainRewrite: "" },
      },
    },
    build: { outDir: `dist/${environment}` },
    preview: { host: "127.0.0.1", port: 4173 },
  };
});
