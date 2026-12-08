import { Box, Text } from "ink";
import { formatAge } from "../client/workspace.js";
import type { OverlapGroup, SessionSummary } from "./model.js";
import { COLORS, SYMBOLS } from "./theme.js";
import { describeAgents, listNames, plural, whoIs } from "./words.js";

const NAME_WIDTH = 8;

interface OverlapsProps {
  overlaps: OverlapGroup[];
  sessionsByKey: Map<string, SessionSummary>;
  me: string;
  /** The overlap shown in full; the others fold to one line each. */
  openKey?: string;
  selectedKey?: string;
  workingCount: number;
  narrow: boolean;
  now: Date;
}

export function Overlaps({
  overlaps,
  sessionsByKey,
  me,
  openKey,
  selectedKey,
  workingCount,
  narrow,
  now,
}: OverlapsProps): React.JSX.Element {
  if (overlaps.length === 0) return <Calm workingCount={workingCount} />;
  const open = overlaps.find((group) => group.key === openKey) ?? overlaps[0];
  return (
    <Box flexDirection="column">
      {overlaps.map((group) => {
        const sessions = group.sessions.flatMap((key) => sessionsByKey.get(key) ?? []);
        const title = describeOverlap(sessions, group.files.length, me);
        const selected = group.key === selectedKey;
        if (group !== open) {
          return (
            <Text key={group.key} wrap="truncate-end">
              <Text color={COLORS.accent} bold>
                {selected ? ` ${SYMBOLS.selected} ` : "   "}
              </Text>
              <Text color={COLORS.overlap}>
                {SYMBOLS.collapsed} {title}
              </Text>
              <Text dimColor>
                {"   "}
                {group.files.join(", ")}
              </Text>
            </Text>
          );
        }
        return (
          <Box
            key={group.key}
            flexDirection="column"
            borderStyle={selected ? "bold" : "round"}
            borderColor={COLORS.overlap}
            paddingX={1}
          >
            <Text bold color={COLORS.overlap}>
              {title}
            </Text>
            <Text color={COLORS.overlap} wrap="wrap">
              {group.files.join("   ")}
            </Text>
            <Box flexDirection="column" marginTop={1}>
              {sessions.map((session) => (
                <OverlapSide key={session.key} session={session} me={me} narrow={narrow} now={now} />
              ))}
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}

function Calm({ workingCount }: { workingCount: number }): React.JSX.Element {
  const detail =
    workingCount === 0
      ? "Nobody is working right now."
      : workingCount === 1
        ? "1 session is working."
        : `${workingCount} sessions are working on separate files.`;
  return (
    <Box paddingX={1}>
      <Text>
        <Text bold color={COLORS.active}>
          {SYMBOLS.calm}{" "}
        </Text>
        <Text bold>No overlaps. </Text>
        <Text dimColor>{detail}</Text>
      </Text>
    </Box>
  );
}

interface OverlapSideProps {
  session: SessionSummary;
  me: string;
  narrow: boolean;
  now: Date;
}

/** One side of an overlap: where they are, and what they said they are doing. */
function OverlapSide({ session, me, narrow, now }: OverlapSideProps): React.JSX.Element {
  const isMe = session.member === me;
  return (
    <Box flexDirection="column">
      <Box justifyContent="space-between">
        <Box flexShrink={1}>
          <Box width={NAME_WIDTH} flexShrink={0}>
            <Text bold color={isMe ? COLORS.me : undefined} wrap="truncate-end">
              {whoIs(session, me)}
            </Text>
          </Box>
          <Text wrap="truncate-end">
            {session.label}
            {session.branch && <Text dimColor> on {session.branch}</Text>}
          </Text>
        </Box>
        <Box flexShrink={0} marginLeft={2}>
          <Text color={COLORS.agent}>{describeAgents(session, narrow)}</Text>
          <Text dimColor>
            {"  "}
            {formatAge(session.lastSeen, now)}
          </Text>
        </Box>
      </Box>
      <Box paddingLeft={NAME_WIDTH}>
        {session.plan ? (
          <Text wrap="wrap">{session.plan}</Text>
        ) : (
          <Text dimColor wrap="wrap">
            No plan shared. Latest: {session.doing}
          </Text>
        )}
      </Box>
    </Box>
  );
}

/** "You and alice are both changing 2 files", "Two of your checkouts are changing 1 file". */
export function describeOverlap(sessions: SessionSummary[], fileCount: number, me: string): string {
  const files = plural(fileCount, "file");
  const people = [...new Set(sessions.map((session) => session.member))].map((member) =>
    member === me ? "You" : member
  );
  if (people.length === 1) {
    const owner = people[0] === "You" ? "your" : `${people[0]}'s`;
    return `${sessions.length === 2 ? "Two" : sessions.length} of ${owner} checkouts are changing ${files}`;
  }
  return `${listNames(people)} are ${people.length === 2 ? "both" : "all"} changing ${files}`;
}
