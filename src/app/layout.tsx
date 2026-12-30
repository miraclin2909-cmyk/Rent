import type { Metadata } from "next";
import { Toaster } from "sonner";
import { AuthProvider, type AuthUser } from "@/components/AuthProvider";
import { CartProvider } from "@/components/CartProvider";
import { NavigationHistoryTracker } from "@/components/NavigationHistoryTracker";
import { AmbientBackdrop } from "@/components/AmbientBackdrop";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { loadCurrentSessionCart } from "@/lib/cart-server";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rent — Product Sales & Rental Management Platform",
  description:
    "Enterprise B2B technology and equipment sales & rental management platform. Discover, purchase, and rent with full lifecycle verification.",
};

async function loadInitialAuth(): Promise<{ user: AuthUser | null; unread: number }> {
  try {
    const session = await getSession();
    if (!session) return { user: null, unread: 0 };

    const [dbUser, unread] = await Promise.all([
      prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          companyName: true,
          isActive: true,
          role: { select: { name: true } },
        },
      }),
      prisma.notification.count({
        where: { userId: session.userId, isRead: false, channel: "IN_APP" },
      }),
    ]);

    if (!dbUser || !dbUser.isActive) return { user: null, unread: 0 };

    return {
      user: {
        id: dbUser.id,
        email: dbUser.email,
        fullName: dbUser.fullName,
        phone: dbUser.phone,
        companyName: dbUser.companyName,
        role: dbUser.role.name,
      },
      unread,
    };
  } catch {
    return { user: null, unread: 0 };
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [initialAuth, initialCartItems] = await Promise.all([
    loadInitialAuth(),
    loadCurrentSessionCart().catch(() => []),
  ]);

  return (
    <html lang="en">
      <body className="min-h-screen text-[#07291d] antialiased relative">
        <AmbientBackdrop />
        <NavigationHistoryTracker />
        <AuthProvider initialUser={initialAuth.user} initialUnread={initialAuth.unread}>
          <CartProvider initialItems={initialCartItems}>
            {children}
            <Toaster position="bottom-left" richColors closeButton />
          </CartProvider>
        </AuthProvider>
        <script
          dangerouslySetInnerHTML={{
            __html: `document.addEventListener("click",function(e){var b=e.target&&e.target.closest?e.target.closest("[data-password-toggle]"):null;if(!b||e.defaultPrevented)return;var w=b.closest("[data-password-field]");var i=w&&w.querySelector("input");if(!i)return;var s=i.type==="password";i.type=s?"text":"password";w.setAttribute("data-pw-visible",s?"true":"false");b.setAttribute("aria-pressed",s?"true":"false");b.setAttribute("aria-label",s?"Hide password":"Show password");b.setAttribute("title",s?"Hide password":"Show password");});`,
          }}
        />
      </body>
    </html>
  );
}
