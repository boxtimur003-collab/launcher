import { StringDecoder } from 'node:string_decoder';

/** Собирает строки из кусков потока: строка и буква могут прийти разрезанными. */
export function lineSplitter(onLine: (line: string) => void): {
  push: (buf: Buffer) => void;
  end: () => void;
} {
  const decoder = new StringDecoder('utf8');
  let rest = '';
  const emit = (line: string): void => {
    const clean = line.replace(/\r$/, '');
    if (clean) onLine(clean);
  };
  return {
    push(buf) {
      const parts = (rest + decoder.write(buf)).split('\n');
      rest = parts.pop() ?? '';
      parts.forEach(emit);
    },
    end() {
      emit(rest + decoder.end());
      rest = '';
    },
  };
}
