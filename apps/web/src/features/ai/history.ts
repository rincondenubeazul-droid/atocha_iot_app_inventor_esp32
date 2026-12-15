export type StoredTurn = { role: string; content: string };
export type Turn = { role: "user" | "assistant"; content: string };

/**
 * Earlier turns of a conversation for the model: strictly alternating, starting
 * with the user and ending with the assistant (the new question goes after). A
 * question whose answer failed leaves two user turns in a row: the older one is
 * dropped.
 */
export function alternatingHistory(stored: StoredTurn[]): Turn[] {
  const turns: Turn[] = [];
  for (const turn of stored) {
    if (turn.role !== "user" && turn.role !== "assistant") continue;
    if (!turn.content.trim()) continue;
    const role = turn.role;
    if (turns.length === 0 && role === "assistant") continue;
    if (turns.at(-1)?.role === role) turns.pop();
    turns.push({ role, content: turn.content });
  }
  if (turns.at(-1)?.role === "user") turns.pop();
  return turns;
}
