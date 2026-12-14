// The built-in "Practice (original)" questions. They use the same JSON format as the
// import screen, so either file is also a working example of that format.
import hspt from './items/hspt.json';
import star from './items/star.json';

export const PRACTICE_RAW = [...hspt, ...star];
