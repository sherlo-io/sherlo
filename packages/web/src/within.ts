/** What `work` comes to, or a failure saying `late` once `ms` have passed without it. */
export async function within<Value>(
  ms: number,
  work: Value | Promise<Value>,
  late: string
): Promise<Value> {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(late)), ms);
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}
