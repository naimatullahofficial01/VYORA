import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { ArrowLeft } from "lucide-react";
import { UploadForm } from "@/components/upload-form";
import { auth } from "@/lib/auth";

export const metadata = {
  title: "Upload video",
};

export default async function UploadPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect("/auth/sign-in?redirectTo=/upload");
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-10">
      <Link
        href="/library"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to your videos
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Upload video</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        We transcode every upload into adaptive streams so it plays on any
        connection.
      </p>
      <div className="mt-8">
        <UploadForm />
      </div>
    </main>
  );
}
