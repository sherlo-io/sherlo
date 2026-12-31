import { REVIEW_COMMAND } from '../../constants';

export const THIS_COMMAND = REVIEW_COMMAND;
export type THIS_COMMAND = typeof THIS_COMMAND;

/** How many pictures one review write takes at most; a single screen with more goes alone. */
export const PICTURES_PER_REVIEW = 50;
