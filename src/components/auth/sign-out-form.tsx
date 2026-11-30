"use client";

import { useFormStatus } from "react-dom";
import { signOut } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { authCopy } from "@/data/auth-copy";
import { useAppCopy } from "@/hooks/use-app-copy";
import { voiceRecoveryKey } from "@/lib/commands/contracts";

function SignOutButton() {
  const { language } = useAppCopy();
  const { pending } = useFormStatus();
  const copy = authCopy[language];
  return <Button variant="secondary" type="submit" disabled={pending}>{pending ? copy.working : copy.signOut}</Button>;
}

export function SignOutForm() {
  return <form action={signOut} onSubmit={() => {
    try { sessionStorage.removeItem(voiceRecoveryKey); } catch { /* Browser storage may be unavailable. */ }
  }}><SignOutButton /></form>;
}
