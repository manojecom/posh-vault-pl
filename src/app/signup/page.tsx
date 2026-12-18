import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { signUp } from "@/app/actions";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function SignupPage() {
  if (await getSession()) redirect("/dashboard");
  return <AuthForm mode="signup" action={signUp} />;
}
