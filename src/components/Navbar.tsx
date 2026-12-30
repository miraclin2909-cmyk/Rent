"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Bell, Menu, X, User, LogOut, ShoppingCart } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { useAuth } from "@/components/AuthProvider";
import { useCart } from "@/components/CartProvider";
import { BackButton } from "@/components/BackButton";

function getCustomerBackMeta(pathname: string): { fallbackHref: string; sectionLabel: string } {
  if (pathname === "/") {
    return { fallbackHref: "/", sectionLabel: "Home" };
  }
  if (pathname.startsWith("/products/") && pathname.endsWith("/purchase-quotation")) {
    return { fallbackHref: pathname.replace(/\/purchase-quotation$/, ""), sectionLabel: "Purchase Quotation" };
  }
  if (pathname.startsWith("/products/") && pathname.endsWith("/rental-quotation")) {
    return { fallbackHref: pathname.replace(/\/rental-quotation$/, ""), sectionLabel: "Rental Quotation" };
  }
  if (pathname.startsWith("/products/")) {
    return { fallbackHref: "/products", sectionLabel: "Product Details" };
  }
  if (pathname === "/products") {
    return { fallbackHref: "/", sectionLabel: "Products" };
  }
  if (pathname.startsWith("/my-bookings/")) {
    return { fallbackHref: "/my-bookings", sectionLabel: "Booking Details" };
  }
  if (pathname === "/my-bookings") {
    return { fallbackHref: "/", sectionLabel: "My Bookings" };
  }
  if (pathname.startsWith("/my-quotations/")) {
    return { fallbackHref: "/my-quotations", sectionLabel: "Quotation Details" };
  }
  if (pathname === "/my-quotations") {
    return { fallbackHref: "/", sectionLabel: "My Quotations" };
  }
  if (pathname === "/cart") {
    return { fallbackHref: "/products", sectionLabel: "Cart" };
  }
  if (pathname === "/notifications") {
    return { fallbackHref: "/", sectionLabel: "Notifications" };
  }
  if (pathname === "/profile") {
    return { fallbackHref: "/", sectionLabel: "Profile" };
  }
  if (pathname === "/login") {
    return { fallbackHref: "/", sectionLabel: "Customer Sign In" };
  }
  if (pathname === "/register") {
    return { fallbackHref: "/", sectionLabel: "Create Account" };
  }
  return { fallbackHref: "/", sectionLabel: "" };
}

