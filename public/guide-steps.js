// Where each step of the bookmark guides starts (ms of the drawn guide) and the speed the videos
// were recorded at. Kept apart from guide-bookmark.js (the drawing code, 50 KB), so the pages
// only load these few numbers.
export const GUIDE_STEPS = {
  pc: [0, 2600, 6000, 10600, 14000, 16800, 19600],
  iphone: [0, 2800, 6600, 10200, 14200, 17800, 20400],
  android: [0, 2800, 6400, 10800, 14400, 17000],
};
export const GUIDE_SPEED = 0.55;
