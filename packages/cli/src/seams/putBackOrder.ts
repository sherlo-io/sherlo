/**
 * THE PUT-BACK COMES LAST. A Ctrl-C can land while the phone is still being cleaned, set up or the
 * app launched. What is under way cannot be cut, so the put-back waits for it, and nothing new is
 * started on the phone after that: a late permission or launch would stay on the developer's phone.
 */
let underWay: Promise<unknown> | undefined;
let isPuttingBack = false;

/** Whether the phone is being put back, so nothing more may be changed on it for the scene. */
export function isPutBackUnderWay(): boolean {
  return isPuttingBack;
}

/** Have the put-back wait for this change of the phone. */
export function finishBeforePutBack<Changed>(change: Promise<Changed>): Promise<Changed> {
  underWay = change;
  return change;
}

/**
 * Launch the app, and have the put-back wait for it. Once the phone is being put back the app is
 * not launched and no answer comes: the interrupt that started it ends the process.
 */
export function launchBeforePutBack<Launched>(launch: () => Promise<Launched>): Promise<Launched> {
  if (isPuttingBack) return new Promise<never>(() => {});
  return finishBeforePutBack(launch());
}

/** Run `putBack` once what is under way on the phone has ended. */
export async function putBackLast<Answer>(putBack: () => Promise<Answer>): Promise<Answer> {
  isPuttingBack = true;
  try {
    await underWay?.catch(() => undefined);
    return await putBack();
  } finally {
    isPuttingBack = false;
  }
}
