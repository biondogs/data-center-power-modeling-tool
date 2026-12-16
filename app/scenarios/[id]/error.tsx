"use client";

import { Button } from "@/components/ui/button";

export default function ScenarioError({ reset }: { reset: () => void }) {
  return (
    <section role="alert" className="space-y-4">
      <h1 className="text-xl font-semibold">Could not load this scenario</h1>
      <Button onClick={reset}>Try again</Button>
    </section>
  );
}
