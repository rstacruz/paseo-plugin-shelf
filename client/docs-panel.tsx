import type { PluginTheme } from "@getpaseo/plugin";
import {
  type PluginWorkspaceLayoutState,
  type PluginWorkspacePanelProps,
  useSettings,
  useSubscription,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { Icon, Loading, ScrollView } from "@getpaseo/plugin/client/ui";
import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { z } from "zod";
import { shelfPrefsSettings, shelfWatch, type DocEntry } from "../shared/contract";
import { addRemovedPath, mergeRemoved, withoutRemoved } from "../shared/removal";

const agentIdParam = z.string().min(1);
const EMPTY_REMOVED: readonly string[] = [];
const MENU_W = 200;
const MENU_ITEM_H = 30;

interface DomEvent {
  preventDefault(): void;
  clientX: number;
  clientY: number;
  key?: string;
}

interface DomRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface DomNode {
  addEventListener(type: string, fn: (event: DomEvent) => void): void;
  removeEventListener(type: string, fn: (event: DomEvent) => void): void;
  getBoundingClientRect(): DomRect;
}

interface DomEventTarget {
  addEventListener(type: string, fn: (event: DomEvent) => void): void;
  removeEventListener(type: string, fn: (event: DomEvent) => void): void;
}

declare const document: DomEventTarget | undefined;

interface MenuEntry {
  icon: string;
  label: string;
  onPress: () => void;
}

interface MenuState {
  x: number;
  y: number;
  entry: DocEntry;
}

function asDom(node: View | DomNode | null | undefined) {
  return (node as DomNode | null | undefined) ?? null;
}

function useHover() {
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

function useContextMenu(ref: RefObject<View | null>, onOpen: (clientX: number, clientY: number) => void) {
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

/** A light foreground means a dark theme. Hover overlays follow the host sidebar background. */
function overlays(theme: PluginTheme) {
  const fg = theme.colors.foreground;
  let light = 0.9;
  const hex = /^#([0-9a-f]{6})/i.exec(fg);
  const rgb = /rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(fg);
  if (hex) {
    const v = parseInt(hex[1]!, 16);
    light = (((v >> 16) & 255) + ((v >> 8) & 255) + (v & 255)) / 765;
  } else if (rgb) {
    light = (Number(rgb[1]) + Number(rgb[2]) + Number(rgb[3])) / 765;
  }
  const dark = light > 0.5;
  return {
    hover: dark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)",
    active: dark ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.08)",
  };
}

function paramAgentId(params: PluginWorkspaceLayoutState["tabs"][number]["params"]) {
  const parsed = agentIdParam.safeParse(params.agentId);
  return parsed.success ? parsed.data : null;
}

function focusedAgentId(state: PluginWorkspaceLayoutState) {
  const focused = state.tabs.find((tab) => tab.id === state.focusedTabId);
  if (focused?.panelId !== "paseo/agent") return null;
  return paramAgentId(focused.params);
}

function firstAgentId(state: PluginWorkspaceLayoutState) {
  for (const tab of state.tabs) {
    if (tab.panelId !== "paseo/agent") continue;
    const agentId = paramAgentId(tab.params);
    if (agentId) return agentId;
  }
  return null;
}

function EmptyState({ theme, compact, children }: { theme: PluginTheme; compact: boolean; children: string }) {
  return (
    <View
      style={{
        flex: 1,
        padding: compact ? 16 : 20,
        backgroundColor: theme.colors.surface0,
      }}
    >
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, lineHeight: 16 }}>{children}</Text>
    </View>
  );
}

export function DocsPanel({ workspaceId, theme, layout }: PluginWorkspacePanelProps) {
  const focusedId = useWorkspaceLayout(workspaceId, focusedAgentId);
  const fallbackId = useWorkspaceLayout(workspaceId, firstAgentId);
  const lastAgentRef = useRef<string | null>(null);
  if (focusedId) lastAgentRef.current = focusedId;
  const agentId = focusedId ?? lastAgentRef.current ?? fallbackId;

  if (!agentId) {
    return (
      <EmptyState theme={theme} compact={layout.compact}>
        Open a chat to see its documents.
      </EmptyState>
    );
  }

  return (
    <DocsList
      key={agentId}
      workspaceId={workspaceId}
      agentId={agentId}
      theme={theme}
      compact={layout.compact}
    />
  );
}

