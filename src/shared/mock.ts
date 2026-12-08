import type { RawComment, SiteSnapshot } from './types.ts';

/**
 * MOCK site snapshot — fallback only.
 *
 * Used when the Reddit API cannot be reached (local development, API
 * spike failures, empty rotation list). The shape is identical to a real
 * snapshot, but every id is a placeholder ("t3_mock_..." / "t1_mock_...")
 * and the post is clearly labelled as a mock so it can never be mistaken
 * for real Reddit content in a submission.
 */

const POST_CREATED = 1_299_225_600; // 2011-03-05T00:00:00Z, fixed so the mock is deterministic

const BODIES: readonly string[] = [
  'This is the comment everyone in the thread kept quoting back at each other for years.',
  'Short and perfect. The whole thread peaked right here and nobody noticed at the time.',
  'A long story about the exact same thing happening to me, with a twist at the end that reframes the entire post and explains why the original poster never came back to answer questions.',
  'Edit: wow, this blew up. Editing to add that the thing in the photo is still sitting in my garage today.',
  'The reply chain under this one goes completely off the rails in the best possible way.',
  'Nobody upvoted this when it was posted, which is a small historical injustice.',
  'As someone who works in this field, this is the only comment in the thread that gets the details right.',
  'I came here to say exactly this and found it already said, word for word, six hours earlier.',
  'The original poster answering their own thread with the update everyone was waiting for.',
  'This joke only works if you were on Reddit in 2011, and somehow it still lands.',
];

const SCORES: readonly number[] = [3, 17, 42, 128, 640, 2_400, 9_800, 25, 88, 310];

export const buildMockSite = (date: string): SiteSnapshot => {
  const comments: RawComment[] = [];
  let index = 0;
  for (let depth = 0; depth < 5; depth++) {
    for (let i = 0; i < 5; i++) {
      const body = BODIES[index % BODIES.length] as string;
      comments.push({
        id: `t1_mock_${date.replaceAll('-', '')}_${index}`,
        parentId: depth === 0 ? 't3_mock_daily_dig' : `t1_mock_parent_${depth - 1}_${i}`,
        authorName: index === 7 ? 'mock_op' : `mock_digger_${index}`,
        body: `${body} (mock comment ${index + 1})`,
        score: SCORES[index % SCORES.length] as number,
        createdAtUtc: POST_CREATED + 600 * (index + 1) + depth * 3600,
        depth,
        replyCount: (index * 7) % 14,
        isOP: index === 7,
        removed: false,
      });
      index++;
    }
  }
  // Two comments that cleaning must drop, so the fallback exercises the same path as real data.
  comments.push({
    id: 't1_mock_deleted',
    parentId: 't3_mock_daily_dig',
    authorName: '[deleted]',
    body: '[deleted]',
    score: 0,
    createdAtUtc: POST_CREATED + 60,
    depth: 0,
    replyCount: 0,
    isOP: false,
    removed: true,
  });
  comments.push({
    id: 't1_mock_short',
    parentId: 't3_mock_daily_dig',
    authorName: 'mock_digger_x',
    body: 'lol',
    score: 5,
    createdAtUtc: POST_CREATED + 120,
    depth: 0,
    replyCount: 0,
    isOP: false,
    removed: false,
  });

  return {
    date,
    source: 'mock',
    post: {
      id: 't3_mock_daily_dig',
      title: '[MOCK] What is the most underrated comment thread in Reddit history?',
      subredditName: 'MockReddit',
      authorName: 'mock_op',
      createdAtUtc: POST_CREATED,
      score: 12_345,
      numberOfComments: comments.length,
      permalink: '/r/MockReddit/comments/mock_daily_dig/',
      nsfw: false,
    },
    comments,
  };
};
