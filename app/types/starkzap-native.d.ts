declare module "starkzap-native" {
  export * from "starkzap";
}

declare module "starkzap-native/metro" {
  import type { ConfigT } from "metro-config";

  export function withStarkzap(config: ConfigT): ConfigT;
}

