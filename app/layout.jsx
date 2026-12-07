import { Inter, Geist_Mono } from "next/font/google";
import "./globals.css";
import ConditionalNavbar from "@/components/nakhlah/ConditionalNavbar";
import MainLayout from "@/components/MainLayout";
import { ThemeProvider } from "next-themes";
import SessionProvider from "@/components/SessionProvider";
import { CustomToaster } from "@/components/nakhlah/Toast";
import MonitoringProvider from "@/components/monitoring/MonitoringProvider";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata = {
  title: "Nakhlah",
  description: "Language learning platform",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          rel="preload"
          href="/animations/chequered-flag.lottie"
          as="fetch"
          crossOrigin="anonymous"
        />
      </head>
      <body
        className={`${inter.variable} ${geistMono.variable} antialiased overflow-x-hidden`}
      >
        <MonitoringProvider>
          <SessionProvider>
            <ThemeProvider
              attribute="class"
              defaultTheme="system"
              enableSystem
              themes={["light", "dark"]}
              storageKey="nakhlah-theme"
              disableTransitionOnChange
            >
              <ConditionalNavbar />
              <MainLayout>{children}</MainLayout>
              <CustomToaster />
            </ThemeProvider>
          </SessionProvider>
        </MonitoringProvider>
      </body>
    </html>
  );
}
