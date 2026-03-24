"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, ClipboardPlus, History, Settings } from "lucide-react";
import { cn } from "@/lib/utils";

const items = [
  { href: "/", label: "新建筛选", icon: ClipboardPlus, match: "/" },
  { href: "/screenings", label: "历史任务", icon: History, match: "/screenings" },
  { href: "/overview", label: "数据概览", icon: BarChart3, match: "/overview" },
  { href: "/settings", label: "系统设置", icon: Settings, match: "/settings" },
];

export function SidebarNav() {
  const pathname = usePathname();

  return (
    <nav className="space-y-1">
      {items.map((item) => {
        const Icon = item.icon;
        const isActive =
          item.match === "/screenings"
            ? pathname === "/screenings" || pathname.startsWith("/screenings/")
            : pathname === item.match;

        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium transition duration-200",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0EA5E9] focus-visible:ring-offset-2",
              isActive
                ? "bg-[#0C4A6E] text-white shadow-[0_12px_30px_rgba(12,74,110,0.18)]"
                : "text-slate-600 hover:bg-white hover:text-[#0C4A6E]",
            )}
          >
            <Icon className="h-4 w-4" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
