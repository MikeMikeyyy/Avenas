import { ArrowUpRight } from "lucide-react";
import { APP_STORE_URL } from "@/lib/site";

/** The way to the app on the App Store, as the site's main button.
 *  Before the site goes public, swap this for Apple's own "Download on the
 *  App Store" badge (developer.apple.com/app-store/marketing/guidelines):
 *  Apple asks that its badge be used as given, not redrawn. */
export default function AppStoreButton({ quiet = false }: { quiet?: boolean }) {
  return (
    <a className={`btn ${quiet ? "btn-pill" : "btn-ink"}`} href={APP_STORE_URL} target="_blank" rel="noopener noreferrer">
      <span className="stack">
        <small>Download on the</small>
        App Store
      </span>
      <ArrowUpRight size={18} strokeWidth={1.6} aria-hidden />
    </a>
  );
}
