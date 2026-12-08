import type { Metadata, Viewport } from "next";
import { Inter, Outfit } from "next/font/google";
import "./globals.css";
import "./navy-interface.css";
import { Providers } from "@/components/providers";
import { instanceBrand } from "@/lib/instance-brand";
import { BrandProvider } from "@/contexts/brand-context";
import { productBrand } from "@/lib/product-brand";
import { NAVY_THEME_INIT } from "@/lib/brand-theme";

const inter = Inter({ subsets: ["latin"] });
const outfit = Outfit({ subsets: ["latin"], variable: "--font-brand-heading", display: "swap" });
// Branding is instance configuration, including when a shared image is built without secrets.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const brand = instanceBrand(), product = productBrand(brand);
  return { title: product.name, applicationName: product.name, description: product.description,
    icons: { icon: product.icon, ...(brand === "hadar" ? { apple: "/brand/navy/apple-touch-icon.png" } : {}) },
    ...(brand === "hadar" ? { manifest: "/manifest.webmanifest" } : {}),
  };
}
export async function generateViewport(): Promise<Viewport> { return instanceBrand() === "hadar" ? { themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F7F5FB" }, { media: "(prefers-color-scheme: dark)", color: "#0E0820" }] } : {}; }

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" data-brand={instanceBrand()} suppressHydrationWarning>
      <head>{instanceBrand() === "hadar" && <script dangerouslySetInnerHTML={{ __html: NAVY_THEME_INIT }} />}</head>
      <body className={`${inter.className} ${instanceBrand() === "hadar" ? outfit.variable : ""} antialiased bg-background text-foreground`}>
        <BrandProvider value={instanceBrand()}><Providers>{children}</Providers></BrandProvider>
      </body>
    </html>
  );
}
