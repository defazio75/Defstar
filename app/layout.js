import "./globals.css";

export const metadata = {
  title: "DefStar Management | Vacation Rentals & Property Management",
  description: "Explore our vacation rentals in Huron, Ohio and our professional short-term and mid-term rental management services.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

