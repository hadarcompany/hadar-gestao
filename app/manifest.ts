import type { MetadataRoute } from "next";
import { instanceBrand } from "@/lib/instance-brand";
import { productBrand } from "@/lib/product-brand";
export const dynamic = "force-dynamic";
export default function manifest(): MetadataRoute.Manifest {
  const brand = instanceBrand(), product = productBrand(brand);
  return { name: product.name, short_name: brand === "hadar" ? "Navy" : "Insider", start_url: "/", display: "standalone", background_color: brand === "hadar" ? "#F7F5FB" : "#f5f5f4", theme_color: brand === "hadar" ? "#1B1040" : "#0074B1", icons: [{ src: product.icon, sizes: "any", type: brand === "hadar" ? "image/svg+xml" : "image/x-icon" }] };
}
