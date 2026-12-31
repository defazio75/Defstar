import LegacyRedirect from "../legacy-redirect";
export const metadata = { robots: { index: false, follow: true }, alternates: { canonical: "https://defstarmanagement.com/owners/" } };
export default function LegacyPage() { return <LegacyRedirect to="/owners/#contact" />; }

