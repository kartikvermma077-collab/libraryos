import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'LibraryOS — Multi-Library Management & Financial Intelligence',
  description: 'Manage seating, Boys/Girls sections, members, memberships, income, expenses, and analytics across multiple library branches.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
