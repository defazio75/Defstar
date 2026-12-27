import LegacyRedirect from "../legacy-redirect";
export const metadata = { robots: { index: false, follow: true }, alternates: { canonical: "https://defstarmanagement.com/" } };
export default function LegacyPage() { return <LegacyRedirect to="/#services" />; }
