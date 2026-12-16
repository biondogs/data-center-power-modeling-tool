"use client";

import { useState } from "react";
import type { CatalogItem } from "@prisma/client";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/layout/Toast";
import { useMutation } from "@/components/layout/useMutation";
import { createCatalogItem, updateCatalogItem } from "@/lib/actions";
import type { CatalogCreateInput } from "@/lib/schemas";

const fields = [
  ["name", "Name", "text", true],
  ["category", "Category", "text", true],
  ["vendor", "Vendor", "text", false],
  ["model", "Model", "text", false],
  ["powerKw", "Power / server (kW)", "number", true],
  ["cost", "Cost / server ($)", "number", true],
  ["serversPerBlock", "Servers per block", "number", true],
  ["rackSpaceU", "Rack space (U)", "number", false],
  ["capacityType", "Capacity unit", "text", false],
  ["capacityVal", "Capacity per server", "number", false],
  ["liquidCoolingCapacityKw", "Liquid cooling (kW)", "number", false],
  ["airCoolingCapacityKw", "Air cooling (kW)", "number", false],
  ["electricalCapacityKw", "Electrical (kW)", "number", false],
] as const;

export function CatalogDialog({ item }: { item?: CatalogItem }) {
  const [open, setOpen] = useState(false);
  const { submit, pending, failure, clear } = useMutation();
  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (key: string) => String(form.get(key) ?? "");
    const optional = (key: string) => text(key) === "" ? null : Number(text(key));
    const input: CatalogCreateInput = {
      name: text("name"), category: text("category"), vendor: text("vendor"), model: text("model"),
      powerKw: Number(text("powerKw")), cost: Number(text("cost")), serversPerBlock: Number(text("serversPerBlock")),
      capacityType: text("capacityType"), capacityVal: optional("capacityVal"), rackSpaceU: optional("rackSpaceU"),
      liquidCoolingCapacityKw: optional("liquidCoolingCapacityKw"), airCoolingCapacityKw: optional("airCoolingCapacityKw"),
      electricalCapacityKw: optional("electricalCapacityKw"),
    };
    function done() {
      setOpen(false);
      toast(item ? "Hardware updated" : "Hardware added");
    }
    if (item) submit(() => updateCatalogItem(item.id, input), done);
    else submit(() => createCatalogItem(input), done);
  }
  return <Dialog open={open} onOpenChange={next => {
    if (!pending) { clear(); setOpen(next); }
  }}>
    <DialogTrigger asChild>
      {item ? <Button variant="outline" aria-label={`Edit ${item.name}`}>Edit</Button> : <Button><Plus />Add hardware</Button>}
    </DialogTrigger>
    <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl" showCloseButton={!pending}>
      <DialogHeader>
        <DialogTitle>{item ? "Edit hardware" : "Add hardware"}</DialogTitle>
        <DialogDescription>Required fields are marked *. Enter per-server specifications.</DialogDescription>
      </DialogHeader>
      <form onSubmit={save} className="space-y-4">
        <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2" disabled={pending}>
          {fields.map(([name, label, type, required]) => {
            const errors = failure?.fieldErrors?.[name];
            return <label key={name} className="grid min-w-0 content-start gap-1">
              {label}{required ? " *" : ""}
              <Input type={type} step={type === "number" ? "any" : undefined} name={name} required={required}
                list={name === "category" ? "categories" : undefined}
                aria-invalid={!!errors} aria-describedby={errors ? `${name}-error` : undefined}
                defaultValue={item?.[name] ?? (name === "serversPerBlock" ? 1 : "")} />
              {errors && <span id={`${name}-error`} className="text-destructive">{errors.join(" ")}</span>}
            </label>;
          })}
          <datalist id="categories">
            {["GPU", "CPU", "Hdisk", "Sdisk", "Network", "Storage", "Other"].map(value => <option key={value} value={value} />)}
          </datalist>
        </fieldset>
        {failure && <p role="alert" className="text-destructive">{failure.error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
          <Button disabled={pending} className="min-w-32">{pending ? "Saving…" : "Save hardware"}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
