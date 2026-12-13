// Where each step of the bookmark guides starts (ms of the drawn guide) and the speed the videos
// were recorded at. Kept apart from guide-bookmark.js (the drawing code, 50 KB), so the pages
// only load these few numbers.
export const GUIDE_STEPS = {
  pc: [0, 2600, 6000, 10600, 14000, 16800, 19600],
  iphone: [0, 2800, 6200, 8000, 12000, 14700, 16700, 19300],
  android: [0, 2800, 5600, 7600, 12000, 14600, 17400, 20000],
};
export const GUIDE_SPEED = 0.55;
