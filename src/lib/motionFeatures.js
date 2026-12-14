// Motion's animation, gesture and layout code, loaded on its own after the first paint
// (see loadMotionFeatures in components/anim.jsx). Keeps it out of the main bundle.
import { domMax } from 'motion/react';

export default domMax;
