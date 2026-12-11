"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import { LIMITS } from "../../../convex/lib/domain";
import type { BrowseTool } from "./browse-tools";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { addDaysIso, formatRange, todayIso } from "@/lib/format";
import { useAction } from "@/lib/use-action";

export function RequestDialog({ tool, onClose }: { tool: BrowseTool | null; onClose: () => void }) {
  return (
    <Dialog
      open={tool !== null}
      onClose={onClose}
      title={tool ? `Borrow “${tool.name}”` : ""}
      description={tool ? `${tool.owner.firstName} will get a notification and can approve or decline.` : undefined}
    >
      {tool && <RequestForm key={tool._id} tool={tool} onDone={onClose} />}
    </Dialog>
  );
}

function RequestForm({ tool, onDone }: { tool: BrowseTool; onDone: () => void }) {
  const today = todayIso();
  const [startDate, setStart] = useState(today);
  const [endDate, setEnd] = useState(addDaysIso(today, 2));
  const [message, setMessage] = useState("");
  const request = useMutation(api.loans.request);
  const { run, pending } = useAction(request, "Request sent. We'll let you know when it's answered.");

  const tooLong =
    (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 + 1 > LIMITS.maxLoanDays;
  const invalid = !startDate || !endDate || endDate < startDate || tooLong;

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (invalid) return;
        const ok = await run({ toolId: tool._id, startDate, endDate, message: message.trim() || undefined });
        if (ok) onDone();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="From" htmlFor="start">
          <Input
            id="start"
            type="date"
            required
            min={today}
            max={addDaysIso(today, LIMITS.maxAdvanceDays)}
            value={startDate}
            onChange={(e) => {
              setStart(e.target.value);
              if (endDate < e.target.value) setEnd(e.target.value);
            }}
          />
        </Field>
        <Field label="Until (inclusive)" htmlFor="end">
          <Input
            id="end"
            type="date"
            required
            min={startDate || today}
            value={endDate}
            onChange={(e) => setEnd(e.target.value)}
          />
        </Field>
      </div>
      {tooLong && <p className="text-sm text-red-700">Loans can be at most {LIMITS.maxLoanDays} days.</p>}
      {tool.availability.bookedRanges.length > 0 && (
        <p className="rounded-lg bg-subtle px-3 py-2 text-xs text-ink-soft">
          Already booked: {tool.availability.bookedRanges.map((r) => formatRange(r.startDate, r.endDate)).join(", ")}
        </p>
      )}
      <Field
        label="Note to the lender (optional)"
        htmlFor="message"
        hint={`${message.length}/${LIMITS.message.max}. Only the lender sees this. It is never sent to automations.`}
      >
        <Textarea
          id="message"
          maxLength={LIMITS.message.max}
          placeholder="What's it for? When can you pick it up?"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={pending} disabled={invalid}>
          Send request
        </Button>
      </div>
    </form>
  );
}
