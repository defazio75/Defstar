import "./globals.css";

export const metadata = {
  title: "DefStar Management | Tampa Bay Vacation Rental Management",
  description: "Full-service short-term and mid-term rental management in Tampa Bay, St. Petersburg and the Gulf Beaches. Get a free rental revenue estimate.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
