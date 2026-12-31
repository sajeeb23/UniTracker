"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function TranscriptsRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/analytics/varsity");
  }, [router]);
  return null;
}
