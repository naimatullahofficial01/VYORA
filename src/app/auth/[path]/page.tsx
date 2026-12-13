import { viewPaths } from "@better-auth-ui/core";
import { notFound } from "next/navigation";
import { Auth } from "@/components/auth/auth";

const validAuthPaths = new Set(Object.values({ ...viewPaths.auth }));

export default async function AuthPage({
  params,
}: {
  params: Promise<{ path: string }>;
}) {
  const { path } = await params;

  if (!validAuthPaths.has(path)) {
    notFound();
  }

  return (
    <div className="relative flex min-h-[calc(100vh-3.5rem)] items-center justify-center overflow-hidden p-4 md:p-6">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="brand-gradient absolute -left-32 -top-32 size-[28rem] rounded-full opacity-20 blur-3xl" />
        <div className="brand-gradient absolute -bottom-40 -right-24 size-[26rem] rounded-full opacity-15 blur-3xl" />
      </div>
      <Auth path={path} />
    </div>
  );
}
