const { defineConfig } = require('cypress');

module.exports = defineConfig({
  e2e: {
    baseUrl: process.env.BASE_URL || 'http://127.0.0.1:8090',
    supportFile: false,
    viewportWidth: 390, // phone size: most visitors check the wait on a phone
    viewportHeight: 844,
    retries: 0,
  },
});
