const path = require('path');
const base = require('./webpack.config.js');

const server = path.resolve(__dirname, 'deployment', 'server');

/**
 * `yarn dev`: serve the site from memory on http://localhost:8080 and rebuild
 * it on every change. The assets and workers, which `yarn build` copies, are
 * served from their source folders.
 */
module.exports = {
  ...base,
  output: { ...base.output, publicPath: '/Neon-gh/' },
  cache: { ...base.cache, name: 'dev-server' },
  devServer: {
    port: 8080,
    hot: false,
    static: [
      {
        directory: path.resolve(__dirname, 'assets'),
        publicPath: '/Neon-gh/assets',
      },
      {
        directory: path.resolve(__dirname, 'src', 'workers'),
        publicPath: '/Neon-gh/workers',
      },
      { directory: server, watch: { ignored: '**/Neon-gh/**' } },
    ],
  },
};
