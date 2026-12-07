import type { Metadata, Viewport } from 'next';

// Private page: not linked from anywhere and kept out of search engines. The API behind it only lets two phone numbers in.
export const metadata: Metadata = { title: 'Kitty chat', robots: { index: false, follow: false } };

export default function KittyChatLayout({ children }: { children: React.ReactNode }) {
  return children;
}

// cover: draw under the notch and home bar (the page pads for them). resizes-content: Android shrinks the page when the keyboard opens.
export const viewport: Viewport = { viewportFit: 'cover', interactiveWidget: 'resizes-content' };
