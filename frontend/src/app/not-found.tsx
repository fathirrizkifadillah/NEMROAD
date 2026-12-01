import Link from "next/link";
import { FileQuestion } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Empty className="max-w-md border bg-card py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <FileQuestion />
          </EmptyMedia>
          <EmptyTitle>Halaman Tidak Ditemukan</EmptyTitle>
          <EmptyDescription>
            Rute yang Anda tuju tidak tersedia pada workbench NEMROAD.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row justify-center gap-2">
          <Button render={<Link href="/" />} nativeButton={false}>
            Beranda Sederhana
          </Button>
          <Button
            variant="outline"
            render={<Link href="/advance" />}
            nativeButton={false}
          >
            Mode Lanjutan
          </Button>
        </EmptyContent>
      </Empty>
    </div>
  );
}
