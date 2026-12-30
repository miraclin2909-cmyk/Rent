import { RegisterClient } from "@/components/RegisterClient";

export const dynamic = "force-dynamic";

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const nextUrl = typeof sp.next === "string" ? sp.next : "/my-bookings";
  const error = typeof sp.error === "string" ? sp.error : null;

  return <RegisterClient initialNext={nextUrl} initialError={error} />;
}
