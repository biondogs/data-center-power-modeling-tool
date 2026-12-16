"use client";

import { Button } from "@/components/ui/button";

export default function PageError({ reset }: { reset: () => void }) {
  return <section role="alert" className="space-y-4">
    <h1 className="text-2xl font-semibold">Could not load this page</h1>
    <p>Check your connection to the model and try again.</p>
    <Button onClick={reset}>Try again</Button>
  </section>;
}
