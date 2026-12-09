"use client";
import { createContext, useContext } from "react";
import type { InstanceBrand } from "@/lib/instance-brand";
const BrandContext = createContext<InstanceBrand>("hadar");
const InstanceContext = createContext<InstanceBrand>("hadar");
export function BrandProvider({value,appearance = value,children}:{value:InstanceBrand;appearance?:InstanceBrand;children:React.ReactNode}) {
  return <InstanceContext.Provider value={value}><BrandContext.Provider value={appearance}>{children}</BrandContext.Provider></InstanceContext.Provider>;
}
export const useBrand = () => useContext(BrandContext);
/** Business capabilities follow the tenant, independently from its product presentation. */
export const useInstance = () => useContext(InstanceContext);
