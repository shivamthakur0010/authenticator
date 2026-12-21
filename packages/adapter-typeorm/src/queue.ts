const tails = new WeakMap<object, Promise<unknown>>();

/** Runs tasks one at a time, sharing one queue between every adapter on the same connection. */
export function queue(connection: object) {
  return <T>(task: () => Promise<T>): Promise<T> => {
    const result = (tails.get(connection) ?? Promise.resolve()).then(task);
    // A failed task must not stop the ones behind it.
    tails.set(
      connection,
      result.catch(() => {}),
    );
    return result;
  };
}
