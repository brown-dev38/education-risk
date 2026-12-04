import type { Metadata } from "next";
import { redirect } from "next/navigation";
import OptionsView, { type OptionRow } from "@/components/admin/options-view";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { LOOKUP_KINDS, OPTION_TABS, TEXT_FIELD, TEXT_KINDS, type LookupKind, type OptionTab } from "@/lib/lookups";
import { prisma } from "@/lib/prisma";
import { getRiskScales, getRiskSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "ตั้งค่าข้อมูลพื้นฐาน" };

export default async function OptionsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const me = await getCurrentUser();
  if (!hasRole(me, "ADMIN")) redirect("/dashboard");
  const { tab } = await searchParams;

  const [categories, departments, lookups, settings, scales, ...textUsage] = await Promise.all([
    prisma.riskCategory.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      include: {
        _count: { select: { reports: true, risks: true } },
        topics: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], include: { _count: { select: { reports: true } } } },
      },
    }),
    prisma.department.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { _count: { select: { reports: true, ownedRisks: true, users: true } } },
    }),
    prisma.lookupOption.findMany({
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      include: { _count: { select: { yearLevelReports: true } } },
    }),
    getRiskSettings(),
    getRiskScales(),
    // ช่องข้อความ: นับเรื่องที่ใช้ข้อความตรงกับชื่อรายการ
    ...TEXT_KINDS.map((k) =>
      prisma.riskReport.groupBy({ by: [TEXT_FIELD[k]], where: { [TEXT_FIELD[k]]: { not: null } }, _count: { _all: true } }),
    ),
  ]);

  const usage = new Map<string, number>();
  TEXT_KINDS.forEach((k, i) => {
    for (const g of textUsage[i] as unknown as (Record<string, string> & { _count: { _all: number } })[]) {
      usage.set(`${k}:${g[TEXT_FIELD[k]]}`, g._count._all);
    }
  });

  const options = Object.fromEntries(LOOKUP_KINDS.map((k) => [k, [] as OptionRow[]])) as Record<LookupKind, OptionRow[]>;
  for (const r of lookups) {
    options[r.kind].push({
      id: r.id,
      name: r.name,
      active: r.active,
      used: r.kind === "YEAR_LEVEL" ? r._count.yearLevelReports : (usage.get(`${r.kind}:${r.name}`) ?? 0),
    });
  }

  return (
    <OptionsView
      options={{
        ...options,
        DEPARTMENT: departments.map((d) => ({
          id: d.id,
          name: d.name,
          active: d.active,
          used: d._count.reports + d._count.ownedRisks + d._count.users,
        })),
        CATEGORY: categories.map((c) => ({
          id: c.id,
          name: c.name,
          active: c.active,
          used: c._count.reports + c._count.risks,
          departmentId: c.departmentId,
          topics: c.topics.map((t) => ({ id: t.id, name: t.name, active: t.active, used: t._count.reports })),
        })),
      }}
      settings={settings}
      scales={scales}
      tab={(OPTION_TABS as readonly string[]).includes(tab ?? "") ? (tab as OptionTab) : "CATEGORY"}
    />
  );
}
