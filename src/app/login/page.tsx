import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { logIn } from "@/app/actions";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await getSession()) redirect("/dashboard");
  return <AuthForm mode="login" action={logIn} />;
}
