"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { LIMITS } from "../../../convex/lib/domain";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import {
  CATEGORY_LABELS,
  CONDITION_LABELS,
  TOOL_CATEGORIES,
  TOOL_CONDITIONS,
  type ToolCategory,
  type ToolCondition,
} from "@/lib/labels";
import { useAction } from "@/lib/use-action";

export type ListingDraft = {
  _id?: Id<"tools">;
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
};

const EMPTY: ListingDraft = { name: "", category: "power_tools", condition: "good", description: "" };

export function ListingDialog({
  open,
  initial,
  onClose,
}: {
  open: boolean;
  initial: ListingDraft | null;
  onClose: () => void;
}) {
  const editing = Boolean(initial?._id);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editing ? "Edit listing" : "List a tool"}
      description={editing ? undefined : "Neighbours will see the name, category, condition and description, plus your first name."}
    >
      {open && <ListingForm key={initial?._id ?? "new"} initial={initial ?? EMPTY} onDone={onClose} />}
    </Dialog>
  );
}

function ListingForm({ initial, onDone }: { initial: ListingDraft; onDone: () => void }) {
  const [draft, setDraft] = useState(initial);
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const save = useAction(
    async (d: ListingDraft) => {
      const fields = { name: d.name, category: d.category, condition: d.condition, description: d.description };
      if (d._id) await update({ toolId: d._id, ...fields });
      else await create(fields);
    },
    initial._id ? "Listing updated." : "Your tool is listed.",
  );
  const set = <K extends keyof ListingDraft>(key: K, value: ListingDraft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await save.run(draft)) onDone();
      }}
    >
      <Field label="Name" htmlFor="name">
        <Input
          id="name"
          required
          autoFocus
          minLength={LIMITS.toolName.min}
          maxLength={LIMITS.toolName.max}
          placeholder="e.g. Cordless drill (18V)"
          value={draft.name}
          onChange={(e) => set("name", e.target.value)}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Category" htmlFor="category">
          <Select id="category" value={draft.category} onChange={(e) => set("category", e.target.value as ToolCategory)}>
            {TOOL_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Condition" htmlFor="condition">
          <Select id="condition" value={draft.condition} onChange={(e) => set("condition", e.target.value as ToolCondition)}>
            {TOOL_CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {CONDITION_LABELS[c]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Short description" htmlFor="description" hint={`${draft.description.length}/${LIMITS.description.max}`}>
        <Textarea
          id="description"
          maxLength={LIMITS.description.max}
          placeholder="Anything a borrower should know: accessories, quirks, pickup tips."
          value={draft.description}
          onChange={(e) => set("description", e.target.value)}
        />
      </Field>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.pending}>
          {initial._id ? "Save changes" : "List tool"}
        </Button>
      </div>
    </form>
  );
}
