import { redirect } from "next/navigation";

export default function LegacyDetectRedirectPage() {
  redirect("/advance/detect");
}
