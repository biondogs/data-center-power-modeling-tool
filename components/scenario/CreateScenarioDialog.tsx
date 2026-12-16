"use client";

import { useState } from "react";
import { Copy, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useMutation } from "@/components/layout/useMutation";
import { createScenario } from "@/lib/actions";

export function CreateScenarioDialog({ source, triggerLabel }: {
  source?: { id: string; name: string; description: string | null };
  triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const { submit, pending, failure, clear } = useMutation();
  const fields = failure?.fieldErrors;
  const title = source ? "Clone scenario" : "Create scenario";
  return <Dialog open={open} onOpenChange={next => {
    if (!pending) { clear(); setOpen(next); }
  }}>
    <DialogTrigger asChild>
      {source ? <Button variant="outline" aria-label={`Clone ${source.name}`}><Copy />Clone</Button>
        : <Button><Plus />{triggerLabel ?? "New scenario"}</Button>}
    </DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-auto" showCloseButton={!pending}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{source ? "Copy sites, deployments, rates and assumptions into a separate plan." :
          "Start with one editable site. Enter quarters as YYYYQN."}</DialogDescription>
      </DialogHeader>
      <form onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        submit(() => createScenario(data));
      }}>
        <fieldset disabled={pending} className="grid min-w-0 gap-4">
          <label className="grid gap-2">Name
            <Input required name="name" defaultValue={source ? `${source.name} copy` : ""} aria-invalid={!!fields?.name} />
            <span className="text-destructive empty:hidden">{fields?.name}</span>
          </label>
          <label className="grid gap-2">Description (optional)
            <Textarea name="description" defaultValue={source?.description ?? ""} aria-invalid={!!fields?.description} />
            <span className="text-destructive empty:hidden">{fields?.description}</span>
          </label>
          {source ? <>
            <input type="hidden" name="cloneFromId" value={source.id} />
            {fields?.cloneFromId && <p className="text-destructive">{fields.cloneFromId}</p>}
          </> : <div className="grid grid-cols-2 gap-3">
            {["horizonStart", "horizonEnd"].map((name, i) => <label key={name} className="grid content-start gap-2">
              {i ? "End quarter" : "Start quarter"}
              <Input required name={name} defaultValue={i ? "2028Q4" : "2024Q1"} aria-invalid={!!fields?.[name]} />
              {fields?.[name] && <span className="text-destructive [overflow-wrap:anywhere]">{fields[name]}</span>}
            </label>)}
          </div>}
          {failure && <p role="alert" className="text-destructive">{failure.error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button className="min-w-40" disabled={pending}>{pending ? "Creating…" : title}</Button>
          </DialogFooter>
        </fieldset>
      </form>
    </DialogContent>
  </Dialog>;
}
