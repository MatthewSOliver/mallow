import type { Metadata } from "next";
import "@fontsource-variable/shantell-sans";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mallow — collaborative whiteboards",
  description: "A calm place to think together.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
