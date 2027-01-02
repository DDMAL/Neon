const path = require('path');
const webpack = require('webpack');
const childProcess = require('child_process');

let commitHash = childProcess.execSync('git rev-parse --short HEAD').toString();

module.exports = {
  mode: 'development',
  entry: {
    landing: './deployment/scripts/landing.ts',
    editor: './deployment/scripts/editor.ts',
    dashboard: './deployment/scripts/dashboard.ts',
  },
  output: {
    path: path.resolve(__dirname, 'deployment', 'server', 'Neon-gh'),
    publicPath: '/',
    filename: '[name].js',
  },
  cache: {
    type: 'filesystem',
    buildDependencies: { config: [__filename] },
  },
  devtool: 'inline-source-map',
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: ['ts-loader'],
        exclude: /node_modules/,
      },
    ],
  },
  resolve: {
    extensions: ['.ts', '.js'],
  },
  externals: {
    d3: 'd3',
  },
  plugins: [
    new webpack.DefinePlugin({
      __LINK_LOCATION__: JSON.stringify('/'),
      __NEON_VERSION__: JSON.stringify(commitHash),
      __ASSET_PREFIX__: JSON.stringify('/Neon-gh/'),
    }),
  ],
};
