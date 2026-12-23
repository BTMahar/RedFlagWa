import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Watch WA Spend — Vendor Alerts",
  description: "Washington State contracts coming up for renewal, amended, newly awarded or bought through master contracts, with alerts by email or text.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet" />
        {/* Apply the saved color choice before the page paints, so it doesn't flash. */}
        <script dangerouslySetInnerHTML={{ __html: `try{var t=localStorage.getItem("wws_theme");if(t==="light"||t==="dark")document.documentElement.setAttribute("data-theme",t)}catch(e){}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
