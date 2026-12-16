"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { deleteCatalogItems, deleteScenarios } from "@/lib/actions";
import { useMutation } from "./useMutation";
import { toast } from "./Toast";

export function DeleteSelection({ kind, selected, onResult, single = false }: {
  kind: "scenarios" | "hardware";
  selected: { id: string; name: string }[];
  onResult: (errors: string[]) => void;
  single?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { submit, failure, pending, clear } = useMutation();
  function remove() {
    const ids = selected.map(item => item.id);
    function finish(count: number, errors: string[]) {
      setOpen(false);
      onResult(errors);
      toast(`${count} deleted${errors.length ? ` · ${errors.length} kept` : ""}`);
    }
    if (kind === "scenarios") {
      submit(() => deleteScenarios(ids), data => finish(data?.deletedCount ?? 0, []));
    } else {
      submit(() => deleteCatalogItems(ids), data =>
        finish(data?.deletedIds.length ?? 0, data?.failed.map(item => item.error) ?? []));
    }
  }
  return <Dialog open={open} onOpenChange={next => {
    if (!pending) { clear(); setOpen(next); }
  }}>
    <DialogTrigger asChild>
      <Button variant={single ? "ghost" : "outline"} className="text-destructive"
        disabled={!selected.length} aria-label={single ? `Delete ${selected[0].name}` : undefined}>
        {single ? "Delete" : `Delete selected (${selected.length})`}
      </Button>
    </DialogTrigger>
    <DialogContent className="max-h-[90dvh] overflow-y-auto" showCloseButton={!pending}>
      <DialogHeader>
        <DialogTitle>Delete selected {kind}?</DialogTitle>
        <DialogDescription>
          {kind === "scenarios" ? "This permanently removes all associated sites and deployments." : "Hardware in use will be kept."}
        </DialogDescription>
      </DialogHeader>
      <ul className="max-h-[30dvh] overflow-auto [overflow-wrap:anywhere]">
        {selected.map(item => <li key={item.id}>{item.name}</li>)}
      </ul>
      {failure && <p className="text-destructive" role="alert">{failure.error}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
        <Button variant="destructive" className="min-w-28" disabled={pending} onClick={remove}>
          {pending ? "Deleting…" : "Delete"}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
