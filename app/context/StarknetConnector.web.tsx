import type Controller from "@cartridge/controller";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { OnboardStrategy, StarkZap } from "starkzap";
import type { WalletInterface } from "starkzap";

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

type CartridgeWalletInterface = WalletInterface & {
  getController?: () => Controller;
};

export { useStarknetConnector };

export const StarknetConnectorProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const network = resolveConfiguredNetwork();
  const cartridgeRpc = resolveCartridgeRpc(network);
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
        const sdk = new StarkZap({
          network: toStarkzapNetwork(network),
          rpcUrl: cartridgeRpc,
        });
        const onboard = await sdk.onboard({
          strategy: OnboardStrategy.Cartridge,
          deploy: "if_needed",
          cartridge: getCartridgeBaseConfig(),
        });

        const connectedWallet = normalizeWallet(
          onboard.wallet as CartridgeWalletInterface as AppStarknetWallet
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
  }, [cartridgeRpc, network]);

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