export function Navbar() {
  const pathname = usePathname();
  const { user, unreadNotifications, logout } = useAuth();
  const { totalCount, openDrawer } = useCart();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinks = [
    { href: "/", label: "Home" },
    { href: "/products", label: "Products" },
    { href: "/#about", label: "About Us" },
    { href: "/#contact", label: "Contact Us" },
  ];

  async function handleLogout(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      await logout();
    } catch {
      // Fall through to full reload redirect
    }
    setMobileOpen(false);
    window.location.assign("/");
  }

  return (
    <header className="sticky top-0 z-40 bg-white/75 backdrop-blur-xl border-b border-[#0e7a4d]/15 shadow-[0_2px_16px_-10px_rgba(7,41,29,0.2)]">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-8 h-[76px] flex items-center justify-between gap-3">
        {/* Logo Capsule */}
        <Link
          href="/"
          className="inline-flex items-center px-4 py-2 rounded-full bg-white border border-[#0e7a4d]/18 hover:border-[#a0cb3a] transition-colors shrink-0 shadow-[0_2px_8px_-3px_rgba(14,122,77,0.2)]"
          aria-label="Rent Home"
        >
          <BrandLogo size="sm" />
        </Link>

        {/* Center Nav Capsule (Desktop) */}
        <nav className="hidden lg:flex items-center px-2 py-1.5 rounded-full bg-white/95 border border-[#0e7a4d]/15 shadow-[0_2px_8px_-3px_rgba(14,122,77,0.16)]">
          {navLinks.map((link) => {
            const active =
              link.href === "/"
                ? pathname === "/"
                : pathname.startsWith(link.href.split("#")[0]) &&
                  link.href !== "/#about" &&
                  link.href !== "/#contact";
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`px-4 py-1.5 text-[14px] rounded-full transition-all whitespace-nowrap ${
                  active
                    ? "bg-gradient-to-r from-[#07291d] to-[#0e7a4d] text-white font-semibold shadow-sm"
                    : "text-[#07291d] hover:bg-[#e4f4eb]"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
          {user && (
            <>
              <Link
                href="/my-bookings"
                className={`px-4 py-1.5 text-[14px] rounded-full transition-colors whitespace-nowrap ${
                  pathname.startsWith("/my-bookings")
                    ? "bg-[#0b2e22] text-white font-medium"
                    : "text-[#0b2e22] hover:bg-black/[0.04]"
                }`}
              >
                My Bookings
              </Link>
              <Link
                href="/my-quotations"
                className={`px-4 py-1.5 text-[14px] rounded-full transition-colors whitespace-nowrap ${
                  pathname.startsWith("/my-quotations")
                    ? "bg-[#0b2e22] text-white font-medium"
                    : "text-[#0b2e22] hover:bg-black/[0.04]"
                }`}
              >
                My Quotations
              </Link>
            </>
          )}
        </nav>

        {/* Right Controls */}
        <div className="hidden lg:flex items-center gap-2 shrink-0">
          {/* Cart Link (Buy & Rent) — works natively as link to /cart, opens drawer with JS */}
          <a
            href="/cart"
            onClick={(e) => {
              e.preventDefault();
              openDrawer();
            }}
            className={`relative inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full border transition-colors cursor-pointer no-underline ${
              pathname === "/cart"
                ? "bg-[#0b2e22] text-white border-[#0b2e22]"
                : "bg-white text-[#0b2e22] border-black/10 hover:border-black/30"
            }`}
            aria-label={`Shopping cart (${totalCount} items)`}
          >
            <ShoppingCart className="w-4 h-4" />
            <span className="text-[13px] font-medium">Cart</span>
            {totalCount > 0 && (
              <span className="min-w-[19px] h-[19px] px-1 rounded-full bg-[#a0cb3a] text-[#062419] text-[10.5px] font-bold flex items-center justify-center border border-[#062419]/15 shadow-sm">
                {totalCount > 99 ? "99+" : totalCount}
              </span>
            )}
          </a>

          {user && (
            <Link
              href="/notifications"
              className="relative inline-flex items-center justify-center w-10 h-10 rounded-full bg-white border border-[#0e7a4d]/18 hover:border-[#a0cb3a] transition-colors"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4 text-[#07291d]" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#a0cb3a] text-[#062419] text-[10px] font-bold flex items-center justify-center border border-[#062419]/15 shadow-sm">
                  {unreadNotifications > 9 ? "9+" : unreadNotifications}
                </span>
              )}
            </Link>
          )}

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                href="/profile"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white border border-black/10 hover:border-black/30 text-[13px] font-medium transition-colors"
              >
                <User className="w-3.5 h-3.5" />
                <span className="max-w-[110px] truncate">{user.fullName}</span>
              </Link>
              <form method="POST" action="/api/auth/logout" onSubmit={handleLogout}>
                <input type="hidden" name="portal" value="customer" />
                <input type="hidden" name="returnTo" value="/" />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-full bg-white border border-black/10 hover:border-red-300 hover:text-red-700 text-[13px] font-medium transition-colors cursor-pointer"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-4 h-4 shrink-0" />
                  <span>Sign out</span>
                </button>
              </form>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link href="/login" className="btn-secondary !py-2 !px-4 !text-[13px]">
                Login
              </Link>
              <Link href="/register" className="btn-primary !py-2 !px-4 !text-[13px]">
                Register
              </Link>
            </div>
          )}
        </div>

        {/* Mobile Actions */}
        <div className="flex lg:hidden items-center gap-2">
          <Link
            href="/cart"
            className="relative inline-flex items-center justify-center w-10 h-10 rounded-full bg-white border border-black/10"
            aria-label="Shopping cart"
          >
            <ShoppingCart className="w-4 h-4" />
            {totalCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#5fd194] text-[#0b2e22] text-[10px] font-bold flex items-center justify-center">
                {totalCount}
              </span>
            )}
          </Link>
          {user && (
            <Link
              href="/notifications"
              className="relative inline-flex items-center justify-center w-10 h-10 rounded-full bg-white border border-black/10"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#5fd194] text-[#0b2e22] text-[10px] font-bold flex items-center justify-center">
                  {unreadNotifications}
                </span>
              )}
            </Link>
          )}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-white border border-black/10"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden bg-white border-t border-black/10 px-4 py-4 space-y-2">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMobileOpen(false)}
              className="block px-4 py-2.5 rounded-lg text-[15px] hover:bg-black/[0.04]"
            >
              {link.label}
            </Link>
          ))}
          <Link
            href="/cart"
            onClick={() => setMobileOpen(false)}
            className="block px-4 py-2.5 rounded-lg text-[15px] hover:bg-black/[0.04]"
          >
            Cart ({totalCount})
          </Link>
          {user ? (
            <>
              <Link
                href="/my-bookings"
                onClick={() => setMobileOpen(false)}
                className="block px-4 py-2.5 rounded-lg text-[15px] hover:bg-black/[0.04]"
              >
                My Bookings
              </Link>
              <Link
                href="/my-quotations"
                onClick={() => setMobileOpen(false)}
                className="block px-4 py-2.5 rounded-lg text-[15px] hover:bg-black/[0.04]"
              >
                My Quotations
              </Link>
              <Link
                href="/profile"
                onClick={() => setMobileOpen(false)}
                className="block px-4 py-2.5 rounded-lg text-[15px] hover:bg-black/[0.04]"
              >
                Profile ({user.fullName})
              </Link>
              <form method="POST" action="/api/auth/logout" onSubmit={handleLogout}>
                <input type="hidden" name="portal" value="customer" />
                <input type="hidden" name="returnTo" value="/" />
                <button
                  type="submit"
                  className="w-full text-left px-4 py-2.5 rounded-lg text-[15px] text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  Sign out
                </button>
              </form>
            </>
          ) : (
            <div className="pt-2 flex gap-2">
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="btn-secondary flex-1"
              >
                Login
              </Link>
              <Link
                href="/register"
                onClick={() => setMobileOpen(false)}
                className="btn-primary flex-1"
              >
                Register
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Global Back Navigation Strip */}
      {(() => {
        const { fallbackHref, sectionLabel } = getCustomerBackMeta(pathname);
        return (
          <div className="border-t border-black/[0.06] bg-[#f2f7f4]/95">
            <div className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-8 h-10 flex items-center gap-2.5">
              <BackButton fallbackHref={fallbackHref} label="Back" variant="subtle" />
              {sectionLabel && (
                <>
                  <span className="text-black/20 text-[12px]">/</span>
                  <span className="text-[12px] font-medium text-[#4c695b] truncate">
                    {sectionLabel}
                  </span>
                </>
              )}
            </div>
          </div>
        );
      })()}
    </header>
  );
}
