/** Разбор ссылки для кинозала: те же сервисы, что на сайте. */
export interface Video {
  kind: 'youtube' | 'rutube' | 'reddit' | 'file';
  src: string;
}

export function parseVideo(link: string): Video | null {
  const url = link.trim();
  let m = url.match(
    /^https:\/\/(?:www\.|m\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})/,
  );
  if (m)
    return {
      kind: 'youtube',
      src: `https://www.youtube.com/embed/${m[1]}?enablejsapi=1&playsinline=1`,
    };
  m = url.match(
    /^https:\/\/(?:www\.)?rutube\.ru\/(?:video|shorts|play\/embed)\/(?:private\/)?(\w+)/,
  );
  if (m) {
    const p = url.match(/[?&]p=([\w-]+)/);
    return { kind: 'rutube', src: `https://rutube.ru/play/embed/${m[1]}${p ? `?p=${p[1]}` : ''}` };
  }
  m = url.match(/^https:\/\/(?:www\.)?reddit\.com(\/r\/\w+\/comments\/[\w/%-]+)/);
  if (m) return { kind: 'reddit', src: `https://embed.reddit.com${m[1]}` };
  return /^https:\/\/\S+\.(mp4|webm)(\?\S*)?$/i.test(url) ? { kind: 'file', src: url } : null;
}
