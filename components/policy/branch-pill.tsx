import { BRANCH_LABELS, branchOfKind, type AssetKind } from "@/lib/quotes/branch";

/** Etiqueta del ramo de una cotización o póliza, según el bien que asegura. */
export function BranchPill({ kind }: { kind: AssetKind | null }) {
  const phone = kind === "CELULAR";
  return (
    <span className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${phone ? "border-brand/30 bg-brand/10 text-brand-text" : "border-line bg-surface-muted text-ink-muted"}`}>
      {BRANCH_LABELS[branchOfKind(kind ?? "VEHICULO")]}
    </span>
  );
}
