"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

export default function MobileBackButton() {
  const router = useRouter();
  function goBack() {
    const historyIndex = (window.history.state as { idx?: number } | null)?.idx;
    if (typeof historyIndex === "number" && historyIndex > 0) router.back();
    else router.push("/");
  }

  return <button className="icon-button page-back" type="button" onClick={goBack} aria-label="Go back">
    <ArrowLeft size={19} />
  </button>;
}
