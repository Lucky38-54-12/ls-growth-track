"use client";

import { useState } from "react";

const L = { text: "#0f172a", border: "#e2e8f0", muted: "#64748b" };

export default function PipelineSourceSwitcher({
  options,
}: {
  options: { key: string; label: string; board: React.ReactNode }[];
}) {
  const [active, setActive] = useState(options[0]?.key);
  const current = options.find((o) => o.key === active) || options[0];

  return (
    <div>
      <select
        value={active}
        onChange={(e) => setActive(e.target.value)}
        style={{
          fontSize: 13, fontWeight: 700, color: L.text, border: `1px solid ${L.border}`,
          borderRadius: 8, padding: "8px 12px", marginBottom: 16, background: "#fff", cursor: "pointer",
        }}
      >
        {options.map((o) => (
          <option key={o.key} value={o.key}>{o.label}</option>
        ))}
      </select>
      {current?.board}
    </div>
  );
}
