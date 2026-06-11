import type {
  Call,
  GetTransactionReceiptResponse,
  RpcProvider,
} from "starknet";

export type StarknetNetwork = "SN_MAIN" | "SN_SEPOLIA";
export type StarkzapNetwork = "mainnet" | "sepolia";

export type AppStarknetTransaction = {
  hash?: string | null;
  transaction_hash?: string | null;
  wait: () => Promise<unknown>;
};

type MaybeWaitableTransaction = {
  hash?: string | null;
  transaction_hash?: string | null;
  wait?: () => Promise<unknown>;
};

export type AppStarknetProvider = Pick<
  RpcProvider,
  | "callContract"
  | "getBlock"
  | "getTransactionReceipt"
  | "waitForTransaction"
>;

export type AppStarknetAccount = {
  address?: string | null;
};

export type AppStarknetWallet = {
  address?: string | null;
  execute: (calls: Call[], options?: unknown) => Promise<AppStarknetTransaction>;
  disconnect: () => Promise<void> | void;
  getAccount: () => AppStarknetAccount;
  getProvider: () => AppStarknetProvider;
};

export type WaitForTransactionResult = {
  success: boolean;
  reverted: boolean;
  receipt?: GetTransactionReceiptResponse;
};

export type StarknetConnectorContextType = {
  network: StarknetNetwork;
  provider: AppStarknetProvider | null;
  wallet: AppStarknetWallet | null;
  account: AppStarknetAccount | null;
  connecting: boolean;
  error: string | null;
  connectCartridge: () => Promise<void>;
  disconnectAccount: () => Promise<void>;
  waitForTransaction: (txHash: string) => Promise<WaitForTransactionResult>;
};

export function normalizeSubmittedTransaction(
  tx: MaybeWaitableTransaction
): AppStarknetTransaction {
  const hash = tx.hash ?? tx.transaction_hash ?? null;
  return {
    ...tx,
    ...(hash ? { hash } : {}),
    wait: tx.wait ?? (async () => undefined),
  };
}

export function normalizeWallet(wallet: AppStarknetWallet): AppStarknetWallet {
  return {
    ...(wallet.address !== undefined ? { address: wallet.address } : {}),
    execute: async (calls, options) =>
      normalizeSubmittedTransaction(await wallet.execute(calls, options)),
    disconnect: () => wallet.disconnect(),
    getAccount: () => wallet.getAccount(),
    getProvider: () => wallet.getProvider(),
  };
}
