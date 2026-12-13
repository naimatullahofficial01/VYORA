import { redirect } from "next/navigation";
import { headers } from "next/headers";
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
