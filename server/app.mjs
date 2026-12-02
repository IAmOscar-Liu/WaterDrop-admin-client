import express from "express";
import { createProxyMiddleware } from "http-proxy-middleware";
import path from "node:path";

export const apiTargets = {
  local: "http://localhost:4000",
  dev: "https://dev-api.waterdropping.com",
  stg: "https://stg-api.waterdropping.com",
};

export function createApp({
  directory,
  environment = "local",
  target = apiTargets[environment],
}) {
  if (!Object.hasOwn(apiTargets, environment))
    throw new Error("API_ENV must be local, dev, or stg");
  const url = new URL(target);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error("Invalid API_PROXY_TARGET");
  const app = express();
  app.disable("x-powered-by");
  // Mount at root to preserve the complete /api path, including multipart streams.
  app.use(
    createProxyMiddleware({
      pathFilter: (pathname) =>
        pathname === "/api" || pathname.startsWith("/api/"),
      target,
      changeOrigin: true,
      cookieDomainRewrite: "",
      proxyTimeout: 60_000,
      on: {
        error: (_error, _request, response) => {
          if (response.headersSent) {
            response.destroy();
            return;
          }
          response.writeHead(502, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          });
          response.end(
            JSON.stringify({ success: false, code: "API_UNAVAILABLE" }),
          );
        },
      },
    }),
  );
  app.use(
    express.static(directory, {
      index: false,
      setHeaders: (response, filename) => {
        response.setHeader(
          "Cache-Control",
          filename.includes(`${path.sep}assets${path.sep}`)
            ? "public, max-age=31536000, immutable"
            : "no-cache",
        );
      },
    }),
  );
  app.use((request, response) => {
    if (
      request.method !== "GET" ||
      path.extname(request.path) ||
      !request.accepts("html")
    ) {
      response.status(404).end();
      return;
    }
    response.setHeader("Cache-Control", "no-store");
    response.sendFile(path.resolve(directory, "index.html"));
  });
  return app;
}
