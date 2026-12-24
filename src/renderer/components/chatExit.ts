import { motionEnabled } from './ChatContextMenu';
export async function animateChatRemoval(
  element: HTMLElement | null,
  remove: () => Promise<unknown>,
): Promise<void> {
  const animate = element && motionEnabled();
  if (animate) {
    element.style.setProperty('--chat-exit-height', element.getBoundingClientRect().height + 'px');
    element.classList.add('chat-exiting');
    element.inert = true;
    await new Promise((r) => window.setTimeout(r, 200));
  }
  try {
    await remove();
  } catch (e) {
    if (animate) {
      element.classList.remove('chat-exiting');
      element.style.removeProperty('--chat-exit-height');
      element.inert = false;
    }
    throw e;
  }
}
