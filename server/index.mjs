import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createApp } from "./app.mjs";
import runtime from "./runtime-env.cjs";

const {
  API_ENV: environment,
  API_PROXY_TARGET: target,
  HOST: host,
  PORT,
} = runtime.loadRuntimeEnv();
const directory = fileURLToPath(
  new URL(`../dist/${environment}/`, import.meta.url),
);
await access(path.join(directory, "index.html")).catch(() => {
  throw new Error(
    "Built frontend missing. Run npm run build (or build:dev / build:stg) first.",
  );
});
const port = Number(PORT);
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
