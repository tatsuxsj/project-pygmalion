"use client";
export function PrintButton({ label = "Print / save PDF" }: { label?: string }) {
  return <button type="button" className="btn ghost" onClick={() => window.print()}>{label}</button>;
}
