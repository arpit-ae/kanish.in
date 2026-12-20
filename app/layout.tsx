import "./globals.css";
export const metadata = {
  title: "Rubaru · Messages",
  description: "One-to-one text conversations",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
