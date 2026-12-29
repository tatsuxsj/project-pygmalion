"use client";

import { createContext, useContext, useMemo, useState } from "react";

export interface SelectionState { hover: number | null; selected: number | null; tour: number | null }
interface Ctx extends SelectionState { setHover: (v: number | null) => void; setSelected: (v: number | null) => void; setTour: (v: number | null) => void }

const SelectionContext = createContext<Ctx | null>(null);

export function SelectionProvider({ children }: { children: React.ReactNode }) {
  const [hover, setHover] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [tour, setTour] = useState<number | null>(null);
  const value = useMemo(() => ({ hover, selected, tour, setHover, setSelected, setTour }), [hover, selected, tour]);
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export function useSelection(): Ctx {
  const c = useContext(SelectionContext);
  if (!c) throw new Error("useSelection outside SelectionProvider");
  return c;
}
