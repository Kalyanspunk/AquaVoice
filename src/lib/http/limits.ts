// Bound in-process read/synthesis traffic without mutating the farm database.
export function rollingLimit(maximum: number, windowMs: number, maxAccounts = 4096) {
  const windows = new Map<string, number[]>();
  return (id: string, now = Date.now()) => {
    const cutoff = now - windowMs;
    const window = (windows.get(id) ?? []).filter((time) => time > cutoff);
    if (window.length >= maximum) return false;
    if (!windows.has(id) && windows.size >= maxAccounts) {
      for (const [account, times] of windows) if ((times.at(-1) ?? 0) <= cutoff) windows.delete(account);
      if (windows.size >= maxAccounts) return false;
    }
    windows.set(id, [...window, now]);
    return true;
  };
}
