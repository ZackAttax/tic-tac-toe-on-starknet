import type { StarknetNetwork, StarkzapNetwork } from "./starknetConnectorTypes";

export const DEFAULT_NETWORK: StarknetNetwork = "SN_SEPOLIA";
export const DEFAULT_TIC_TAC_TOE_CONTRACT_ADDRESS =
  "0x03727da24037502a3e38ac980239982e3974c8ca78bd87ab5963a7a8690fd8e8";

const CARTRIDGE_RPC_BY_NETWORK: Record<StarknetNetwork, string> = {
  SN_MAIN: "https://api.cartridge.gg/x/starknet/mainnet",
  SN_SEPOLIA: "https://api.cartridge.gg/x/starknet/sepolia",
};

export type CartridgePolicy = {
  target: string;
  method: string;
};

export function normalizeNetwork(value: string | undefined): StarknetNetwork {
  if (value === undefined || value === "") {
    return DEFAULT_NETWORK;
  }

  if (value === "SN_MAIN" || value === "SN_SEPOLIA") {
    return value;
  }

  const allowedNetworks: readonly StarknetNetwork[] = ["SN_MAIN", "SN_SEPOLIA"];

  throw new Error(
    `normalizeNetwork received invalid EXPO_PUBLIC_STARKNET_NETWORK "${value}". Allowed StarknetNetwork values: ${allowedNetworks.join(
      ", "
    )}. Leave it unset to use DEFAULT_NETWORK (${DEFAULT_NETWORK}).`
  );
}

export function resolveConfiguredNetwork(): StarknetNetwork {
  return normalizeNetwork(process.env.EXPO_PUBLIC_STARKNET_NETWORK);
}

export function toStarkzapNetwork(network: StarknetNetwork): StarkzapNetwork {
  switch (network) {
    case "SN_MAIN":
      return "mainnet";
    case "SN_SEPOLIA":
      return "sepolia";
  }
}

export function resolveCartridgeRpc(network: StarknetNetwork): string {
  const configured = process.env.EXPO_PUBLIC_CARTRIDGE_RPC?.trim();
  if (configured) {
    return configured;
  }
  return CARTRIDGE_RPC_BY_NETWORK[network];
}

export function resolveTicTacToeContractAddress(): string {
  return (
    process.env.EXPO_PUBLIC_TIC_TAC_TOE_CONTRACT_ADDRESS ||
    DEFAULT_TIC_TAC_TOE_CONTRACT_ADDRESS
  );
}

export function getSessionPolicies(): CartridgePolicy[] {
  const contractAddress = resolveTicTacToeContractAddress();

  const gamePolicies: CartridgePolicy[] = [
    { target: contractAddress, method: "create_game" },
    { target: contractAddress, method: "play_move" },
    { target: contractAddress, method: "claim_timeout" },
  ];

  const escrowRaw = process.env.EXPO_PUBLIC_WAGER_ESCROW_CONTRACT_ADDRESS?.trim();
  if (!escrowRaw) {
    return gamePolicies;
  }

  const withEscrow: CartridgePolicy[] = [
    ...gamePolicies,
    { target: escrowRaw, method: "create" },
    { target: escrowRaw, method: "accept" },
    { target: escrowRaw, method: "cancel" },
    { target: escrowRaw, method: "expire" },
    { target: escrowRaw, method: "resolve" },
  ];

  const tokenRaw = process.env.EXPO_PUBLIC_WAGER_TOKEN_ADDRESS?.trim();
  if (!tokenRaw) {
    return withEscrow;
  }

  return [...withEscrow, { target: tokenRaw, method: "approve" }];
}

export function getCartridgeBaseConfig() {
  return {
    policies: getSessionPolicies(),
    ...(process.env.EXPO_PUBLIC_CARTRIDGE_PRESET
      ? { preset: process.env.EXPO_PUBLIC_CARTRIDGE_PRESET }
      : {}),
    ...(process.env.EXPO_PUBLIC_CARTRIDGE_URL
      ? { url: process.env.EXPO_PUBLIC_CARTRIDGE_URL }
      : { url: "https://x.cartridge.gg" }),
  };
}

