module.exports = {
  apps: [
    {
      name: 'social.backend',
      script: '.next/standalone/server.js',
      cwd: '/var/www/Social-Media-Manager-App',
      env: {
        NODE_ENV: 'production',
        PORT: '8788',
        HOSTNAME: '127.0.0.1'
      }
    }
  ]
};
