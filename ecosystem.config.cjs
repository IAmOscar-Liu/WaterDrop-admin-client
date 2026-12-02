const { loadRuntimeEnv } = require("./server/runtime-env.cjs");
const environments = ["local", "dev", "stg"];
module.exports = {
  apps: environments.map((environment) => ({
    name: `waterdrop-admin-client-${environment}`,
    cwd: __dirname,
    script: "server/index.mjs",
    exec_mode: "fork",
    instances: 1,
    watch: false,
    autorestart: true,
    max_memory_restart: "256M",
    time: true,
    env: {
      NODE_ENV: "production",
      ...loadRuntimeEnv(environment),
    },
  })),
};
