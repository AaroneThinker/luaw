// PM2 keeps the API running and restarts it if it stops or the server
// reboots. Start or reload it with:
//
//   pm2 startOrReload /srv/luaw/app/deploy/ecosystem.config.cjs
//
// The API reads its settings from /srv/luaw/app/backend/.env.
module.exports = {
  apps: [
    {
      name: 'luaw-api',
      cwd: '/srv/luaw/app/backend',
      script: 'dist/main.js',
      // One process only: monthly statements and the SMS/push sender run
      // inside the API on timers, and two copies would send everything twice.
      exec_mode: 'fork',
      instances: 1,
      env: { NODE_ENV: 'production' },
      max_memory_restart: '700M',
      // Let requests in flight finish before a restart.
      kill_timeout: 10000,
      out_file: '/srv/luaw/logs/api.out.log',
      error_file: '/srv/luaw/logs/api.err.log',
      time: true,
    },
  ],
};
