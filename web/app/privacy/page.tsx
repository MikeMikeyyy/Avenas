import type { Metadata } from "next";
import { PRIVACY_SECTIONS, PRIVACY_UPDATED } from "@app/constants/legal";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function Privacy() {
  return <LegalPage title="Privacy Policy" updated={PRIVACY_UPDATED} sections={PRIVACY_SECTIONS} />;
}
