const ports = { local: 4173, dev: 9001, stg: 9002 };
module.exports = {
  apps: Object.entries(ports).map(([environment, port]) => ({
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
      API_ENV: environment,
      PORT: process.env.PORT || String(port),
    },
  })),
};
