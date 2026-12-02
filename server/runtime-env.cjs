const fs = require("node:fs");
const path = require("node:path");
const dotenv = require("dotenv");

const defaults = {
  local: { PORT: "4173", API_PROXY_TARGET: "http://localhost:4000" },
  dev: { PORT: "9001", API_PROXY_TARGET: "https://dev-api.waterdropping.com" },
  stg: { PORT: "9002", API_PROXY_TARGET: "https://stg-api.waterdropping.com" },
};

function loadRuntimeEnv(
  environment,
  { root = path.resolve(__dirname, ".."), env = process.env } = {},
) {
  function read(name) {
    const filename = path.join(root, name);
    return fs.existsSync(filename)
      ? dotenv.parse(fs.readFileSync(filename))
      : {};
  }
  const common = read(".env");
  const selected = environment || env.API_ENV || common.API_ENV || "local";
  if (!Object.hasOwn(defaults, selected))
    throw new Error("API_ENV must be local, dev, or stg");
  const files = {
    ...common,
    ...read(`.env.${selected}`),
    ...read(`.env.${selected}.local`),
  };
  const values = {
    API_ENV: selected,
    HOST: "127.0.0.1",
    ...defaults[selected],
  };
  for (const key of ["HOST", "PORT", "API_PROXY_TARGET"]) {
    if (files[key]) values[key] = files[key];
    if (env[key]) values[key] = env[key];
  }
  const port = Number(values.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid PORT");
  return values;
}
module.exports = { loadRuntimeEnv };
