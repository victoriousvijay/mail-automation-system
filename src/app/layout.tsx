import './globals.css';
import type { ReactNode } from 'react';
export const metadata = { title: 'Vaishnav Electricals · Finance Mail Desk' };
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
