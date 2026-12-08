import { settings } from '@devvit/web/server';
import { buildLayout } from '../../shared/game';
import type { SiteSnapshot } from '../../shared/types';

/**
 * Optional LLM teaser clues, generated once per day at snapshot time.
 *
 * Uses the OpenAI Responses API (model gpt-6-luna; OpenAI is one of the
 * two AI providers Devvit's HTTP fetch policy allows). The API key lives
 * in the app's global secret setting `openaiApiKey`; when it is unset or
 * the call fails, the game simply falls back to metadata-only clues.
 */

const MODEL = 'gpt-6-luna';
const SETTING_NAME = 'openaiApiKey';
const TIMEOUT_MS = 15_000;
const MAX_TEASER_CHARS = 110;

const SYSTEM_PROMPT = [
  'You write teaser clues for a Reddit digging game. For each comment you get,',
  'write ONE short teaser (max 90 characters, plain English, no emoji) that makes',
  'a player curious about the comment\'s content.',
  'Rules: never quote more than 3 consecutive words from the comment; never',
  'mention votes, karma, score, popularity or how well the comment was received;',
  'do not reveal the full answer or punchline; do not invent facts not in the',
  'comment. Return one teaser per input id.',
].join(' ');

type TeaserItem = { id: string; body: string; replies: number; depth: number };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const extractOutputText = (payload: unknown): string | null => {
  if (!isRecord(payload)) return null;
  if (typeof payload.output_text === 'string') return payload.output_text;
  const output = payload.output;
  if (!Array.isArray(output)) return null;
  for (const item of output) {
    if (!isRecord(item) || !Array.isArray(item.content)) continue;
    for (const part of item.content) {
      if (isRecord(part) && part.type === 'output_text' && typeof part.text === 'string') {
        return part.text;
      }
    }
  }
  return null;
};

const parseTeasers = (text: string, wanted: ReadonlySet<string>): Record<string, string> => {
  const parsed: unknown = JSON.parse(text);
  const result: Record<string, string> = {};
  if (!isRecord(parsed) || !Array.isArray(parsed.teasers)) return result;
  for (const entry of parsed.teasers) {
    if (!isRecord(entry)) continue;
    const { id, teaser } = entry;
    if (typeof id !== 'string' || typeof teaser !== 'string') continue;
    if (!wanted.has(id)) continue;
    const clean = teaser.replace(/\s+/g, ' ').trim().slice(0, MAX_TEASER_CHARS);
    if (clean.length >= 10) result[id] = clean;
  }
  return result;
};

export const generateTeasers = async (
  snapshot: SiteSnapshot
): Promise<Record<string, string> | undefined> => {
  let apiKey: string | undefined;
  try {
    apiKey = await settings.get<string>(SETTING_NAME);
  } catch {
    return undefined;
  }
  if (!apiKey) return undefined;

  const layout = buildLayout(
    snapshot.date,
    snapshot.post.id,
    snapshot.post.createdAtUtc,
    snapshot.comments
  );
  if (!layout) return undefined;

  const byId = new Map(snapshot.comments.map((c) => [c.id, c]));
  const items: TeaserItem[] = [];
  for (const layer of layout.layers) {
    for (const spot of layer.spots) {
      const comment = byId.get(spot.commentId);
      if (comment) {
        items.push({
          id: comment.id,
          body: comment.body.slice(0, 600),
          replies: comment.replyCount,
          depth: comment.depth,
        });
      }
    }
  }
  if (items.length === 0) return undefined;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL,
        reasoning: { effort: 'low' },
        input: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: JSON.stringify({ comments: items }) },
        ],
        text: {
          format: {
            type: 'json_schema',
            name: 'dig_teasers',
            strict: true,
            schema: {
              type: 'object',
              additionalProperties: false,
              required: ['teasers'],
              properties: {
                teasers: {
                  type: 'array',
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    required: ['id', 'teaser'],
                    properties: {
                      id: { type: 'string' },
                      teaser: { type: 'string' },
                    },
                  },
                },
              },
            },
          },
        },
      }),
    });
    if (!response.ok) {
      console.error(`Deep Thread: OpenAI teaser call failed with HTTP ${response.status}`);
      return undefined;
    }
    const payload: unknown = await response.json();
    const text = extractOutputText(payload);
    if (!text) return undefined;
    const teasers = parseTeasers(text, new Set(items.map((i) => i.id)));
    return Object.keys(teasers).length > 0 ? teasers : undefined;
  } catch (error) {
    console.error('Deep Thread: OpenAI teaser generation failed, using metadata clues', error);
    return undefined;
  } finally {
    clearTimeout(timer);
  }
};
