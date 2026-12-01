import { AppShell } from "@/components/app-shell";

export default function AdvanceLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <AppShell>{children}</AppShell>;
}
