import { reddit } from '@devvit/web/server';

export const createPost = async () => {
  return await reddit.submitCustomPost({
    title: '⛏️ Deep Thread — a new excavation site every day',
  });
};
