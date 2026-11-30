import "server-only";

export function voiceExecutionSecret() {
  const value = process.env.AQUAVOICE_EXECUTION_SECRET;
  return value && /^[0-9a-f]{64}$/.test(value) ? value : null;
}
