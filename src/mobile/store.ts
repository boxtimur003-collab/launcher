/**
 * Замена src/renderer/store.tsx для телефона: общим провайдерам (друзья, группы, звонки)
 * от лаунчера нужны только всплывающие сообщения и пустой список игр.
 */
type ToastKind = 'info' | 'error' | 'success';

let listener: (text: string) => void = () => undefined;
export function onToast(cb: (text: string) => void): void {
  listener = cb;
}

const launcher = {
  instances: [] as { id: string }[],
  running: new Set<string>(),
  activity: {} as Record<string, never>,
  settings: { shareActivity: false },
  /** Телефон не перебивает статус «играет», выставленный компьютером. */
  secondary: true,
  toast(_kind: ToastKind, text: string): void {
    listener(text);
  },
};

export function useLauncher(): typeof launcher {
  return launcher;
}
