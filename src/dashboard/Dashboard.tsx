import { Box, Text, useApp, useInput, useStdout } from "ink";
import { useEffect, useMemo, useState } from "react";
import { Header } from "./Header.js";
import { MemberList } from "./MemberList.js";
import { buildDashboard, flattenSessions } from "./model.js";
import { Overlaps } from "./Overlaps.js";
import { StatusBar } from "./StatusBar.js";
import { NARROW_COLUMNS } from "./theme.js";
import { type FetchRoom, useRoomPolling } from "./useRoomPolling.js";

const CLOCK_TICK_MS = 1_000;
const DEFAULT_COLUMNS = 100;
/** Overlaps and sessions share one selection, so their keys must not collide. */
const OVERLAP_PREFIX = "overlap:";

interface DashboardProps {
  fetchRoom: FetchRoom;
  pollIntervalMs?: number;
  /** Frozen time for tests and screenshots. */
  fixedNow?: Date;
  isIgnored?: (file: string) => boolean;
}

export function DashboardApp({ fetchRoom, pollIntervalMs, fixedNow, isIgnored }: DashboardProps): React.JSX.Element {
  const { exit } = useApp();
  const { snapshot, error, lastUpdated, refresh } = useRoomPolling(fetchRoom, pollIntervalMs);
  const [selectedKey, setSelectedKey] = useState<string>();
  const now = useClock(fixedNow);
  // Rebuilt on every clock tick too, so sessions turn idle on time between polls.
  const dashboard = useMemo(
    () => (snapshot ? buildDashboard(snapshot.room, snapshot.me, now, isIgnored) : undefined),
    [snapshot, now, isIgnored]
  );

  const { stdout } = useStdout();
  const narrow = (stdout.columns ?? DEFAULT_COLUMNS) < NARROW_COLUMNS;

  const sessions = useMemo(() => (dashboard ? flattenSessions(dashboard) : []), [dashboard]);
  const sessionsByKey = useMemo(() => new Map(sessions.map((session) => [session.key, session])), [sessions]);
  // Overlaps come first, then every session, in the order they appear on screen.
  const selectable = useMemo(
    () => [
      ...(dashboard?.overlaps.map((group) => `${OVERLAP_PREFIX}${group.key}`) ?? []),
      ...sessions.map((session) => session.key),
    ],
    [dashboard, sessions]
  );
  const selectedIndex = Math.max(0, selectable.indexOf(selectedKey ?? ""));
  const selected = selectable[selectedIndex];
  const selectedOverlap = selected?.startsWith(OVERLAP_PREFIX) ? selected.slice(OVERLAP_PREFIX.length) : undefined;

  useInput((input, key) => {
    if (input === "q" || key.escape) exit();
    if (input === "r") refresh();
    if (selectable.length === 0) return;
    if (key.downArrow || input === "j") setSelectedKey(selectable[(selectedIndex + 1) % selectable.length]);
    if (key.upArrow || input === "k") {
      setSelectedKey(selectable[(selectedIndex - 1 + selectable.length) % selectable.length]);
    }
  });

  if (!dashboard) {
    return (
      <Box flexDirection="column" paddingX={1}>
        <Text dimColor>{error ? `Can't read the room: ${error}` : "Loading the room…"}</Text>
        <Text dimColor>q quit</Text>
      </Box>
    );
  }

  return (
    <Box flexDirection="column">
      <Header dashboard={dashboard} narrow={narrow} />
      <Box marginTop={1} flexDirection="column">
        <Overlaps
          overlaps={dashboard.overlaps}
          sessionsByKey={sessionsByKey}
          me={dashboard.me}
          openKey={selectedOverlap}
          selectedKey={selectedOverlap}
          workingCount={dashboard.totals.activeSessions}
          narrow={narrow}
          now={now}
        />
      </Box>
      <MemberList dashboard={dashboard} selectedKey={selected} narrow={narrow} now={now} />
      <StatusBar lastUpdated={lastUpdated} error={error} now={now} />
    </Box>
  );
}

/** Re-renders every second so "2m ago" labels stay true between polls. */
function useClock(fixedNow?: Date): Date {
  const [now, setNow] = useState(() => fixedNow ?? new Date());
  useEffect(() => {
    if (fixedNow) return;
    const timer = setInterval(() => setNow(new Date()), CLOCK_TICK_MS);
    return () => clearInterval(timer);
  }, [fixedNow]);
  return now;
}
