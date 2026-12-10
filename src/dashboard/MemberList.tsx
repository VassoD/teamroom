import { Box, Text } from "ink";
import { formatAge } from "../client/workspace.js";
import { type Dashboard, type HotFile, type SessionSummary, sessionAgentLabel } from "./model.js";
import { COLORS, SYMBOLS } from "./theme.js";
import { describeAgents, listNames, plural, whoIs } from "./words.js";

const FILES_SHOWN = 6;
const FILES_INDENT = 4;

interface MemberListProps {
  dashboard: Dashboard;
  selectedKey?: string;
  narrow: boolean;
  now: Date;
}

/** Everyone in the room, one row per checkout; the selected row opens to show its files. */
export function MemberList({ dashboard, selectedKey, narrow, now }: MemberListProps): React.JSX.Element {
  const sessionCount = dashboard.members.reduce((count, member) => count + member.sessions.length, 0);
  const sharedFiles = new Set(dashboard.hotFiles.map((hotFile) => hotFile.file));
  const sessionsByKey = new Map(dashboard.members.flatMap((member) => member.sessions.map((s) => [s.key, s])));

  return (
    <Box flexDirection="column" marginTop={1}>
      <Box justifyContent="space-between" paddingX={1}>
        <Text bold>Everyone</Text>
        <Text dimColor>{plural(sessionCount, "session")} in the last 3 days</Text>
      </Box>
      {sessionCount === 0 && (
        <Box paddingX={1}>
          <Text dimColor>No one has reported work yet. Run `teamroom hooks install` so commits show up here.</Text>
        </Box>
      )}
      {dashboard.members.map((member) =>
        member.sessions.length === 0 ? (
          <Box key={member.name} paddingLeft={5}>
            <Box width={9} flexShrink={0}>
              <Text bold wrap="truncate-end">
                {member.name}
              </Text>
            </Box>
            <Text dimColor>No activity in the last 3 days.</Text>
          </Box>
        ) : (
          member.sessions.map((session, index) => (
            <Box key={session.key} flexDirection="column">
              <SessionRow
                session={session}
                showName={index === 0}
                me={dashboard.me}
                selected={session.key === selectedKey}
                shared={session.files.some((file) => sharedFiles.has(file))}
                narrow={narrow}
                now={now}
              />
              {session.key === selectedKey && (
                <SessionFiles
                  session={session}
                  hotFiles={dashboard.hotFiles}
                  sessionsByKey={sessionsByKey}
                  me={dashboard.me}
                  now={now}
                />
              )}
            </Box>
          ))
        )
      )}
    </Box>
  );
}

interface SessionRowProps {
  session: SessionSummary;
  showName: boolean;
  me: string;
  selected: boolean;
  /** Part of an overlap. */
  shared: boolean;
  narrow: boolean;
  now: Date;
}

function SessionRow({ session, showName, me, selected, shared, narrow, now }: SessionRowProps): React.JSX.Element {
  const isActive = session.state === "active";
  const isMe = session.member === me;
  return (
    <Box>
      <Box width={3} flexShrink={0}>
        <Text color={COLORS.accent} bold>
          {selected ? ` ${SYMBOLS.selected}` : ""}
        </Text>
      </Box>
      <Box width={2} flexShrink={0}>
        <Text color={isActive ? COLORS.active : undefined} dimColor={!isActive}>
          {isActive ? SYMBOLS.active : SYMBOLS.idle}
        </Text>
      </Box>
      <Box width={9} flexShrink={0}>
        <Text bold color={isMe ? COLORS.me : undefined} wrap="truncate-end">
          {showName ? whoIs(session, me) : ""}
        </Text>
      </Box>
      <Box width={narrow ? 15 : 16} flexShrink={0}>
        <Text wrap="truncate-end" bold={shared} color={shared ? COLORS.overlap : undefined} inverse={selected}>
          {session.label}
        </Text>
      </Box>
      {!narrow && (
        <Box width={17} flexShrink={0}>
          <Text dimColor wrap="truncate-end">
            {session.branch ?? ""}
          </Text>
        </Box>
      )}
      <Box width={narrow ? 15 : 19} flexShrink={0}>
        <Text color={COLORS.agent} wrap="truncate-end">
          {describeAgents(session, narrow)}
        </Text>
      </Box>
      <Box width={9} flexShrink={0}>
        <Text dimColor wrap="truncate-end">
          {formatAge(session.lastSeen, now)}
        </Text>
      </Box>
      <Box flexGrow={1}>
        <Text wrap="truncate-end" dimColor={!session.plan}>
          {session.plan ?? session.doing}
        </Text>
      </Box>
    </Box>
  );
}

interface SessionFilesProps {
  session: SessionSummary;
  hotFiles: HotFile[];
  sessionsByKey: Map<string, SessionSummary>;
  me: string;
  now: Date;
}

/** The selected session in full: what it is doing, and its files with who else is in them. */
function SessionFiles({ session, hotFiles, sessionsByKey, me, now }: SessionFilesProps): React.JSX.Element {
  const sharedWith = new Map(hotFiles.map((hotFile) => [hotFile.file, hotFile.sessions]));
  const editedBy = new Map(session.edits.map((edit) => [edit.file, edit]));
  const shown = session.files.slice(0, FILES_SHOWN);
  const hidden = session.files.length - shown.length;

  return (
    <Box flexDirection="column" paddingLeft={FILES_INDENT} marginBottom={1}>
      <Text wrap="wrap" dimColor={!session.plan}>
        {session.plan ?? session.doing}
      </Text>
      {session.files.length === 0 && <Text dimColor>No pending changes.</Text>}
      {shown.map((file) => {
        const others = (sharedWith.get(file) ?? [])
          .filter((key) => key !== session.key)
          .flatMap((key) => sessionsByKey.get(key) ?? []);
        const edit = editedBy.get(file);
        return (
          <Text key={file} wrap="truncate-end">
            <Text bold color={COLORS.overlap}>
              {others.length > 0 ? `${SYMBOLS.shared} ` : "  "}
            </Text>
            <Text color={others.length > 0 ? COLORS.overlap : undefined}>{file}</Text>
            {others.length > 0 ? (
              <Text dimColor>
                {"   "}also {listNames(others.map((other) => `${whoIs(other, me)} in ${other.label}`))}
              </Text>
            ) : (
              edit && (
                <Text color={COLORS.agent}>
                  {"   "}
                  {SYMBOLS.agent} {sessionAgentLabel(edit.agent)} edited {formatAge(edit.at, now)}
                </Text>
              )
            )}
          </Text>
        );
      })}
      {hidden > 0 && <Text dimColor>{`  and ${hidden} more`}</Text>}
    </Box>
  );
}
