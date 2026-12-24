export function menuPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  vw: number,
  vh: number,
  edge = 8,
) {
  return {
    left: Math.max(edge, Math.min(x, vw - width - edge)),
    top: Math.max(edge, Math.min(y, vh - height - edge)),
  };
}
export function canForwardText(text: string): boolean {
  return (
    Boolean(text.trim()) &&
    !/^\[\[file:/i.test(text) &&
    !/https?:\/\/timurcall\.web\.app\/watch\.html#/i.test(text)
  );
}
export function conversationVisible(loadedKey: string, selectedKey: string): boolean {
  return Boolean(selectedKey) && loadedKey === selectedKey;
}
