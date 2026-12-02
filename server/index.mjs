import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createApp, apiTargets } from "./app.mjs";

const environment = process.env.API_ENV || "local";
if (!Object.hasOwn(apiTargets, environment))
  throw new Error("API_ENV must be local, dev, or stg");
const directory = fileURLToPath(
  new URL(`../dist/${environment}/`, import.meta.url),
);
await access(path.join(directory, "index.html")).catch(() => {
  throw new Error(
    "Built frontend missing. Run npm run build (or build:dev / build:stg) first.",
  );
});
const target = process.env.API_PROXY_TARGET || apiTargets[environment];
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 4173);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("Invalid PORT");
const server = createApp({ directory, environment, target }).listen(
  port,
  host,
  () => {
    console.log(
      `waterdrop-admin-client: http://${host}:${port}; API environment: ${environment}`,
    );
  },
);
server.on("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  });
}
