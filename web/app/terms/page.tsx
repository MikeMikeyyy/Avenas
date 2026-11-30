import type { Metadata } from "next";
import { TERMS_SECTIONS, TERMS_UPDATED } from "@app/constants/legal";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms of Service" };

export default function Terms() {
  return <LegalPage title="Terms of Service" updated={TERMS_UPDATED} sections={TERMS_SECTIONS} />;
}
