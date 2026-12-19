import type { PluginTheme } from "@getpaseo/plugin";
import {
  type PluginWorkspaceLayoutState,
  type PluginWorkspacePanelProps,
  useSubscription,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { Icon, Loading, ScrollView } from "@getpaseo/plugin/client/ui";
import { useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { z } from "zod";
import { shelfWatch, type DocEntry } from "../shared/contract";

const agentIdParam = z.string().min(1);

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

  const styles = useMemo(
    () => ({
      screen: {
        flex: 1,
        backgroundColor: theme.colors.surface0,
      },
      content: {
        paddingVertical: 4,
      },
      row: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 8,
        minHeight: 28,
        paddingHorizontal: compact ? 14 : 12,
        paddingVertical: 6,
      },
      text: {
        flex: 1,
        minWidth: 0,
      },
      name: {
        color: theme.colors.foreground,
        fontSize: 13,
        lineHeight: 17,
      },
      directory: {
        color: theme.colors.foregroundMuted,
        fontSize: 11,
        lineHeight: 15,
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

  if (files.length === 0) {
    return (
      <EmptyState theme={theme} compact={compact}>
        No Markdown or HTML files mentioned yet.
      </EmptyState>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} testID="paseo-shelf">
      {files.map((entry) => (
        <Pressable
          key={entry.path}
          accessibilityRole="button"
          accessibilityLabel={`Open ${entry.name}`}
          style={styles.row}
          onPress={() => workspaceLayout.open({ panelId: "paseo/file", params: { path: entry.path } })}
        >
          <Icon
            name={entry.kind === "markdown" ? "FileText" : "FileCode"}
            size={16}
            color={theme.colors.foregroundMuted}
          />
          <View style={styles.text}>
            <Text numberOfLines={1} style={styles.name}>
              {entry.name}
            </Text>
            <Text numberOfLines={1} style={styles.directory}>
              {entry.directory}
            </Text>
          </View>
        </Pressable>
      ))}
    </ScrollView>
  );
}
