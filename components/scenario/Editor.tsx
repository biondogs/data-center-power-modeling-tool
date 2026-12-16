"use client";

import {
  createContext,
  useContext,
  useId,
  useState,
  useTransition,
  useRef,
  type ReactNode,
  type ComponentProps,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import type { ActionFailure, ActionResult } from "@/lib/useServerAction";

const Errors = createContext<ActionFailure["fieldErrors"]>(undefined);

export function useMutation() {
  const [failure, setFailure] = useState<ActionFailure>();
  const [pending, start] = useTransition();
  const busy = useRef(false);
  const [notice, setNotice] = useState("");
  function run<T>(action: () => Promise<ActionResult<T>>, done: (result?: T) => void) {
    if (busy.current || pending) return;
    busy.current = true;
    setFailure(undefined);
    start(async () => {
      try {
        const result = await action();
        if (result.success) done(result.data);
        else {
          setFailure(result);
          setNotice(result.error);
        }
      } catch {
        const error = "Could not confirm the result. Check your connection and reload before retrying.";
        setFailure({ success: false, error });
        setNotice(error);
      } finally {
        busy.current = false;
      }
    });
  }
  const feedback = failure && (
    <>
      <p role="alert" className="text-sm font-medium text-destructive">
        {failure.error}
      </p>
      {notice && (
        <button
          type="button"
          className="fixed bottom-4 right-4 z-[60] max-w-[85%] rounded-md bg-primary p-3 text-left text-sm text-primary-foreground shadow-md in-[[role=dialog]]:static"
          onClick={() => setNotice("")}
        >
          {notice} · Dismiss
        </button>
      )}
    </>
  );
  return { run, pending, feedback, errors: failure?.fieldErrors };
}

export function Field({
  label,
  options,
  name,
  ...props
}: ComponentProps<"input"> & {
  name: string;
  label: string;
  options?: Array<[string, string]>;
}) {
  const id = useId();
  const error = useContext(Errors)?.[name]?.join(" ");
  const attrs = { id, name, "aria-invalid": !!error, "aria-describedby": error ? `${id}-error` : undefined };
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <label className="block font-medium" htmlFor={id}>
        {label}
      </label>
      {options ? (
        <select
          {...attrs}
          defaultValue={props.defaultValue}
          required={props.required}
          className="min-h-10 w-full rounded-md border border-foreground/60 bg-background px-2"
        >
          {options.map(([value, text]) => (
            <option value={value} key={value}>
              {text}
            </option>
          ))}
        </select>
      ) : (
        <Input
          {...attrs}
          step={props.type === "number" ? "any" : undefined}
          {...props}
          className="min-h-10 border-foreground/60"
        />
      )}
      {error && (
        <span id={`${id}-error`} className="text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}

export const text = (data: FormData, key: string) => String(data.get(key) ?? "").trim();
export const number = (data: FormData, key: string) =>
  text(data, key) === "" ? NaN : Number(text(data, key));

type FormProps<T> = {
  save: (data: FormData) => Promise<ActionResult<T>>;
  done: (data?: T) => void;
  children: ReactNode;
  submit: string;
  destructive?: boolean;
  cancel?: () => void;
};

export function EditorForm<T>({ save, done, children, submit, destructive, cancel }: FormProps<T>) {
  const { pending, run, feedback, errors } = useMutation();
  return (
    <form
      className="min-w-0 space-y-4 max-md:[&_button]:min-h-11 max-md:[&_input:not([type=checkbox])]:min-h-11 max-md:[&_select]:min-h-11 [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-foreground"
      aria-busy={pending}
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        run(() => save(form), done);
      }}
    >
      <Errors.Provider value={errors}>
        <fieldset disabled={pending} className="min-w-0 space-y-4">
          {children}
        </fieldset>
      </Errors.Provider>
      {feedback}
      <div className="flex flex-wrap justify-end gap-2">
        {cancel && (
          <Button type="button" variant="outline" disabled={pending} onClick={cancel}>
            Cancel
          </Button>
        )}
        <Button
          disabled={pending}
          type={destructive ? "button" : "submit"}
          onClick={destructive ? (e) => e.currentTarget.form?.requestSubmit() : undefined}
          variant={destructive ? "destructive" : "default"}
          className="relative min-w-24"
        >
          <span className={pending ? "invisible" : ""}>{submit}</span>
          {pending && (
            <span className="absolute" role="status">
              Saving…
            </span>
          )}
        </Button>
      </div>
    </form>
  );
}

export function Editor<T>({
  trigger,
  title,
  description,
  wide,
  done,
  ...form
}: Omit<FormProps<T>, "done"> & {
  trigger: ReactNode;
  title: string;
  description: string;
  wide?: boolean;
  done?: (data?: T) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className={`max-h-[90dvh] grid-cols-1 overflow-y-auto p-4 sm:p-6 ${wide ? "sm:max-w-3xl" : ""}`}
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => {
          if (document.querySelector("[role=dialog] form[aria-busy=true]")) e.preventDefault();
        }}
      >
        <DialogTitle className="break-words leading-snug">{title}</DialogTitle>
        <DialogDescription className="break-words">{description}</DialogDescription>
        <EditorForm
          {...form}
          cancel={() => setOpen(false)}
          done={(result) => {
            setOpen(false);
            done?.(result);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
