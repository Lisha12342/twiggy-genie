import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_NAME, userFromToken } from "@/lib/auth";
import Genie from "@/components/Genie";

export const dynamic = "force-dynamic";

/** Home page = the Genie chat. Logged-out users are sent to /login. */
export default async function Home() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  const user = await userFromToken(token);
  if (!user) redirect("/login");
  return <Genie user={user} />;
}
