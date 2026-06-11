import type { WalletInterface } from "starkzap-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import React, { useCallback, useMemo, useRef, useState } from "react";

import {
  getCartridgeBaseConfig,
  resolveCartridgeRpc,
  resolveConfiguredNetwork,
  toStarkzapNetwork,
} from "./starknetConnectorConfig";
import {
  StarknetConnector,
  toErrorMessage,
  useStarknetConnector,
  waitForTransactionWithReceipt,
} from "./starknetConnectorShared";
import { normalizeWallet } from "./starknetConnectorTypes";
import type {
  AppStarknetAccount,
  AppStarknetWallet,
} from "./starknetConnectorTypes";

type CartridgeTsOpenSessionArgs = {
  url: string;
  redirectUrl?: string;
  redirectQueryName: string;
};

type CartridgeTsOpenSessionResult = {
  encodedSession?: string;
  callbackUrl?: string;
  status?: "success" | "cancel" | "dismiss";
};

type StarkZapNativeModule = typeof import("starkzap-native") & {
  registerCartridgeTsAdapter: (options?: {
    logger?: Pick<Console, "info" | "warn" | "error">;
    sessionRegistrationTimeoutMs?: number;
    sessionRequestTimeoutMs?: number;
    openSession?: (
      args: CartridgeTsOpenSessionArgs
    ) => Promise<CartridgeTsOpenSessionResult>;
  }) => unknown;
};

// Complete any pending auth session from a previous redirect.
// Must be called at module level for Expo WebBrowser auth flow.
WebBrowser.maybeCompleteAuthSession();

function resolveCartridgeRedirectUrl(): string | undefined {
  const configured = process.env.EXPO_PUBLIC_CARTRIDGE_REDIRECT_URL?.trim();
  if (configured) {
    return configured;
  }

  try {
    const generated = Linking.createURL("cartridge/callback");
    return generated.trim().length > 0 ? generated : undefined;
  } catch (error) {
    console.warn(
      "[StarknetConnector] Linking.createURL failed; redirect-based auth unavailable:",
      toErrorMessage(error)
    );
    return undefined;
  }
}

function registerTsCartridgeAdapter(
  native: StarkZapNativeModule,
  defaultRedirectUrl?: string
): void {
  if (typeof native.registerCartridgeTsAdapter !== "function") {
    throw new Error(
      "Installed starkzap-native build does not expose registerCartridgeTsAdapter(). Rebuild starkzap-native before running the app."
    );
  }

  native.registerCartridgeTsAdapter({
    logger: console,
    sessionRegistrationTimeoutMs: 180_000,
    sessionRequestTimeoutMs: 10_000,
    openSession: async ({
      url,
      redirectUrl,
    }: CartridgeTsOpenSessionArgs): Promise<CartridgeTsOpenSessionResult> => {
      const callbackUrl = redirectUrl ?? defaultRedirectUrl;
      if (callbackUrl) {
        const authResult = await WebBrowser.openAuthSessionAsync(
          url,
          callbackUrl
        );

        if (authResult.type === "success") {
          const sessionCallbackUrl =
            "url" in authResult && authResult.url ? authResult.url : undefined;
          return sessionCallbackUrl
            ? { status: "success", callbackUrl: sessionCallbackUrl }
            : { status: "success" };
        }

        return { status: authResult.type === "cancel" ? "cancel" : "dismiss" };
      }

      // Fallback for runtimes where redirect callbacks are unavailable.
      await WebBrowser.openBrowserAsync(url);
      return {};
    },
  });
}

let nativeModulePromise: Promise<StarkZapNativeModule> | null = null;
function loadNativeModule(): Promise<StarkZapNativeModule> {
  if (!nativeModulePromise) {
    nativeModulePromise =
      import("starkzap-native") as unknown as Promise<StarkZapNativeModule>;
  }
  return nativeModulePromise;
}

let didRegisterCartridgeAdapter = false;
let adapterRegistrationPromise: Promise<void> | null = null;

async function ensureCartridgeAdapterRegistered(
  defaultRedirectUrl?: string
): Promise<void> {
  if (didRegisterCartridgeAdapter) {
    return;
  }
  if (adapterRegistrationPromise) {
    return adapterRegistrationPromise;
  }

  adapterRegistrationPromise = (async () => {
    const native = await loadNativeModule();
    registerTsCartridgeAdapter(native, defaultRedirectUrl);
    didRegisterCartridgeAdapter = true;
  })();

  try {
    await adapterRegistrationPromise;
  } finally {
    // Clear so a failed registration can be retried; success is still gated by
    // didRegisterCartridgeAdapter for subsequent calls.
    adapterRegistrationPromise = null;
  }
}

export { useStarknetConnector };

export const StarknetConnectorProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const network = resolveConfiguredNetwork();
  const cartridgeRpc = resolveCartridgeRpc(network);
  const cartridgeRedirectUrl = resolveCartridgeRedirectUrl();
  const connectInFlightRef = useRef<Promise<void> | null>(null);
  const [wallet, setWallet] = useState<AppStarknetWallet | null>(null);
  const [account, setAccount] = useState<AppStarknetAccount | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connectCartridge = useCallback(async () => {
    if (connectInFlightRef.current) {
      return connectInFlightRef.current;
    }

    setError(null);

    connectInFlightRef.current = (async () => {
      setConnecting(true);
      try {
        const native = await loadNativeModule();
        await ensureCartridgeAdapterRegistered(cartridgeRedirectUrl);
        const sdk = new native.StarkZap({
          network: toStarkzapNetwork(network),
          rpcUrl: cartridgeRpc,
        });
        const onboard = await sdk.onboard({
          strategy: "cartridge",
          deploy: "never",
          cartridge: {
            ...getCartridgeBaseConfig(),
            ...(cartridgeRedirectUrl
              ? { redirectUrl: cartridgeRedirectUrl }
              : {}),
          },
        });

        const connectedWallet = normalizeWallet(
          onboard.wallet as WalletInterface as AppStarknetWallet
        );
        setWallet(connectedWallet);
        setAccount(connectedWallet.getAccount());
      } catch (connectError) {
        const message = toErrorMessage(connectError);
        setError(message);
        throw connectError;
      } finally {
        setConnecting(false);
        connectInFlightRef.current = null;
      }
    })();

    return connectInFlightRef.current;
  }, [cartridgeRedirectUrl, cartridgeRpc, network]);

  const disconnectAccount = useCallback(async () => {
    setError(null);
    if (!wallet) {
      setAccount(null);
      return;
    }

    try {
      await wallet.disconnect();
    } catch (error) {
      console.warn(
        "[StarknetConnector] disconnect failed:",
        toErrorMessage(error)
      );
    } finally {
      setWallet(null);
      setAccount(null);
    }
  }, [wallet]);

  const provider = useMemo(() => wallet?.getProvider() ?? null, [wallet]);

  const waitForTransaction = useCallback(
    (txHash: string) => waitForTransactionWithReceipt(provider, txHash),
    [provider]
  );

  const value = useMemo(
    () => ({
      network,
      provider,
      wallet,
      account,
      connecting,
      error,
      connectCartridge,
      disconnectAccount,
      waitForTransaction,
    }),
    [
      account,
      connectCartridge,
      connecting,
      disconnectAccount,
      error,
      network,
      provider,
      waitForTransaction,
      wallet,
    ]
  );

  return (
    <StarknetConnector.Provider value={value}>
      {children}
    </StarknetConnector.Provider>
  );
};

