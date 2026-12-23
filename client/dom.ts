import { type RefObject, useEffect, useRef, useState } from "react";
import { Platform, type View } from "react-native";

export interface DomEvent {
  preventDefault(): void;
  clientX: number;
  clientY: number;
  key?: string;
}

export interface DomRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface DomNode {
  addEventListener(type: string, fn: (event: DomEvent) => void): void;
  removeEventListener(type: string, fn: (event: DomEvent) => void): void;
  getBoundingClientRect(): DomRect;
}

export interface DomEventTarget {
  addEventListener(type: string, fn: (event: DomEvent) => void): void;
  removeEventListener(type: string, fn: (event: DomEvent) => void): void;
}

export function asDom(node: View | DomNode | null | undefined) {
  return (node as DomNode | null | undefined) ?? null;
}

export function useHover() {
  const ref = useRef<View | null>(null);
  const [hovered, setHovered] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const el = asDom(ref.current);
    if (!el) return;
    const enter = () => setHovered(true);
    const leave = () => setHovered(false);
    el.addEventListener("mouseenter", enter);
    el.addEventListener("mouseleave", leave);
    return () => {
      el.removeEventListener("mouseenter", enter);
      el.removeEventListener("mouseleave", leave);
    };
  }, []);
  return { ref, hovered };
}

export function useContextMenu(
  ref: RefObject<View | null>,
  onOpen: (clientX: number, clientY: number) => void,
) {
  const latest = useRef(onOpen);
  latest.current = onOpen;
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const el = asDom(ref.current);
    if (!el) return;
    const handler = (event: DomEvent) => {
      event.preventDefault();
      latest.current(event.clientX, event.clientY);
    };
    el.addEventListener("contextmenu", handler);
    return () => el.removeEventListener("contextmenu", handler);
  }, [ref]);
}
