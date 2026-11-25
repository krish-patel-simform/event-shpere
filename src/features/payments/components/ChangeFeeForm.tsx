"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Alert, Button, Card, TextField } from "@/src/core/ui";
import type { ApiError } from "@/src/core/api-client/base-api.service";
import { useCreatePlatformFee } from "../hooks/useCreatePlatformFee";
import {
  emptyFeeForm,
  feeFormSchema,
  toCreatePlatformFeeBody,
  type FeeFormValues,
} from "../schemas/platform-fee-form.schemas";
import type {
  CreatePlatformFeeBody,
  PlatformFeeDto,
} from "../schemas/platform-fee.schemas";
import {
  EXAMPLE_TICKET_PAISE,
  formatFeeStart,
  previewSplit,
} from "../utils/platform-fee-display";
import { formatRupees, rupeesToPaise } from "../utils/platform-fee-money";
import { ConfirmFeeChangeDialog } from "./ConfirmFeeChangeDialog";

/** The server's field names → the form's. */
const FORM_FIELD: Record<string, keyof FeeFormValues> = {
  feeAmount: "amount",
  effectiveFrom: "effectiveAt",
};

/**
 * The "Change the fee" card: the amount in rupees, when it starts (now or a later date in India
 * Standard Time) and a live preview of what a ticket then costs. "Review change" opens a
 * confirmation; only after that is the fee saved (POST /api/admin/platform-fee). A saved fee is
 * a new row in the history: nothing is edited.
 */
