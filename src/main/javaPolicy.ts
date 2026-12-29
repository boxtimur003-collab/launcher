import type { JavaInfo } from '../shared/types';

type JavaSelection = {
  exists(path: string): boolean;
  probe(path: string): Promise<JavaInfo | null>;
  detect(): Promise<JavaInfo[]>;
  download(required: number): Promise<string>;
  ignoredGlobal(actual: number, required: number): void;
};

/**
 * The game manifest selects the runtime major, not merely a minimum.
 * Using a later major can break older modpacks (notably Minecraft 1.18–1.20.4).
 * Java 17 is the supported exception for Java 16-era Minecraft, matching the
 * existing Adoptium fallback.
 */
export function javaCompatible(required: number, actual: number): boolean {
  return Number.isInteger(required) && required > 0 &&
    (actual === required || (required === 16 && actual === 17));
}

function requiredLabel(required: number): string {
  return required === 16 ? '16 или 17' : String(required);
}

/** Per-instance choices are explicit; a global default may belong to another
 * game version. Never persist an automatic fallback into the user's settings. */
export async function selectCompatibleJava(
  required: number,
  instanceJava: string,
  globalJava: string,
  io: JavaSelection,
): Promise<string> {
  const manual = instanceJava || globalJava;
  if (manual) {
    if (!io.exists(manual)) {
      throw new Error(`Java не найдена по пути: ${manual}. Проверьте настройки.`);
    }
    const info = await io.probe(manual);
    if (!info) throw new Error(`Файл ${manual} не похож на Java. Выберите java.exe в настройках.`);
    if (javaCompatible(required, info.major)) return manual;
    if (instanceJava) {
      const problem = info.major < required ? 'слишком старая' : 'слишком новая';
      throw new Error(
        `Выбранная Java ${info.major} ${problem}: для этой версии нужна Java ${requiredLabel(required)}. ` +
        'Выберите другую в настройках сборки или очистите поле для автоподбора.',
      );
    }
    io.ignoredGlobal(info.major, required);
  }
  const found = await io.detect();
  const exact = found.find((j) => j.major === required);
  if (exact) return exact.path;
  const compatible = found.find((j) => javaCompatible(required, j.major));
  if (compatible) return compatible.path;
  return await io.download(required);
}
