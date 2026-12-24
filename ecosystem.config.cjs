module.exports = {
  apps: [
    {
      name: "meta-backend",
      script: "./scripts/run-all.mjs",
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      watch: false,
      max_memory_restart: "2G",
      kill_timeout: 5000,
      min_uptime: "10s",
      max_restarts: 10,
      env: {
        NODE_ENV: "development",
      },
      env_production: {
        NODE_ENV: "production",
        NODE_OPTIONS: "--max-old-space-size=512",
      },
      out_file: "./logs/pm2-out.log",
      error_file: "./logs/pm2-error.log",
      merge_logs: true,
      time: true,
    },
  ],
};
