import type { MetadataRoute } from "next";
import { instanceBrand } from "@/lib/instance-brand";
import { productBrand } from "@/lib/product-brand";
export const dynamic = "force-dynamic";
export default function manifest(): MetadataRoute.Manifest {
  const product = productBrand(instanceBrand());
  return { name: product.name, short_name: "Navy", start_url: "/", display: "standalone", background_color: "#F7F5FB", theme_color: "#1B1040", icons: [{ src: product.icon, sizes: "any", type: "image/svg+xml" }] };
}
