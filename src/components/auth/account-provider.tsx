"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";

import { executeFarmCommand, readFarmAccount } from "@/app/account/actions";
import { initialData, removeActivity, replaceWorkspace, saveActivity } from "@/lib/farm/data";
import type { FarmCommand, FarmRepository, RepositoryResult } from "@/lib/farm/repository";
import { DocumentLanguage, FarmAccountContext, type FarmSnapshot } from "@/lib/farm/store";
import type { Activity } from "@/types/farm";

function basicSnapshot(result: RepositoryResult): FarmSnapshot {
  if (!result.ok) return { data: initialData, ready: true, issue: result.reason };
  const { language, workspace } = result.data;
  return {
    ready: true, issue: null, draft: result.data.draft ?? undefined,
    data: { ...initialData, preferences: { ...initialData.preferences, language }, active: workspace ? "personal" : null, personal: workspace },
  };
}

export function AccountProvider({ initial, children }: { initial: RepositoryResult; children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState(() => basicSnapshot(initial));
  const [readFailed, setReadFailed] = useState(!initial.ok);
  const [requestPending, setPending] = useState(false);
  const busy = useRef(false);

  async function request(operation: () => Promise<RepositoryResult>, reading = false) {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    try {
      const result = await operation();
      if (result.ok) {
        setState(basicSnapshot(result));
        setReadFailed(false);
        return true;
      }
      if (result.reason === "session") {
        setState(basicSnapshot(result));
        setReadFailed(true);
        router.replace("/login?status=session");
      } else {
        setState((previous) => ({ ...previous, issue: result.reason }));
        if (reading) setReadFailed(true);
      }
      return false;
    } catch {
      setState((previous) => ({ ...previous, issue: "unavailable" }));
      if (reading) setReadFailed(true);
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const execute = (command: FarmCommand) => request(() => executeFarmCommand(command));
  const repository: FarmRepository = {
    onboard: ({ profile, farm, ponds }, language) => execute({ kind: "onboard", profile, farm, ponds, language }),
    saveDraft: (draft) => execute({ kind: "draft", draft }),
    saveProfile: (profile, farm) => execute({ kind: "profile", profile, farm }),
    setLanguage: (language) => execute({ kind: "language", language }),
    savePond: (pond) => execute({ kind: "pond", pond }),
    saveCrop: (pondId, crop) => execute({ kind: "crop", pondId, crop }),
    createActivity: execute,
    editActivity: (activity) => execute({ kind: "edit", activity }),
    deleteActivity: (id) => execute({ kind: "delete", id }),
  };
  const reload = async () => { await request(readFarmAccount, true); };
  function syncActivity(change: Activity | string) {
    setState((previous) => {
      const workspace = previous.data.personal;
      if (!workspace) return previous;
      const updated = typeof change === "string" ? removeActivity(workspace, change)
        : saveActivity(workspace, change, workspace.activities.some(({ id }) => id === change.id) ? "edit" : "add");
      return { ...previous, data: replaceWorkspace(previous.data, "personal", updated) };
    });
    void request(readFarmAccount);
  }

  return (
    <FarmAccountContext.Provider value={{ state, repository, requestPending, reload, readFailed, syncActivity }}>
      <DocumentLanguage />
      {children}
    </FarmAccountContext.Provider>
  );
}
