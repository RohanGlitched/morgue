"use client";
import { useRouter } from "next/navigation";

export function DocsSelect({ items, current }: { items: { slug: string; title: string }[]; current: string }) {
  const router = useRouter();
  return (
    <div className="docs-select">
      <label className="lbl" htmlFor="docs-sel">
        Section of the manual
      </label>
      <select id="docs-sel" className="input" style={{ width: "100%" }} value={current} onChange={(e) => router.push(e.target.value ? `/docs/${e.target.value}` : "/docs")}>
        {items.map((i) => (
          <option key={i.slug} value={i.slug}>
            {i.title}
          </option>
        ))}
      </select>
    </div>
  );
}
