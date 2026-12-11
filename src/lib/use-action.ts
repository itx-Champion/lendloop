"use client";

import { useState } from "react";
import { useToast } from "@/components/ui/toast";
import { errorMessage } from "./errors";

/** Wraps a mutation call with pending state and success/error toasts. */
export function useAction<A extends unknown[]>(
  fn: (...args: A) => Promise<unknown>,
  successMessage?: string,
) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const run = async (...args: A): Promise<boolean> => {
    setPending(true);
    try {
      await fn(...args);
      if (successMessage) toast.success(successMessage);
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    } finally {
      setPending(false);
    }
  };
  return { run, pending };
}