export function ChangeFeeForm({ current }: { current: PlatformFeeDto | null }) {
  const create = useCreatePlatformFee();
  const [pending, setPending] = useState<CreatePlatformFeeBody | null>(null);
  // The request that last failed, to say which time was taken in the 409 message.
  const [tried, setTried] = useState<CreatePlatformFeeBody | null>(null);
  const [saved, setSaved] = useState<PlatformFeeDto | null>(null);

  const form = useForm<FeeFormValues>({
    resolver: zodResolver(feeFormSchema),
    defaultValues: emptyFeeForm,
    mode: "onChange",
  });
  const {
    register,
    handleSubmit,
    reset,
    setError,
    trigger,
    control,
    formState: { errors, isValid },
  } = form;
  const amount = useWatch({ control, name: "amount" });
  const when = useWatch({ control, name: "when" });

  // Leaving the page hides it (React <Activity>) instead of unmounting it, so the form would
  // still be filled in when the admin comes back. Start it empty again.
  useLayoutEffect(
    () => () => {
      reset(emptyFeeForm);
      create.reset();
      setPending(null);
      setTried(null);
      setSaved(null);
    },
    // `reset` and `create.reset` are stable; this must run only when the page is hidden.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // After a failed save, move keyboard focus to the message.
  const errorBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (create.isError) errorBox.current?.focus();
  }, [create.isError]);

  const confirm = () => {
    if (!pending) return;
    const body = pending;
    setTried(body);
    create.mutate(body, {
      onSuccess: (fee) => {
        setPending(null);
        setSaved(fee);
        reset(emptyFeeForm);
      },
      onError: (error: ApiError) => {
        setPending(null);
        // A field the server refused (it checks the same rules again) goes under that field.
        for (const [name, messages] of Object.entries(error.fieldErrors)) {
          const field = FORM_FIELD[name];
          if (field && messages[0]) setError(field, { message: messages[0] });
        }
      },
    });
  };

  const feePaise = rupeesToPaise(amount ?? "");
  const split =
    feePaise === null ? null : previewSplit(EXAMPLE_TICKET_PAISE, feePaise);
  const isTaken = create.error?.code === "FEE_ALREADY_SCHEDULED";

  return (
    <Card
      title="Change the fee"
      description="Adds a new row to the history. You cannot edit a past row."
    >
      <form
        noValidate
        className="space-y-5"
        onSubmit={handleSubmit((values) => {
          create.reset();
          setSaved(null);
          setPending(toCreatePlatformFeeBody(values));
        })}
      >
        {saved && (
          <Alert
            tone="success"
            title={
              saved.status === "scheduled"
                ? "Fee change scheduled"
                : "Platform fee changed"
            }
          >
            {saved.status === "scheduled"
              ? `${formatRupees(saved.feeAmount)} from ${formatFeeStart(saved.effectiveFrom)}. It appears in the history as Scheduled.`
              : `${formatRupees(saved.feeAmount)} per event ticket, from now on.`}{" "}
            <a href="#fee-history" className="font-semibold underline">
              View history
            </a>
          </Alert>
        )}
        {create.isError &&
          (isTaken ? (
            <Alert
              ref={errorBox}
              tone="warning"
              title={`A fee change already exists for ${tried?.effectiveFrom ? formatFeeStart(tried.effectiveFrom) : "that time"}`}
            >
              Only one fee can start at a given time. Cancel the scheduled
              change first, or choose a different time.
            </Alert>
          ) : (
            <Alert
              ref={errorBox}
              tone="error"
              title="We couldn't save the fee change"
            >
              {create.error.message}
            </Alert>
          ))}

        <TextField
          label="Fee amount (in rupees)"
          inputMode="decimal"
          autoComplete="off"
          placeholder="e.g. 50"
          hint="Charged once on every event ticket. Enter 0 to switch the fee off."
          error={errors.amount?.message}
          readOnly={create.isPending}
          className="max-w-xs"
          {...register("amount")}
        />

        <div className="space-y-1.5">
          <label htmlFor="fee-currency" className="block text-sm font-semibold">
            Currency
          </label>
          <select
            id="fee-currency"
            disabled
            aria-describedby="fee-currency-hint"
            className="w-full max-w-xs rounded-md border border-field bg-surface-subtle px-3 py-2 text-sm text-muted"
          >
            <option>INR · Indian rupee</option>
          </select>
          <p id="fee-currency-hint" className="text-sm text-muted">
            There is one fee per currency. Events are priced in INR for now.
          </p>
        </div>

        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold">Effective from</legend>
          <label className="flex items-start gap-3">
            <input
              type="radio"
              value="now"
              className="mt-1 size-4"
              {...register("when", {
                onChange: () => void trigger("effectiveAt"),
              })}
            />
            <span>
              <span className="block font-semibold">Right away</span>
              <span className="block text-sm text-muted">
                Applies to payments created from now on.
              </span>
            </span>
          </label>
          <div className="flex items-start gap-3">
            <input
              type="radio"
              value="later"
              id="fee-when-later"
              className="mt-1 size-4"
              {...register("when", {
                onChange: () => void trigger("effectiveAt"),
              })}
            />
            <div className="flex-1 space-y-2">
              <label htmlFor="fee-when-later" className="block">
                <span className="block font-semibold">On a date</span>
                <span className="block text-sm text-muted">
                  Pick a date and time in the future. India Standard Time.
                </span>
              </label>
              <TextField
                type="datetime-local"
                label="Date and time"
                disabled={when !== "later"}
                error={errors.effectiveAt?.message}
                className="max-w-xs"
                {...register("effectiveAt")}
              />
            </div>
          </div>
        </fieldset>

        <div className="space-y-1.5 rounded-md border border-line bg-surface-subtle p-4 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Preview · {formatRupees(EXAMPLE_TICKET_PAISE)} ticket
          </p>
          <div className="flex justify-between gap-3">
            <span>Attendee pays</span>
            <b>{split ? formatRupees(split.attendeePays) : "—"}</b>
          </div>
          <div className="flex justify-between gap-3 text-muted">
            <span>Organizer receives</span>
            <span>{split ? formatRupees(split.organizerReceives) : "—"}</span>
          </div>
          <div className="flex justify-between gap-3 text-muted">
            <span>EventSphere keeps (before Stripe&apos;s fee)</span>
            <span>{split ? formatRupees(split.platformKeeps) : "—"}</span>
          </div>
        </div>

        <Alert
          tone="warning"
          title="Check Stripe's cost before lowering the fee"
        >
          Stripe&apos;s processing fee is taken from EventSphere&apos;s share,
          not the organizer&apos;s. At roughly 2–3% a ₹1,550 payment costs about
          ₹31–47, so a small flat fee can leave little, or lose money, on
          expensive tickets. Check Stripe India&apos;s current pricing.
        </Alert>

        <div className="flex flex-wrap justify-end gap-3">
          <Button
            variant="secondary"
            onClick={() => {
              reset(emptyFeeForm);
              create.reset();
              setSaved(null);
            }}
          >
            Clear
          </Button>
          <Button type="submit" disabled={!isValid || create.isPending}>
            Review change
          </Button>
        </div>
      </form>

      <ConfirmFeeChangeDialog
        change={pending}
        current={current}
        isPending={create.isPending}
        onConfirm={confirm}
        onClose={() => setPending(null)}
      />
    </Card>
  );
}
