"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

interface FloatingProps {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  width?: number;
  className?: string;
  label?: string;
}

/**
 * Painel preso a um elemento âncora, renderizado no body: assim não é cortado por
 * listas com overflow nem fica atrás do modal da tarefa (z-[100]).
 */
export function Floating({ anchorRef, open, onClose, children, width = 288, className, label }: FloatingProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    function place() {
      const anchor = anchorRef.current?.getBoundingClientRect();
      if (!anchor) return;
      const height = panelRef.current?.offsetHeight ?? 0;
      const fitsBelow = window.innerHeight - anchor.bottom >= height + 12;
      const preferredTop = fitsBelow || anchor.top < height + 12 ? anchor.bottom + 6 : anchor.top - height - 6;
      const top = Math.max(8, Math.min(preferredTop, window.innerHeight - height - 8));
      const left = Math.max(8, Math.min(anchor.left, window.innerWidth - Math.min(width, window.innerWidth - 16) - 8));
      setPos({ top, left });
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const observer = new ResizeObserver(place);
    if (panelRef.current) observer.observe(panelRef.current);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      observer.disconnect();
    };
  }, [open, anchorRef, width]);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      const target = e.target as Node;
      if (panelRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose();
    }
    // Captura antes do modal, para Esc fechar só o painel.
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); anchorRef.current?.focus(); }
    }
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, onClose, anchorRef]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={label}
      // Eventos de portal sobem pela árvore do React: sem isso, clicar aqui abriria a tarefa da linha.
      onClick={(e) => e.stopPropagation()}
      style={{ position: "fixed", top: pos?.top ?? -9999, left: pos?.left ?? -9999, width, maxWidth: "calc(100vw - 16px)", maxHeight: "calc(100dvh - 16px)", overflowY: "auto" }}
      className={cn("z-[150] bg-white border border-gray-200 rounded-xl shadow-xl", className)}
    >
      {children}
    </div>,
    document.body
  );
}
