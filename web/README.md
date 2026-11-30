# Avenas website

Next.js 16, in its own folder beside the app. Nothing here ships in the app.
The whole record is in `docs/ARCHITECTURE.md`, "Website (web/)".

## Run it

```
cd web
npm install      # first time only
npm run dev      # http://localhost:3000
```

`npm run build` checks it builds, `npm run lint` lints it.

## Where things are

- `app/page.tsx`: the landing page. `app/privacy`, `app/terms`, `app/support`: their pages.
- `app/globals.css`: the look (glass, pills, buttons, type).
- `components/`: the nav, footer, phone frame, App Store button, background.
- `lib/screens.ts`: the app screenshots. Put a PNG in `public/screens/` and set its `src`.
- The Privacy Policy, Terms and Help & FAQ text, and the brand colours, come from the app's
  own files in `../constants/` (`legal.ts`, `helpFaq.ts`, `theme.ts`). Change the words there
  and the app and the website both change.

## Before going public

- Swap `components/AppStoreButton.tsx` for Apple's official "Download on the App Store" badge.
- A domain, then the website's address in Supabase's redirect URLs (for sign-in, later).
