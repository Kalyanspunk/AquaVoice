import { FarmShell } from "@/components/layout/farm-shell";

export default function FarmLayout({ children }: { children: React.ReactNode }) {
  return <FarmShell>{children}</FarmShell>;
}
