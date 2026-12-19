import type { PluginTheme } from "@getpaseo/plugin";
import {
  type PluginWorkspaceLayoutState,
  type PluginWorkspacePanelProps,
  openExternalUrl,
  useRpc,
  useSettings,
  useSubscription,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { Icon, Loading, ScrollView } from "@getpaseo/plugin/client/ui";
import { type ReactNode, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { z } from "zod";
import {
  shelfPrefsSettings,
  shelfRefresh,
  shelfWatch,
  type DocEntry,
  type PullRequestEntry,
} from "../shared/contract";
import { addRemovedId, mergeRemoved, withoutRemoved } from "../shared/removal";

const agentIdParam = z.string().min(1);
const EMPTY_IDS: readonly string[] = [];
const MENU_W = 200;
const MENU_ITEM_H = 30;
const MERGED_COLOR = "#8b5cf6";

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

type MenuTarget =
  | { kind: "file"; entry: DocEntry }
  | { kind: "pullRequest"; entry: PullRequestEntry };

interface MenuState {
  x: number;
  y: number;
  target: MenuTarget;
}

interface ShelfSnapshot {
  files: DocEntry[];
  pullRequests: PullRequestEntry[];
}

interface RemovedPending {
  files: readonly string[];
  pullRequests: readonly string[];
}

const EMPTY_PENDING: RemovedPending = { files: [], pullRequests: [] };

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

interface PullRequestStatus {
  label: string;
  color: string;
}

function pullRequestRowText(entry: PullRequestEntry) {
  const number = entry.number === null ? "" : `${entry.prefix}${entry.number}`;
  const repo = entry.projectPath ?? entry.forgeLabel;
  const reference = `${repo}${number ? ` ${number}` : ""}`.trim() || entry.url;
  return { title: entry.title ?? reference, subtitle: entry.title ? reference : "" };
}

function pullRequestStatus(entry: PullRequestEntry, theme: PluginTheme) {
  switch (entry.state) {
    case "open":
      return { label: "Open", color: theme.colors.statusSuccess };
    case "draft":
      return { label: "Draft", color: theme.colors.foregroundMuted };
    case "merged":
      return { label: "Merged", color: MERGED_COLOR };
    case "closed":
      return { label: "Closed", color: theme.colors.statusDanger };
    default:
      return null;
  }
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

function ShelfBlankState({
  theme,
  compact,
  removedAll,
}: {
  theme: PluginTheme;
  compact: boolean;
  removedAll: boolean;
}) {
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: compact ? 24 : 32,
        gap: 6,
        backgroundColor: theme.colors.surface0,
      }}
    >
      <Icon name="BookOpen" size={20} color={theme.colors.foregroundMuted} />
      <Text style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "500" }}>
        {removedAll ? "Shelf is empty" : "No pull requests or files yet"}
      </Text>
      <Text
        style={{
          color: theme.colors.foregroundMuted,
          fontSize: 12,
          lineHeight: 16,
          textAlign: "center",
        }}
      >
        {removedAll
          ? "Removed items stay hidden on this device."
          : "Pull requests and files mentioned in this chat will appear here."}
      </Text>
    </View>
  );
}

export function ShelfPanel({ workspaceId, theme, layout }: PluginWorkspacePanelProps) {
  const focusedId = useWorkspaceLayout(workspaceId, focusedAgentId);
  const fallbackId = useWorkspaceLayout(workspaceId, firstAgentId);
  const lastAgentRef = useRef<string | null>(null);
  if (focusedId) lastAgentRef.current = focusedId;
  const agentId = focusedId ?? lastAgentRef.current ?? fallbackId;

  if (!agentId) {
    return (
      <EmptyState theme={theme} compact={layout.compact}>
        Open a chat to see its shelf.
      </EmptyState>
    );
  }

  return (
    <ShelfList
      key={agentId}
      workspaceId={workspaceId}
      agentId={agentId}
      theme={theme}
      compact={layout.compact}
    />
  );
}

