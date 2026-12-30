import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";

export function Footer() {
  return (
    <footer
      id="contact"
      className="relative bg-gradient-to-br from-[#051d14] via-[#093625] to-[#0e573a] text-white mt-20 overflow-hidden"
    >
      {/* Vibrant emerald-to-lime brand accent rule */}
      <div className="h-[4px] w-full bg-gradient-to-r from-[#0e7a4d] via-[#a0cb3a] to-[#10b981]" />

      <div className="relative mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-8 py-14">
        {/* Tier 1: Brand + summary */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-10 border-b border-white/12">
          <BrandLogo inverted size="lg" subtitle="technology · sales · rentals" />
          <p className="max-w-md text-[14px] leading-relaxed text-[#d3ebd9]">
            B2B product sales and flexible equipment rental management platform engineered for
            structured verification, reliable allocation, and end-to-end fulfilment tracking.
          </p>
        </div>

        {/* Tier 2: Links & placeholder contact details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-10 py-10 border-b border-white/12">
          <div>
            <h4 className="text-[12px] uppercase tracking-[0.12em] font-semibold text-[#a0cb3a] mb-4">
              Quick Links
            </h4>
            <ul className="space-y-2.5 text-[14px] text-[#dff2e6]">
              <li><Link href="/" className="hover:text-[#a0cb3a] transition-colors">Home</Link></li>
              <li><Link href="/products" className="hover:text-[#a0cb3a] transition-colors">Product Catalogue</Link></li>
              <li><Link href="/#about" className="hover:text-[#a0cb3a] transition-colors">Why Choose Us</Link></li>
              <li><Link href="/my-bookings" className="hover:text-[#a0cb3a] transition-colors">My Bookings</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-[12px] uppercase tracking-[0.12em] font-semibold text-[#a0cb3a] mb-4">
              Catalogue Modes
            </h4>
            <ul className="space-y-2.5 text-[14px] text-[#dff2e6]">
              <li><Link href="/products?mode=BUY" className="hover:text-[#a0cb3a] transition-colors">Purchase Products</Link></li>
              <li><Link href="/products?mode=RENT" className="hover:text-[#a0cb3a] transition-colors">Rental Fleet</Link></li>
              <li><Link href="/products?mode=BOTH" className="hover:text-[#a0cb3a] transition-colors">Buy &amp; Rent Options</Link></li>
              <li><Link href="/products?sort=featured" className="hover:text-[#a0cb3a] transition-colors">Featured Units</Link></li>
            </ul>
          </div>

          <div>
            <h4 className="text-[12px] uppercase tracking-[0.12em] font-semibold text-[#a0cb3a] mb-4">
              Contact Information
            </h4>
            <ul className="space-y-2.5 text-[14px] text-[#d3ebd9]">
              <li>Address: <span className="font-mono text-[12px] text-white">&lt;COMPANY_ADDRESS&gt;</span></li>
              <li>Email: <span className="font-mono text-[12px] text-white">&lt;COMPANY_EMAIL&gt;</span></li>
              <li>Phone: <span className="font-mono text-[12px] text-white">&lt;COMPANY_PHONE&gt;</span></li>
            </ul>
          </div>

          <div>
            <h4 className="text-[12px] uppercase tracking-[0.12em] font-semibold text-[#a0cb3a] mb-4">
              Connect &amp; Legal
            </h4>
            <ul className="space-y-2.5 text-[14px] text-[#dff2e6]">
              <li><a href="#contact" className="hover:text-[#a0cb3a] transition-colors">LinkedIn</a></li>
              <li><a href="#contact" className="hover:text-[#a0cb3a] transition-colors">X / Twitter</a></li>
              <li><a href="#contact" className="hover:text-[#a0cb3a] transition-colors">YouTube</a></li>
              <li><span className="text-[#9bc2ab] cursor-default">Privacy Policy</span></li>
              <li><span className="text-[#9bc2ab] cursor-default">Terms &amp; Conditions</span></li>
            </ul>
          </div>
        </div>

        {/* Tier 3: Bottom line */}
        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-[12px] text-[#9bc2ab]">
          <p>© {new Date().getFullYear()} Rent. All rights reserved.</p>
          <p>Placeholder catalog &amp; contact details configurable via Admin Settings.</p>
        </div>
      </div>
    </footer>
  );
}
