"use client";

import { createContext, useContext } from "react";
import { DEFAULT_SCALES, type RiskScales, type ScaleKind } from "@/lib/risk";

// คำอธิบายระดับ 1–5 ที่ ADMIN ตั้งไว้ โหลดครั้งเดียวที่ layout แล้วส่งให้ทุกฟอร์มผ่าน context
const RiskScalesContext = createContext<RiskScales>(DEFAULT_SCALES);

export function RiskScalesProvider({ scales, children }: { scales: RiskScales; children: React.ReactNode }) {
  return <RiskScalesContext.Provider value={scales}>{children}</RiskScalesContext.Provider>;
}

export function useRiskScale(kind: ScaleKind) {
  return useContext(RiskScalesContext)[kind];
}
