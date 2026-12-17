type Listener<P extends unknown[]> = (...args: P) => void;

/**
 * Пока задача с этим ключом идёт, повторный вызов не запускает вторую,
 * а ждёт первую и получает тот же прогресс.
 */
export function sharedTasks<P extends unknown[], R>() {
  const tasks = new Map<string, { promise: Promise<R>; listeners: Set<Listener<P>> }>();
  return {
    has: (key: string): boolean => tasks.has(key),
    run(
      key: string,
      listener: Listener<P>,
      start: (report: Listener<P>) => Promise<R>,
    ): Promise<R> {
      let task = tasks.get(key);
      if (!task) {
        const listeners = new Set<Listener<P>>([listener]);
        const promise = Promise.resolve()
          .then(() => start((...args) => listeners.forEach((l) => l(...args))))
          .finally(() => tasks.delete(key));
        task = { promise, listeners };
        tasks.set(key, task);
      } else {
        task.listeners.add(listener);
      }
      return task.promise;
    },
  };
}