function ShelfList({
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
  const refreshShelf = useRpc(shelfRefresh);
  const [refreshing, setRefreshing] = useState(false);
  const [snapshot, setSnapshot] = useState<ShelfSnapshot | null>(null);
  const subscription = useSubscription(shelfWatch, { agentId }, (event) => {
    if (event.type === "snapshot") {
      setSnapshot({ files: event.files, pullRequests: event.pullRequests });
    }
  });

  const prefs = useSettings(shelfPrefsSettings);
  const [pendingRemoved, setPendingRemoved] = useState<RemovedPending>(EMPTY_PENDING);
  const attemptedPending = useRef<RemovedPending | null>(null);
  const storedRemovedFiles =
    prefs.status === "ready" ? (prefs.values.removed[agentId] ?? EMPTY_IDS) : EMPTY_IDS;
  const storedRemovedPullRequests =
    prefs.status === "ready" ? (prefs.values.removedPullRequests[agentId] ?? EMPTY_IDS) : EMPTY_IDS;
  const removedFiles = useMemo(
    () => mergeRemoved(storedRemovedFiles, pendingRemoved.files),
    [storedRemovedFiles, pendingRemoved.files],
  );
  const removedPullRequests = useMemo(
    () => mergeRemoved(storedRemovedPullRequests, pendingRemoved.pullRequests),
    [storedRemovedPullRequests, pendingRemoved.pullRequests],
  );

  useEffect(() => {
    if (
      (pendingRemoved.files.length === 0 && pendingRemoved.pullRequests.length === 0) ||
      prefs.status !== "ready" ||
      prefs.saving
    ) {
      return;
    }
    const storedFiles = prefs.values.removed[agentId] ?? EMPTY_IDS;
    const storedPrs = prefs.values.removedPullRequests[agentId] ?? EMPTY_IDS;
    const mergedFiles = mergeRemoved(storedFiles, pendingRemoved.files);
    const mergedPrs = mergeRemoved(storedPrs, pendingRemoved.pullRequests);
    if (mergedFiles.length === storedFiles.length && mergedPrs.length === storedPrs.length) return;
    if (attemptedPending.current === pendingRemoved) return;
    attemptedPending.current = pendingRemoved;
    void prefs.save(
      {
        ...prefs.values,
        removed: { ...prefs.values.removed, [agentId]: [...mergedFiles] },
        removedPullRequests: { ...prefs.values.removedPullRequests, [agentId]: [...mergedPrs] },
      },
      prefs.revision,
    );
  }, [pendingRemoved, prefs, agentId]);

  const onRefresh = useCallback(() => {
    if (refreshing) return;
    setRefreshing(true);
    void refreshShelf({ agentId })
      .catch((error) => {
        console.error("[paseo-shelf] refresh failed:", error);
      })
      .finally(() => setRefreshing(false));
  }, [refreshing, refreshShelf, agentId]);

  const remove = useCallback((target: MenuTarget) => {
    setPendingRemoved((prev) => {
      if (target.kind === "file") {
        return { ...prev, files: addRemovedId(prev.files, target.entry.path) };
      }
      return { ...prev, pullRequests: addRemovedId(prev.pullRequests, target.entry.url) };
    });
  }, []);

  const colors = useMemo(() => overlays(theme), [theme]);
  const rootRef = useRef<View | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [menu, setMenu] = useState<MenuState | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const openMenu = useCallback((clientX: number, clientY: number, target: MenuTarget) => {
    if (Platform.OS === "web") {
      const rect = asDom(rootRef.current)?.getBoundingClientRect();
      setMenu({ x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0), target });
      return;
    }
    rootRef.current?.measure?.((_x, _y, _width, _height, pageX, pageY) => {
      setMenu({ x: clientX - pageX, y: clientY - pageY, target });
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

  if (snapshot === null) return <Loading />;

  const visiblePullRequests = withoutRemoved(
    snapshot.pullRequests,
    (entry) => entry.url,
    removedPullRequests,
  );
  const visibleFiles = withoutRemoved(snapshot.files, (entry) => entry.path, removedFiles);
  const isEmpty = visiblePullRequests.length === 0 && visibleFiles.length === 0;
  const removedAll = snapshot.pullRequests.length > 0 || snapshot.files.length > 0;

  const menuItems: MenuEntry[] = menu
    ? [{ icon: "X", label: "Remove from shelf", onPress: () => remove(menu.target) }]
    : [];

  return (
    <View
      ref={rootRef}
      style={styles.screen}
      onLayout={(event) =>
        setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })
      }
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "flex-end",
          paddingHorizontal: compact ? 10 : 8,
          paddingTop: 4,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh shelf"
          disabled={refreshing}
          onPress={onRefresh}
          style={{
            width: 26,
            height: 26,
            borderRadius: 6,
            alignItems: "center",
            justifyContent: "center",
            opacity: refreshing ? 0.45 : 1,
          }}
        >
          <Icon name="RefreshCw" size={14} color={theme.colors.foregroundMuted} />
        </Pressable>
      </View>
      {isEmpty ? (
        <ShelfBlankState theme={theme} compact={compact} removedAll={removedAll} />
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} testID="paseo-shelf">
          {visiblePullRequests.length > 0 ? (
            <ShelfSection
              theme={theme}
              compact={compact}
              title="Pull requests"
              count={visiblePullRequests.length}
            >
              {visiblePullRequests.map((entry) => (
                <PullRequestRow
                  key={entry.url}
                  entry={entry}
                  theme={theme}
                  colors={colors}
                  compact={compact}
                  menuOpen={
                    menu?.target.kind === "pullRequest" && menu.target.entry.url === entry.url
                  }
                  onOpen={() => {
                    void openExternalUrl(entry.url).catch((error) => {
                      console.error("[paseo-shelf] could not open pull request:", error);
                    });
                  }}
                  onOpenMenu={(clientX, clientY) =>
                    openMenu(clientX, clientY, { kind: "pullRequest", entry })
                  }
                />
              ))}
            </ShelfSection>
          ) : null}
          {visibleFiles.length > 0 ? (
            <ShelfSection theme={theme} compact={compact} title="Files" count={visibleFiles.length}>
              {visibleFiles.map((entry) => (
                <FileRow
                  key={entry.path}
                  entry={entry}
                  theme={theme}
                  colors={colors}
                  compact={compact}
                  menuOpen={menu?.target.kind === "file" && menu.target.entry.path === entry.path}
                  onOpen={() =>
                    workspaceLayout.open({ panelId: "paseo/file", params: { path: entry.path } })
                  }
                  onOpenMenu={(clientX, clientY) => openMenu(clientX, clientY, { kind: "file", entry })}
                />
              ))}
            </ShelfSection>
          ) : null}
        </ScrollView>
      )}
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

function ShelfSection({
  theme,
  compact,
  title,
  count,
  children,
}: {
  theme: PluginTheme;
  compact: boolean;
  title: string;
  count: number;
  children: ReactNode;
}) {
  return (
    <View style={{ paddingTop: 6 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingHorizontal: compact ? 14 : 12,
          paddingVertical: 4,
        }}
      >
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, fontWeight: "600" }}>
          {title}
        </Text>
        <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>({count})</Text>
      </View>
      {children}
    </View>
  );
}

function ShelfRow({
  icon,
  iconColor,
  title,
  subtitle,
  status,
  theme,
  colors,
  compact,
  menuOpen,
  onOpen,
  onOpenMenu,
}: {
  icon: string;
  iconColor?: string;
  title: string;
  subtitle: string;
  status?: PullRequestStatus | null;
  theme: PluginTheme;
  colors: { hover: string; active: string };
  compact: boolean;
  menuOpen: boolean;
  onOpen: () => void;
  onOpenMenu: (clientX: number, clientY: number) => void;
}) {
  const { ref: rowRef, hovered } = useHover();
  const buttonRef = useRef<View | null>(null);
  useContextMenu(rowRef, onOpenMenu);

  const isWeb = Platform.OS === "web";
  const showMenuButton = !isWeb || hovered || menuOpen;
  const lit = hovered || menuOpen;

  return (
    <View
      ref={rowRef}
      style={{
        flexDirection: "row",
        alignItems: "center",
        backgroundColor: lit ? colors.hover : "transparent",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${title}`}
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
        <Icon name={icon} size={16} color={iconColor ?? theme.colors.foregroundMuted} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 13, lineHeight: 17 }}>
            {title}
          </Text>
          {subtitle || status ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5, minWidth: 0 }}>
              {subtitle ? (
                <Text
                  numberOfLines={1}
                  style={{
                    flexShrink: 1,
                    color: theme.colors.foregroundMuted,
                    fontSize: 11,
                    lineHeight: 15,
                  }}
                >
                  {subtitle}
                </Text>
              ) : null}
              {subtitle && status ? (
                <Text style={{ color: theme.colors.foregroundMuted, fontSize: 11, lineHeight: 15 }}>·</Text>
              ) : null}
              {status ? (
                <Text
                  numberOfLines={1}
                  style={{ color: status.color, fontSize: 11, lineHeight: 15, fontWeight: "600" }}
                >
                  {status.label}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      </Pressable>
      <Pressable
        ref={buttonRef}
        accessibilityRole="button"
        accessibilityLabel={`More actions for ${title}`}
        onPress={(event) => {
          if (Platform.OS === "web") {
            const rect = asDom(buttonRef.current)?.getBoundingClientRect();
            if (rect) {
              onOpenMenu(rect.left, rect.bottom);
              return;
            }
          }
          onOpenMenu(event.nativeEvent.pageX, event.nativeEvent.pageY);
        }}
        style={{
          width: 28,
          height: 28,
          marginRight: compact ? 8 : 6,
          borderRadius: 6,
          alignItems: "center",
          justifyContent: "center",
          opacity: showMenuButton ? 1 : 0,
        }}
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

function FileRow({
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
  onOpenMenu: (clientX: number, clientY: number) => void;
}) {
  return (
    <ShelfRow
      icon={entry.kind === "markdown" ? "FileText" : "FileCode"}
      title={entry.name}
      subtitle={entry.directory}
      theme={theme}
      colors={colors}
      compact={compact}
      menuOpen={menuOpen}
      onOpen={onOpen}
      onOpenMenu={onOpenMenu}
    />
  );
}

function PullRequestRow({
  entry,
  theme,
  colors,
  compact,
  menuOpen,
  onOpen,
  onOpenMenu,
}: {
  entry: PullRequestEntry;
  theme: PluginTheme;
  colors: { hover: string; active: string };
  compact: boolean;
  menuOpen: boolean;
  onOpen: () => void;
  onOpenMenu: (clientX: number, clientY: number) => void;
}) {
  const { title, subtitle } = pullRequestRowText(entry);
  const status = pullRequestStatus(entry, theme);
  return (
    <ShelfRow
      icon="GitPullRequest"
      iconColor={status?.color}
      title={title}
      subtitle={subtitle}
      status={status}
      theme={theme}
      colors={colors}
      compact={compact}
      menuOpen={menuOpen}
      onOpen={onOpen}
      onOpenMenu={onOpenMenu}
    />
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
    const swallow = (event: DomEvent) => {
      event.preventDefault();
      onClose();
    };
    const escape = (event: DomEvent) => {
      if (event.key === "Escape") onClose();
    };
    away?.addEventListener("contextmenu", swallow);
    document?.addEventListener("keydown", escape);
    return () => {
      away?.removeEventListener("contextmenu", swallow);
      document?.removeEventListener("keydown", escape);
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
        style={{
          height: MENU_ITEM_H,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 8,
          borderRadius: 6,
          backgroundColor: hovered ? colors.hover : "transparent",
        }}
      >
        <Icon name={item.icon} size={14} color={fg} />
        <Text numberOfLines={1} style={{ color: fg, fontSize: 13 }}>
          {item.label}
        </Text>
      </Pressable>
    </View>
  );
}
