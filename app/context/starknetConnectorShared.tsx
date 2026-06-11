import React, { createContext, useContext } from "react";
import { TransactionExecutionStatus } from "starknet";
import type { GetTransactionReceiptResponse } from "starknet";

import type {
  AppStarknetProvider,
  StarknetConnectorContextType,
} from "./starknetConnectorTypes";

export const StarknetConnector = createContext<
  StarknetConnectorContextType | undefined
>(undefined);

export const useStarknetConnector = () => {
  const context = useContext(StarknetConnector);
  if (!context) {
    throw new Error(
      "useStarknetConnector must be used within a StarknetConnectorProvider"
    );
  }
  return context;
};

export function toErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function isRevertedWaitError(error: unknown): error is Error & {
  response?: { execution_status?: string };
} {
  if (!(error instanceof Error)) {
    return false;
  }

  const response = (error as { response?: { execution_status?: string } })
    .response;

  return (
    response?.execution_status === TransactionExecutionStatus.REVERTED ||
    error.message.includes(TransactionExecutionStatus.REVERTED)
  );
}

export async function getReceiptIfAvailable(
  provider: AppStarknetProvider,
  txHash: string
): Promise<GetTransactionReceiptResponse | undefined> {
  try {
    return await provider.getTransactionReceipt(txHash);
  } catch (error) {
    console.warn(
      `[StarknetConnector] Failed to retrieve receipt for ${txHash}:`,
      toErrorMessage(error)
    );
    return undefined;
  }
}

export async function waitForTransactionWithReceipt(
  provider: AppStarknetProvider | null,
  txHash: string
) {
  if (!provider) {
    throw new Error("waitForTransaction called without a connected wallet.");
  }

  try {
    const receipt = await provider.waitForTransaction(txHash);

    if ("isReverted" in receipt && receipt.isReverted()) {
      return { success: false, reverted: true, receipt };
    }

    return { success: true, reverted: false, receipt };
  } catch (waitError) {
    if (!isRevertedWaitError(waitError)) {
      throw waitError;
    }

    const receipt = await getReceiptIfAvailable(provider, txHash);
    return receipt
      ? { success: false, reverted: true, receipt }
      : { success: false, reverted: true };
  }
}

