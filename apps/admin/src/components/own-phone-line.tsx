"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { ConfirmActionDialog } from "@/components/confirm-action-dialog";
import { HiddenTextSkeleton } from "@/components/loading-skeletons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemGroup, ItemTitle } from "@/components/ui/item";
import { useActiveBusiness } from "@/hooks/use-active-business";
import { invalidateBusinessNumbers } from "@/hooks/use-business-numbers";
import { formatPhoneNumberDisplay } from "@/lib/phone";
import { requestJson } from "@/lib/request-json";

type PhoneLine = { id: string; agentId: string; number: string; host: string; proxy: string; username: string; authUsername: string };
type PhoneLinesResponse = { available: boolean; lines: PhoneLine[] };

const EMPTY = { number: "", host: "", proxy: "", username: "", authUsername: "", password: "" };

/** The agent's number on the business's own phone line, from a phone company's SIP trunk. Shows nothing on a dashboard without a gateway for one. */
export function OwnPhoneLine({ agentId }: { agentId: string }) {
  const { t } = useTranslation("settings");
  const queryClient = useQueryClient();
  const { business } = useActiveBusiness();
  const businessId = business?.businessId ?? "";
  const canManage = Boolean(business && ["business_owner", "business_admin"].includes(business.role));
  const url = `/api/phone-line?businessId=${encodeURIComponent(businessId)}`;
  const lines = useQuery({ queryKey: ["phone-line", businessId], enabled: Boolean(businessId), queryFn: () => requestJson<PhoneLinesResponse>(url) });
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const line = lines.data?.lines.find((candidate) => candidate.agentId === agentId) ?? null;
  const refresh = async () => { await Promise.all([queryClient.invalidateQueries({ queryKey: ["phone-line", businessId] }), invalidateBusinessNumbers(queryClient, businessId)]); };
  const save = useMutation({
    mutationFn: () => requestJson(url, { method: "POST", body: JSON.stringify({ ...form, ...(line ? { phoneNumberId: line.id } : { agentId }) }) }),
    onSuccess: async () => {
      setOpen(false);
      toast.success(t("phoneNumber.ownLine.connected"));
      await refresh();
    },
    onError: (cause) => {
      const code = (cause as { code?: string } | null)?.code;
      setError(t(code === "invalid_number" ? "phoneNumber.ownLine.invalidNumber" : code === "number_unavailable" ? "phoneNumber.ownLine.numberUnavailable" : code === "invalid_line" ? "phoneNumber.ownLine.invalidLine" : "phoneNumber.ownLine.saveFailed"));
    },
  });
  const remove = useMutation({
    mutationFn: () => requestJson(url, { method: "DELETE", body: JSON.stringify({ phoneNumberId: line?.id }) }),
    onSuccess: async () => {
      toast.success(t("phoneNumber.ownLine.removed"));
      await refresh();
    },
    onError: () => toast.error(t("phoneNumber.ownLine.removeFailed")),
  });

  if (lines.isPending && businessId) {
    return (
      <ItemGroup aria-busy="true" spacing="section">
        <Item variant="outline">
          <ItemContent>
            <HiddenTextSkeleton>{t("phoneNumber.ownLine.title")}</HiddenTextSkeleton>
            <HiddenTextSkeleton>{t("phoneNumber.ownLine.empty")}</HiddenTextSkeleton>
          </ItemContent>
        </Item>
      </ItemGroup>
    );
  }
  if (!lines.data?.available) return null;

  const set = (key: keyof typeof EMPTY) => (event: React.ChangeEvent<HTMLInputElement>) => { setForm((current) => ({ ...current, [key]: event.target.value })); setError(null); };
  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!/^\+[0-9]{7,15}$/.test(form.number.replace(/[\s()-]/g, ""))) return setError(t("phoneNumber.ownLine.invalidNumber"));
    setError(null);
    save.mutate();
  }

  return (
    <ItemGroup spacing="section">
      <Item variant="outline">
        <ItemContent>
          <ItemTitle>{t("phoneNumber.ownLine.title")}</ItemTitle>
          {line ? (
            <>
              <p className="type-body text-foreground">{formatPhoneNumberDisplay(line.number) ?? line.number}</p>
              {line.host ? <p className="type-caption text-muted-foreground">{line.host}</p> : null}
            </>
          ) : (
            <p className="type-body-muted">{t("phoneNumber.ownLine.empty")}</p>
          )}
        </ItemContent>
        {canManage ? (
          <ItemActions>
            <Button onClick={() => { setForm(line ? { number: line.number, host: line.host, proxy: line.proxy, username: line.username, authUsername: line.authUsername, password: "" } : EMPTY); setError(null); setOpen(true); }} size="sm" type="button" variant="outline">{t(line ? "phoneNumber.ownLine.edit" : "phoneNumber.ownLine.connect")}</Button>
            {line ? <Button onClick={() => setRemoving(true)} size="sm" type="button" variant="ghost">{t("phoneNumber.ownLine.remove")}</Button> : null}
          </ItemActions>
        ) : null}
      </Item>
      <Dialog onOpenChange={(next) => { if (!save.isPending) setOpen(next); }} open={open}>
        <DialogContent>
          <form className="flex flex-col gap-6" onSubmit={submit}>
            <DialogHeader>
              <DialogTitle>{t("phoneNumber.ownLine.dialogTitle")}</DialogTitle>
            </DialogHeader>
            <FieldGroup>
              <Field data-invalid={error ? true : undefined}>
                <FieldLabel htmlFor="own-line-number">{t("phoneNumber.ownLine.number")}</FieldLabel>
                <Input autoComplete="off" disabled={Boolean(line)} id="own-line-number" inputMode="tel" onChange={set("number")} placeholder="+251111234567" required value={form.number} />
              </Field>
              <Field>
                <FieldLabel htmlFor="own-line-host">{t("phoneNumber.ownLine.host")}</FieldLabel>
                <Input autoCapitalize="none" autoComplete="off" id="own-line-host" onChange={set("host")} required spellCheck={false} value={form.host} />
              </Field>
              <Field>
                <FieldLabel htmlFor="own-line-proxy">{t("phoneNumber.ownLine.proxy")}</FieldLabel>
                <Input autoCapitalize="none" autoComplete="off" id="own-line-proxy" onChange={set("proxy")} spellCheck={false} value={form.proxy} />
              </Field>
              <Field>
                <FieldLabel htmlFor="own-line-username">{t("phoneNumber.ownLine.username")}</FieldLabel>
                <Input autoCapitalize="none" autoComplete="off" id="own-line-username" onChange={set("username")} spellCheck={false} value={form.username} />
              </Field>
              <Field>
                <FieldLabel htmlFor="own-line-auth-username">{t("phoneNumber.ownLine.authUsername")}</FieldLabel>
                <Input autoCapitalize="none" autoComplete="off" id="own-line-auth-username" onChange={set("authUsername")} spellCheck={false} value={form.authUsername} />
              </Field>
              <Field>
                <FieldLabel htmlFor="own-line-password">{t("phoneNumber.ownLine.password")}</FieldLabel>
                <Input autoComplete="new-password" id="own-line-password" onChange={set("password")} required={Boolean(form.username)} type="password" value={form.password} />
              </Field>
              {error ? <FieldError>{error}</FieldError> : null}
            </FieldGroup>
            <DialogFooter>
              <Button disabled={save.isPending} onClick={() => setOpen(false)} type="button" variant="outline">{t("phoneNumber.ownLine.cancel")}</Button>
              <Button loading={save.isPending} loadingLabel={t("common:pending.saving")} type="submit">{t(line ? "phoneNumber.ownLine.save" : "phoneNumber.ownLine.connect")}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmActionDialog cancelLabel={t("phoneNumber.ownLine.cancel")} confirmLabel={t("phoneNumber.ownLine.remove")} confirmVariant="destructive" onConfirm={async () => { await remove.mutateAsync(); }} onOpenChange={(next) => { if (!remove.isPending) setRemoving(next); }} open={removing} pending={remove.isPending} pendingLabel={t("common:pending.removing")} title={t("phoneNumber.ownLine.removeTitle", { number: line ? formatPhoneNumberDisplay(line.number) ?? line.number : "" })} />
    </ItemGroup>
  );
}
