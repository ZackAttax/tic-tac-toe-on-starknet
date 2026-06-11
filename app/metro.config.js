/* global require, module, __dirname */
/* eslint-disable @typescript-eslint/no-require-imports */
const { getDefaultConfig } = require("expo/metro-config");
const path = require("path");
const fs = require("fs");

const workspaceRoot = path.resolve(__dirname, "../..");
const starkzapRoot = path.resolve(workspaceRoot, "starkzap");
const appNodeModules = path.resolve(__dirname, "node_modules");
const emptyModuleShim = path.resolve(__dirname, "shims/emptyModule.js");
const reactNativeNodeModules = path.resolve(
  appNodeModules,
  "react-native/node_modules"
);
const hasLocalStarkzap = fs.existsSync(starkzapRoot);
const starkzapNodeModules = path.resolve(starkzapRoot, "node_modules");
const config = getDefaultConfig(__dirname);

// Monorepo resolution (workspace packages + hoisted deps)
config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  appNodeModules,
  reactNativeNodeModules,
  starkzapNodeModules,
  path.resolve(workspaceRoot, "node_modules"),
];
config.resolver.disableHierarchicalLookup = true;
config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules || {}),
  "@fatsolutions/tongo-sdk": emptyModuleShim,
  "@hyperlane-xyz/registry": emptyModuleShim,
  "@hyperlane-xyz/sdk": emptyModuleShim,
  "@hyperlane-xyz/utils": emptyModuleShim,
  "@solana/web3.js": emptyModuleShim,
  react: path.join(appNodeModules, "react"),
  "react-native": path.join(appNodeModules, "react-native"),
  "react-native-reanimated": path.join(
    appNodeModules,
    "react-native-reanimated"
  ),
  ...(hasLocalStarkzap ? { starkzap: starkzapRoot } : {}),
};

let finalConfig = config;
try {
  // Native uses the Starkzap React Native Metro wrapper when available. Web can
  // still bundle without the local native package installed.
  const { withStarkzap } = require("starkzap-native/metro");
  finalConfig = withStarkzap(config);
} catch (error) {
  const missingStarkzapMetro =
    error &&
    error.code === "MODULE_NOT_FOUND" &&
    String(error.message || "").includes("starkzap-native/metro");
  if (!missingStarkzapMetro) {
    throw error;
  }
}

// Resolve @/* path alias (tsconfig paths) for Metro bundler
const starkzapResolveRequest = finalConfig.resolver.resolveRequest;
finalConfig.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolver =
    platform === "web"
      ? context.resolveRequest
      : starkzapResolveRequest ?? context.resolveRequest;
  if (moduleName.startsWith("@/")) {
    const aliasedPath = path.join(__dirname, moduleName.slice(2));
    return resolver(context, aliasedPath, platform);
  }
  return resolver(context, moduleName, platform);
};

module.exports = finalConfig;
