"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import type { ActionFailure, ActionResult } from "@/lib/useServerAction";
import { toast } from "./Toast";

export function useMutation() {
  const [pending, start] = useTransition();
  const [failure, setFailure] = useState<ActionFailure>();

  function submit<T>(action: () => Promise<ActionResult<T>>, success?: (data?: T) => void) {
    if (pending) return;
    setFailure(undefined);
    start(async () => {
      let result: ActionResult<T>;
      try {
        result = await action();
      } catch (error) {
        unstable_rethrow(error);
        result = { success: false, error: "Could not reach the model. Check your connection and retry." };
      }
      if (result.success) success?.(result.data);
      else {
        setFailure(result);
        toast(result.error);
      }
    });
  }
  return { pending, failure, submit, clear: () => setFailure(undefined) };
}