function DocsList({
  workspaceId,
  agentId,
  theme,
  compact,
}: {
  workspaceId: string;
  agentId: string;
  theme: PluginTheme;
  compact: boolean;
}) {
  const workspaceLayout = useWorkspaceLayout(workspaceId);
  const [files, setFiles] = useState<DocEntry[] | null>(null);
  const subscription = useSubscription(shelfWatch, { agentId }, (event) => {
    if (event.type === "snapshot") setFiles(event.files);
  });

  const prefs = useSettings(shelfPrefsSettings);
  const [pendingRemoved, setPendingRemoved] = useState<readonly string[]>([]);
  const attemptedPending = useRef<readonly string[] | null>(null);
  const storedRemoved =
    prefs.status === "ready" ? (prefs.values.removed[agentId] ?? EMPTY_REMOVED) : EMPTY_REMOVED;
  const removed = useMemo(() => mergeRemoved(storedRemoved, pendingRemoved), [storedRemoved, pendingRemoved]);

  useEffect(() => {
    if (pendingRemoved.length === 0 || prefs.status !== "ready" || prefs.saving) return;
    const stored = prefs.values.removed[agentId] ?? EMPTY_REMOVED;
    const merged = mergeRemoved(stored, pendingRemoved);
    if (merged.length === stored.length) return;
    if (attemptedPending.current === pendingRemoved) return;
    attemptedPending.current = pendingRemoved;
    void prefs.save(
      { ...prefs.values, removed: { ...prefs.values.removed, [agentId]: [...merged] } },
      prefs.revision,
    );
  }, [pendingRemoved, prefs, agentId]);

  const remove = useCallback((entry: DocEntry) => {
    setPendingRemoved((prev) => addRemovedPath(prev, entry.path));
  }, []);

  const colors = useMemo(() => overlays(theme), [theme]);
  const rootRef = useRef<View | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [menu, setMenu] = useState<MenuState | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const openMenu = useCallback((clientX: number, clientY: number, entry: DocEntry) => {
    if (Platform.OS === "web") {
      const rect = asDom(rootRef.current)?.getBoundingClientRect();
      setMenu({ x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0), entry });
      return;
    }
    rootRef.current?.measure?.((_x, _y, _width, _height, pageX, pageY) => {
      setMenu({ x: clientX - pageX, y: clientY - pageY, entry });
    });
  }, []);

  const styles = useMemo(
    () => ({
      screen: {
        flex: 1,
        backgroundColor: theme.colors.surface0,
      },
      content: {
        paddingVertical: 4,
      },
      error: {
        color: theme.colors.statusDanger,
        fontSize: 12,
        padding: compact ? 16 : 12,
      },
    }),
    [theme, compact],
  );

  if (subscription.status === "error") {
    return (
      <View style={styles.screen}>
        <Text style={styles.error}>{subscription.error.message}</Text>
      </View>
    );
  }

  if (files === null) return <Loading />;

  const visibleFiles = withoutRemoved(files, removed);

  if (files.length === 0) {
    return (
      <EmptyState theme={theme} compact={compact}>
        No Markdown or HTML files mentioned yet.
      </EmptyState>
    );
  }

  if (visibleFiles.length === 0) {
    return (
      <EmptyState theme={theme} compact={compact}>
        All documents have been removed from this shelf.
      </EmptyState>
    );
  }

  const menuItems: MenuEntry[] = menu
    ? [{ icon: "X", label: "Remove from shelf", onPress: () => remove(menu.entry) }]
    : [];

  return (
    <View
      ref={rootRef}
      style={styles.screen}
      onLayout={(event) =>
        setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })
      }
    >
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} testID="paseo-shelf">
        {visibleFiles.map((entry) => (
          <DocRow
            key={entry.path}
            entry={entry}
            theme={theme}
            colors={colors}
            compact={compact}
            menuOpen={menu?.entry.path === entry.path}
            onOpen={() => workspaceLayout.open({ panelId: "paseo/file", params: { path: entry.path } })}
            onOpenMenu={openMenu}
          />
        ))}
      </ScrollView>
      {menu ? (
        <MenuLayer
          theme={theme}
          colors={colors}
          menu={menu}
          items={menuItems}
          size={size}
          onClose={closeMenu}
        />
      ) : null}
    </View>
  );
}

