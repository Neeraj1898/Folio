import "./globals.css";
export const metadata = {
  title: "Folio · Open courses",
  description: "Build a course from YouTube videos and learn together.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
