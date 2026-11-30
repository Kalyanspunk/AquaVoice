import "server-only";

import { workspaceResultSchema, type FarmCommand, type RepositoryError, type RepositoryResult } from "@/lib/farm/repository";
import { farmDay } from "@/lib/farm/dates";
import type { Json } from "@/types/database";
import type { FarmSupabaseClient } from "./server";

function json(input: object): Json {
  // Server callers first parse application inputs with Zod.
  return JSON.parse(JSON.stringify(input)) as Json;
}

function errorReason(code: string): RepositoryError {
  if (code === "PGRST301" || code === "PGRST303") return "session";
  if (["PGRST202", "PGRST205", "42P01", "42883"].includes(code)) return "configuration";
  if (code === "23505") return "conflict";
  if (code.startsWith("22") || code.startsWith("23") || code === "42501") return "invalid";
  return "unavailable";
}

export class SupabaseFarmRepository {
  constructor(private readonly client: FarmSupabaseClient) {}

  async read(): Promise<RepositoryResult> {
    const { data, error } = await this.client.rpc("aq_workspace");
    if (error) return { ok: false, reason: errorReason(error.code) };
    const result = workspaceResultSchema.safeParse(data);
    return result.success ? { ok: true, data: result.data } : { ok: false, reason: "unavailable" };
  }

  async execute(command: FarmCommand): Promise<RepositoryResult> {
    if (!this.validDate(command)) return { ok: false, reason: "invalid" };
    const response = await this.write(command);
    if (response.error) return { ok: false, reason: errorReason(response.error.code) };
    if ((command.kind === "delete" || command.kind === "draft") && response.data !== true) return { ok: false, reason: "invalid" };
    const readback = await this.read();
    return readback.ok ? readback : { ok: false, reason: "refresh" };
  }

  private validDate(command: FarmCommand) {
    const today = farmDay();
    const valid = (value?: string) => !value || (value >= "1900-01-01" && value <= today);
    if (command.kind === "create" || command.kind === "edit") return valid(command.activity.date);
    if (command.kind === "onboard") return command.ponds.every(({ crop }) => valid(crop.stockedOn) && valid(crop.harvestedOn));
    if (command.kind === "draft") return command.draft.ponds.every(({ crop }) => valid(crop.stockedOn) && valid(crop.harvestedOn));
    if (command.kind === "pond") return valid(command.pond.crop.stockedOn) && valid(command.pond.crop.harvestedOn);
    if (command.kind === "crop") return valid(command.crop.stockedOn) && valid(command.crop.harvestedOn);
    return true;
  }

  private async write(command: FarmCommand) {
    switch (command.kind) {
      case "onboard":
        return this.client.rpc("aq_onboard", { p: json({ profile: command.profile, farm: command.farm, ponds: command.ponds }), p_language: command.language });
      case "draft":
        return this.client.rpc("aq_save_draft", { p: json(command.draft) });
      case "profile":
        return this.client.rpc("aq_save_profile", { p: json({ profile: command.profile, farm: command.farm }) });
      case "language":
        return this.client.rpc("aq_save_profile", { p: json({ language: command.language }) });
      case "pond":
        return this.client.rpc("aq_save_pond", { p: json(command.pond) });
      case "crop":
        return this.client.rpc("aq_save_crop", { p_pond: command.pondId, p: json(command.crop) });
      case "create":
        return this.client.rpc("aq_write_activity", { p: json(command.activity), p_mode: "add", p_source: command.source, p_key: command.idempotencyKey });
      case "edit":
        return this.client.rpc("aq_write_activity", { p: json(command.activity), p_mode: "edit", p_source: "manual", p_key: command.activity.id });
      case "delete":
        return this.client.rpc("aq_delete_activity", { p_id: command.id });
    }
  }
}
