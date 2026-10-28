/* global module, require, __dirname */
/* eslint-disable @typescript-eslint/no-require-imports */
const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// Monorepo: watch the whole workspace so edits in packages/* hot-reload.
config.watchFolders = [workspaceRoot];
// pnpm `node-linker=hoisted`: dependencies live in the root node_modules.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];
// Workspace packages publish ESM via package.json "exports".
config.resolver.unstable_enablePackageExports = true;

module.exports = config;
