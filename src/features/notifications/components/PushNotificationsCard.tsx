"use client";

import { BellRing } from "lucide-react";
import { Alert, Badge, Button, Card } from "@/src/core/ui";
import { formatDate } from "@/src/core/format/format-date";
import type { ThisBrowserPush } from "@/src/core/pwa/push-device";
import { useEnablePush } from "../hooks/useEnablePush";
import { useGetPushStatus } from "../hooks/useGetPushStatus";
import { useGetThisBrowserPush } from "../hooks/useGetThisBrowserPush";
import { useRemovePushDevice } from "../hooks/useRemovePushDevice";
import type { PushDeviceDto } from "../schemas/push-subscription.schema";

/**
 * Push notifications on this device (NOTIF-5 with the tab closed): an "Enable" button and the list
 * of the person's devices. The permission prompt appears only when the button is clicked, never on
 * load. Every state is spelled out: loading, error, not set up on the server, a browser without
 * push, no background worker, permission blocked, off, on.
 */
export function PushNotificationsCard() {
  const status = useGetPushStatus();
  const browser = useGetThisBrowserPush();
  const enable = useEnablePush();
  const remove = useRemovePushDevice();
  // What this browser says. Undefined only while it is being read (it cannot fail).
  const thisBrowser = browser.data;

  return (
    <Card
      title="Push notifications"
      description="Get important updates on this device, even when EventSphere is closed."
    >
      {status.isPending || thisBrowser === undefined ? (
        <PushSkeleton />
      ) : status.isError ? (
        <Alert tone="error" title="We couldn't load your devices">
          Something went wrong while loading your push settings.
          <Button
            variant="secondary"
            onClick={() => void status.refetch()}
            className="mt-3"
          >
            Try again
          </Button>
        </Alert>
      ) : !status.data.configured ||
        !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ? (
        <Alert tone="info" title="Not set up yet">
          Push notifications are not set up on this server.
        </Alert>
      ) : (
        <div className="space-y-5">
          <ThisDevice
            browser={thisBrowser}
            devices={status.data.devices}
            enableState={enable}
            isRemoving={remove.isPending}
            onEnable={() => enable.mutate()}
            onTurnOff={(id) => remove.mutate(id)}
          />
          {remove.isError && (
            <Alert tone="error" title="We couldn't remove that device">
              Please try again.
            </Alert>
          )}
          <DeviceList
            devices={status.data.devices}
            thisDeviceId={thisBrowser.deviceId}
            removingId={remove.isPending ? remove.variables : undefined}
            onRemove={(id) => remove.mutate(id)}
          />
        </div>
      )}
    </Card>
  );
}

type ThisDeviceProps = {
  browser: ThisBrowserPush;
  devices: readonly PushDeviceDto[];
  enableState: ReturnType<typeof useEnablePush>;
  isRemoving: boolean;
  onEnable: () => void;
  onTurnOff: (deviceId: string | null) => void;
};

/** The state of THIS browser and the one button that fits it. */
function ThisDevice({
  browser,
  devices,
  enableState,
  isRemoving,
  onEnable,
  onTurnOff,
}: ThisDeviceProps) {
  const { supported, workerActive, permission, subscribed, deviceId } = browser;

  if (!supported) {
    return (
      <Alert tone="info" title="This browser can't get push notifications">
        On an iPhone or iPad, add EventSphere to your Home Screen first, then
        open it from there.
      </Alert>
    );
  }
  if (!workerActive) {
    return (
      <Alert tone="info" title="The background worker isn't running">
        Push needs the app&apos;s background worker. It runs in the installed or
        production version of the app, not in development.
      </Alert>
    );
  }
  if (permission === "denied") {
    return (
      <Alert tone="warning" title="Notifications are blocked">
        Allow notifications for this site in your browser&apos;s settings, then
        come back to this page.
      </Alert>
    );
  }

  // On = this browser holds a subscription AND the server lists it as this person's device.
  const isOn =
    permission === "granted" &&
    subscribed &&
    deviceId !== null &&
    devices.some((device) => device.id === deviceId);

  if (isOn) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-medium">
          <BellRing aria-hidden="true" className="size-4 text-success" />
          Push is on for this device.
        </p>
        <Button
          variant="secondary"
          onClick={() => onTurnOff(deviceId)}
          isPending={isRemoving}
        >
          Turn off on this device
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Button onClick={onEnable} isPending={enableState.isPending}>
        <BellRing aria-hidden="true" className="size-4" />
        Enable push on this device
      </Button>
      <EnableResult state={enableState} />
    </div>
  );
}

/** What to tell the person after they pressed Enable and it did not end in "on". */
function EnableResult({ state }: { state: ReturnType<typeof useEnablePush> }) {
  if (state.isError) {
    return (
      <Alert tone="error" title="We couldn't turn on push">
        {state.error.code === "PUSH_NOT_CONFIGURED"
          ? "Push notifications are not set up on this server."
          : "Please try again."}
      </Alert>
    );
  }
  switch (state.data?.status) {
    case "dismissed":
      return (
        <Alert tone="info">
          Permission wasn&apos;t granted. You can try again when you&apos;re
          ready.
        </Alert>
      );
    case "no-worker":
    case "unsupported":
    case "not-configured":
      return (
        <Alert tone="error" title="We couldn't turn on push">
          Push isn&apos;t available on this device right now.
        </Alert>
      );
    default:
      return null; // enabled (the card switches to "on"), denied (the card shows "blocked")
  }
}

function DeviceList({
  devices,
  thisDeviceId,
  removingId,
  onRemove,
}: {
  devices: readonly PushDeviceDto[];
  thisDeviceId: string | null;
  removingId: string | null | undefined;
  onRemove: (id: string) => void;
}) {
  return (
    <div>
      <h3 className="text-sm font-semibold">Your devices</h3>
      {devices.length === 0 ? (
        <p className="mt-1 text-sm text-muted">
          No devices yet. Enable push on this device to add it.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {devices.map((device) => (
            <li
              key={device.id}
              className="flex items-center justify-between gap-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {device.label}
                  {device.id === thisDeviceId && (
                    <Badge tone="brand">This device</Badge>
                  )}
                </p>
                <p className="text-xs text-muted">
                  Added {formatDate(device.createdAt)} ·{" "}
                  {device.lastUsedAt
                    ? `Last used ${formatDate(device.lastUsedAt)}`
                    : "Not used yet"}
                </p>
              </div>
              <Button
                variant="secondary"
                onClick={() => onRemove(device.id)}
                isPending={removingId === device.id}
                aria-label={`Remove ${device.label}`}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Grey placeholder blocks while the settings load. */
function PushSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading push settings"
      className="animate-pulse space-y-3 motion-reduce:animate-none"
    >
      <div className="h-10 w-56 rounded-md bg-surface-subtle" />
      <div className="h-4 w-32 rounded bg-surface-subtle" />
      <div className="h-10 w-full rounded bg-surface-subtle" />
    </div>
  );
}