function DocRow({
  entry,
  theme,
  colors,
  compact,
  menuOpen,
  onOpen,
  onOpenMenu,
}: {
  entry: DocEntry;
  theme: PluginTheme;
  colors: { hover: string; active: string };
  compact: boolean;
  menuOpen: boolean;
  onOpen: () => void;
  onOpenMenu: (clientX: number, clientY: number, entry: DocEntry) => void;
}) {
  const { ref: rowRef, hovered } = useHover();
  const buttonRef = useRef<View | null>(null);
  useContextMenu(rowRef, (clientX, clientY) => onOpenMenu(clientX, clientY, entry));

  const isWeb = Platform.OS === "web";
  const showMenuButton = !isWeb || hovered || menuOpen;
  const lit = hovered || menuOpen;

  return (
    <View
      ref={rowRef}
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: lit ? colors.hover : "transparent",
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${entry.name}`}
        onPress={onOpen}
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: compact ? 14 : 12,
          paddingVertical: 6,
        }}
      >
        <Icon
          name={entry.kind === "markdown" ? "FileText" : "FileCode"}
          size={16}
          color={theme.colors.foregroundMuted}
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 13, lineHeight: 17 }}>
            {entry.name}
          </Text>
          <Text
            numberOfLines={1}
            style={{ color: theme.colors.foregroundMuted, fontSize: 11, lineHeight: 15 }}
          >
            {entry.directory}
          </Text>
        </View>
      </Pressable>
      <Pressable
        ref={buttonRef}
        accessibilityRole="button"
        accessibilityLabel={`More actions for ${entry.name}`}
        onPress={(event) => {
          if (Platform.OS === "web") {
            const rect = asDom(buttonRef.current)?.getBoundingClientRect();
            if (rect) {
              onOpenMenu(rect.left, rect.bottom, entry);
              return;
            }
          }
          onOpenMenu(event.nativeEvent.pageX, event.nativeEvent.pageY, entry);
        }}
        style={[
          {
            width: 28,
            height: 28,
            marginRight: compact ? 8 : 6,
            borderRadius: 6,
            alignItems: "center",
            justifyContent: "center",
            opacity: showMenuButton ? 1 : 0,
          },
          ]}
      >
        <Icon
          name="MoreHorizontal"
          size={15}
          color={lit ? theme.colors.foreground : theme.colors.foregroundMuted}
        />
      </Pressable>
    </View>
  );
}

function MenuLayer({
  theme,
  colors,
  menu,
  items,
  size,
  onClose,
}: {
  theme: PluginTheme;
  colors: { hover: string; active: string };
  menu: MenuState;
  items: MenuEntry[];
  size: { width: number; height: number };
  onClose: () => void;
}) {
  const backdrop = useRef<View | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const away = asDom(backdrop.current);
    const doc = document;
    const swallow = (event: DomEvent) => {
      event.preventDefault();
      onClose();
    };
    const escape = (event: DomEvent) => {
      if (event.key === "Escape") onClose();
    };
    away?.addEventListener("contextmenu", swallow);
    doc?.addEventListener("keydown", escape);
    return () => {
      away?.removeEventListener("contextmenu", swallow);
      doc?.removeEventListener("keydown", escape);
    };
  }, [onClose]);

  const height = items.length * MENU_ITEM_H + 10;
  const left = Math.max(6, Math.min(menu.x, size.width - MENU_W - 6));
  const top = Math.max(6, Math.min(menu.y, size.height - height - 6));

  return (
    <>
      <Pressable
        ref={backdrop}
        accessibilityLabel="Close menu"
        onPress={onClose}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      />
      <View
        style={{
          position: "absolute",
          left,
          top,
          width: MENU_W,
          padding: 4,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
          boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
        }}
      >
        {items.map((item) => (
          <MenuItem
            key={item.label}
            theme={theme}
            colors={colors}
            item={item}
            onPress={() => {
              onClose();
              item.onPress();
            }}
          />
        ))}
      </View>
    </>
  );
}

function MenuItem({
  theme,
  colors,
  item,
  onPress,
}: {
  theme: PluginTheme;
  colors: { hover: string; active: string };
  item: MenuEntry;
  onPress: () => void;
}) {
  const { ref, hovered } = useHover();
  const fg = hovered ? theme.colors.foreground : theme.colors.foregroundMuted;
  return (
    <View ref={ref}>
      <Pressable
        accessibilityRole="menuitem"
        accessibilityLabel={item.label}
        onPress={onPress}
        style={[
          {
            height: MENU_ITEM_H,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 8,
            borderRadius: 6,
            backgroundColor: hovered ? colors.hover : "transparent",
          },
          ]}
      >
        <Icon name={item.icon} size={14} color={fg} />
        <Text numberOfLines={1} style={{ color: fg, fontSize: 13 }}>
          {item.label}
        </Text>
      </Pressable>
    </View>
  );
}
