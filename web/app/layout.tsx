import "./globals.css";
export const metadata = { title: "AgentSphere", description: "Multi-tenant AI agent and workflow platform" };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
