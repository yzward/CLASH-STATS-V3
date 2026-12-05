import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

const Proposal = z.object({
  matches: z.array(
    z.object({
      localId: z.string(),
      eventMatchId: z.string().nullable(),
      swap: z.boolean(),
      confidence: z.enum(['high', 'medium', 'low']),
      reason: z.string(),
    }),
  ),
  players: z.array(z.object({ name: z.string(), playerId: z.string().nullable() })),
});
export type AiProposal = z.infer<typeof Proposal>;

const SYSTEM = `You reconcile Beyblade X tournament matches that a referee scored offline on a tablet with the official bracket, after the event.
Referees typed player names by hand, so expect nicknames, typos, missing surnames, Discord handles and different casing.

You get:
- local_matches: what the ref scored (typed names for player 1 and player 2, start/finish times, winner, score).
- event_matches: the bracket's matches (id, stage, both players, state, reported score, completion time). Empty if the event isn't on a bracket.
- roster: registered players (id and known names).
- unresolved_names: typed names that need a roster player.

Return:
- matches: for every local match, the event match it is (eventMatchId, or null if none fits), and swap=true when the ref's player 1 is the bracket's player 2. Use both names together, the times (a match finishes before the next round involving those players starts), and any reported score that agrees. Never map two local matches to the same event match. If unsure, give your best guess with confidence "low" and say why in one short sentence.
- players: for every unresolved name, the roster player id, or null when no one plausibly fits. Never invent ids.`;

export async function proposeWithAi(input: {
  local: unknown[];
  eventMatches: unknown[];
  roster: { id: string; aliases: string[] }[];
  unresolvedNames: string[];
}): Promise<AiProposal | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const client = new Anthropic();
  const response = await client.beta.messages.parse({
    model: process.env.ANTHROPIC_MODEL ?? 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: betaZodOutputFormat(Proposal) },
    system: SYSTEM,
    messages: [
      {
        role: 'user',
        content: JSON.stringify({
          local_matches: input.local,
          event_matches: input.eventMatches,
          roster: input.roster,
          unresolved_names: input.unresolvedNames,
        }),
      },
    ],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) return null;
  return response.parsed_output;
}
